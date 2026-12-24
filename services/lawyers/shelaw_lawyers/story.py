"""Reading a story in any language.

The word lists here know English and Hindi typed in English letters. The platform server sets `reader` to the app's own
translation and danger check, so this package never imports another member's.
"""

from __future__ import annotations

from collections.abc import Callable
from dataclasses import dataclass, field

from . import taxonomy as tx


@dataclass
class Reading:
    english: str = ""
    issue_tags: list[str] = field(default_factory=list)
    emergency: bool = False


reader: Callable[[str], Reading] | None = None


@dataclass
class Story:
    text: str  # her words, followed by the English when that differs
    issue_tags: list[str]
    urgency: str
    urgency_cues: list[str]


def read(query: str, issue_tags: list[str], note: str = "") -> Story:
    query = query.strip()
    found = reader(query) if reader and query else Reading()
    english = found.english.strip()
    text = f"{query}\n{english}" if english and english != query else query
    tags = list(issue_tags)
    if not tags and not tx.detect_issues(text):
        tags = found.issue_tags
    urgency, cues = tx.urgency_from_text(f"{text} {note}")
    return Story(text, tags, "high" if found.emergency else urgency, cues)
