"""Concept word lists shared by /analyze and the key-point fallback in /translate."""

from __future__ import annotations

import json
import re
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

DATA = Path(__file__).resolve().parent / "data" / "lexicon"
NOT_BEFORE = r"(?<![\w\u0900-\u0DFF])"  # a term must start a word; endings vary, so the end is open


@dataclass(frozen=True)
class Concept:
    id: str
    kind: str
    en: str
    types: tuple[str, ...]
    urgency: str | None
    patterns: dict[str, re.Pattern[str]]


@dataclass(frozen=True)
class Hit:
    concept: Concept
    text: str
    start: int


@lru_cache(maxsize=1)
def concepts() -> list[Concept]:
    doc = json.loads((DATA / "concepts.json").read_text(encoding="utf-8"))
    return [
        Concept(
            c["id"],
            c["kind"],
            c["en"],
            tuple(c["types"]),
            c["urgency"],
            {
                lang: re.compile(
                    NOT_BEFORE
                    + "(?:"
                    + "|".join(re.escape(t) for t in sorted(terms, key=len, reverse=True))
                    + ")",
                    re.I,
                )
                for lang, terms in c["terms"].items()
            },
        )
        for c in doc["concepts"]
    ]


@lru_cache(maxsize=1)
def hinglish() -> dict[str, str]:
    return json.loads((DATA / "hinglish.json").read_text(encoding="utf-8"))["words"]


def find(text: str, languages: tuple[str, ...]) -> list[Hit]:
    """Every concept in reading order, at most once each."""
    hits = []
    for c in concepts():
        matches = [
            m for lang in languages if lang in c.patterns for m in [c.patterns[lang].search(text)] if m
        ]
        if matches:
            first = min(matches, key=lambda m: m.start())
            hits.append(Hit(c, first.group(0), first.start()))
    return sorted(hits, key=lambda h: h.start)


def key_points(text: str, languages: tuple[str, ...]) -> str:
    """Plain English key points. Not a translation, and always marked as such."""
    phrases = []
    for hit in find(text, languages):
        if hit.concept.en not in phrases:
            phrases.append(hit.concept.en)
    return f"Key points: {', '.join(phrases)}." if phrases else ""
