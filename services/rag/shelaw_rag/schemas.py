from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

NO_INFO = "I don't have verified information"
DISCLAIMER = "This is legal information, not legal advice."

Tag = Literal[
    "domestic_violence",
    "POSH",
    "cyberstalking",
    "dowry",
    "sexual_harassment",
    "stalking",
    "voyeurism",
    "image_abuse",
]
Urgency = Literal["none", "elevated", "emergency"]
Scenario = Literal["dv_hindi", "posh_marathi", "emergency"]


class RagQuery(BaseModel):
    model_config = ConfigDict(extra="ignore")

    query_en: str = Field(min_length=1, max_length=4000, description="The question or story, in English.")
    incident_types: list[str] = Field(
        default_factory=list,
        max_length=20,
        description="Optional hints from /analyze. Unknown values are ignored.",
    )
    demo_scenario: Scenario | None = Field(
        default=None, description="Return the checked cached answer instead."
    )


class PlanItem(BaseModel):
    text: str
    citation_ids: list[str] = Field(min_length=1)


class Plan(BaseModel):
    summary: str
    rights: list[PlanItem] = Field(default_factory=list)
    options: list[PlanItem] = Field(default_factory=list)
    next_steps: list[PlanItem] = Field(default_factory=list)

    def items(self) -> list[PlanItem]:
        return [*self.rights, *self.options, *self.next_steps]


class Citation(BaseModel):
    id: str = Field(description="Act and section, for example PWDVA-19.")
    act: str
    section: str
    heading: str
    quote: str = Field(description="Exact words from the section.")
    more_quotes: list[str] = Field(
        default_factory=list, description="Further exact words, when two points rest on one section."
    )
    source_url: str
    note: str | None = None


class LocalizedPlan(BaseModel):
    message: str
    disclaimer: str
    plan: Plan


class RagResponse(BaseModel):
    status: Literal["answered", "no_verified_information"]
    message: str
    plan: Plan | None = None
    citations: list[Citation] = Field(default_factory=list)
    tags: list[Tag] = Field(default_factory=list)
    urgency: Urgency = "none"
    disclaimer: str = DISCLAIMER
    source: Literal["live", "retrieval_only", "cached"]
    localized: dict[str, LocalizedPlan] | None = Field(
        default=None, description="Cached demo answers only: the same plan in the scenario's language."
    )


class ErrorBody(BaseModel):
    code: str
    message: str


class ErrorResponse(BaseModel):
    error: ErrorBody
