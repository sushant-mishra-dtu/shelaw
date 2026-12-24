"""
SheLaw | Member 4 - Lawyer Matching API (Features 20-27)
FastAPI + SQLite. Run with:  uvicorn app.main:app --reload --port 8000
"""

from __future__ import annotations

import json
import os
import secrets
from contextlib import asynccontextmanager
from datetime import date, datetime, timezone
from typing import Any
from urllib.parse import quote

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware

from . import matching, taxonomy as tx
from .db import ensure_seeded, get_conn, get_db_path
from .intake import PREFERRED_MODE_LABEL, build_summary
from .schemas import (
    BookingCreate,
    ClassifyRequest,
    IntakeRequest,
    LawyerUpdateRequest,
    LeadUpdateRequest,
    MatchRequest,
    PaymentRequest,
    RatingRequest,
    VerifyRequest,
)
from .seed import _fee_tier, seed_database

API_VERSION = "1.0.0"
JSON_FIELDS = ("courts", "languages", "specialties", "services", "consultation_modes", "working_days", "slots")
LEAD_STATUSES = ["new", "contacted", "accepted", "declined", "consulted", "closed"]
BOOKING_STATUSES = ["pending_payment", "confirmed", "completed", "cancelled"]


# ---------------------------------------------------------------------------
# App setup
# ---------------------------------------------------------------------------

@asynccontextmanager
async def lifespan(_: FastAPI):
    ensure_seeded()
    yield


app = FastAPI(
    title="SheLaw - Lawyer Matching API (Member 4)",
    version=API_VERSION,
    description=(
        "Features 20-27: purpose classification, specialty taxonomy, filters, "
        "top-3 explainable matching, intake sharing, ratings loop, lawyer portal, "
        "booking + mock UPI escrow, NGO dashboard. " + tx.DISCLAIMER
    ),
    lifespan=lifespan,
)

_origins = [o.strip() for o in os.environ.get("SHELAW_CORS_ORIGINS", "").split(",") if o.strip()]
app.add_middleware(
    CORSMiddleware,
    allow_origins=_origins or ["http://localhost:3000", "http://127.0.0.1:3000"],
    allow_origin_regex=r"http://(localhost|127\.0\.0\.1)(:\d+)?",
    allow_credentials=False,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------------------------------------------------------------------
# Helpers
# ---------------------------------------------------------------------------

def _now() -> datetime:
    return datetime.now(timezone.utc)


def _iso(dt: datetime | None = None) -> str:
    return (dt or _now()).isoformat(timespec="seconds")


def _fail(status_code: int, message: str) -> None:
    raise HTTPException(status_code=status_code, detail=message)


def _new_id(prefix: str) -> str:
    return f"{prefix}-{_now().strftime('%y%m%d')}-{secrets.token_hex(2).upper()}"


def _lawyer_public(row: Any) -> dict[str, Any]:
    d = dict(row)
    for field in JSON_FIELDS:
        raw = d.get(field)
        if isinstance(raw, str):
            d[field] = json.loads(raw or "[]")
    d["verified"] = bool(d.get("verified"))
    d["accepts_pro_bono"] = bool(d.get("accepts_pro_bono"))
    d["language_names"] = [tx.LANGUAGES.get(c, c) for c in d.get("languages", [])]
    d["specialty_labels"] = [tx.specialty_label(s) for s in d.get("specialties", [])]
    d["fee_tier_label"] = tx.FEE_TIERS.get(d.get("fee_tier", ""), {}).get("label", d.get("fee_tier"))
    digits = str(d.get("whatsapp", "")).lstrip("+")
    d["whatsapp_url"] = f"https://wa.me/{digits}"
    d["call_url"] = f"tel:{d.get('phone', '')}"
    if len(digits) >= 12:
        d["phone_display"] = f"+{digits[:2]} {digits[2:7]} {digits[7:]}"
    else:
        d["phone_display"] = d.get("phone", "")
    return d


def _rating_public(row: Any) -> dict[str, Any]:
    d = dict(row)
    raw = d.get("tags")
    d["tags"] = json.loads(raw) if isinstance(raw, str) and raw else (raw or [])
    return d


def _lead_public(row: Any) -> dict[str, Any]:
    d = dict(row)
    raw = d.get("issue_tags")
    d["issue_tags"] = json.loads(raw) if isinstance(raw, str) and raw else (raw or [])
    d["issue_labels"] = [tx.ISSUES[t]["short"] for t in d["issue_tags"] if t in tx.ISSUES]
    d["purpose_label"] = tx.purpose_label(d.get("purpose", ""))
    d["language_name"] = tx.LANGUAGES.get(d["language"]) if d.get("language") else None
    d["preferred_mode_label"] = PREFERRED_MODE_LABEL.get(d.get("preferred_mode", ""), d.get("preferred_mode"))
    return d


def _booking_public(row: Any) -> dict[str, Any]:
    d = dict(row)
    d["commission_percent"] = round(float(d.get("commission_rate") or 0) * 100, 2)
    d["mode_label"] = tx.CONSULTATION_MODES.get(d.get("mode", ""), d.get("mode"))
    d["purpose_label"] = tx.purpose_label(d.get("purpose", ""))
    return d


def _lawyer_mini(lawyer: dict[str, Any]) -> dict[str, Any]:
    return {
        "id": lawyer["id"], "name": lawyer["name"], "firm": lawyer["firm"],
        "city": lawyer["city"], "state": lawyer["state"], "photo": None,
        "languages": lawyer["languages"], "language_names": lawyer["language_names"],
        "specialties": lawyer["specialties"], "specialty_labels": lawyer["specialty_labels"],
        "consultation_fee": lawyer["consultation_fee"], "fee_tier": lawyer["fee_tier"],
        "fee_tier_label": lawyer["fee_tier_label"], "accepts_pro_bono": lawyer["accepts_pro_bono"],
        "rating_avg": lawyer["rating_avg"], "rating_count": lawyer["rating_count"],
        "verified": lawyer["verified"], "whatsapp": lawyer["whatsapp"], "phone": lawyer["phone"],
        "whatsapp_url": lawyer["whatsapp_url"], "call_url": lawyer["call_url"],
        "phone_display": lawyer["phone_display"],
    }


def _load_lawyers(conn) -> list[dict[str, Any]]:
    rows = conn.execute("SELECT * FROM lawyers ORDER BY id").fetchall()
    return [_lawyer_public(r) for r in rows]


def _require_lawyer(conn, lawyer_id: str) -> dict[str, Any]:
    row = conn.execute("SELECT * FROM lawyers WHERE id = ?", (lawyer_id,)).fetchone()
    if not row:
        _fail(404, f"Lawyer '{lawyer_id}' was not found.")
    return _lawyer_public(row)


def _fetch_lead(conn, lead_id: str) -> dict[str, Any]:
    row = conn.execute(
        "SELECT l.*, lw.name AS lawyer_name, lw.firm AS lawyer_firm, lw.city AS lawyer_city "
        "FROM leads l JOIN lawyers lw ON lw.id = l.lawyer_id WHERE l.id = ?",
        (lead_id,),
    ).fetchone()
    if not row:
        _fail(404, f"Lead '{lead_id}' was not found.")
    return _lead_public(row)


def _recompute_rating(conn, lawyer_id: str) -> tuple[float, int]:
    row = conn.execute(
        "SELECT ROUND(AVG(rating), 2) AS avg_rating, COUNT(*) AS cnt FROM ratings WHERE lawyer_id = ?",
        (lawyer_id,),
    ).fetchone()
    avg = float(row["avg_rating"] or 0.0)
    cnt = int(row["cnt"] or 0)
    conn.execute(
        "UPDATE lawyers SET rating_avg = ?, rating_count = ? WHERE id = ?",
        (avg, cnt, lawyer_id),
    )
    return avg, cnt


def _rating_summary(conn, lawyer_id: str) -> dict[str, Any]:
    rows = conn.execute(
        "SELECT rating, COUNT(*) AS c FROM ratings WHERE lawyer_id = ? GROUP BY rating", (lawyer_id,)
    ).fetchall()
    distribution = {str(star): 0 for star in range(5, 0, -1)}
    total = 0
    weighted = 0.0
    for row in rows:
        key = str(row["rating"])
        distribution[key] = int(row["c"])
        total += int(row["c"])
        weighted += float(row["rating"]) * int(row["c"])
    avg = round(weighted / total, 2) if total else 0.0
    return {"avg": avg, "count": total, "distribution": distribution}


# ---------------------------------------------------------------------------
# Root + health + taxonomy
# ---------------------------------------------------------------------------

@app.get("/", tags=["meta"])
def root() -> dict[str, Any]:
    return {
        "service": "SheLaw - Lawyer Matching API (Member 4, Features 20-27)",
        "version": API_VERSION,
        "docs": "/docs",
        "endpoints": [
            "GET /health", "GET /taxonomy", "POST /lawyers/classify", "POST /lawyers/match",
            "GET /lawyers", "GET /lawyers/{id}", "PATCH /lawyers/{id}", "POST /lawyers/{id}/intake",
            "GET /intakes/{id}", "PATCH /leads/{id}", "POST /bookings", "GET /bookings/{id}",
            "POST /bookings/{id}/pay", "POST /bookings/{id}/complete", "POST /bookings/{id}/cancel",
            "POST /ratings", "GET /ratings/recent", "GET /portal/{lawyer_id}/overview",
            "GET /admin/overview", "POST /admin/lawyers/{id}/verify", "POST /admin/demo-reset",
        ],
        "disclaimer": tx.DISCLAIMER,
    }


@app.get("/health", tags=["meta"])
def health() -> dict[str, Any]:
    with get_conn() as conn:
        lawyers = conn.execute("SELECT COUNT(*) AS c FROM lawyers").fetchone()["c"]
        ratings = conn.execute("SELECT COUNT(*) AS c FROM ratings").fetchone()["c"]
    return {
        "status": "ok", "service": "shelaw-lawyer-matching", "version": API_VERSION,
        "database": "sqlite", "db_path": str(get_db_path()),
        "lawyers": lawyers, "ratings": ratings, "disclaimer": tx.DISCLAIMER,
    }


@app.get("/taxonomy", tags=["taxonomy"])
def get_taxonomy() -> dict[str, Any]:
    payload = tx.serialize_taxonomy()
    with get_conn() as conn:
        lawyers = _load_lawyers(conn)
    spec_counts = {sid: 0 for sid in tx.SPECIALTIES}
    city_counts = {city: 0 for city in tx.CITIES}
    lang_counts = {code: 0 for code in tx.LANGUAGES}
    for lw in lawyers:
        for spec in lw["specialties"]:
            spec_counts[spec] = spec_counts.get(spec, 0) + 1
        city_counts[lw["city"]] = city_counts.get(lw["city"], 0) + 1
        for code in lw["languages"]:
            lang_counts[code] = lang_counts.get(code, 0) + 1
    for spec in payload["specialties"]:
        spec["lawyer_count"] = spec_counts.get(spec["id"], 0)
    for city in payload["cities"]:
        city["lawyer_count"] = city_counts.get(city["name"], 0)
    for lang in payload["languages"]:
        lang["lawyer_count"] = lang_counts.get(lang["code"], 0)
    payload["stats"] = {
        "lawyers": len(lawyers),
        "verified": sum(1 for lw in lawyers if lw["verified"]),
        "pro_bono": sum(1 for lw in lawyers if lw["accepts_pro_bono"]),
        "free_legal_aid": sum(1 for lw in lawyers if lw["fee_tier"] == "legal_aid"),
        "cities": len({lw["city"] for lw in lawyers}),
        "languages": len({c for lw in lawyers for c in lw["languages"]}),
        "avg_rating": round(sum(lw["rating_avg"] for lw in lawyers) / max(1, len(lawyers)), 2),
    }
    return payload


# ---------------------------------------------------------------------------
# Feature 20 + 21: classify (preview) and match (Feature 22 + 23)
# ---------------------------------------------------------------------------

@app.post("/lawyers/classify", tags=["matching"])
def classify_need(body: ClassifyRequest) -> dict[str, Any]:
    try:
        ctx = matching.build_context(
            query=body.query, issue_tags=body.issue_tags, purpose=body.purpose
        )
    except ValueError as exc:
        _fail(422, str(exc))
    notes = list(ctx.warnings)
    if ctx.legal_aid["legal_aid"] and ctx.fee_implied_by_legal_aid:
        notes.append("You may qualify for free legal aid - we will prioritise free and pro-bono lawyers.")
    if ctx.specialty_basis == "purpose_default":
        notes.append("No specific issue was detected from the description yet; specialty fit will use the selected purpose.")
    return {
        "classification": ctx.purpose,
        "legal_aid": ctx.legal_aid,
        "issue_detection": {
            "tags": ctx.issue_tags,
            "provided": ctx.issue_detection["provided"],
            "detected": ctx.issue_detection["detected"],
            "unknown_tags": ctx.issue_detection["unknown_tags"],
        },
        "specialty_map": {
            "basis": ctx.specialty_basis,
            "weights": ctx.specialty_weights,
            "normalized": ctx.specialty_normalized,
            "per_issue": ctx.specialty_per_issue,
        },
        "suggested_filters": {
            "max_fee": ctx.max_fee,
            "max_fee_implied_by_legal_aid": ctx.fee_implied_by_legal_aid,
        },
        "notes": notes,
        "disclaimer": tx.DISCLAIMER,
    }


@app.post("/lawyers/match", tags=["matching"])
def match_lawyers(body: MatchRequest) -> dict[str, Any]:
    """Classify the need, apply filters and return the top matches with scores."""
    try:
        ctx = matching.build_context(
            query=body.query,
            issue_tags=body.issue_tags,
            purpose=body.purpose,
            language=body.language,
            city=body.city,
            max_fee=body.max_fee,
            pro_bono_only=body.pro_bono_only,
        )
    except ValueError as exc:
        _fail(422, str(exc))

    with get_conn() as conn:
        lawyers = _load_lawyers(conn)
    return matching.build_match_response(lawyers, ctx, limit=body.limit, auto_relax=body.auto_relax)


# ---------------------------------------------------------------------------
# Lawyer directory + profile (Feature 26 read side)
# ---------------------------------------------------------------------------

@app.get("/lawyers", tags=["lawyers"])
def list_lawyers(
    city: str | None = None,
    language: str | None = None,
    specialty: str | None = None,
    pro_bono: bool | None = None,
    q: str | None = None,
    include_unverified: bool = False,
    limit: int = Query(60, ge=1, le=100),
    offset: int = Query(0, ge=0),
) -> dict[str, Any]:
    city_name = None
    if city:
        city_name = tx.normalize_city(city)
        if not city_name:
            _fail(422, f"Unsupported city '{city}'.")
    lang_code = None
    if language:
        lang_code = tx.normalize_language(language)
        if not lang_code:
            _fail(422, f"Unsupported language '{language}'.")
    if specialty and specialty not in tx.SPECIALTIES:
        _fail(422, f"Unknown specialty '{specialty}'.")

    with get_conn() as conn:
        lawyers = _load_lawyers(conn)

    needle = (q or "").strip().lower()
    items = []
    for lw in lawyers:
        if not lw["verified"] and not include_unverified:
            continue
        if city_name and lw["city"] != city_name:
            continue
        if lang_code and lang_code not in lw["languages"]:
            continue
        if specialty and specialty not in lw["specialties"]:
            continue
        if pro_bono is not None and lw["accepts_pro_bono"] != pro_bono:
            continue
        if needle:
            haystack = " ".join([
                lw["name"], lw["firm"], lw["city"], lw["state"], lw["bio"],
                " ".join(lw["specialty_labels"]), " ".join(lw["language_names"]),
            ]).lower()
            if needle not in haystack:
                continue
        items.append(lw)
    items.sort(key=lambda lw: (-lw["rating_avg"], -lw["rating_count"], lw["name"]))
    total = len(items)
    return {"total": total, "count": len(items[offset: offset + limit]), "items": items[offset: offset + limit]}


def _profile_payload(conn, lawyer: dict[str, Any], reviews_limit: int = 20) -> dict[str, Any]:
    rows = conn.execute(
        "SELECT * FROM ratings WHERE lawyer_id = ? ORDER BY created_at DESC, id DESC LIMIT ?",
        (lawyer["id"], reviews_limit),
    ).fetchall()
    reviews = [_rating_public(r) for r in rows]
    return {
        "lawyer": lawyer,
        "rating_summary": _rating_summary(conn, lawyer["id"]),
        "reviews": reviews,
        "rating_loop_note": (
            "Every new rating updates this advocate's average immediately; the client rating "
            "is 15% of the matching score, so fresh reviews can change tomorrow's top 3."
        ),
        "disclaimer": tx.DISCLAIMER,
    }


@app.get("/lawyers/{lawyer_id}", tags=["lawyers"])
def get_lawyer(lawyer_id: str) -> dict[str, Any]:
    with get_conn() as conn:
        lawyer = _require_lawyer(conn, lawyer_id)
        return _profile_payload(conn, lawyer)


@app.patch("/lawyers/{lawyer_id}", tags=["portal"])
def update_lawyer(lawyer_id: str, body: LawyerUpdateRequest) -> dict[str, Any]:
    """Update portal-editable profile fields (mock auth: lawyer id acts as the session)."""
    updates = body.model_dump(exclude_unset=True, exclude_none=True)
    with get_conn() as conn:
        lawyer = _require_lawyer(conn, lawyer_id)
        if not updates:
            return {"lawyer": lawyer, "message": "No changes were provided."}

        assignments: list[str] = []
        values: list[Any] = []
        for field, value in updates.items():
            if field == "city":
                city_name = tx.normalize_city(value)
                if not city_name:
                    _fail(422, f"Unsupported city '{value}'.")
                assignments.extend(["city = ?", "state = ?"])
                values.extend([city_name, tx.CITIES[city_name]])
            elif field in ("languages", "specialties", "services", "consultation_modes", "working_days", "slots"):
                assignments.append(f"{field} = ?")
                values.append(json.dumps(value, ensure_ascii=False))
            elif field == "consultation_fee":
                fee = int(value)
                assignments.extend(["consultation_fee = ?", "fee_tier = ?"])
                values.extend([fee, _fee_tier(fee)])
                if fee == 0 and "accepts_pro_bono" not in updates:
                    assignments.append("accepts_pro_bono = ?")
                    values.append(1)
            elif field == "accepts_pro_bono":
                assignments.append("accepts_pro_bono = ?")
                values.append(1 if value else 0)
            else:
                assignments.append(f"{field} = ?")
                values.append(value)

        values.append(lawyer_id)
        conn.execute(f"UPDATE lawyers SET {', '.join(assignments)} WHERE id = ?", values)
        updated = _require_lawyer(conn, lawyer_id)
    return {
        "lawyer": updated,
        "message": "Profile updated. New details are live in matching and on your public profile.",
    }


@app.get("/lawyers/{lawyer_id}/ratings", tags=["ratings"])
def get_lawyer_ratings(lawyer_id: str, limit: int = Query(20, ge=1, le=100)) -> dict[str, Any]:
    with get_conn() as conn:
        lawyer = _require_lawyer(conn, lawyer_id)
        rows = conn.execute(
            "SELECT * FROM ratings WHERE lawyer_id = ? ORDER BY created_at DESC, id DESC LIMIT ?",
            (lawyer_id, limit),
        ).fetchall()
        return {
            "lawyer_id": lawyer_id,
            "lawyer_name": lawyer["name"],
            "rating_summary": _rating_summary(conn, lawyer_id),
            "ratings": [_rating_public(r) for r in rows],
        }


# ---------------------------------------------------------------------------
# Feature 24: structured intake summary + direct contact links
# ---------------------------------------------------------------------------

@app.post("/lawyers/{lawyer_id}/intake", tags=["intake"])
def create_intake(lawyer_id: str, body: IntakeRequest) -> dict[str, Any]:
    if not body.consent:
        _fail(400, "Consent is required before sharing an intake summary with an advocate.")

    query = body.query.strip()
    message = body.message.strip()

    lang_code = None
    if body.language and body.language.strip():
        lang_code = tx.normalize_language(body.language)
        if not lang_code:
            _fail(422, f"Unsupported language '{body.language}'.")
    city_name = None
    if body.city and body.city.strip():
        city_name = tx.normalize_city(body.city)
        if not city_name:
            _fail(422, f"Unsupported city '{body.city}'.")

    try:
        ctx = matching.build_context(
            query=query, issue_tags=body.issue_tags, purpose=body.purpose
        )
    except ValueError as exc:
        _fail(422, str(exc))

    auto_urgency, cues = tx.urgency_from_text(f"{query} {message}")
    urgency = body.urgency or auto_urgency

    with get_conn() as conn:
        lawyer = _require_lawyer(conn, lawyer_id)
        now = _now()
        lead_id = _new_id("LEAD")
        data = {
            "client_name": body.client_name.strip(),
            "contact": body.contact.strip(),
            "query": query,
            "preferred_mode": body.preferred_mode,
            "preferred_time": body.preferred_time.strip(),
            "message": message,
        }
        summary = build_summary(
            lawyer=lawyer, lead_id=lead_id, data=data,
            purpose_info=ctx.purpose, issue_tags=ctx.issue_tags,
            language_code=lang_code, city=city_name,
            urgency=urgency, urgency_cues=cues, now=now,
        )
        digits = str(lawyer["whatsapp"]).lstrip("+")
        whatsapp_url = f"https://wa.me/{digits}?text={quote(summary, safe='')}"
        call_url = f"tel:{lawyer['phone']}"
        timestamp = _iso(now)
        conn.execute(
            """
            INSERT INTO leads (
                id, lawyer_id, client_name, contact, query, purpose, issue_tags, language,
                city, urgency, preferred_mode, preferred_time, message, summary_text,
                whatsapp_url, call_url, status, source, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'new', 'lawyer_matching', ?, ?)
            """,
            (
                lead_id, lawyer_id, data["client_name"], data["contact"], query,
                ctx.purpose["purpose"], json.dumps(ctx.issue_tags), lang_code, city_name,
                urgency, body.preferred_mode, data["preferred_time"], message, summary,
                whatsapp_url, call_url, timestamp, timestamp,
            ),
        )
        lead = _fetch_lead(conn, lead_id)

    return {
        "lead": lead,
        "lawyer": _lawyer_mini(lawyer),
        "classification": ctx.purpose,
        "urgency": urgency,
        "urgency_cues": cues,
        "contact_links": {
            "whatsapp": whatsapp_url,
            "call": call_url,
            "summary_preview": summary,
        },
        "message": (
            f"Intake summary {lead_id} is ready. Share it with {lawyer['name']} on WhatsApp, "
            "or call directly - the lead is now in their portal inbox."
        ),
        "disclaimer": tx.DISCLAIMER,
    }


@app.get("/intakes/{lead_id}", tags=["intake"])
def get_intake(lead_id: str) -> dict[str, Any]:
    with get_conn() as conn:
        lead = _fetch_lead(conn, lead_id)
    return {"lead": lead, "disclaimer": tx.DISCLAIMER}


@app.patch("/leads/{lead_id}", tags=["portal"])
def update_lead(lead_id: str, body: LeadUpdateRequest) -> dict[str, Any]:
    with get_conn() as conn:
        _fetch_lead(conn, lead_id)
        conn.execute(
            "UPDATE leads SET status = ?, updated_at = ? WHERE id = ?",
            (body.status, _iso(), lead_id),
        )
        lead = _fetch_lead(conn, lead_id)
    return {"lead": lead, "message": f"Lead marked as {body.status}."}


# ---------------------------------------------------------------------------
# Feature 27: booking + mock UPI escrow
# ---------------------------------------------------------------------------

def _booking_with_extras(conn, booking_row: Any) -> dict[str, Any]:
    booking = _booking_public(booking_row)
    lawyer = _require_lawyer(conn, booking["lawyer_id"])
    payments = conn.execute(
        "SELECT * FROM payments WHERE booking_id = ? ORDER BY created_at DESC, rowid DESC", (booking["id"],)
    ).fetchall()
    lead = None
    if booking.get("lead_id"):
        lead_row = conn.execute(
            "SELECT l.*, lw.name AS lawyer_name, lw.firm AS lawyer_firm, lw.city AS lawyer_city "
            "FROM leads l JOIN lawyers lw ON lw.id = l.lawyer_id WHERE l.id = ?",
            (booking["lead_id"],),
        ).fetchone()
        if lead_row:
            lead = _lead_public(lead_row)
    return {
        "booking": booking,
        "lawyer": _lawyer_mini(lawyer),
        "payments": [dict(p) for p in payments],
        "lead": lead,
    }


@app.post("/bookings", tags=["booking"], status_code=201)
def create_booking(body: BookingCreate) -> dict[str, Any]:
    with get_conn() as conn:
        lawyer = _require_lawyer(conn, body.lawyer_id)
        if body.mode not in lawyer["consultation_modes"]:
            offered = ", ".join(tx.CONSULTATION_MODES[m] for m in lawyer["consultation_modes"])
            _fail(422, f"{lawyer['name']} does not offer {tx.CONSULTATION_MODES[body.mode]} consultations. Available: {offered}.")
        lead_id = (body.lead_id or "").strip() or None
        if lead_id:
            lead = _fetch_lead(conn, lead_id)
            if lead["lawyer_id"] != lawyer["id"]:
                _fail(422, "That intake summary belongs to a different advocate.")

        # Free legal-aid advocates cost nothing. For others, fee = listed consultation fee.
        fee = int(lawyer["consultation_fee"])
        if fee == 0:
            commission_rate = 0.0
        elif fee <= 1000:
            commission_rate = 0.12
        else:
            commission_rate = 0.15
        commission_amount = int(round(fee * commission_rate))
        lawyer_payout = fee - commission_amount

        now_iso = _iso()
        booking_id = _new_id("BK")
        if fee == 0:
            status, payment_status = "confirmed", "not_required"
        else:
            status, payment_status = "pending_payment", "unpaid"

        conn.execute(
            """
            INSERT INTO bookings (
                id, lead_id, lawyer_id, slot_date, slot_time, mode, purpose, fee,
                commission_rate, commission_amount, lawyer_payout, status, payment_status,
                notes, created_at, updated_at
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                booking_id, lead_id, lawyer["id"], body.slot_date, body.slot_time, body.mode,
                body.purpose, fee, commission_rate, commission_amount, lawyer_payout,
                status, payment_status, body.notes.strip(), now_iso, now_iso,
            ),
        )
        if lead_id:
            conn.execute(
                "UPDATE leads SET status = 'accepted', updated_at = ? WHERE id = ? AND status IN ('new', 'contacted')",
                (now_iso, lead_id),
            )
        row = conn.execute("SELECT * FROM bookings WHERE id = ?", (booking_id,)).fetchone()
        payload = _booking_with_extras(conn, row)

    if fee == 0:
        payload["next_step"] = "No payment is needed for this free legal-aid / pro-bono consultation. The booking is confirmed."
        payload["payment_required"] = False
    else:
        payload["next_step"] = "Complete the mock UPI payment to hold the consultation fee in escrow."
        payload["payment_required"] = True
    payload["escrow_policy"] = {
        "commission_note": "Platform commission: 12% for consultations up to Rs. 1,000, 15% above Rs. 1,000, 0% on free legal aid. Mock only.",
        "escrow_note": "The fee is held in escrow and released to the advocate after the consultation is marked complete.",
    }
    payload["disclaimer"] = tx.DISCLAIMER
    return payload


@app.get("/bookings", tags=["booking"])
def list_bookings(
    lawyer_id: str | None = None,
    status: str | None = None,
    limit: int = Query(100, ge=1, le=300),
) -> dict[str, Any]:
    clauses: list[str] = []
    params: list[Any] = []
    if lawyer_id:
        clauses.append("lawyer_id = ?")
        params.append(lawyer_id)
    if status:
        if status not in BOOKING_STATUSES:
            _fail(422, f"Unknown booking status '{status}'.")
        clauses.append("status = ?")
        params.append(status)
    where = (" WHERE " + " AND ".join(clauses)) if clauses else ""
    with get_conn() as conn:
        rows = conn.execute(
            f"SELECT * FROM bookings{where} ORDER BY created_at DESC LIMIT ?", params + [limit]
        ).fetchall()
        items = [_booking_public(r) for r in rows]
    return {"total": len(items), "items": items}


@app.get("/bookings/{booking_id}", tags=["booking"])
def get_booking(booking_id: str) -> dict[str, Any]:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM bookings WHERE id = ?", (booking_id,)).fetchone()
        if not row:
            _fail(404, f"Booking '{booking_id}' was not found.")
        payload = _booking_with_extras(conn, row)
    payload["disclaimer"] = tx.DISCLAIMER
    return payload


@app.post("/bookings/{booking_id}/pay", tags=["booking"])
def pay_booking(booking_id: str, body: PaymentRequest) -> dict[str, Any]:
    """Mock UPI collect. Never touches a real payment network."""
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM bookings WHERE id = ?", (booking_id,)).fetchone()
        if not row:
            _fail(404, f"Booking '{booking_id}' was not found.")
        booking = dict(row)
        if booking["status"] == "cancelled":
            _fail(409, "This booking has been cancelled. Create a new booking to pay.")
        if booking["fee"] == 0:
            _fail(409, "This booking is free (legal aid / pro bono). No payment is needed.")
        if booking["payment_status"] in ("escrow_held", "released"):
            _fail(409, "This booking has already been paid. The fee is held in escrow.")
        if booking["status"] not in ("pending_payment",):
            _fail(409, f"Booking cannot be paid in status '{booking['status']}'.")

        now_iso = _iso()
        payment_id = _new_id("PAY")
        lawyer = _require_lawyer(conn, booking["lawyer_id"])

        if body.simulate_failure:
            conn.execute(
                "INSERT INTO payments (id, booking_id, upi_id, amount, method, status, txn_ref, created_at) "
                "VALUES (?, ?, ?, ?, 'upi_mock', 'failed', '', ?)",
                (payment_id, booking_id, body.upi_id, booking["fee"], now_iso),
            )
            conn.execute(
                "UPDATE bookings SET payment_status = 'failed', updated_at = ? WHERE id = ?",
                (now_iso, booking_id),
            )
            failed_row = conn.execute("SELECT * FROM payments WHERE id = ?", (payment_id,)).fetchone()
            refreshed = conn.execute("SELECT * FROM bookings WHERE id = ?", (booking_id,)).fetchone()
            return {
                "status": "failed",
                "payment": dict(failed_row),
                "booking": _booking_public(refreshed),
                "lawyer": _lawyer_mini(lawyer),
                "message": "Mock UPI payment failed. No money was debited. You can try again.",
            }

        txn_ref = f"SLUPI{_now().strftime('%y%m%d%H%M%S')}{secrets.token_hex(3).upper()}"
        conn.execute(
            "INSERT INTO payments (id, booking_id, upi_id, amount, method, status, txn_ref, created_at) "
            "VALUES (?, ?, ?, ?, 'upi_mock', 'success', ?, ?)",
            (payment_id, booking_id, body.upi_id, booking["fee"], txn_ref, now_iso),
        )
        conn.execute(
            "UPDATE bookings SET status = 'confirmed', payment_status = 'escrow_held', updated_at = ? WHERE id = ?",
            (now_iso, booking_id),
        )
        pay_row = conn.execute("SELECT * FROM payments WHERE id = ?", (payment_id,)).fetchone()
        refreshed = conn.execute("SELECT * FROM bookings WHERE id = ?", (booking_id,)).fetchone()
        booking_public = _booking_public(refreshed)

    return {
        "status": "success",
        "payment": dict(pay_row),
        "booking": booking_public,
        "lawyer": _lawyer_mini(lawyer),
        "receipt": {
            "booking_id": booking_id,
            "txn_ref": txn_ref,
            "upi_id": body.upi_id,
            "amount_paid": booking_public["fee"],
            "held_in_escrow": booking_public["fee"],
            "platform_commission_on_release": booking_public["commission_amount"],
            "advocate_payout_on_release": booking_public["lawyer_payout"],
            "payment_mode": "UPI (mock - no real money moved)",
        },
        "message": f"Rs. {booking_public['fee']:,} received (mock UPI) and held in escrow. Booking confirmed.",
    }


@app.post("/bookings/{booking_id}/complete", tags=["portal"])
def complete_booking(booking_id: str) -> dict[str, Any]:
    """Mock consultation completion: releases the escrowed fee to the advocate."""
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM bookings WHERE id = ?", (booking_id,)).fetchone()
        if not row:
            _fail(404, f"Booking '{booking_id}' was not found.")
        booking = dict(row)
        if booking["status"] == "completed":
            _fail(409, "This consultation is already marked complete.")
        if booking["status"] != "confirmed":
            _fail(409, "Only confirmed bookings can be marked complete. Complete the UPI payment first.")
        now_iso = _iso()
        new_payment_status = "released" if booking["payment_status"] == "escrow_held" else booking["payment_status"]
        conn.execute(
            "UPDATE bookings SET status = 'completed', payment_status = ?, updated_at = ? WHERE id = ?",
            (new_payment_status, now_iso, booking_id),
        )
        if new_payment_status == "released":
            conn.execute(
                "UPDATE payments SET status = 'released' WHERE booking_id = ? AND status = 'success'",
                (booking_id,),
            )
        refreshed = conn.execute("SELECT * FROM bookings WHERE id = ?", (booking_id,)).fetchone()
        payload = _booking_with_extras(conn, refreshed)

    booking_public = payload["booking"]
    if booking_public["payment_status"] == "released":
        payload["escrow_release"] = {
            "gross_fee": booking_public["fee"],
            "platform_commission": booking_public["commission_amount"],
            "commission_percent": booking_public["commission_percent"],
            "advocate_payout": booking_public["lawyer_payout"],
        }
        payload["message"] = (
            f"Consultation completed. Escrow released: Rs. {booking_public['lawyer_payout']:,} to the advocate, "
            f"Rs. {booking_public['commission_amount']:,} platform commission ({booking_public['commission_percent']}%)."
        )
    else:
        payload["escrow_release"] = None
        payload["message"] = "Consultation completed. This was a free legal-aid booking, so there is nothing to release."
    payload["disclaimer"] = tx.DISCLAIMER
    return payload


@app.post("/bookings/{booking_id}/cancel", tags=["booking"])
def cancel_booking(booking_id: str) -> dict[str, Any]:
    with get_conn() as conn:
        row = conn.execute("SELECT * FROM bookings WHERE id = ?", (booking_id,)).fetchone()
        if not row:
            _fail(404, f"Booking '{booking_id}' was not found.")
        booking = dict(row)
        if booking["status"] == "completed":
            _fail(409, "Completed consultations cannot be cancelled.")
        if booking["status"] == "cancelled":
            payload = _booking_with_extras(conn, row)
            payload["message"] = "This booking was already cancelled."
            return payload
        now_iso = _iso()
        refunded = booking["payment_status"] == "escrow_held"
        new_payment_status = "refunded" if refunded else ("not_required" if booking["payment_status"] == "not_required" else "unpaid")
        if refunded:
            conn.execute(
                "UPDATE payments SET status = 'refunded' WHERE booking_id = ? AND status = 'success'",
                (booking_id,),
            )
        conn.execute(
            "UPDATE bookings SET status = 'cancelled', payment_status = ?, updated_at = ? WHERE id = ?",
            (new_payment_status, now_iso, booking_id),
        )
        refreshed = conn.execute("SELECT * FROM bookings WHERE id = ?", (booking_id,)).fetchone()
        payload = _booking_with_extras(conn, refreshed)

    if refunded:
        payload["message"] = f"Booking cancelled. Rs. {booking['fee']:,} will be refunded from escrow to the original UPI ID (mock)."
    else:
        payload["message"] = "Booking cancelled."
    payload["refunded"] = refunded
    return payload


# ---------------------------------------------------------------------------
# Feature 25: ratings & reviews loop
# ---------------------------------------------------------------------------

@app.post("/ratings", tags=["ratings"], status_code=201)
def create_rating(body: RatingRequest) -> dict[str, Any]:
    with get_conn() as conn:
        lawyer = _require_lawyer(conn, body.lawyer_id)
        booking_id = (body.booking_id or "").strip() or None
        if booking_id:
            booking = conn.execute("SELECT * FROM bookings WHERE id = ?", (booking_id,)).fetchone()
            if not booking:
                _fail(404, f"Booking '{booking_id}' was not found.")
            if booking["lawyer_id"] != body.lawyer_id:
                _fail(422, "That booking belongs to a different advocate.")
            if booking["status"] != "completed":
                _fail(409, "You can rate a consultation only after it is marked completed.")
            duplicate = conn.execute(
                "SELECT id FROM ratings WHERE booking_id = ?", (booking_id,)
            ).fetchone()
            if duplicate:
                _fail(409, "This consultation has already been rated. Thank you!")

        before_avg = float(lawyer["rating_avg"])
        before_count = int(lawyer["rating_count"])
        review_text = " ".join(body.review.split())
        if not review_text:
            review_text = "No written comment."
        reviewer = body.reviewer_name.strip() or "Anonymous"
        timestamp = _iso()
        cursor = conn.execute(
            "INSERT INTO ratings (lawyer_id, booking_id, reviewer_name, rating, review, tags, created_at) "
            "VALUES (?, ?, ?, ?, ?, ?, ?)",
            (body.lawyer_id, booking_id, reviewer, body.rating, review_text,
             json.dumps(body.tags, ensure_ascii=False), timestamp),
        )
        rating_id = cursor.lastrowid
        after_avg, after_count = _recompute_rating(conn, body.lawyer_id)
        row = conn.execute("SELECT * FROM ratings WHERE id = ?", (rating_id,)).fetchone()
        rating = _rating_public(row)

    delta = round(after_avg - before_avg, 2)
    return {
        "rating": rating,
        "lawyer": {
            "id": lawyer["id"], "name": lawyer["name"], "city": lawyer["city"],
            "rating_avg": after_avg, "rating_count": after_count,
        },
        "aggregate_change": {
            "before_avg": before_avg, "before_count": before_count,
            "after_avg": after_avg, "after_count": after_count,
            "delta": delta,
        },
        "matching_impact": (
            f"{lawyer['name']}'s rating is now {after_avg:.2f} from {after_count} reviews. "
            "The rating component (15% of the match score) is recalculated on the next match."
        ),
        "message": f"Thank you for rating {lawyer['name']} ({body.rating}/5).",
        "disclaimer": tx.DISCLAIMER,
    }


@app.get("/ratings/recent", tags=["ratings"])
def recent_ratings(limit: int = Query(12, ge=1, le=100)) -> dict[str, Any]:
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT r.*, lw.name AS lawyer_name, lw.city AS lawyer_city, lw.specialties AS lawyer_specialties "
            "FROM ratings r JOIN lawyers lw ON lw.id = r.lawyer_id "
            "ORDER BY r.created_at DESC, r.id DESC LIMIT ?",
            (limit,),
        ).fetchall()
    items = []
    for row in rows:
        item = _rating_public(row)
        specs = item.get("lawyer_specialties")
        item["lawyer_specialties"] = json.loads(specs) if isinstance(specs, str) else (specs or [])
        items.append(item)
    return {"total": len(items), "items": items}


# ---------------------------------------------------------------------------
# Feature 26: lawyer portal
# ---------------------------------------------------------------------------

@app.get("/portal/{lawyer_id}/overview", tags=["portal"])
def portal_overview(lawyer_id: str) -> dict[str, Any]:
    with get_conn() as conn:
        lawyer = _require_lawyer(conn, lawyer_id)
        lead_rows = conn.execute(
            "SELECT l.*, lw.name AS lawyer_name, lw.firm AS lawyer_firm, lw.city AS lawyer_city "
            "FROM leads l JOIN lawyers lw ON lw.id = l.lawyer_id "
            "WHERE l.lawyer_id = ? ORDER BY l.created_at DESC",
            (lawyer_id,),
        ).fetchall()
        leads = [_lead_public(r) for r in lead_rows]

        booking_rows = conn.execute(
            "SELECT * FROM bookings WHERE lawyer_id = ? ORDER BY created_at DESC", (lawyer_id,)
        ).fetchall()
        bookings = []
        for br in booking_rows:
            b = _booking_public(br)
            pay = conn.execute(
                "SELECT * FROM payments WHERE booking_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1", (b["id"],)
            ).fetchone()
            b["payment"] = dict(pay) if pay else None
            bookings.append(b)

        review_rows = conn.execute(
            "SELECT * FROM ratings WHERE lawyer_id = ? ORDER BY created_at DESC, id DESC LIMIT 20",
            (lawyer_id,),
        ).fetchall()
        reviews = [_rating_public(r) for r in review_rows]
        rating_summary = _rating_summary(conn, lawyer_id)

    today = date.today().isoformat()

    def _sum(rows: list[dict[str, Any]], key: str, predicate) -> int:
        return sum(int(r[key]) for r in rows if predicate(r))

    stats = {
        "total_leads": len(leads),
        "new_leads": sum(1 for l in leads if l["status"] == "new"),
        "accepted_leads": sum(1 for l in leads if l["status"] in ("accepted", "contacted", "consulted")),
        "high_urgency_leads": sum(1 for l in leads if l["urgency"] == "high" and l["status"] in ("new", "contacted", "accepted")),
        "total_bookings": len(bookings),
        "pending_payment_bookings": sum(1 for b in bookings if b["status"] == "pending_payment"),
        "upcoming_consultations": sum(1 for b in bookings if b["status"] == "confirmed" and b["slot_date"] >= today),
        "completed_consultations": sum(1 for b in bookings if b["status"] == "completed"),
        "cancelled_bookings": sum(1 for b in bookings if b["status"] == "cancelled"),
        "escrow_held_gross": _sum(bookings, "fee", lambda b: b["payment_status"] == "escrow_held"),
        "escrow_held_payout": _sum(bookings, "lawyer_payout", lambda b: b["payment_status"] == "escrow_held"),
        "released_earnings": _sum(bookings, "lawyer_payout", lambda b: b["payment_status"] == "released"),
        "platform_commission_paid": _sum(bookings, "commission_amount", lambda b: b["payment_status"] == "released"),
        "rating_avg": rating_summary["avg"],
        "rating_count": rating_summary["count"],
    }
    return {
        "lawyer": lawyer,
        "stats": stats,
        "leads": leads,
        "bookings": bookings,
        "reviews": reviews,
        "rating_summary": rating_summary,
        "commission_policy": [
            {"label": "Free legal aid / pro bono (Rs. 0)", "rate_percent": 0},
            {"label": "Consultation fee up to Rs. 1,000", "rate_percent": 12},
            {"label": "Consultation fee above Rs. 1,000", "rate_percent": 15},
        ],
        "disclaimer": tx.DISCLAIMER,
    }


@app.get("/portal/{lawyer_id}/leads", tags=["portal"])
def portal_leads(lawyer_id: str, status: str | None = None) -> dict[str, Any]:
    if status and status not in LEAD_STATUSES:
        _fail(422, f"Unknown lead status '{status}'.")
    with get_conn() as conn:
        _require_lawyer(conn, lawyer_id)
        sql = (
            "SELECT l.*, lw.name AS lawyer_name, lw.firm AS lawyer_firm, lw.city AS lawyer_city "
            "FROM leads l JOIN lawyers lw ON lw.id = l.lawyer_id WHERE l.lawyer_id = ?"
        )
        params: list[Any] = [lawyer_id]
        if status:
            sql += " AND l.status = ?"
            params.append(status)
        sql += " ORDER BY l.created_at DESC"
        rows = conn.execute(sql, params).fetchall()
    items = [_lead_public(r) for r in rows]
    return {"total": len(items), "items": items}


@app.get("/portal/{lawyer_id}/bookings", tags=["portal"])
def portal_bookings(lawyer_id: str) -> dict[str, Any]:
    with get_conn() as conn:
        _require_lawyer(conn, lawyer_id)
        rows = conn.execute(
            "SELECT * FROM bookings WHERE lawyer_id = ? ORDER BY created_at DESC", (lawyer_id,)
        ).fetchall()
        items = []
        for br in rows:
            b = _booking_public(br)
            pay = conn.execute(
                "SELECT * FROM payments WHERE booking_id = ? ORDER BY created_at DESC, rowid DESC LIMIT 1", (b["id"],)
            ).fetchone()
            b["payment"] = dict(pay) if pay else None
            items.append(b)
    return {"total": len(items), "items": items}


# ---------------------------------------------------------------------------
# NGO / admin dashboard
# ---------------------------------------------------------------------------

@app.get("/admin/overview", tags=["admin"])
def admin_overview() -> dict[str, Any]:
    with get_conn() as conn:
        lawyers = _load_lawyers(conn)
        lead_rows = conn.execute(
            "SELECT l.*, lw.name AS lawyer_name, lw.firm AS lawyer_firm, lw.city AS lawyer_city "
            "FROM leads l JOIN lawyers lw ON lw.id = l.lawyer_id ORDER BY l.created_at DESC"
        ).fetchall()
        leads = [_lead_public(r) for r in lead_rows]
        booking_rows = conn.execute("SELECT * FROM bookings ORDER BY created_at DESC").fetchall()
        bookings = [_booking_public(r) for r in booking_rows]
        payment_rows = conn.execute("SELECT * FROM payments ORDER BY created_at DESC, rowid DESC").fetchall()
        payments = [dict(r) for r in payment_rows]
        rating_rows = conn.execute(
            "SELECT r.*, lw.name AS lawyer_name, lw.city AS lawyer_city, lw.specialties AS lawyer_specialties "
            "FROM ratings r JOIN lawyers lw ON lw.id = r.lawyer_id ORDER BY r.created_at DESC, r.id DESC"
        ).fetchall()
        ratings = []
        for r in rating_rows:
            item = _rating_public(r)
            specs = item.get("lawyer_specialties")
            item["lawyer_specialties"] = json.loads(specs) if isinstance(specs, str) else (specs or [])
            ratings.append(item)

    leads_by_status = {s: 0 for s in LEAD_STATUSES}
    leads_by_purpose = {p: 0 for p in tx.PURPOSES}
    leads_by_urgency = {"high": 0, "medium": 0, "low": 0}
    for lead in leads:
        leads_by_status[lead["status"]] = leads_by_status.get(lead["status"], 0) + 1
        leads_by_purpose[lead["purpose"]] = leads_by_purpose.get(lead["purpose"], 0) + 1
        leads_by_urgency[lead["urgency"]] = leads_by_urgency.get(lead["urgency"], 0) + 1

    bookings_by_status = {s: 0 for s in BOOKING_STATUSES}
    for b in bookings:
        bookings_by_status[b["status"]] = bookings_by_status.get(b["status"], 0) + 1

    commission_earned = sum(int(b["commission_amount"]) for b in bookings if b["payment_status"] == "released")
    commission_in_escrow = sum(int(b["commission_amount"]) for b in bookings if b["payment_status"] == "escrow_held")
    escrow_held_gross = sum(int(b["fee"]) for b in bookings if b["payment_status"] == "escrow_held")
    released_payout = sum(int(b["lawyer_payout"]) for b in bookings if b["payment_status"] == "released")
    gmv = sum(int(b["fee"]) for b in bookings if b["payment_status"] in ("escrow_held", "released"))
    refunded = sum(int(b["fee"]) for b in bookings if b["payment_status"] == "refunded")

    spec_counts: dict[str, int] = {sid: 0 for sid in tx.SPECIALTIES}
    city_counts: dict[str, int] = {}
    for lw in lawyers:
        for spec in lw["specialties"]:
            spec_counts[spec] = spec_counts.get(spec, 0) + 1
        city_counts[lw["city"]] = city_counts.get(lw["city"], 0) + 1

    leads_per_lawyer: dict[str, int] = {}
    bookings_per_lawyer: dict[str, int] = {}
    for lead in leads:
        leads_per_lawyer[lead["lawyer_id"]] = leads_per_lawyer.get(lead["lawyer_id"], 0) + 1
    for b in bookings:
        bookings_per_lawyer[b["lawyer_id"]] = bookings_per_lawyer.get(b["lawyer_id"], 0) + 1

    directory = []
    for lw in sorted(lawyers, key=lambda x: (-x["rating_avg"], x["name"])):
        directory.append({
            "id": lw["id"], "name": lw["name"], "firm": lw["firm"], "city": lw["city"],
            "state": lw["state"], "specialties": lw["specialties"],
            "specialty_labels": lw["specialty_labels"], "fee_tier": lw["fee_tier"],
            "fee_tier_label": lw["fee_tier_label"], "consultation_fee": lw["consultation_fee"],
            "accepts_pro_bono": lw["accepts_pro_bono"], "rating_avg": lw["rating_avg"],
            "rating_count": lw["rating_count"], "verified": lw["verified"],
            "years_experience": lw["years_experience"], "response_time_hours": lw["response_time_hours"],
            "leads_count": leads_per_lawyer.get(lw["id"], 0),
            "bookings_count": bookings_per_lawyer.get(lw["id"], 0),
        })

    total_rating_count = sum(int(lw["rating_count"]) for lw in lawyers)
    weighted_rating = sum(float(lw["rating_avg"]) * int(lw["rating_count"]) for lw in lawyers)

    lawyers_by_specialty = [
        {"id": sid, "label": tx.SPECIALTIES[sid]["short"], "full_label": tx.SPECIALTIES[sid]["label"], "count": count}
        for sid, count in sorted(spec_counts.items(), key=lambda kv: (-kv[1], kv[0]))
    ]

    return {
        "kpis": {
            "lawyers_total": len(lawyers),
            "lawyers_verified": sum(1 for lw in lawyers if lw["verified"]),
            "lawyers_unverified": sum(1 for lw in lawyers if not lw["verified"]),
            "pro_bono_lawyers": sum(1 for lw in lawyers if lw["accepts_pro_bono"]),
            "free_legal_aid_lawyers": sum(1 for lw in lawyers if lw["fee_tier"] == "legal_aid"),
            "cities_covered": len(city_counts),
            "languages_covered": len({c for lw in lawyers for c in lw["languages"]}),
            "avg_rating": round(weighted_rating / total_rating_count, 2) if total_rating_count else 0.0,
            "ratings_total": total_rating_count,
            "leads_total": len(leads),
            "leads_new": leads_by_status.get("new", 0),
            "leads_high_urgency": leads_by_urgency.get("high", 0),
            "bookings_total": len(bookings),
            "bookings_confirmed": bookings_by_status.get("confirmed", 0),
            "bookings_completed": bookings_by_status.get("completed", 0),
            "gmv_confirmed": gmv,
            "escrow_held_gross": escrow_held_gross,
            "released_to_lawyers": released_payout,
            "platform_commission_earned": commission_earned,
            "platform_commission_in_escrow": commission_in_escrow,
            "refunded_total": refunded,
        },
        "leads_by_status": leads_by_status,
        "leads_by_purpose": leads_by_purpose,
        "leads_by_urgency": leads_by_urgency,
        "bookings_by_status": bookings_by_status,
        "lawyers_by_specialty": lawyers_by_specialty,
        "lawyers_by_city": [
            {"city": city, "count": count}
            for city, count in sorted(city_counts.items(), key=lambda kv: (-kv[1], kv[0]))
        ],
        "top_lawyers": sorted(
            [
                {
                    "id": lw["id"], "name": lw["name"], "city": lw["city"],
                    "specialty_labels": lw["specialty_labels"],
                    "rating_avg": lw["rating_avg"], "rating_count": lw["rating_count"],
                }
                for lw in lawyers
            ],
            key=lambda x: (-x["rating_avg"], -x["rating_count"]),
        )[:5],
        "recent_leads": leads[:8],
        "recent_bookings": bookings[:8],
        "recent_ratings": ratings[:8],
        "recent_payments": payments[:10],
        "lawyers": directory,
        "disclaimer": tx.DISCLAIMER,
    }


@app.post("/admin/lawyers/{lawyer_id}/verify", tags=["admin"])
def verify_lawyer(lawyer_id: str, body: VerifyRequest) -> dict[str, Any]:
    with get_conn() as conn:
        _require_lawyer(conn, lawyer_id)
        conn.execute("UPDATE lawyers SET verified = ? WHERE id = ?", (1 if body.verified else 0, lawyer_id))
        updated = _require_lawyer(conn, lawyer_id)
    if not body.verified:
        message = "Verification removed. This advocate is now hidden from matching results."
    else:
        message = "Bar Council credential verified (mock). This advocate is now live in matching."
    return {"lawyer": updated, "message": message}


@app.post("/admin/demo-reset", tags=["admin"])
def demo_reset() -> dict[str, Any]:
    """Restore the seeded demo state: lawyers, ratings, leads, bookings and payments."""
    stats = seed_database(force=True)
    return {
        "status": "reset",
        "message": "Demo data restored: 37 fictional verified lawyers and their seeded reviews. Leads, bookings, payments and new ratings were cleared.",
        **stats,
    }
