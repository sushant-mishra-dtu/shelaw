"""Unit tests for Features 20, 21, 22 and 23 (taxonomy, purpose, filters, top 3)."""

from __future__ import annotations

import copy

import pytest

from shelaw_lawyers import taxonomy as tx
from shelaw_lawyers.db import ensure_seeded, get_conn
from shelaw_lawyers.main import _load_lawyers
from shelaw_lawyers.matching import (
    RelaxState,
    build_context,
    build_match_response,
    passes_filters,
    score_lawyer,
)
from shelaw_lawyers.seed import ROSTER, build_seed_rows


@pytest.fixture(scope="module")
def lawyers():
    ensure_seeded()
    with get_conn() as conn:
        return _load_lawyers(conn)


@pytest.fixture(scope="module")
def by_id(lawyers):
    return {lw["id"]: lw for lw in lawyers}


def _match(lawyers, limit=3, auto_relax=True, **kwargs):
    ctx = build_context(**kwargs)
    return build_match_response(lawyers, ctx, limit=limit, auto_relax=auto_relax)


# ---------------------------------------------------------------------------
# Feature 20: purpose classification + legal aid
# ---------------------------------------------------------------------------

@pytest.mark.parametrize(
    "query,expected",
    [
        ("I need legal advice about my rights after domestic violence", "advisory"),
        ("I want mediation and a mutual settlement with my husband", "mediation"),
        ("I want to file an FIR and a police complaint against my landlord", "filing"),
        ("My husband has filed a divorce case against me. I received court summons and need to defend.", "defense"),
        ("I was arrested last night and my family is arranging anticipatory bail", "defense"),
        ("Please help me draft an ICC complaint against my manager", "filing"),
        ("We are willing to try marriage counselling and a joint session", "mediation"),
        ("What are my legal options? I am confused.", "advisory"),
    ],
)
def test_purpose_classification(query, expected):
    result = tx.classify_purpose(query)
    assert result["purpose"] == expected
    assert 0.0 < result["confidence"] <= 1.0
    assert result["source"] == "keywords"
    assert result["label"] == tx.PURPOSES[expected]["label"]


def test_purpose_explicit_override():
    result = tx.classify_purpose("I need legal advice", explicit_purpose="mediation")
    assert result["purpose"] == "mediation"
    assert result["source"] == "explicit"
    assert result["confidence"] == 1.0


def test_purpose_issue_default_when_no_purpose_words():
    result = tx.classify_purpose("My husband beats me every night", issue_tags=["domestic_violence"])
    assert result["purpose"] == "filing"
    assert result["source"] == "issue_default"
    assert result["confidence_label"] in ("low", "medium")


def test_purpose_defaults_to_advisory_for_empty_input():
    result = tx.classify_purpose("")
    assert result["purpose"] == "advisory"
    assert result["source"] == "default"
    assert result["confidence_label"] == "low"


def test_purpose_invalid_explicit_raises():
    with pytest.raises(ValueError):
        tx.classify_purpose("anything", explicit_purpose="revenge")


def test_purpose_mixed_signals_has_runner_up_and_scores():
    result = tx.classify_purpose("I want legal advice about mediation and filing a complaint")
    assert set(result["scores"].keys()) == set(tx.PURPOSES.keys())
    assert max(result["scores"].values()) == 1.0
    assert result["purpose"] in tx.PURPOSES
    assert result["runner_up"] is not None


@pytest.mark.parametrize(
    "query,expected",
    [
        ("I cannot afford a lawyer and need legal aid", True),
        ("I have no money to pay fees, please help for free", True),
        ("I want to know about the fee structure", False),
        ("I can pay the consultation fee", False),
        ("I heard about NALSA free legal aid", True),
    ],
)
def test_legal_aid_detection(query, expected):
    assert tx.detect_legal_aid(query)["legal_aid"] is expected


# ---------------------------------------------------------------------------
# Feature 21: issue taxonomy + specialty mapping
# ---------------------------------------------------------------------------

@pytest.mark.parametrize(
    "query,expected_tags",
    [
        ("My husband beats me and my in-laws demand dowry", {"domestic_violence", "dowry_harassment"}),
        ("My manager has been sexually harassing me at work; I want to complain to the ICC", {"workplace_harassment"}),
        ("Someone hacked my Instagram and is blackmailing me with morphed photos", {"cyber_stalking"}),
        ("My husband filed a false case against me and I have received summons", {"arrest_or_bail"}),
        ("My brothers are not giving me my share in my father's property", {"property_inheritance"}),
        ("My company has not paid my salary for three months", {"labour_rights"}),
        ("I want a divorce and custody of my daughter", {"divorce_separation", "child_custody"}),
    ],
)
def test_issue_detection(query, expected_tags):
    found = {item["tag"] for item in tx.detect_issues(query)}
    assert expected_tags.issubset(found)


def test_issue_resolution_merges_explicit_and_detected_and_reports_unknown():
    resolved = tx.resolve_issue_tags(
        "My husband beats me and demands dowry",
        provided_tags=["domestic_violence", "alien_invasion"],
    )
    assert resolved["tags"][0] == "domestic_violence"
    assert "dowry_harassment" in resolved["tags"]
    assert resolved["unknown_tags"] == ["alien_invasion"]


def test_issue_to_specialty_mapping_weights():
    mapping = tx.map_issues_to_specialties(["domestic_violence"])
    assert mapping["weights"]["domestic_violence"] == 1.0
    assert mapping["weights"]["family_law"] == pytest.approx(0.55)
    assert mapping["weights"]["criminal_law"] == pytest.approx(0.35)
    assert mapping["per_issue"][0]["tag"] == "domestic_violence"
    assert sum(mapping["normalized"].values()) == pytest.approx(1.0, abs=0.01)


def test_multi_issue_mapping_combines_weights():
    mapping = tx.map_issues_to_specialties(["domestic_violence", "dowry_harassment"])
    # domestic_violence 1.0 + dowry_harassment 0.7
    assert mapping["weights"]["domestic_violence"] == pytest.approx(1.7)
    assert mapping["weights"]["dowry"] == pytest.approx(1.0)
    assert mapping["denominator"] == pytest.approx(2.0)


def test_taxonomy_integrity():
    assert set(tx.PURPOSES) == {"advisory", "mediation", "filing", "defense"}
    assert len(tx.SPECIALTIES) == 13
    assert len(tx.ISSUES) == 13
    for issue_id, meta in tx.ISSUES.items():
        assert meta["default_purpose"] in tx.PURPOSES, issue_id
        assert meta["specialties"], issue_id
        assert meta["keywords"], issue_id
        top = max(meta["specialties"].values())
        assert top == 1.0, f"{issue_id} must have a core specialty with weight 1.0"
        for spec, weight in meta["specialties"].items():
            assert spec in tx.SPECIALTIES, f"{issue_id} -> unknown specialty {spec}"
            assert 0 < weight <= 1.0
    for purpose, mapping in tx.PURPOSE_SPECIALTY_FALLBACK.items():
        assert purpose in tx.PURPOSES
        assert all(spec in tx.SPECIALTIES for spec in mapping)


def test_seed_roster_is_realistic_and_covers_taxonomy():
    assert len(ROSTER) >= 30
    ids = [p["id"] for p in ROSTER]
    assert len(ids) == len(set(ids))
    lawyers, ratings, _ = build_seed_rows()
    assert len(lawyers) == len(ROSTER)
    assert len(ratings) > 250

    covered_specs = {s for lw in lawyers for s in lw["specialties"]}
    assert covered_specs == set(tx.SPECIALTIES.keys())
    assert {lw["city"] for lw in lawyers} == set(tx.CITIES.keys())
    assert {c for lw in lawyers for c in lw["languages"]} == set(tx.LANGUAGES.keys())

    for lw in lawyers:
        assert lw["verified"] is True
        assert lw["fee_tier"] in tx.FEE_TIERS
        fee = lw["consultation_fee"]
        if lw["fee_tier"] == "legal_aid":
            assert fee == 0 and lw["accepts_pro_bono"] is True
        elif lw["fee_tier"] == "low":
            assert 1 <= fee <= 500
        elif lw["fee_tier"] == "medium":
            assert 501 <= fee <= 1500
        else:
            assert fee > 1500
        assert lw["bar_reg_no"].endswith("(demo)")
        assert len(set(lw["services"])) == len(lw["services"])
        assert all(s in tx.PURPOSES for s in lw["services"])
        assert all(s in tx.SPECIALTIES for s in lw["specialties"])
        assert len(lw["slots"]) >= 3
        assert len(lw["consultation_modes"]) >= 2

    phones = [lw["whatsapp"] for lw in lawyers]
    assert len(phones) == len(set(phones))
    assert all(p.startswith("+910") for p in phones)  # no Indian number starts with a zero


def test_seeded_lawyers_have_consistent_aggregates(lawyers):
    assert len(lawyers) == len(ROSTER)
    for lw in lawyers:
        assert lw["rating_count"] >= 6
        assert 4.0 <= lw["rating_avg"] <= 5.0
        assert lw["verified"] is True


# ---------------------------------------------------------------------------
# Feature 22 + 23: filters, scoring, top 3 and relaxation
# ---------------------------------------------------------------------------

def test_top3_structure_and_scores_sum_to_total(lawyers):
    res = _match(lawyers, query="My husband beats me and demands dowry", language="hi", city="Delhi")
    results = res["results"]
    assert len(results) == 3
    assert [r["match"]["rank"] for r in results] == [1, 2, 3]
    scores = [r["match"]["score"] for r in results]
    assert scores == sorted(scores, reverse=True)
    for r in results:
        match = r["match"]
        assert 0.0 <= match["score"] <= 100.0
        assert match["score_display"] == f"{round(match['score'])}%"
        active = [b for b in match["breakdown"] if b["active"]]
        assert sum(b["points"] for b in active) == pytest.approx(match["score"], abs=0.11)
        for b in match["breakdown"]:
            if not b["active"]:
                assert b["points"] == 0.0
                assert b["max_points"] == 0.0
        assert match["reasons"]
        assert match["breakdown"][0]["key"] == "specialty"
        assert res["disclaimer"] == tx.DISCLAIMER


def test_legal_aid_detected_limits_to_free_and_pro_bono(lawyers):
    res = _match(
        lawyers,
        query="My husband beats me and demands dowry. I cannot afford a lawyer and want to file a complaint.",
        language="hi", city="Delhi",
    )
    assert res["classification"]["purpose"] == "filing"
    assert res["classification"]["confidence_label"] == "high"
    assert res["legal_aid"]["legal_aid"] is True
    assert res["filters_applied"]["max_fee"] == 0
    assert res["filters_applied"]["max_fee_implied_by_legal_aid"] is True
    assert set(res["issue_detection"]["tags"]) == {"domestic_violence", "dowry_harassment"}
    assert res["results"][0]["id"] == "ananya-sharma"
    assert res["results"][0]["match"]["score"] >= 95.0
    for r in res["results"]:
        assert r["accepts_pro_bono"] is True
        assert "hi" in r["languages"]
        fee_component = next(b for b in r["match"]["breakdown"] if b["key"] == "fee")
        assert fee_component["fraction"] == 1.0


def test_explicit_budget_is_not_overridden_by_legal_aid(lawyers):
    res = _match(lawyers, query="I cannot afford a lawyer but can pay up to 500", language="hi", city="Delhi", max_fee=500)
    assert res["filters_applied"]["max_fee"] == 500
    assert res["filters_applied"]["max_fee_implied_by_legal_aid"] is False


def test_strict_language_and_city_filter(lawyers):
    res = _match(lawyers, query="I want advice about divorce", language="ta", city="Chennai", auto_relax=False)
    ids = {r["id"] for r in res["results"]}
    assert ids == {"lakshmi-iyer", "karthik-subramanian"}
    assert res["relaxations"] == []
    assert res["strict_pool_size"] == 2
    assert res["results"][0]["id"] == "lakshmi-iyer"
    for r in res["results"]:
        assert r["city"] == "Chennai"
        assert "ta" in r["languages"]
        assert r["match"]["relaxed_filters"] == []


def test_strict_pro_bono_filter(lawyers):
    res = _match(lawyers, query="I need advice about domestic violence", pro_bono_only=True, auto_relax=False)
    assert res["strict_pool_size"] == 32
    assert len(res["results"]) == 3
    for r in res["results"]:
        assert r["accepts_pro_bono"] is True


def test_strict_max_fee_filter(lawyers):
    res = _match(lawyers, query="property dispute advice", city="Pune", max_fee=500, auto_relax=False)
    assert res["results"], "expected at least one Pune lawyer at or under Rs. 500"
    for r in res["results"]:
        assert r["consultation_fee"] <= 500
        fee_component = next(b for b in r["match"]["breakdown"] if b["key"] == "fee")
        assert fee_component["fraction"] == 1.0


def test_language_filter_city_alias_and_unknown_values(lawyers):
    res = _match(lawyers, query="divorce", language="Hindi", city="Bangalore", auto_relax=False)
    for r in res["results"]:
        assert r["city"] == "Bengaluru"
        assert "hi" in r["languages"]
    with pytest.raises(ValueError):
        build_context(city="Atlantis")
    with pytest.raises(ValueError):
        build_context(language="Klingon")
    with pytest.raises(ValueError):
        build_context(purpose="unknown")
    with pytest.raises(ValueError):
        build_context(max_fee=-10)


def test_mediation_purpose_filters_and_widening(lawyers):
    res = _match(
        lawyers,
        query="I want mediation and a mutual settlement for divorce without going to court",
        language="hi", city="Pune", max_fee=1000,
    )
    assert res["classification"]["purpose"] == "mediation"
    assert res["strict_pool_size"] == 1
    assert res["results"][0]["id"] == "swati-kulkarni"
    assert res["results"][0]["match"]["relaxed_filters"] == []
    codes = [r["code"] for r in res["relaxations"]]
    assert "location_state" in codes and "location_any" in codes
    assert "purpose" not in codes
    for r in res["results"]:
        assert "mediation" in r["services"], "purpose must not be relaxed when enough mediators exist"
    widened = [r for r in res["results"] if r["match"]["relaxed_filters"]]
    assert widened, "expected at least one widened result"


def test_auto_relax_false_returns_only_strict_matches(lawyers):
    res = _match(
        lawyers,
        query="I want mediation and a mutual settlement for divorce",
        language="hi", city="Pune", max_fee=1000, auto_relax=False,
    )
    assert res["relaxations"] == []
    assert [r["id"] for r in res["results"]] == ["swati-kulkarni"]
    assert res["pool_size"] == 1


def test_posh_query_returns_posh_specialists_even_if_location_widened(lawyers):
    res = _match(
        lawyers,
        query="My manager at work has been sexually harassing me. I want to file a complaint with the Internal Committee.",
        language="en", city="Mumbai",
    )
    assert res["classification"]["purpose"] == "filing"
    assert set(res["issue_detection"]["tags"]) == {"workplace_harassment"}
    assert res["results"][0]["id"] == "ritu-bansal"
    codes = [r["code"] for r in res["relaxations"]]
    assert "location_any" in codes
    for r in res["results"]:
        assert "posh_workplace" in r["specialties"]
        assert "en" in r["languages"]
        assert "filing" in r["services"]
        assert r["match"]["relaxed_filters"], "no Mumbai POSH specialist exists, so all results are widened"


def test_cyber_stalking_query_in_bengaluru(lawyers):
    res = _match(
        lawyers,
        query="Someone made a fake Instagram profile with morphed photos of me and is blackmailing me",
        language="kn", city="Bengaluru",
    )
    assert "cyber_stalking" in res["issue_detection"]["tags"]
    assert res["results"][0]["id"] == "nandini-rao"
    codes = [r["code"] for r in res["relaxations"]]
    assert "language" in codes
    for r in res["results"]:
        assert "filing" in r["services"]
        assert set(r["specialties"]) & {"cyber_crime", "criminal_law", "criminal_defense"}


def test_defense_query_prioritises_defense_lawyers(lawyers):
    res = _match(
        lawyers,
        query="My husband filed a false dowry case against me and I have received court summons. I need bail and defense.",
        language="hi", city="Delhi",
    )
    assert res["classification"]["purpose"] == "defense"
    assert "arrest_or_bail" in res["issue_detection"]["tags"]
    assert res["results"][0]["id"] == "shalini-verma"
    for r in res["results"]:
        assert "defense" in r["services"]
        assert "hi" in r["languages"]
        assert set(r["specialties"]) & {"criminal_defense", "criminal_law", "domestic_violence", "dowry"}


def test_explicit_purpose_override_changes_ranking(lawyers):
    auto = _match(lawyers, query="domestic violence", language="hi", city="Delhi")
    forced = _match(lawyers, query="domestic violence", language="hi", city="Delhi", purpose="mediation")
    assert auto["classification"]["purpose"] == "filing"
    assert auto["results"][0]["id"] == "ananya-sharma"
    assert forced["classification"]["purpose"] == "mediation"
    assert forced["classification"]["source"] == "explicit"
    assert len(forced["results"]) == 3
    for r in forced["results"]:
        assert "mediation" in r["services"]
        assert r["id"] != "ananya-sharma", "Ananya does not offer mediation"
    # Explicit defense keeps Ananya (she offers defense) but changes purpose metadata.
    defense = _match(lawyers, query="domestic violence", language="hi", city="Delhi", purpose="defense")
    assert defense["classification"]["source"] == "explicit"
    assert all("defense" in r["services"] for r in defense["results"])


def test_no_issue_tags_uses_purpose_fallback(lawyers):
    res = _match(lawyers, query="", purpose="mediation")
    assert res["specialty_map"]["basis"] == "purpose_default"
    assert res["issue_detection"]["tags"] == []
    assert res["classification"]["source"] == "explicit"
    assert len(res["results"]) == 3
    for r in res["results"]:
        assert "mediation" in r["services"]
    assert any("specialty fit is based on the likely practice areas" in n for n in res["notes"])


def test_blank_query_returns_three_advisory_results(lawyers):
    res = _match(lawyers, query="")
    assert res["classification"]["purpose"] == "advisory"
    assert res["specialty_map"]["basis"] == "purpose_default"
    assert res["classification"]["confidence_label"] == "low"
    assert len(res["results"]) == 3
    for r in res["results"]:
        assert "advisory" in r["services"]


def test_limit_parameter(lawyers):
    one = _match(lawyers, query="domestic violence", language="hi", city="Delhi", limit=1)
    assert len(one["results"]) == 1
    five = _match(lawyers, query="", limit=5)
    assert len(five["results"]) == 5
    assert [r["match"]["rank"] for r in five["results"]] == [1, 2, 3, 4, 5]


def test_unknown_issue_tags_are_ignored_with_warning(lawyers):
    res = _match(lawyers, query="", issue_tags=["domestic_violence", "alien_invasion"], language="hi", city="Delhi")
    assert res["issue_detection"]["unknown_tags"] == ["alien_invasion"]
    assert res["issue_detection"]["tags"] == ["domestic_violence"]
    assert any("Ignored unknown issue tag" in n for n in res["notes"])


def test_rating_component_changes_score(lawyers, by_id):
    ctx = build_context(query="domestic violence", language="hi", city="Delhi")
    base = copy.deepcopy(by_id["ananya-sharma"])
    high = copy.deepcopy(base)
    low = copy.deepcopy(base)
    high["rating_avg"], high["rating_count"] = 5.0, 50
    low["rating_avg"], low["rating_count"] = 3.0, 50
    high_match = score_lawyer(high, ctx)
    low_match = score_lawyer(low, ctx)
    assert high_match["score"] > low_match["score"]
    high_rating = next(b for b in high_match["breakdown"] if b["key"] == "rating")
    low_rating = next(b for b in low_match["breakdown"] if b["key"] == "rating")
    assert high_rating["fraction"] == 1.0
    assert low_rating["fraction"] == pytest.approx(0.2)


def test_new_lawyer_without_ratings_gets_neutral_rating(lawyers, by_id):
    ctx = build_context(query="domestic violence", language="hi", city="Delhi")
    fresh = copy.deepcopy(by_id["ananya-sharma"])
    fresh["rating_avg"], fresh["rating_count"] = 0.0, 0
    match = score_lawyer(fresh, ctx)
    rating = next(b for b in match["breakdown"] if b["key"] == "rating")
    assert rating["fraction"] == 0.6


def test_location_component_same_state_is_partial(lawyers, by_id):
    ctx = build_context(query="domestic violence", language="hi", city="Pune")
    state = RelaxState(loc_mode="any")
    mumbai_lawyer = copy.deepcopy(by_id["ayesha-khan"])
    match = score_lawyer(mumbai_lawyer, ctx, state)
    loc = next(b for b in match["breakdown"] if b["key"] == "location")
    assert loc["fraction"] == pytest.approx(0.45)
    assert "same state" in loc["detail"]
    assert passes_filters(mumbai_lawyer, ctx, RelaxState(loc_mode="state")) is True
    assert passes_filters(mumbai_lawyer, ctx, RelaxState()) is False


def test_fee_slack_partial_credit_when_relaxed(lawyers, by_id):
    ctx = build_context(query="divorce", language="hi", city="Pune", max_fee=1000)
    relaxed = RelaxState(fee_slack=0.25)
    rohit = copy.deepcopy(by_id["rohit-deshmukh"])  # Rs. 1,200 fee, 20% over budget
    assert passes_filters(rohit, ctx, RelaxState()) is False
    assert passes_filters(rohit, ctx, relaxed) is True
    match = score_lawyer(rohit, ctx, relaxed)
    fee = next(b for b in match["breakdown"] if b["key"] == "fee")
    assert fee["fraction"] == pytest.approx(0.4)
    assert "above your budget" in fee["detail"]


def test_verified_flag_is_a_hard_filter(lawyers, by_id):
    ctx = build_context(query="domestic violence", language="hi", city="Delhi")
    unverified = copy.deepcopy(by_id["ananya-sharma"])
    unverified["verified"] = False
    assert passes_filters(unverified, ctx, RelaxState()) is False


def test_pro_bono_lawyer_is_free_for_legal_aid_seeker(lawyers, by_id):
    ctx = build_context(query="I cannot afford a lawyer and need help with domestic violence", city="Delhi")
    assert ctx.max_fee == 0
    ananya = by_id["ananya-sharma"]  # Rs. 1,000 listed fee but accepts pro bono
    assert passes_filters(ananya, ctx, RelaxState()) is True
    match = score_lawyer(ananya, ctx)
    fee = next(b for b in match["breakdown"] if b["key"] == "fee")
    assert fee["fraction"] == 1.0
    assert "pro-bono" in fee["detail"]
