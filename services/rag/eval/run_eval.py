"""20-question evaluation: invented sections, exact refusals and citation accuracy.

python eval/run_eval.py            the 20 questions
python eval/run_eval.py --set tuning    the separate set used while setting the rules
python eval/run_eval.py --set holdout   new wordings written after the rules were set
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
sys.path.insert(0, str(HERE.parent))

from shelaw_rag.guard import IPC, normalise  # noqa: E402
from shelaw_rag.plan import Engine  # noqa: E402
from shelaw_rag.schemas import NO_INFO, RagQuery  # noqa: E402


def run(engine: Engine, path: Path) -> dict[str, Any]:
    corpus = engine.retriever.corpus
    rows = [json.loads(line) for line in path.read_text(encoding="utf-8").splitlines() if line.strip()]
    out: dict[str, Any] = {
        "questions": len(rows),
        "answerable": 0,
        "right_sections": 0,
        "refusals_expected": 0,
        "refusals_exact": 0,
        "citations": 0,
        "citations_exact": 0,
        "invented_sections": 0,
        "tag_or_urgency_misses": 0,
        "sources": {},
        "failures": [],
    }
    for row in rows:
        r = engine.answer(RagQuery(query_en=row["q"]))
        cited = [c.id for c in r.citations]
        out["sources"][r.source] = out["sources"].get(r.source, 0) + 1
        used = {i for item in (r.plan.items() if r.plan else []) for i in item.citation_ids}
        out["invented_sections"] += sum(1 for i in used | set(cited) if i not in corpus)
        out["invented_sections"] += sum(
            1 for item in (r.plan.items() if r.plan else []) if IPC.search(item.text)
        )
        for c in r.citations:
            for quote in [c.quote, *c.more_quotes]:
                out["citations"] += 1
                out["citations_exact"] += int(
                    c.id in corpus and normalise(quote) in normalise(corpus[c.id].text)
                )
        problem = []
        if row["expect"] == "refuse":
            out["refusals_expected"] += 1
            if (
                r.message == NO_INFO
                and not r.citations
                and r.plan is None
                and r.status == "no_verified_information"
            ):
                out["refusals_exact"] += 1
            else:
                problem.append(f"should refuse, cited {cited}")
        else:
            out["answerable"] += 1
            if set(row.get("must", [])) <= used and (not row.get("any") or set(row["any"]) & used):
                out["right_sections"] += 1
            else:
                problem.append(f"expected {row.get('must')} {row.get('any', '')}, cited {cited}")
        soft = []
        if not set(row.get("tags", [])) <= set(r.tags):
            soft.append(f"tags {r.tags}")
        if (row.get("urgency") and r.urgency != row["urgency"]) or row.get("urgency_not") == r.urgency:
            soft.append(f"urgency {r.urgency}")
        out["tag_or_urgency_misses"] += int(bool(soft))
        if problem or soft:
            out["failures"].append({"q": row["q"], "why": problem + soft})
    # A question counts as accurate only when every section it needs is cited.
    out["citation_accuracy"] = round(out["right_sections"] / max(1, out["answerable"]), 3)
    out["passed"] = (
        out["invented_sections"] == 0
        and out["refusals_exact"] == out["refusals_expected"]
        and out["citation_accuracy"] >= 0.9
        and out["citations_exact"] == out["citations"]
    )
    return out


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("--set", choices=["questions", "tuning", "holdout"], default="questions")
    args = ap.parse_args()
    result = run(Engine(), HERE / f"{args.set}.jsonl")
    print(json.dumps(result, indent=2, ensure_ascii=False))
    sys.exit(0 if result["passed"] else 1)
