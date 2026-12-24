"""
SheLaw | Member 4 - Lawyer Matching
Explainable matching algorithm (Features 22 & 23).

Scoring model (weights sum to 100 when every criterion is active):

    Specialty fit   35   weighted issue -> specialty overlap with the lawyer
    Purpose fit     15   lawyer handles the classified purpose
    Language        15   speaks the preferred language
    Location        10   same city (full) / same state (partial)
    Fee / budget    10   within budget (full) / up to 25% over (partial)
    Client rating   15   mapped from 2.5..5.0 stars

Optional criteria (language, location, fee) are dropped from the denominator
when the user did not provide them, so the score is always out of 100.

Hard filters: verified Bar Council badge, the lawyer must list the classified
purpose as a service, plus the user's active preferences (language, location,
fee, pro-bono). If fewer than `limit` *relevant* lawyers (specialty fit >= 35%)
pass strict filters and auto_relax is on, the algorithm widens filters one step
at a time - location, budget, language, pro-bono, and finally purpose - and
reports every relaxation on the response.
"""

from __future__ import annotations

import copy
from dataclasses import dataclass, field
from datetime import datetime, timezone
from typing import Any

from . import taxonomy as tx

BASE_WEIGHTS: dict[str, int] = {
    "specialty": 35,
    "purpose": 15,
    "language": 15,
    "location": 10,
    "fee": 10,
    "rating": 15,
}

CRITERIA: list[tuple[str, str, int]] = [
    ("specialty", "Specialty fit", 35),
    ("purpose", "Purpose fit", 15),
    ("language", "Language match", 15),
    ("location", "Location match", 10),
    ("fee", "Fee / budget fit", 10),
    ("rating", "Client rating", 15),
]

FEE_SLACK = 0.25


@dataclass
class RelaxState:
    loc_mode: str = "city"  # city | state | any
    fee_slack: float = 0.0
    require_language: bool = True
    require_pro_bono: bool = True
    require_purpose: bool = True


@dataclass
class MatchContext:
    query: str
    purpose: dict[str, Any]
    legal_aid: dict[str, Any]
    issue_tags: list[str]
    issue_detection: dict[str, Any]
    specialty_weights: dict[str, float]
    specialty_denom: float
    specialty_normalized: dict[str, float]
    specialty_basis: str  # "issues" | "purpose_default"
    specialty_per_issue: list[dict[str, Any]]
    language: str | None
    city: str | None
    state: str | None
    max_fee: int | None
    fee_implied_by_legal_aid: bool
    pro_bono_only: bool
    warnings: list[str] = field(default_factory=list)


# ---------------------------------------------------------------------------
# Context construction
# ---------------------------------------------------------------------------

def build_context(
    query: str = "",
    issue_tags: list[str] | None = None,
    purpose: str | None = None,
    language: str | None = None,
    city: str | None = None,
    max_fee: int | None = None,
    pro_bono_only: bool = False,
) -> MatchContext:
    """Classify the need and normalise filters. Raises ValueError on bad input."""
    query = (query or "").strip()

    lang_code: str | None = None
    if language is not None and str(language).strip():
        lang_code = tx.normalize_language(str(language))
        if lang_code is None:
            raise ValueError(
                f"Unsupported language '{language}'. Supported: "
                + ", ".join(f"{c} ({n})" for c, n in tx.LANGUAGES.items())
            )

    city_name: str | None = None
    state_name: str | None = None
    if city is not None and str(city).strip():
        city_name = tx.normalize_city(str(city))
        if city_name is None:
            raise ValueError(
                f"Unsupported city '{city}'. Supported: " + ", ".join(tx.CITIES.keys())
            )
        state_name = tx.CITIES[city_name]

    if purpose is not None and purpose not in tx.PURPOSES:
        raise ValueError(f"Unknown purpose '{purpose}'. Choose advisory, mediation, filing or defense.")

    if max_fee is not None:
        if max_fee < 0:
            raise ValueError("max_fee cannot be negative.")
        if max_fee > 100000:
            raise ValueError("max_fee is unrealistically high for a consultation.")

    issue_detection = tx.resolve_issue_tags(query, issue_tags)
    tags: list[str] = issue_detection["tags"]
    purpose_info = tx.classify_purpose(query, tags, explicit_purpose=purpose)
    legal_aid_info = tx.detect_legal_aid(query)

    warnings: list[str] = []
    if issue_detection["unknown_tags"]:
        warnings.append(
            "Ignored unknown issue tag(s): " + ", ".join(issue_detection["unknown_tags"])
        )

    effective_max_fee = max_fee
    implied = False
    if effective_max_fee is None and legal_aid_info["legal_aid"]:
        effective_max_fee = 0
        implied = True

    if tags:
        mapping = tx.map_issues_to_specialties(tags)
        weights = mapping["weights"]
        denom = mapping["denominator"]
        normalized = mapping["normalized"]
        per_issue = mapping["per_issue"]
        basis = "issues"
    else:
        fallback = tx.PURPOSE_SPECIALTY_FALLBACK[purpose_info["purpose"]]
        weights = dict(sorted(fallback.items(), key=lambda kv: -kv[1]))
        denom = max(fallback.values())
        total = sum(fallback.values()) or 1.0
        normalized = {s: round(w / total, 3) for s, w in sorted(fallback.items(), key=lambda kv: -kv[1])}
        per_issue = []
        basis = "purpose_default"

    return MatchContext(
        query=query,
        purpose=purpose_info,
        legal_aid=legal_aid_info,
        issue_tags=tags,
        issue_detection=issue_detection,
        specialty_weights=weights,
        specialty_denom=denom or 1.0,
        specialty_normalized=normalized,
        specialty_basis=basis,
        specialty_per_issue=per_issue,
        language=lang_code,
        city=city_name,
        state=state_name,
        max_fee=effective_max_fee,
        fee_implied_by_legal_aid=implied,
        pro_bono_only=bool(pro_bono_only),
        warnings=warnings,
    )


# ---------------------------------------------------------------------------
# Per-lawyer scoring
# ---------------------------------------------------------------------------

def effective_fee(lawyer: dict[str, Any], ctx: MatchContext) -> int:
    """What this consultation costs the user after pro-bono / legal-aid support."""
    fee = int(lawyer["consultation_fee"])
    aid_seeking = bool(ctx.legal_aid.get("legal_aid")) or ctx.max_fee == 0
    if aid_seeking and lawyer.get("accepts_pro_bono"):
        return 0
    return fee


def passes_filters(lawyer: dict[str, Any], ctx: MatchContext, state: RelaxState) -> bool:
    if not lawyer.get("verified"):
        return False

    # Purpose is a strong preference: only advocates who list it as a service
    # pass strict filters. It is the very last filter to be relaxed.
    if state.require_purpose and ctx.purpose["purpose"] not in lawyer["services"]:
        return False

    if ctx.city:
        if state.loc_mode == "city" and lawyer["city"] != ctx.city:
            return False
        if state.loc_mode == "state" and lawyer["state"] != ctx.state:
            return False

    if ctx.max_fee is not None:
        fee = effective_fee(lawyer, ctx)
        allowed = ctx.max_fee * (1.0 + state.fee_slack)
        if fee > allowed + 1e-9:
            return False

    if ctx.language and state.require_language:
        if ctx.language not in lawyer["languages"]:
            return False

    if ctx.pro_bono_only and state.require_pro_bono:
        if not lawyer.get("accepts_pro_bono"):
            return False

    return True


def _specialty_eval(lawyer: dict[str, Any], ctx: MatchContext) -> dict[str, Any]:
    lawyer_specs = set(lawyer["specialties"])
    matched_ids: set[str] = set()

    if ctx.specialty_per_issue:
        # Normalise each issue separately (0..1) and average, so breadth on one
        # issue cannot cover for a missing specialty on another issue.
        issue_fits: list[float] = []
        for issue in ctx.specialty_per_issue:
            top_weight = max((s["weight"] for s in issue["specialties"]), default=1.0)
            raw_issue = 0.0
            for spec in issue["specialties"]:
                if spec["id"] in lawyer_specs:
                    raw_issue += spec["weight"]
                    matched_ids.add(spec["id"])
            issue_fits.append(min(1.0, raw_issue / top_weight) if top_weight else 0.0)
        fraction = sum(issue_fits) / len(issue_fits)
    else:
        raw = 0.0
        top_weight = max(ctx.specialty_weights.values()) if ctx.specialty_weights else 1.0
        for spec, weight in ctx.specialty_weights.items():
            if spec in lawyer_specs:
                raw += weight
                matched_ids.add(spec)
        fraction = min(1.0, raw / top_weight) if top_weight else 0.0

    fraction = max(0.0, min(1.0, fraction))
    matched: list[tuple[str, float]] = [
        (spec, ctx.specialty_weights.get(spec, 0.0))
        for spec in sorted(matched_ids, key=lambda s: (-ctx.specialty_weights.get(s, 0.0), s))
    ]

    if matched:
        core = [tx.specialty_label(s) for s, w in matched if w >= 0.7]
        supporting = [tx.specialty_label(s) for s, w in matched if w < 0.7]
        parts = []
        if core:
            parts.append("Core: " + ", ".join(core))
        if supporting:
            parts.append("Supporting: " + ", ".join(supporting))
        detail = " | ".join(parts)
    else:
        if ctx.specialty_basis == "purpose_default":
            detail = "No direct practice-area overlap with the likely needs for this purpose"
        else:
            detail = "No overlap with the matched specialties"
    return {"fraction": fraction, "detail": detail, "matched": [s for s, _ in matched]}


def _purpose_eval(lawyer: dict[str, Any], ctx: MatchContext) -> dict[str, Any]:
    purpose = ctx.purpose["purpose"]
    if purpose in lawyer["services"]:
        return {"fraction": 1.0, "detail": f"Handles {tx.PURPOSES[purpose]['short'].lower()} matters"}
    return {"fraction": 0.0, "detail": f"Does not list {tx.PURPOSES[purpose]['short'].lower()} among services"}


def _language_eval(lawyer: dict[str, Any], ctx: MatchContext) -> dict[str, Any]:
    if not ctx.language:
        return {"fraction": 0.0, "detail": "No language preference given"}
    lang_name = tx.LANGUAGES[ctx.language]
    speaks = [tx.LANGUAGES[c] for c in lawyer["languages"] if c in tx.LANGUAGES]
    if ctx.language in lawyer["languages"]:
        return {"fraction": 1.0, "detail": f"Speaks {lang_name} (also {', '.join(s for s in speaks if s != lang_name) or 'only this language'})"}
    return {"fraction": 0.0, "detail": f"Does not list {lang_name} (speaks {', '.join(speaks)})"}


def _location_eval(lawyer: dict[str, Any], ctx: MatchContext) -> dict[str, Any]:
    if not ctx.city:
        return {"fraction": 0.0, "detail": "No location preference given"}
    if lawyer["city"] == ctx.city:
        return {"fraction": 1.0, "detail": f"Based in {ctx.city}"}
    if lawyer["state"] == ctx.state:
        return {"fraction": 0.45, "detail": f"Based in {lawyer['city']}, {lawyer['state']} (same state as {ctx.city})"}
    return {"fraction": 0.0, "detail": f"Based in {lawyer['city']}, {lawyer['state']} (outside {ctx.state})"}


def _fee_eval(lawyer: dict[str, Any], ctx: MatchContext, state: RelaxState) -> dict[str, Any]:
    if ctx.max_fee is None:
        return {"fraction": 0.0, "detail": "No budget preference given"}
    fee = effective_fee(lawyer, ctx)
    if fee == 0 and lawyer["consultation_fee"] > 0:
        return {"fraction": 1.0, "detail": "Free for you: this advocate accepts pro-bono / legal-aid matters"}
    if fee == 0:
        return {"fraction": 1.0, "detail": "No consultation fee (free legal aid)"}
    if fee <= ctx.max_fee:
        return {"fraction": 1.0, "detail": f"Rs. {fee:,} consultation fits your budget of Rs. {ctx.max_fee:,}"}
    allowed = ctx.max_fee * (1.0 + state.fee_slack)
    if ctx.max_fee > 0 and fee <= allowed + 1e-9:
        over = round((fee - ctx.max_fee) / ctx.max_fee * 100)
        return {"fraction": 0.4, "detail": f"Rs. {fee:,} is about {over}% above your budget (accepted because filters were widened)"}
    return {"fraction": 0.0, "detail": f"Rs. {fee:,} is above your budget"}


def _rating_eval(lawyer: dict[str, Any]) -> dict[str, Any]:
    count = int(lawyer.get("rating_count") or 0)
    avg = float(lawyer.get("rating_avg") or 0.0)
    if count == 0:
        return {"fraction": 0.6, "detail": "No client reviews yet (neutral score)", "avg": 0.0, "count": 0}
    fraction = max(0.0, min(1.0, (avg - 2.5) / 2.5))
    return {"fraction": fraction, "detail": f"{avg:.2f} stars from {count} client review{'s' if count != 1 else ''}"}


def score_lawyer(
    lawyer: dict[str, Any],
    ctx: MatchContext,
    state: RelaxState | None = None,
) -> dict[str, Any]:
    """Score one lawyer against the context. Returns score + breakdown + reasons."""
    state = state or RelaxState()
    active = {
        "specialty": True,
        "purpose": True,
        "language": ctx.language is not None,
        "location": ctx.city is not None,
        "fee": ctx.max_fee is not None,
        "rating": True,
    }
    total_active_weight = sum(w for key, _, w in CRITERIA if active[key])

    evals: dict[str, dict[str, Any]] = {
        "specialty": _specialty_eval(lawyer, ctx),
        "purpose": _purpose_eval(lawyer, ctx),
        "language": _language_eval(lawyer, ctx),
        "location": _location_eval(lawyer, ctx),
        "fee": _fee_eval(lawyer, ctx, state),
        "rating": _rating_eval(lawyer),
    }

    breakdown: list[dict[str, Any]] = []
    reasons: list[str] = []
    total = 0.0
    for key, label, weight in CRITERIA:
        if not active[key]:
            breakdown.append({
                "key": key, "label": label, "weight": weight, "active": False,
                "fraction": 0.0, "max_points": 0.0, "points": 0.0,
                "detail": "Not requested, so not counted in the score",
            })
            continue
        ev = evals[key]
        max_points = weight / total_active_weight * 100.0
        points = max_points * ev["fraction"]
        total += points
        breakdown.append({
            "key": key,
            "label": label,
            "weight": weight,
            "active": True,
            "fraction": round(ev["fraction"], 4),
            "max_points": round(max_points, 2),
            "points": round(points, 2),
            "detail": ev["detail"],
        })
        if ev["fraction"] >= 0.999:
            reasons.append(ev["detail"])
        elif ev["fraction"] > 0:
            reasons.append(ev["detail"])
        elif key in ("specialty", "purpose") and ctx.specialty_basis == "purpose_default":
            pass

    total = round(max(0.0, min(100.0, total)), 1)

    matched_specs = evals["specialty"]["matched"]
    badges: list[str] = []
    if float(lawyer.get("rating_avg") or 0) >= 4.8 and int(lawyer.get("rating_count") or 0) >= 5:
        badges.append("Top rated")
    if lawyer.get("fee_tier") == "legal_aid":
        badges.append("Free legal aid")
    elif lawyer.get("accepts_pro_bono"):
        badges.append("Accepts pro bono")
    if len(lawyer.get("languages", [])) >= 4:
        badges.append("Multilingual")
    if int(lawyer.get("response_time_hours") or 99) <= 2:
        badges.append("Quick responder")
    if int(lawyer.get("years_experience") or 0) >= 15:
        badges.append("Senior advocate")

    return {
        "score": total,
        "score_display": f"{round(total)}%",
        "breakdown": breakdown,
        "reasons": reasons,
        "matched_specialties": matched_specs,
        "badges": badges[:4],
    }


# ---------------------------------------------------------------------------
# Ranking, filtering and relaxation
# ---------------------------------------------------------------------------

def _relaxation_steps(ctx: MatchContext) -> list[dict[str, str]]:
    steps: list[dict[str, str]] = []
    if ctx.city:
        if ctx.state and ctx.state != ctx.city:
            state_detail = f"Too few relevant advocates in {ctx.city}; include the rest of {ctx.state}."
        else:
            state_detail = f"Too few relevant advocates in {ctx.city}; include others practising across {ctx.state}."
        steps.append({
            "code": "location_state",
            "label": "Widen location to the same state",
            "detail": state_detail,
        })
        steps.append({
            "code": "location_any",
            "label": "Widen location across India",
            "detail": "Still fewer than three relevant advocates; open up to the whole verified network in India.",
        })
    if ctx.max_fee is not None and ctx.max_fee > 0:
        steps.append({
            "code": "fee_slack",
            "label": "Flex budget by 25%",
            "detail": f"Include consultations up to Rs. {int(ctx.max_fee * (1 + FEE_SLACK)):,}.",
        })
    if ctx.language:
        steps.append({
            "code": "language",
            "label": "Any language",
            "detail": f"Drop the {tx.LANGUAGES[ctx.language]} language filter; an interpreter may be needed.",
        })
    if ctx.pro_bono_only:
        steps.append({
            "code": "pro_bono",
            "label": "Include paid lawyers",
            "detail": "Include lawyers who may not confirm pro-bono slots online.",
        })
    steps.append({
        "code": "purpose",
        "label": "Include related practice areas",
        "detail": f"Show advocates who may assist with a {tx.PURPOSES[ctx.purpose['purpose']]['short'].lower()} need but do not list it as a service.",
    })
    return steps


def _apply_relaxation(state: RelaxState, code: str) -> RelaxState:
    nxt = copy.copy(state)
    if code == "location_state":
        nxt.loc_mode = "state"
    elif code == "location_any":
        nxt.loc_mode = "any"
    elif code == "fee_slack":
        nxt.fee_slack = FEE_SLACK
    elif code == "language":
        nxt.require_language = False
    elif code == "pro_bono":
        nxt.require_pro_bono = False
    elif code == "purpose":
        nxt.require_purpose = False
    return nxt


def _relaxed_for_lawyer(
    lawyer: dict[str, Any],
    ctx: MatchContext,
    strict_state: RelaxState,
    applied_steps: list[tuple[dict[str, str], RelaxState]],
) -> list[str]:
    if passes_filters(lawyer, ctx, strict_state):
        return []
    for idx, (_, state) in enumerate(applied_steps):
        if passes_filters(lawyer, ctx, state):
            return [s["code"] for s, _ in applied_steps[: idx + 1]]
    return []


# While widening filters we only count lawyers with at least this much specialty
# fit, so a local generalist never displaces a genuinely relevant specialist.
RELAX_FIT_FLOOR = 0.35


def _fit_fraction(lawyer: dict[str, Any], ctx: MatchContext) -> float:
    return float(_specialty_eval(lawyer, ctx)["fraction"])


def rank_lawyers(
    lawyers: list[dict[str, Any]],
    ctx: MatchContext,
    limit: int = 3,
    auto_relax: bool = True,
) -> dict[str, Any]:
    """Filter, score and rank lawyers. Returns the top `limit` with full rationale."""
    strict_state = RelaxState()
    steps = _relaxation_steps(ctx)

    state = copy.copy(strict_state)
    strict_candidates = [lw for lw in lawyers if passes_filters(lw, ctx, state)]
    strict_pool_size = len(strict_candidates)
    applied: list[tuple[dict[str, str], RelaxState]] = []
    relaxations: list[dict[str, str]] = []

    if auto_relax:
        passing = [lw for lw in strict_candidates if _fit_fraction(lw, ctx) >= RELAX_FIT_FLOOR]
        for step in steps:
            if len(passing) >= limit:
                break
            state = _apply_relaxation(state, step["code"])
            applied.append((step, state))
            relaxations.append(step)
            passing = [
                lw for lw in lawyers
                if passes_filters(lw, ctx, state) and _fit_fraction(lw, ctx) >= RELAX_FIT_FLOOR
            ]
        # If even the fully widened filters cannot find `limit` relevant lawyers,
        # top up with the best remaining candidates who pass the widened filters.
        if len(passing) < limit:
            chosen = {lw["id"] for lw in passing}
            extras = [
                lw for lw in lawyers
                if lw["id"] not in chosen and passes_filters(lw, ctx, state)
            ]
            extras.sort(
                key=lambda lw: (
                    -_fit_fraction(lw, ctx),
                    -score_lawyer(lw, ctx, state)["score"],
                    -float(lw.get("rating_avg") or 0.0),
                    lw["id"],
                )
            )
            passing = passing + extras[: limit - len(passing)]
    else:
        passing = strict_candidates

    scored: list[dict[str, Any]] = []
    for lawyer in passing:
        result = copy.deepcopy(lawyer)
        match = score_lawyer(lawyer, ctx, state)
        match["relaxed_filters"] = (
            _relaxed_for_lawyer(lawyer, ctx, strict_state, applied) if applied else []
        )
        result["match"] = match
        scored.append(result)

    scored.sort(
        key=lambda r: (
            -r["match"]["score"],
            -float(r.get("rating_avg") or 0.0),
            -int(r.get("years_experience") or 0),
            int(r.get("response_time_hours") or 999),
            r["id"],
        )
    )
    for index, item in enumerate(scored[:limit], start=1):
        item["match"]["rank"] = index
        # Add the rank-specific reason so the "why this match" list is readable.
        item["match"]["reasons"] = item["match"]["reasons"][:6]

    active_weight_total = sum(
        w for key, _, w in CRITERIA
        if {
            "specialty": True, "purpose": True,
            "language": ctx.language is not None,
            "location": ctx.city is not None,
            "fee": ctx.max_fee is not None,
            "rating": True,
        }[key]
    )

    return {
        "results": scored[:limit],
        "strict_pool_size": strict_pool_size,
        "pool_size": len(passing),
        "relaxations": relaxations,
        "active_weight_total": active_weight_total,
    }


def build_match_response(
    lawyers: list[dict[str, Any]],
    ctx: MatchContext,
    limit: int = 3,
    auto_relax: bool = True,
) -> dict[str, Any]:
    """Full API payload for POST /lawyers/match."""
    ranked = rank_lawyers(lawyers, ctx, limit=limit, auto_relax=auto_relax)
    filters_applied = {
        "language": ctx.language,
        "language_name": tx.LANGUAGES.get(ctx.language) if ctx.language else None,
        "city": ctx.city,
        "state": ctx.state,
        "max_fee": ctx.max_fee,
        "pro_bono_only": ctx.pro_bono_only,
        "max_fee_implied_by_legal_aid": ctx.fee_implied_by_legal_aid,
    }
    notes: list[str] = list(ctx.warnings)
    if ctx.legal_aid["legal_aid"] and ctx.fee_implied_by_legal_aid:
        notes.append("We noticed you may need free legal help, so we limited results to free legal aid and pro-bono options.")
    if ctx.specialty_basis == "purpose_default":
        notes.append("No specific issue was detected, so specialty fit is based on the likely practice areas for your selected purpose.")
    if ranked["relaxations"]:
        labels = "; ".join(r["label"].lower() for r in ranked["relaxations"])
        notes.append(
            f"Fewer than {limit} relevant advocates matched every filter, so we widened gradually: {labels}. "
            "Check the 'Widened' tag on each recommendation."
        )
    if len(ranked["results"]) < limit:
        notes.append(f"Only {len(ranked['results'])} verified lawyer(s) could be matched, even after widening every filter.")
    if ctx.query:
        notes.append("Only the first 600 characters of your description are shared with a lawyer, and only after you choose to share.")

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
        "filters_applied": filters_applied,
        "weights": {"base": BASE_WEIGHTS, "active_total": ranked["active_weight_total"]},
        "total_lawyers_considered": len(lawyers),
        "strict_pool_size": ranked["strict_pool_size"],
        "pool_size": ranked["pool_size"],
        "relaxations": ranked["relaxations"],
        "results": ranked["results"],
        "notes": notes,
        "disclaimer": tx.DISCLAIMER,
        "generated_at": datetime.now(timezone.utc).isoformat(),
    }
