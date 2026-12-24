"""Pydantic request models for the Lawyer Matching API."""

from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from . import taxonomy as tx

PurposeId = Literal["advisory", "mediation", "filing", "defense"]
ModeId = Literal["video", "phone", "in_person"]
LeadStatus = Literal["new", "contacted", "accepted", "declined", "consulted", "closed"]
Urgency = Literal["low", "medium", "high"]
PreferredMode = Literal["phone", "whatsapp", "video", "in_person"]

VALID_DAYS = {"Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"}


class MatchRequest(BaseModel):
    query: str = Field("", max_length=4000, description="Free-text description of the legal problem")
    issue_tags: list[str] = Field(default_factory=list, max_length=12, description="Issue tags from the RAG / intake slice")
    purpose: PurposeId | None = Field(None, description="Optional override; auto-classified when omitted")
    language: str | None = Field(None, max_length=30, description="Preferred language code or name")
    city: str | None = Field(None, max_length=60, description="Preferred city")
    max_fee: int | None = Field(None, ge=0, le=100000, description="Maximum consultation fee in INR (0 = free legal aid)")
    pro_bono_only: bool = Field(False, description="Only show advocates who accept pro-bono matters")
    limit: int = Field(3, ge=1, le=10)
    auto_relax: bool = Field(True, description="Widen filters step by step if fewer than `limit` lawyers match")


class ClassifyRequest(BaseModel):
    query: str = Field("", max_length=4000)
    issue_tags: list[str] = Field(default_factory=list, max_length=12)
    purpose: PurposeId | None = None


class IntakeRequest(BaseModel):
    client_name: str = Field("", max_length=80, description="Name or alias (optional)")
    contact: str = Field("", max_length=60, description="Phone / WhatsApp for the advocate to reply")
    query: str = Field("", max_length=4000, description="Story in the client's own words")
    issue_tags: list[str] = Field(default_factory=list, max_length=12)
    purpose: PurposeId | None = None
    language: str | None = Field(None, max_length=30)
    city: str | None = Field(None, max_length=60)
    urgency: Urgency | None = Field(None, description="Auto-detected from the story when omitted")
    preferred_mode: PreferredMode = "phone"
    preferred_time: str = Field("", max_length=80)
    message: str = Field("", max_length=1000)
    consent: bool = Field(False, description="Client consents to share this summary with the chosen advocate")


class LeadUpdateRequest(BaseModel):
    status: LeadStatus


class BookingCreate(BaseModel):
    lawyer_id: str = Field(..., min_length=2, max_length=80)
    lead_id: str | None = Field(None, max_length=80)
    slot_date: str = Field(..., max_length=10)
    slot_time: str = Field(..., min_length=3, max_length=20)
    mode: ModeId = "video"
    purpose: PurposeId = "advisory"
    notes: str = Field("", max_length=500)

    @field_validator("slot_date")
    @classmethod
    def validate_slot_date(cls, value: str) -> str:
        value = value.strip()
        try:
            datetime.strptime(value, "%Y-%m-%d")
        except ValueError as exc:
            raise ValueError("slot_date must be a valid date in YYYY-MM-DD format") from exc
        return value

    @field_validator("slot_time")
    @classmethod
    def validate_slot_time(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("slot_time is required")
        return value


class PaymentRequest(BaseModel):
    upi_id: str = Field(..., min_length=5, max_length=80, description="Mock UPI ID, e.g. priya@okhdfcbank")
    simulate_failure: bool = Field(False, description="Demo switch: simulate a failed UPI collect request")

    @field_validator("upi_id")
    @classmethod
    def validate_upi(cls, value: str) -> str:
        value = value.strip().lower()
        import re

        if not re.fullmatch(r"[a-z0-9][a-z0-9._-]{1,49}@[a-z][a-z0-9]{1,30}", value):
            raise ValueError("Enter a valid UPI ID like name@bank (e.g. priya@okhdfcbank)")
        return value


class RatingRequest(BaseModel):
    lawyer_id: str = Field(..., min_length=2, max_length=80)
    booking_id: str | None = Field(None, max_length=80)
    rating: int = Field(..., ge=1, le=5)
    review: str = Field("", max_length=1200)
    tags: list[str] = Field(default_factory=list, max_length=5)
    reviewer_name: str = Field("", max_length=60)

    @field_validator("tags")
    @classmethod
    def clean_tags(cls, value: list[str]) -> list[str]:
        cleaned: list[str] = []
        for tag in value:
            tag = (tag or "").strip()[:40]
            if tag and tag not in cleaned:
                cleaned.append(tag)
        return cleaned[:5]


class LawyerUpdateRequest(BaseModel):
    bio: str | None = Field(None, max_length=1500)
    city: str | None = Field(None, max_length=60)
    consultation_fee: int | None = Field(None, ge=0, le=100000)
    accepts_pro_bono: bool | None = None
    services: list[PurposeId] | None = Field(None, min_length=1, max_length=4)
    languages: list[str] | None = Field(None, min_length=1, max_length=13)
    specialties: list[str] | None = Field(None, min_length=1, max_length=6)
    consultation_modes: list[ModeId] | None = Field(None, min_length=1, max_length=3)
    working_days: list[str] | None = Field(None, min_length=1, max_length=7)
    slots: list[str] | None = Field(None, min_length=1, max_length=8)
    response_time_hours: int | None = Field(None, ge=1, le=72)

    @field_validator("bio")
    @classmethod
    def clean_bio(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        if not value:
            raise ValueError("Bio cannot be empty")
        return value

    @field_validator("specialties")
    @classmethod
    def check_specialties(cls, value: list[str] | None) -> list[str] | None:
        if value is None:
            return None
        out: list[str] = []
        for spec in value:
            if spec not in tx.SPECIALTIES:
                raise ValueError(f"Unknown specialty '{spec}'")
            if spec not in out:
                out.append(spec)
        return out

    @field_validator("languages")
    @classmethod
    def check_languages(cls, value: list[str] | None) -> list[str] | None:
        if value is None:
            return None
        out: list[str] = []
        for lang in value:
            if lang not in tx.LANGUAGES:
                raise ValueError(f"Unknown language code '{lang}'")
            if lang not in out:
                out.append(lang)
        return out

    @field_validator("services")
    @classmethod
    def check_services(cls, value: list[str] | None) -> list[str] | None:
        if value is None:
            return None
        out: list[str] = []
        for svc in value:
            if svc not in tx.PURPOSES:
                raise ValueError(f"Unknown service '{svc}'")
            if svc not in out:
                out.append(svc)
        return out

    @field_validator("working_days")
    @classmethod
    def check_days(cls, value: list[str] | None) -> list[str] | None:
        if value is None:
            return None
        out: list[str] = []
        for day in value:
            if day not in VALID_DAYS:
                raise ValueError(f"Unknown working day '{day}'")
            if day not in out:
                out.append(day)
        return out

    @field_validator("slots")
    @classmethod
    def check_slots(cls, value: list[str] | None) -> list[str] | None:
        if value is None:
            return None
        out: list[str] = []
        for slot in value:
            slot = slot.strip()[:20]
            if slot and slot not in out:
                out.append(slot)
        if not out:
            raise ValueError("At least one valid time slot is required")
        return out


class VerifyRequest(BaseModel):
    verified: bool
