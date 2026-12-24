"""Structured intake summary shared with the chosen advocate (Feature 24)."""

from __future__ import annotations

from datetime import datetime
from typing import Any

from . import taxonomy as tx

PREFERRED_MODE_LABEL = {
    "phone": "Phone call",
    "whatsapp": "WhatsApp",
    "video": "Video call",
    "in_person": "In person",
}


def _trim(text: str | None, limit: int) -> str:
    clean = " ".join((text or "").split())
    if len(clean) <= limit:
        return clean
    return clean[: limit - 3].rstrip() + "..."


def build_summary(
    lawyer: dict[str, Any],
    lead_id: str,
    data: dict[str, Any],
    purpose_info: dict[str, Any],
    issue_tags: list[str],
    language_code: str | None,
    city: str | None,
    urgency: str,
    urgency_cues: list[str],
    now: datetime,
) -> str:
    """Build a compact, WhatsApp-friendly case summary. No legal advice inside."""
    labels = [tx.ISSUES[t]["short"] for t in issue_tags if t in tx.ISSUES]
    issue_text = ", ".join(labels) if labels else "General enquiry (no specific issue tag)"
    lang_text = tx.LANGUAGES.get(language_code, "Not specified") if language_code else "Not specified"
    city_text = city or "Not specified"
    mode_text = PREFERRED_MODE_LABEL.get(data.get("preferred_mode") or "phone", "Phone call")
    if (data.get("preferred_time") or "").strip():
        mode_text += ", " + _trim(data["preferred_time"], 60)

    if purpose_info["source"] == "explicit":
        purpose_line = f"{purpose_info['label']} (selected by client)"
    else:
        purpose_line = (
            f"{purpose_info['label']} "
            f"(auto-classified, {purpose_info['confidence_label']} confidence)"
        )

    urgency_line = urgency.capitalize()
    if urgency == "high":
        urgency_line += " - possible safety concern"
        if urgency_cues:
            urgency_line += f" (cues: {', '.join(urgency_cues[:3])})"
    elif urgency_cues:
        urgency_line += f" (cues: {', '.join(urgency_cues[:3])})"

    story = _trim(data.get("query"), 600) or "Not provided"
    note = _trim(data.get("message"), 240)

    lines = [
        "SHELAW | CASE INTAKE SUMMARY (shared with consent)",
        f"Ref: {lead_id} | Date: {now.strftime('%d %b %Y, %H:%M UTC')}",
        "",
        "TO",
        f"{lawyer['name']}, {lawyer['firm']}",
        f"Bar Council ID: {lawyer['bar_reg_no']} | {lawyer['bar_council_state']}",
        "",
        "CLIENT",
        f"Name / alias: {_trim(data.get('client_name'), 80) or 'Not shared'}",
        f"Contact for reply: {_trim(data.get('contact'), 60) or 'Not shared'}",
        f"Preferred language: {lang_text} | City: {city_text}",
        "",
        "THE NEED",
        f"Purpose: {purpose_line}",
        f"Issue areas: {issue_text}",
        f"Urgency: {urgency_line}",
        f"Preferred consultation: {mode_text}",
        "",
        "IN THE CLIENT'S OWN WORDS",
        f'"{story}"',
    ]
    if note:
        lines.extend(["", "ADDITIONAL NOTE", f'"{note}"'])
    lines.extend([
        "",
        "NEXT STEP",
        "Please review and reply to the client by call or WhatsApp.",
        "Generated locally by SheLaw and shared only after the client tapped share.",
        tx.DISCLAIMER,
    ])
    return "\n".join(lines)
