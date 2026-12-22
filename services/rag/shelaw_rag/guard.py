"""Zero-hallucination guard. It runs before the model (scope) and after it (every claim)."""

from __future__ import annotations

import re
import unicodedata
from dataclasses import dataclass

from .ingest import Section, squash
from .schemas import Tag
from .tags import SectionRefs, Uncovered

IPC = re.compile(r"\b(?:IPC|I\.P\.C\.?|Indian Penal Code)\b", re.I)
CITED = re.compile(r"\b(?:sections?|sec\.?|s\.)\s*(\d+[A-Z]{0,2})", re.I)
NUMBER = re.compile(r"\d[\d,]*")
WORD_NUMBERS = {
    "one": "1",
    "two": "2",
    "three": "3",
    "four": "4",
    "five": "5",
    "six": "6",
    "seven": "7",
    "ten": "10",
    "fifteen": "15",
    "twenty": "20",
    "thirty": "30",
    "sixty": "60",
    "ninety": "90",
    "fifty": "50",
    "eighteen": "18",
}
# Things a model likes to promise and the Acts do not.
OVERCLAIM = re.compile(
    r"\b(?:guarantee[ds]?|will (?:definitely|certainly|surely)|100 ?%|you will win|must be arrested|will be arrested|anti-?retaliation (?:section|law|provision))\b",
    re.I,
)


@dataclass(frozen=True)
class Scope:
    ok: bool
    reason: str


def check_scope(tags: list[Tag], refs: SectionRefs, uncovered: list[Uncovered]) -> Scope:
    """Refuse before any model is called when the question is not something the corpus covers."""
    if refs.unknown and not refs.known:
        return Scope(False, "unknown_section")
    if any(u.blocks or (u.severe and "domestic_violence" not in tags) for u in uncovered):
        return Scope(False, "severe_uncovered")
    if refs.known or tags:
        return Scope(True, "covered")
    return Scope(False, "no_match")


def normalise(text: str) -> str:
    text = unicodedata.normalize("NFKC", text)
    text = text.translate(str.maketrans({"“": '"', "”": '"', "‘": "'", "’": "'", "—": "-", "–": "-"}))
    return squash(text).lower()


def _numbers(text: str) -> set[str]:
    found = {n.replace(",", "") for n in NUMBER.findall(text)}
    return found | {digit for word, digit in WORD_NUMBERS.items() if re.search(rf"\b{word}\b", text, re.I)}


def claim_problem(text: str, quote: str, section: Section | None) -> str | None:
    """Why a claim must be dropped, or None when it holds up."""
    if section is None:
        return "section was not retrieved"
    clean = normalise(quote)
    if len(clean) < 15 or clean not in normalise(section.text):
        return "quote is not in the section"
    if IPC.search(text):
        return "cites the IPC"
    if OVERCLAIM.search(text):
        return "overclaims"
    if any(n.upper() != section.section for n in CITED.findall(text)):
        return "names a different section"
    extra = _numbers(CITED.sub(" ", text)) - _numbers(section.text)
    if extra - {"1"}:
        return "number is not in the section"
    return None
