"""Lets lawyer matching read a story in any language, with the translation and danger check that /triage uses."""

from __future__ import annotations

from shelaw_lawyers.story import Reading

from .triage import MAX_TEXT, find_facts, to_english

# The voice service's names for a kind of problem, in the names lawyer matching uses.
ISSUES = {
    "domestic_violence": "domestic_violence",
    "dowry": "dowry_harassment",
    "POSH": "workplace_harassment",
    "cyberstalking": "cyber_stalking",
    "stalking": "stalking_harassment",
    "sexual_harassment": "sexual_assault",
    "image_abuse": "cyber_stalking",
    "voyeurism": "stalking_harassment",
}


def read_story(text: str) -> Reading:
    text = text[:MAX_TEXT]
    english = to_english(text, None)
    facts = find_facts(text, english)
    if facts is None:
        return Reading(english=english.text)
    kinds = list(facts.incident_types)
    if "POSH" in kinds:
        kinds = [k for k in kinds if k != "sexual_harassment"]  # the same event, named twice
    return Reading(
        english=english.text,
        issue_tags=[ISSUES[k] for k in kinds if k in ISSUES],
        emergency=facts.urgency.level == "emergency",
    )
