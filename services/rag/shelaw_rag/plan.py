"""Question in, cited plan or refusal out."""

from __future__ import annotations

import json
import logging
from functools import lru_cache
from typing import Any

from . import cache, llm
from .config import CORPUS_DIR, Settings, load_settings
from .guard import IPC, OVERCLAIM, check_scope, claim_problem
from .ingest import Section
from .retrieve import Retriever
from .schemas import NO_INFO, Citation, Plan, PlanItem, RagQuery, RagResponse, Tag, Urgency
from .tags import detect_tags, detect_urgency, raise_to, section_refs, uncovered_topics

log = logging.getLogger("shelaw.rag")

ANSWERED = "Here is what the law says, with its source beside each point."
DANGER = "If you are in danger now, call 112. The women helpline is 181. "
LIMITS = {"right": 5, "option": 4, "next_step": 4}
FIELD = {"right": "rights", "option": "options", "next_step": "next_steps"}
SUMMARY: dict[Tag, str] = {
    "domestic_violence": "What you describe can be domestic violence under the law. You can ask for protection, and the choice of what to do is yours.",
    "POSH": "What you describe can be sexual harassment at work under the POSH Act. You can complain in writing and ask for interim help during the inquiry.",
    "dowry": "Demanding dowry is a crime, before or after the wedding.",
    "cyberstalking": "Repeated unwanted contact or monitoring online can be stalking under the law.",
    "stalking": "Repeated unwanted following or contact can be stalking under the law.",
    "voyeurism": "Watching or recording you in a private act without your consent is a crime.",
    "image_abuse": "Sharing private images of you without your consent can be a crime.",
    "sexual_harassment": "What you describe can be sexual harassment, which is a crime.",
}


@lru_cache(maxsize=1)
def load_notes() -> list[dict[str, Any]]:
    return json.loads((CORPUS_DIR / "plain_language.json").read_text(encoding="utf-8"))["notes"]


class Engine:
    def __init__(self, settings: Settings | None = None) -> None:
        self.settings = settings or load_settings()
        self.retriever = Retriever(self.settings)

    def answer(self, q: RagQuery) -> RagResponse:
        if q.demo_scenario:
            return cache.load(q.demo_scenario)
        text = q.query_en
        tags = detect_tags(text, q.incident_types)
        urgency, _ = detect_urgency(text)
        uncovered = uncovered_topics(text)
        if any(u.severe for u in uncovered):
            urgency = raise_to(urgency, "emergency")
        refs = section_refs(text, set(self.retriever.corpus))
        scope = check_scope(tags, refs, uncovered)
        if not scope.ok:
            return refusal(tags, urgency)
        try:
            noted = frozenset(n["id"] for n in load_notes())
            named = list(dict.fromkeys(refs.known))
            sections = self.retriever.search(text, tags, named, top=9 if len(tags) < 2 else 12, noted=noted)
            missing = [u.label for u in uncovered]
            response = self._live(text, sections, tags, urgency, missing) if self.settings.live else None
            response = response or from_notes(sections, tags, urgency, missing)
        except Exception as exc:  # never a stack trace or an unsourced answer
            log.error("rag failed, using cached answer (%s)", type(exc).__name__)
            response = cache.for_tags(tags, urgency)
        return response or refusal(tags, urgency)

    def _live(
        self, text: str, sections: list[Section], tags: list[Tag], urgency: Urgency, missing: list[str]
    ) -> RagResponse | None:
        try:
            draft = llm.ask(self.settings, text, sections)
        except Exception as exc:
            log.warning("model unavailable, using checked notes (%s)", type(exc).__name__)
            return None
        by_id = {s.id: s for s in sections}
        kept: list[tuple[str, str, str, str]] = []
        for item in draft.items:
            problem = claim_problem(item.text, item.quote, by_id.get(item.section_id))
            if problem:
                log.info("dropped a claim: %s", problem)
                continue
            kept.append((item.kind, item.text, item.section_id, item.quote))
        if not kept:
            return None
        if isinstance(draft, llm.PartialPlan):  # cut off before it reached, say, the next steps
            written = {kind for kind, *_ in kept}
            kept += [note for note in note_items(sections, tags) if note[0] not in written]
        return build(kept, by_id, tags, urgency, missing, "live")


def refusal(tags: list[Tag], urgency: Urgency) -> RagResponse:
    return RagResponse(
        status="no_verified_information", message=NO_INFO, tags=tags, urgency=urgency, source="retrieval_only"
    )


def note_items(sections: list[Section], tags: list[Tag]) -> list[tuple[str, str, str, str]]:
    """Hand-written notes for the retrieved sections, or the section's own words where there is no note."""
    notes = load_notes()
    picked: list[tuple[str, str, str, str]] = []
    for s in sections:
        mine = [n for n in notes if n["id"] == s.id and (not n.get("tags") or set(n["tags"]) & set(tags))]
        # A note written for this tag is the more specific one, so it leads.
        mine.sort(key=lambda n: 0 if n.get("tags") else 1)
        if mine:
            picked += [(n["kind"], n["text"], s.id, n["quote"]) for n in mine]
        else:
            first = s.text.split("\n")[0][:300]
            picked.append(("right", f"{s.heading}. Read the exact words of the section below.", s.id, first))
    return picked


def from_notes(
    sections: list[Section], tags: list[Tag], urgency: Urgency, missing: list[str]
) -> RagResponse | None:
    """No model needed."""
    picked = note_items(sections, tags)
    if not picked:
        return None
    return build(picked, {s.id: s for s in sections}, tags, urgency, missing, "retrieval_only")


def build(
    items: list[tuple[str, str, str, str]],
    by_id: dict[str, Section],
    tags: list[Tag],
    urgency: Urgency,
    missing: list[str],
    source: Any,
) -> RagResponse:
    buckets: dict[str, list[PlanItem]] = {"right": [], "option": [], "next_step": []}
    citations: dict[str, Citation] = {}
    for kind, text, sid, quote in items:
        if len(buckets[kind]) >= LIMITS[kind]:
            continue
        buckets[kind].append(PlanItem(text=text, citation_ids=[sid]))
        if sid not in citations:
            s = by_id[sid]
            citations[sid] = Citation(
                id=sid,
                act=s.act,
                section=s.section,
                heading=s.heading,
                quote=quote,
                source_url=s.source_url,
                note=s.note,
            )
        elif quote != citations[sid].quote:
            citations[sid].more_quotes.append(quote)
    summary = summarise(tags, missing)
    plan = Plan(summary=summary, **{FIELD[k]: v for k, v in buckets.items()})
    return RagResponse(
        status="answered",
        message=(DANGER if urgency == "emergency" else "") + ANSWERED,
        plan=plan,
        citations=list(citations.values()),
        tags=tags,
        urgency=urgency,
        source=source,
    )


def summarise(tags: list[Tag], missing: list[str]) -> str:
    """Written here, not by the model, because a summary has no single section to be checked against."""
    order: tuple[Tag, ...] = (
        "domestic_violence",
        "dowry",
        "POSH",
        "voyeurism",
        "image_abuse",
        "cyberstalking",
        "stalking",
        "sexual_harassment",
    )
    lines = [SUMMARY[t] for t in order if t in tags]
    if "cyberstalking" in tags and "stalking" in tags:
        lines.remove(SUMMARY["stalking"])
    if "POSH" in tags and "sexual_harassment" in tags:
        lines.remove(SUMMARY["sexual_harassment"])
    summary = " ".join(lines[:2]) or "Here are the sections you asked about."
    if missing:
        summary += f" {NO_INFO} about {' or '.join(missing)}, so this plan does not cover it."
    if IPC.search(summary) or OVERCLAIM.search(summary):
        raise ValueError("summary failed its own guard")
    return summary
