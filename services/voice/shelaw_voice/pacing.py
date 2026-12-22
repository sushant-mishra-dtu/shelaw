"""Trauma-informed pacing for spoken text: short sentences, a pause between them, nothing that sounds like a code."""

from __future__ import annotations

import re

MAX_WORDS = 18
_CODES = re.compile(r"\s*\[?\b(?:PWDVA|POSH|BNS|DPA|ITA)-\d+[A-Z]{0,2}\b\]?")
_LINKS = re.compile(r"https?://\S+")
_PERSON = re.compile(r"\[PERSON_\d+\]|\[(?:NUMBER|EMAIL|ID|LINK|PLACE)\]")


def sentences(text: str) -> list[str]:
    text = _PERSON.sub("", _LINKS.sub("", _CODES.sub("", text)))
    parts = [p.strip() for p in re.split(r"(?<=[.!?।॥])\s+|\n+", re.sub(r"[ \t]+", " ", text)) if p.strip()]
    out: list[str] = []
    for part in parts:
        if len(part.split()) <= MAX_WORDS:
            out.append(part)
            continue
        # A long sentence is broken only at a comma or semicolon that is already there.
        line = ""
        for piece in re.split(r"(?<=[,;،])\s+", part):
            if line and len(f"{line} {piece}".split()) > MAX_WORDS:
                out.append(line)
                line = piece
            else:
                line = f"{line} {piece}".strip()
        out.append(line)
    return out


def for_speech(text: str) -> str:
    """Joined with a line break, which speech engines read as a pause."""
    return "\n".join(sentences(text))
