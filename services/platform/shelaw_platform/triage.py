"""POST /triage: her words in, one answer out. The only place where the voice and legal slices meet.

Order: translate, analyze, legal search. Each step has a fallback, so a failure never hides the help numbers.
Zero-log rule: never log the text or the request body. Logs hold error types only.
"""

from __future__ import annotations

import logging
from typing import get_args

from fastapi import APIRouter
from pydantic import BaseModel, ConfigDict, Field, field_validator
from shelaw_rag import cache
from shelaw_rag.plan import refusal
from shelaw_rag.router import PrivateRoute, engine
from shelaw_rag.schemas import ErrorResponse, RagQuery, RagResponse, Tag
from shelaw_rag.tags import raise_to
from shelaw_voice.analyze import analyze
from shelaw_voice.languages import LANGUAGES, detect_language
from shelaw_voice.router import services
from shelaw_voice.schemas import AnalyzeRequest, AnalyzeResponse, TranslateRequest, TranslateResponse

log = logging.getLogger("shelaw.platform")

MAX_TEXT = 4000  # the legal service's limit, the lowest of the three


class TriageRequest(BaseModel):
    model_config = ConfigDict(extra="ignore", str_strip_whitespace=True)

    text: str = Field(min_length=1, max_length=MAX_TEXT)
    language: str | None = Field(
        default=None, description="A code from /translate. Left out, it is detected."
    )

    @field_validator("language")
    @classmethod
    def _language(cls, v: str | None) -> str | None:
        if v not in (None, "", "auto") and v not in LANGUAGES:
            raise ValueError("unsupported language")
        return v


class Helpline(BaseModel):
    name: str
    number: str


HELPLINES = [
    Helpline(name="Emergency", number="112"),
    Helpline(name="Women helpline", number="181"),
]


class TriageResponse(RagResponse):
    """The legal service's answer, with `urgency` raised to the higher of the two checks."""

    language: str
    helplines: list[Helpline] = Field(
        description="Always present. Show them first when urgency is emergency."
    )
    analysis: AnalyzeResponse | None = Field(description="Null when that step failed.")
    translation_degraded: bool = Field(
        description="True when only the main points were understood, so her own words matter more than the plan."
    )


router = APIRouter(tags=["triage"], route_class=PrivateRoute)


def to_english(text: str, language: str | None) -> TranslateResponse:
    # "en" is what a phone sends by default, whatever she types, so it is checked like an unknown language.
    source = "auto" if language in (None, "", "auto", "en") else language
    try:
        return services().translator.translate(TranslateRequest(text=text, source=source, target="en"))
    except Exception as exc:
        log.error("translation failed (%s)", type(exc).__name__)
        found = detect_language(text) if source == "auto" else source
        return TranslateResponse(text=text, source=found, target="en", engine="none", degraded=found != "en")


def find_facts(text: str, english: TranslateResponse) -> AnalyzeResponse | None:
    try:
        return analyze(
            AnalyzeRequest(text_en=english.text[:MAX_TEXT], text_original=text, language=english.source)
        )
    except Exception as exc:
        log.error("analysis failed (%s)", type(exc).__name__)
        return None


def find_rights(english: str, analysis: AnalyzeResponse | None) -> RagResponse:
    types = list(analysis.incident_types) if analysis else []
    try:
        return engine().answer(RagQuery(query_en=english[:MAX_TEXT], incident_types=types))
    except Exception as exc:
        log.error("legal search failed, using a checked answer (%s)", type(exc).__name__)
    urgency = analysis.urgency.level if analysis else "none"
    tags: list[Tag] = [t for t in get_args(Tag) if t in types]
    if urgency == "emergency":
        return cache.load("emergency").model_copy(update={"tags": tags, "localized": None})
    return cache.for_tags(tags, urgency) or refusal(tags, urgency)


@router.post(
    "/triage",
    response_model=TriageResponse,
    responses={422: {"model": ErrorResponse}, 500: {"model": ErrorResponse}},
)
def triage(body: TriageRequest) -> TriageResponse:
    english = to_english(body.text, body.language)
    analysis = find_facts(body.text, english)
    rights = find_rights(english.text, analysis)
    # When the danger check itself failed, "none" would be a guess, so it is not allowed to say that.
    urgency = raise_to(rights.urgency, analysis.urgency.level if analysis else "elevated")
    return TriageResponse(
        **{**rights.model_dump(), "urgency": urgency},
        language=english.source,
        helplines=HELPLINES,
        analysis=analysis,
        translation_degraded=english.degraded,
    )
