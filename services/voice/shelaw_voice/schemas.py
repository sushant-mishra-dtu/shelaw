from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from .languages import LANGUAGES

IncidentType = Literal[
    "domestic_violence",
    "POSH",
    "cyberstalking",
    "dowry",
    "sexual_harassment",
    "stalking",
    "voyeurism",
    "image_abuse",
]
UrgencyLevel = Literal["none", "elevated", "emergency"]


def _known(code: str) -> str:
    if code not in LANGUAGES:
        raise ValueError("unsupported language")
    return code


class AsrResponse(BaseModel):
    transcript: str
    language: str | None = Field(description="Detected or hinted language code.")
    confidence: float = Field(ge=0, le=1)
    duration_s: float
    engine: Literal["whisper", "bhashini", "none"]
    fallback: Literal["web_speech", "typed"] | None = Field(
        description="What the app should offer when there is no transcript."
    )


class TranslateRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    text: str = Field(min_length=1, max_length=5000)
    source: str = "auto"
    target: str = "en"
    transliterate: bool = Field(default=False, description="Treat Latin text as Roman-script Hindi.")

    @field_validator("source")
    @classmethod
    def _source(cls, v: str) -> str:
        return v if v == "auto" else _known(v)

    @field_validator("target")
    @classmethod
    def _target(cls, v: str) -> str:
        return _known(v)


class TranslateResponse(BaseModel):
    text: str
    source: str
    target: str
    engine: Literal["same", "indictrans2", "bhashini", "lexicon", "none"]
    degraded: bool = Field(description="True when the text is a key-point summary or was not translated.")
    transliterated: str | None = Field(
        default=None, description="Devanagari form of Roman-script Hindi input."
    )


class AnalyzeRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    text_en: str = Field(min_length=1, max_length=5000)
    text_original: str | None = Field(default=None, max_length=5000)
    language: str | None = None


class Person(BaseModel):
    relationship: str
    label: str | None = Field(default=None, description="Placeholder such as [PERSON_1]. Never a name.")


class FoundDate(BaseModel):
    text: str
    iso: str | None


class Urgency(BaseModel):
    level: UrgencyLevel
    triggers: list[str]


class AnalyzeResponse(BaseModel):
    incident_types: list[IncidentType]
    people: list[Person]
    dates: list[FoundDate]
    urgency: Urgency


class TtsRequest(BaseModel):
    model_config = ConfigDict(extra="ignore")
    text: str = Field(min_length=1, max_length=2000)
    language: str = "hi"

    @field_validator("language")
    @classmethod
    def _language(cls, v: str) -> str:
        return _known(v)


class TtsResponse(BaseModel):
    audio_base64: str | None
    mime: str
    engine: Literal["bhashini", "none"]
    fallback: Literal["web_speech"] | None


class ErrorBody(BaseModel):
    code: str
    message: str


class ErrorResponse(BaseModel):
    error: ErrorBody
