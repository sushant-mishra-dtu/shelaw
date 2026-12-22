"""Intent and entities from word lists and rules. Every flag points to the words that caused it."""

from __future__ import annotations

import re
from datetime import datetime, timedelta, timezone
from typing import get_args

from dateparser.search import search_dates

from .languages import LANGUAGES, detect_language
from .lexicon import Hit, find
from .schemas import AnalyzeRequest, AnalyzeResponse, FoundDate, IncidentType, Person, Urgency

IST = timezone(timedelta(hours=5, minutes=30))
INCIDENTS: tuple[IncidentType, ...] = get_args(IncidentType)
HOME = {"husband", "mother_in_law", "father_in_law", "in_laws", "partner", "father", "brother", "home"}
WORK = {"manager", "colleague", "office"}
VIOLENCE = {
    "beating",
    "threat",
    "thrown_out",
    "emotional",
    "money_control",
    "kill",
    "locked",
    "weapon",
    "injury",
    "now",
    "fear",
}
SEXUAL = {"touch", "sexual_words", "harassment"}

SAFE = re.compile(
    r"\b(?:not in (?:any |immediate )?danger|no immediate danger|I(?: a|')m safe(?: now)?|we are safe)\b",
    re.I,
)
NEGATED = re.compile(
    r"\b(?:(?:did|does|do|has|have|is|was)(?: not|n't)|never) (?:been )?(?:hit|beat|hurt|kill|threaten|touch)\w*(?: me)?"
    r"|(?:नहीं (?:मार\S*|पीट\S*))|(?:मार\S* नह\S*)|(?:मारत नाही)",
    re.I,
)
DATEPARSER_LANGS = {"en", "hi", "mr", "ta", "te", "bn", "gu", "kn", "ml", "pa", "ur", "ne", "as", "or"}
_HAS_DATE = re.compile(
    r"\d|yesterday|today|tonight|last|ago|week|month|year|monday|tuesday|wednesday|thursday|friday|saturday|sunday|"
    r"jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec|कल|परसों|आज|हफ़्त|हफ्त|महीन|साल|काल|आठवड|महिन|वर्ष|நேற்று|வார|மாத|ஆண்ட",
    re.I,
)
# Words a date library may read as a date on their own.
_NOT_DATES = {"may", "sat", "sun", "mar", "now", "to", "me", "on", "in", "at", "a", "an", "of", "and"}


def _languages(req: AnalyzeRequest) -> tuple[str, ...]:
    if not req.text_original:
        return ()
    code = req.language if req.language in LANGUAGES else detect_language(req.text_original)
    return ("hi", "hi-Latn") if code in {"hi", "en"} else (code,)


def _people(hits: list[Hit], text: str) -> list[Person]:
    people = []
    for h in hits:
        if h.concept.kind != "person":
            continue
        # "my husband [PERSON_1]" or "[PERSON_1], my husband"
        around = text[max(0, h.start - 16) : h.start + len(h.text) + 16]
        label = re.search(r"\[PERSON_\d+\]", around)
        people.append(Person(relationship=h.concept.id, label=label.group(0) if label else None))
    named = {p.label for p in people}
    for label in dict.fromkeys(re.findall(r"\[PERSON_\d+\]", text)):
        if label not in named:
            people.append(Person(relationship="unknown", label=label))
    return people


# In a story about what happened, these words mean the past. A date library reads Hindi "कल" as tomorrow.
_RELATIVE = (
    (r"परसों|परवा|\bparson\b|நேற்று முன்தினம்|day before yesterday", 2),
    (r"कल|काल\b|काल(?=\s|$)|\bkal\b|நேற்று|yesterday|last night", 1),
    (r"आज|\baaj\b|இன்று|\btoday\b|\btonight\b", 0),
)


def _relative_days(text: str) -> tuple[list[FoundDate], str]:
    out = []
    today = datetime.now(IST).date()
    for rx, days in _RELATIVE:
        m = re.search(
            rf"(?<![\u0900-\u097F\u0B80-\u0BFF])(?:{rx})(?![\u0900-\u097F\u0B80-\u0BFF])", text, re.I
        )
        if m:
            out.append(FoundDate(text=m.group(0), iso=(today - timedelta(days=days)).isoformat()))
            text = text[: m.start()] + " , " + text[m.end() :]
    return out, text


def _dates(text: str, language: str | None) -> list[FoundDate]:
    """Relative dates are worked out from today. A date that cannot be fixed keeps its words and no ISO value."""
    if not _HAS_DATE.search(text):
        return []
    out, text = _relative_days(text)
    lang = language if language in DATEPARSER_LANGS else "en"
    text = re.sub(r"\[[A-Z]+(?:_\d+)?\]", " ", text)
    text = re.sub(
        r"\b(?:section|sec\.?|act|₹|rs\.?|rupees)\s*\d+\w*|\b\d+(?:,\d+)*\s*(?:rupees|lakhs?|crores?|years? old|people|times)\b",
        " ",
        text,
        flags=re.I,
    )
    try:
        found = search_dates(
            text,
            languages=[lang],
            settings={
                "PREFER_DATES_FROM": "past",
                "DATE_ORDER": "DMY",
                "RELATIVE_BASE": datetime.now(IST).replace(tzinfo=None),
                "RETURN_AS_TIMEZONE_AWARE": False,
            },
        )
    except Exception:  # a library problem must not cost her the rest of the analysis
        found = None
    for words, when in found or []:
        words = re.sub(
            r"^(?:on|in|at|since|from)\s+|\s+(?:and|at|in|on)$", "", words.strip(" ,."), flags=re.I
        )
        if words.lower() in _NOT_DATES or not _HAS_DATE.search(words) or re.fullmatch(r"\d{1,3}", words):
            continue
        out.append(FoundDate(text=words, iso=when.date().isoformat()))
    return out[:10]


def analyze(req: AnalyzeRequest) -> AnalyzeResponse:
    original_langs = _languages(req)
    pairs: list[tuple[str, tuple[str, ...]]] = [(NEGATED.sub(" ", req.text_en), ("en",))]
    if req.text_original and original_langs:
        pairs.append((NEGATED.sub(" ", req.text_original), original_langs))
    hits = [h for text, langs in pairs for h in find(text, langs)]
    ids = {h.concept.id for h in hits}

    types = {t for h in hits for t in h.concept.types}
    if ids & HOME and ids & VIOLENCE:
        types.add("domestic_violence")
    if ids & WORK and ids & SEXUAL:
        types |= {"POSH", "sexual_harassment"}
    if "POSH" in types and not (ids & SEXUAL):
        types.discard("POSH")  # a job threat alone is not sexual harassment
    if ids & {"husband", "in_laws", "mother_in_law", "father_in_law"} and "money_demand" in ids:
        types.add("dowry")
    elif "money_demand" in ids and "dowry" not in ids:
        types.discard("dowry")

    raw = f"{req.text_en}\n{req.text_original or ''}"
    levels = {h.concept.urgency for h in hits}
    triggers = [h.text for h in hits if h.concept.urgency == "emergency"]
    level = "emergency" if triggers else "elevated" if "elevated" in levels else "none"
    if level == "emergency" and SAFE.search(raw) and not ids & {"self_harm", "weapon", "now", "injury"}:
        level = "elevated"
    if not triggers:
        triggers = [h.text for h in hits if h.concept.urgency == "elevated"]

    people: dict[tuple[str, str | None], Person] = {}
    for text, langs in pairs:
        for p in _people(find(text, langs), text):
            people.setdefault((p.relationship, p.label), p)
    labelled = {p.relationship for p in people.values() if p.label}
    known = {p.label for p in people.values() if p.relationship != "unknown"}
    kept = [
        p
        for p in people.values()
        if not (p.label is None and p.relationship in labelled)
        and not (p.relationship == "unknown" and p.label in known)
    ]

    dates = _dates(req.text_en, "en")
    if not dates and req.text_original:
        dates = _dates(req.text_original, original_langs[0] if original_langs else None)
    return AnalyzeResponse(
        incident_types=[t for t in INCIDENTS if t in types],
        people=kept,
        dates=dates,
        urgency=Urgency(level=level, triggers=list(dict.fromkeys(triggers))[:6]),  # type: ignore[arg-type]
    )
