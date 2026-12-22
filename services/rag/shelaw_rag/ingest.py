"""Turn corpus/raw/*.txt (copied from India Code) into corpus/*.json and search chunks.

Run `python -m shelaw_rag.ingest` after editing a raw file. A test fails if the JSON is stale.
"""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

from .config import CORPUS_DIR

EXPECTED: dict[str, tuple[str, ...]] = {
    "PWDVA": tuple(str(n) for n in range(1, 38)),
    "POSH": tuple(str(n) for n in range(1, 31)),
    "BNS": ("74", "75", "76", "77", "78", "79", "85", "86"),
    "DPA": ("1", "2", "3", "4", "4A", "5", "6", "7", "8", "8A", "8B", "9", "10"),
    "ITA": ("66E", "67"),
}

# The Acts still name the Indian Penal Code in places. Their words stay exactly as enacted.
IPC_NOTES = {
    "498A": "The Act's text names IPC 498A. Cruelty by a husband or his relatives is now BNS sections 85 and 86.",
    "509": "The Act's text names IPC 509. Insulting a woman's modesty is now BNS section 79.",
}


@dataclass(frozen=True)
class Section:
    id: str
    act: str
    act_id: str
    section: str
    heading: str
    text: str
    source_url: str
    as_on: str

    @property
    def note(self) -> str | None:
        found = [msg for num, msg in IPC_NOTES.items() if re.search(rf"\bsections? {num}\b", self.text)]
        return " ".join(found) or None


@dataclass(frozen=True)
class Chunk:
    id: str
    section_id: str
    text: str


def squash(text: str) -> str:
    return re.sub(r"\s+", " ", text).strip()


def parse_raw(path: Path) -> list[Section]:
    meta: dict[str, str] = {}
    sections: list[Section] = []
    blocks = re.split(r"^## ", path.read_text(encoding="utf-8"), flags=re.M)
    for line in blocks[0].splitlines():
        if line.startswith("@"):
            key, _, value = line[1:].partition(" ")
            meta[key] = value.strip()
    for block in blocks[1:]:
        head, _, body = block.partition("\n")
        number, _, heading = head.partition(" | ")
        sections.append(
            Section(
                id=f"{meta['act_id']}-{number.strip()}",
                act=meta["act"],
                act_id=meta["act_id"],
                section=number.strip(),
                heading=heading.strip(),
                text=body.strip(),
                source_url=meta["source"],
                as_on=meta["as_on"],
            )
        )
    return sections


def raw_files() -> list[Path]:
    return sorted((CORPUS_DIR / "raw").glob("*.txt"))


def to_json(sections: list[Section]) -> str:
    first = sections[0]
    doc = {
        "act": first.act,
        "act_id": first.act_id,
        "source_url": first.source_url,
        "as_on": first.as_on,
        "sections": [
            {"id": s.id, "section": s.section, "heading": s.heading, "text": s.text} for s in sections
        ],
    }
    return json.dumps(doc, ensure_ascii=False, indent=1) + "\n"


@lru_cache(maxsize=1)
def load_corpus() -> dict[str, Section]:
    corpus: dict[str, Section] = {}
    for path in sorted(CORPUS_DIR.glob("*.json")):
        doc = json.loads(path.read_text(encoding="utf-8"))
        if "sections" not in doc:
            continue
        for s in doc["sections"]:
            corpus[s["id"]] = Section(
                id=s["id"],
                act=doc["act"],
                act_id=doc["act_id"],
                section=s["section"],
                heading=s["heading"],
                text=s["text"],
                source_url=doc["source_url"],
                as_on=doc["as_on"],
            )
    return corpus


def make_chunks(sections: dict[str, Section], max_chars: int = 900) -> list[Chunk]:
    """One chunk per section. A long section is split between its printed sub-sections, never inside one."""
    chunks: list[Chunk] = []
    for s in sections.values():
        parts: list[str] = []
        for line in s.text.splitlines():
            if parts and len(parts[-1]) + len(line) <= max_chars:
                parts[-1] += "\n" + line
            else:
                parts.append(line)
        for i, part in enumerate(parts):
            chunks.append(
                Chunk(
                    id=f"{s.id}#{i}",
                    section_id=s.id,
                    text=f"{s.act}, section {s.section}. {s.heading}.\n{part}",
                )
            )
    return chunks


def main() -> None:
    for path in raw_files():
        out = CORPUS_DIR / f"{path.stem}.json"
        sections = parse_raw(path)
        out.write_text(to_json(sections), encoding="utf-8", newline="\n")
        print(f"{out.name}: {len(sections)} sections")


if __name__ == "__main__":
    main()
