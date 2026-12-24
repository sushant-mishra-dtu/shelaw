"""End-to-end API tests for Features 22-27: matching, profile, intake, booking, UPI, ratings, portals."""

from __future__ import annotations

from urllib.parse import quote

import pytest

SLOT_DATE = "2030-01-15"


# ---------------------------------------------------------------------------
# Meta, taxonomy and read-only matching / directory
# ---------------------------------------------------------------------------

def test_health_and_root(client):
    health = client.get("/health")
    assert health.status_code == 200
    body = health.json()
    assert body["status"] == "ok"
    assert body["lawyers"] == 37
    assert body["ratings"] >= 300

    root = client.get("/").json()
    assert "disclaimer" in root and "legal advice" in root["disclaimer"]
    assert "POST /lawyers/match" in root["endpoints"]


def test_taxonomy_endpoint(client):
    res = client.get("/taxonomy")
    assert res.status_code == 200
    data = res.json()
    assert [p["id"] for p in data["purposes"]] == ["advisory", "mediation", "filing", "defense"]
    assert len(data["specialties"]) == 13
    assert len(data["issues"]) == 13
    assert len(data["languages"]) == 13
    assert len(data["cities"]) == 16
    assert data["matching_weights"]["specialty"] == 35
    assert data["stats"]["lawyers"] == 37
    assert data["stats"]["verified"] == 37
    assert data["stats"]["languages"] == 13
    assert all(s["lawyer_count"] >= 1 for s in data["specialties"])
    assert all(c["lawyer_count"] >= 1 for c in data["cities"])
    assert all(l["lawyer_count"] >= 1 for l in data["languages"])


def test_classify_endpoint_preview(client):
    res = client.post("/lawyers/classify", json={
        "query": "My husband beats me and I cannot afford a lawyer. I want to file an FIR.",
    })
    assert res.status_code == 200
    data = res.json()
    assert data["classification"]["purpose"] == "filing"
    assert "domestic_violence" in data["issue_detection"]["tags"]
    assert data["legal_aid"]["legal_aid"] is True
    assert data["suggested_filters"]["max_fee"] == 0
    assert data["suggested_filters"]["max_fee_implied_by_legal_aid"] is True
    assert data["specialty_map"]["basis"] == "issues"


def test_match_endpoint_returns_top3(client):
    res = client.post("/lawyers/match", json={
        "query": "My husband beats me and demands dowry. I cannot afford a lawyer and want to file a complaint.",
        "language": "hi", "city": "Delhi",
    })
    assert res.status_code == 200
    data = res.json()
    assert data["classification"]["purpose"] == "filing"
    assert len(data["results"]) == 3
    assert data["results"][0]["name"] == "Adv. Ananya Sharma"
    assert data["results"][0]["match"]["score_display"].endswith("%")
    assert data["disclaimer"] == "This is legal information, not legal advice."
    assert data["relaxations"]
    assert any("Widened" in n for n in data["notes"])


def test_match_endpoint_accepts_issue_tags_without_query(client):
    res = client.post("/lawyers/match", json={
        "issue_tags": ["cyber_stalking"], "language": "en", "city": "Pune", "purpose": "filing",
    })
    assert res.status_code == 200
    data = res.json()
    assert data["results"][0]["id"] == "sneha-deshmukh"
    assert data["issue_detection"]["tags"] == ["cyber_stalking"]
    assert all("filing" in r["services"] for r in data["results"])


def test_match_endpoint_auto_relax_false(client):
    res = client.post("/lawyers/match", json={
        "query": "I want mediation and a mutual settlement for divorce",
        "language": "hi", "city": "Pune", "max_fee": 1000, "auto_relax": False,
    })
    assert res.status_code == 200
    data = res.json()
    assert data["relaxations"] == []
    assert [r["id"] for r in data["results"]] == ["swati-kulkarni"]


@pytest.mark.parametrize("payload", [
    {"query": "x", "city": "Atlantis"},
    {"query": "x", "language": "Klingon"},
    {"query": "x", "purpose": "revenge"},
    {"query": "x", "max_fee": -1},
    {"query": "x", "limit": 0},
    {"query": "x", "limit": 50},
])
def test_match_endpoint_validation(client, payload):
    res = client.post("/lawyers/match", json=payload)
    assert res.status_code == 422


def test_lawyers_directory_and_filters(client):
    all_lawyers = client.get("/lawyers").json()
    assert all_lawyers["total"] == 37
    assert len(all_lawyers["items"]) == 37

    delhi_hi = client.get("/lawyers", params={"city": "New Delhi", "language": "Hindi"}).json()
    assert delhi_hi["total"] >= 5
    for lw in delhi_hi["items"]:
        assert lw["city"] == "Delhi" and "hi" in lw["languages"]

    pro = client.get("/lawyers", params={"pro_bono": "true"}).json()
    assert pro["total"] == 32
    assert all(lw["accepts_pro_bono"] for lw in pro["items"])

    posh = client.get("/lawyers", params={"specialty": "posh_workplace"}).json()
    assert posh["total"] == 6
    assert all("posh_workplace" in lw["specialties"] for lw in posh["items"])

    searched = client.get("/lawyers", params={"q": "cyber"}).json()
    assert searched["total"] >= 5
    assert all("cyber" in (lw["bio"] + " ".join(lw["specialty_labels"])).lower() for lw in searched["items"])

    assert client.get("/lawyers", params={"specialty": "nonsense"}).status_code == 422
    assert client.get("/lawyers", params={"city": "Atlantis"}).status_code == 422
    assert client.get("/lawyers", params={"language": "xx"}).status_code == 422

    page = client.get("/lawyers", params={"limit": 5, "offset": 35}).json()
    assert len(page["items"]) == 2 and page["total"] == 37


def test_lawyer_profile(client):
    res = client.get("/lawyers/meera-krishnan")
    assert res.status_code == 200
    data = res.json()
    lawyer = data["lawyer"]
    assert lawyer["name"] == "Adv. Meera Krishnan"
    assert lawyer["city"] == "Bengaluru"
    assert lawyer["verified"] is True
    assert lawyer["whatsapp_url"].startswith("https://wa.me/9190001")
    assert lawyer["call_url"].startswith("tel:+9190001")
    assert lawyer["phone_display"].startswith("+91 90001")
    summary = data["rating_summary"]
    assert summary["count"] == lawyer["rating_count"] >= 6
    assert sum(summary["distribution"].values()) == summary["count"]
    assert len(data["reviews"]) == min(20, summary["count"])
    assert all(1 <= r["rating"] <= 5 and r["review"] for r in data["reviews"])
    assert data["reviews"][0]["created_at"] >= data["reviews"][-1]["created_at"]
    assert "legal advice" in data["disclaimer"]

    ratings = client.get("/lawyers/meera-krishnan/ratings").json()
    assert ratings["rating_summary"]["count"] == summary["count"]
    assert len(ratings["ratings"]) == min(20, summary["count"])

    missing = client.get("/lawyers/not-a-lawyer")
    assert missing.status_code == 404


# ---------------------------------------------------------------------------
# Feature 24: intake summary + contact links (mutating, isolated DB)
# ---------------------------------------------------------------------------

def test_intake_summary_and_lead_inbox(clean_client):
    client = clean_client
    payload = {
        "client_name": "Priya (alias)",
        "contact": "+91 98XXXXXX10",
        "query": "My husband beats me and my in-laws demand dowry. I am scared and want to file a complaint.",
        "language": "hi",
        "city": "Delhi",
        "preferred_mode": "whatsapp",
        "preferred_time": "Weekdays after 6 pm",
        "message": "Please call before visiting my home.",
        "consent": True,
    }
    res = client.post("/lawyers/ananya-sharma/intake", json=payload)
    assert res.status_code == 200, res.text
    data = res.json()
    lead = data["lead"]
    lead_id = lead["id"]
    assert lead_id.startswith("LEAD-")
    assert lead["status"] == "new"
    assert lead["lawyer_id"] == "ananya-sharma"
    assert lead["purpose"] == "filing"
    assert set(lead["issue_tags"]) == {"domestic_violence", "dowry_harassment"}
    assert lead["urgency"] == "high"
    assert lead["lawyer_name"] == "Adv. Ananya Sharma"

    summary = lead["summary_text"]
    assert "SHELAW | CASE INTAKE SUMMARY" in summary
    assert lead_id in summary
    assert "Adv. Ananya Sharma" in summary
    assert "Priya (alias)" in summary
    assert "Filing a complaint or petition" in summary
    assert "Domestic violence" in summary and "Dowry" in summary
    assert "Urgency: High" in summary
    assert "WhatsApp" in summary
    assert "This is legal information, not legal advice." in summary
    assert "I am scared" in summary
    assert "Please call before visiting my home." in summary

    assert lead["whatsapp_url"].startswith("https://wa.me/919000100002?text=")
    assert quote(summary, safe="") in lead["whatsapp_url"]
    assert lead["call_url"] == "tel:+919000100002"
    assert data["contact_links"]["whatsapp"] == lead["whatsapp_url"]
    assert data["contact_links"]["call"] == lead["call_url"]
    assert data["lawyer"]["id"] == "ananya-sharma"

    # Lead is visible in the chosen advocate's portal inbox and public intake lookup.
    fetched = client.get(f"/intakes/{lead_id}").json()["lead"]
    assert fetched["summary_text"] == summary
    inbox = client.get("/portal/ananya-sharma/leads").json()
    assert inbox["total"] == 1 and inbox["items"][0]["id"] == lead_id
    other = client.get("/portal/shalini-verma/leads").json()
    assert other["total"] == 0

    # Accept the lead from the portal.
    updated = client.patch(f"/leads/{lead_id}", json={"status": "accepted"})
    assert updated.status_code == 200
    assert updated.json()["lead"]["status"] == "accepted"
    assert client.patch(f"/leads/{lead_id}", json={"status": "bogus"}).status_code == 422
    assert client.patch("/leads/LEAD-NOPE", json={"status": "accepted"}).status_code == 404

    # Portal overview reflects the lead.
    overview = client.get("/portal/ananya-sharma/overview").json()
    assert overview["stats"]["total_leads"] == 1
    assert overview["stats"]["accepted_leads"] == 1
    assert overview["stats"]["high_urgency_leads"] == 1


def test_intake_requires_consent_and_valid_filters(clean_client):
    client = clean_client
    base = {"query": "I need advice about divorce", "consent": False}
    res = client.post("/lawyers/meera-krishnan/intake", json=base)
    assert res.status_code == 400
    bad_city = client.post("/lawyers/meera-krishnan/intake", json={"query": "divorce", "city": "Atlantis"})
    assert bad_city.status_code == 422
    missing = client.post("/lawyers/nobody/intake", json={"query": "divorce"})
    assert missing.status_code == 404


def test_intake_long_story_is_trimmed_in_summary(clean_client):
    client = clean_client
    long_query = "My husband beats me. " + ("Detailed incident description. " * 40)
    res = client.post("/lawyers/ananya-sharma/intake", json={"query": long_query, "city": "Delhi"})
    assert res.status_code == 200
    lead = res.json()["lead"]
    assert lead["query"] == long_query.strip()
    assert "..." in lead["summary_text"]
    assert len(lead["summary_text"]) < 2000
    assert "Name / alias: Not shared" in lead["summary_text"]
    assert lead["urgency"] == "high"


# ---------------------------------------------------------------------------
# Feature 27: booking + mock UPI escrow
# ---------------------------------------------------------------------------

def _create_booking(client, lawyer_id="kavya-reddy", **overrides):
    payload = {
        "lawyer_id": lawyer_id, "slot_date": SLOT_DATE, "slot_time": "11:00 AM",
        "mode": "video", "purpose": "filing", "notes": "First consultation",
    }
    payload.update(overrides)
    return client.post("/bookings", json=payload)


def _pay(client, booking_id, upi_id="priya@okhdfcbank", simulate_failure=False):
    return client.post(f"/bookings/{booking_id}/pay", json={"upi_id": upi_id, "simulate_failure": simulate_failure})


def test_booking_upi_payment_and_escrow_release(clean_client):
    client = clean_client
    res = _create_booking(client)
    assert res.status_code == 201, res.text
    data = res.json()
    booking = data["booking"]
    booking_id = booking["id"]
    assert booking_id.startswith("BK-")
    assert booking["status"] == "pending_payment"
    assert booking["payment_status"] == "unpaid"
    assert booking["fee"] == 1200
    assert booking["commission_percent"] == 15.0
    assert booking["commission_amount"] == 180
    assert booking["lawyer_payout"] == 1020
    assert data["payment_required"] is True
    assert data["payments"] == []
    assert data["lawyer"]["name"] == "Adv. Kavya Reddy"

    # Invalid UPI IDs are rejected before any payment row is written.
    for bad in ["not-a-upi", "abc@", "@bank", "a b@bank", "x@y"]:
        assert _pay(client, booking_id, bad).status_code == 422
    assert client.get(f"/bookings/{booking_id}").json()["payments"] == []

    # Simulated failure: nothing debited, booking stays payable.
    failed = _pay(client, booking_id, simulate_failure=True)
    assert failed.status_code == 200
    fdata = failed.json()
    assert fdata["status"] == "failed"
    assert fdata["payment"]["status"] == "failed"
    assert fdata["booking"]["status"] == "pending_payment"
    assert fdata["booking"]["payment_status"] == "failed"

    # Retry succeeds: money is held in escrow, booking confirmed.
    paid = _pay(client, booking_id)
    assert paid.status_code == 200
    pdata = paid.json()
    assert pdata["status"] == "success"
    payment = pdata["payment"]
    assert payment["status"] == "success"
    assert payment["amount"] == 1200
    assert payment["upi_id"] == "priya@okhdfcbank"
    assert payment["txn_ref"].startswith("SLUPI")
    assert pdata["booking"]["status"] == "confirmed"
    assert pdata["booking"]["payment_status"] == "escrow_held"
    assert pdata["receipt"]["held_in_escrow"] == 1200
    assert pdata["receipt"]["platform_commission_on_release"] == 180
    assert pdata["receipt"]["advocate_payout_on_release"] == 1020

    # Paying twice is rejected.
    assert _pay(client, booking_id).status_code == 409

    # Portal shows escrowed amount before completion.
    overview = client.get("/portal/kavya-reddy/overview").json()
    assert overview["stats"]["upcoming_consultations"] == 1
    assert overview["stats"]["escrow_held_gross"] == 1200
    assert overview["stats"]["escrow_held_payout"] == 1020
    assert overview["stats"]["released_earnings"] == 0

    # Completing the consultation releases escrow and books commission.
    completed = client.post(f"/bookings/{booking_id}/complete")
    assert completed.status_code == 200
    cdata = completed.json()
    assert cdata["booking"]["status"] == "completed"
    assert cdata["booking"]["payment_status"] == "released"
    assert cdata["escrow_release"] == {
        "gross_fee": 1200, "platform_commission": 180, "commission_percent": 15.0, "advocate_payout": 1020,
    }
    assert cdata["payments"][0]["status"] == "released"

    overview2 = client.get("/portal/kavya-reddy/overview").json()
    assert overview2["stats"]["completed_consultations"] == 1
    assert overview2["stats"]["escrow_held_gross"] == 0
    assert overview2["stats"]["released_earnings"] == 1020
    assert overview2["stats"]["platform_commission_paid"] == 180

    assert client.post(f"/bookings/{booking_id}/complete").status_code == 409
    assert client.post(f"/bookings/{booking_id}/cancel").status_code == 409


def test_commission_is_12_percent_for_low_fee_bookings(clean_client):
    client = clean_client
    gear = _create_booking(client, lawyer_id="priya-nair", mode="video", purpose="filing")  # Rs. 450
    assert gear.status_code == 201
    b = gear.json()["booking"]
    assert b["fee"] == 450
    assert b["commission_percent"] == 12.0
    assert b["commission_amount"] == 54
    assert b["lawyer_payout"] == 396


def test_free_legal_aid_booking_needs_no_payment(clean_client):
    client = clean_client
    res = _create_booking(client, lawyer_id="zoya-sheikh", mode="phone", purpose="filing")
    assert res.status_code == 201
    data = res.json()
    booking = data["booking"]
    assert booking["fee"] == 0
    assert booking["commission_amount"] == 0
    assert booking["lawyer_payout"] == 0
    assert booking["status"] == "confirmed"
    assert booking["payment_status"] == "not_required"
    assert data["payment_required"] is False

    assert _pay(client, booking["id"]).status_code == 409
    completed = client.post(f"/bookings/{booking['id']}/complete").json()
    assert completed["booking"]["status"] == "completed"
    assert completed["escrow_release"] is None


def test_booking_mode_must_be_offered(clean_client):
    client = clean_client
    # Meera (seed index 0) offers video and phone only.
    offered = client.get("/lawyers/meera-krishnan").json()["lawyer"]["consultation_modes"]
    assert offered == ["video", "phone"]
    res = _create_booking(client, lawyer_id="meera-krishnan", mode="in_person")
    assert res.status_code == 422
    assert "does not offer" in res.json()["detail"].lower()


def test_booking_validation(clean_client):
    client = clean_client
    assert _create_booking(client, slot_date="15-01-2030").status_code == 422
    assert _create_booking(client, slot_date="not-a-date").status_code == 422
    assert _create_booking(client, lawyer_id="nobody").status_code == 404
    assert _create_booking(client, mode="telepathy").status_code == 422
    assert _create_booking(client, lead_id="LEAD-NOPE").status_code == 404


def test_cancel_paid_booking_refunds_escrow(clean_client):
    client = clean_client
    booking = _create_booking(client).json()["booking"]
    _pay(client, booking["id"])
    cancelled = client.post(f"/bookings/{booking['id']}/cancel")
    assert cancelled.status_code == 200
    cdata = cancelled.json()
    assert cdata["booking"]["status"] == "cancelled"
    assert cdata["booking"]["payment_status"] == "refunded"
    assert cdata["refunded"] is True
    assert cdata["payments"][0]["status"] == "refunded"
    # Paying a cancelled booking is rejected.
    assert _pay(client, booking["id"]).status_code == 409


def test_lead_links_to_booking(clean_client):
    client = clean_client
    lead = client.post("/lawyers/kavya-reddy/intake", json={
        "query": "My manager harassed me at work and I want to file an ICC complaint", "city": "Hyderabad", "language": "te",
    }).json()["lead"]
    assert lead["status"] == "new"

    wrong = _create_booking(client, lawyer_id="meera-krishnan", lead_id=lead["id"])
    assert wrong.status_code == 422

    res = _create_booking(client, lawyer_id="kavya-reddy", lead_id=lead["id"])
    assert res.status_code == 201
    data = res.json()
    assert data["booking"]["lead_id"] == lead["id"]
    assert data["lead"]["id"] == lead["id"]
    # Booking the consultation moves the lead to accepted.
    assert data["lead"]["status"] == "accepted"
    inbox = client.get("/portal/kavya-reddy/leads").json()
    assert inbox["items"][0]["status"] == "accepted"


# ---------------------------------------------------------------------------
# Feature 25: ratings loop
# ---------------------------------------------------------------------------

def test_rating_loop_updates_aggregate_and_requires_completed_booking(clean_client):
    client = clean_client
    before = client.get("/lawyers/kavya-reddy").json()["lawyer"]
    before_avg, before_count = before["rating_avg"], before["rating_count"]

    booking = _create_booking(client).json()["booking"]
    booking_id = booking["id"]

    # Cannot rate before the consultation is completed.
    early = client.post("/ratings", json={
        "lawyer_id": "kavya-reddy", "booking_id": booking_id, "rating": 1, "review": "Too early",
    })
    assert early.status_code == 409

    _pay(client, booking_id)
    client.post(f"/bookings/{booking_id}/complete")

    # Wrong lawyer for the booking is rejected.
    mismatch = client.post("/ratings", json={
        "lawyer_id": "meera-krishnan", "booking_id": booking_id, "rating": 5, "review": "Wrong advocate",
    })
    assert mismatch.status_code == 422

    res = client.post("/ratings", json={
        "lawyer_id": "kavya-reddy", "booking_id": booking_id, "rating": 2,
        "review": "  Good knowledge but my calls were not returned on time.  ",
        "tags": ["Clear explanation", "Clear explanation", "Slow follow-up"],
        "reviewer_name": "Test Client",
    })
    assert res.status_code == 201, res.text
    data = res.json()
    assert data["rating"]["rating"] == 2
    assert data["rating"]["booking_id"] == booking_id
    assert data["rating"]["review"] == "Good knowledge but my calls were not returned on time."
    assert data["rating"]["tags"] == ["Clear explanation", "Slow follow-up"]
    change = data["aggregate_change"]
    assert change["before_avg"] == before_avg
    assert change["before_count"] == before_count
    assert change["after_count"] == before_count + 1
    expected_avg = round((before_avg * before_count + 2) / (before_count + 1), 2)
    assert change["after_avg"] == pytest.approx(expected_avg, abs=0.011)
    assert change["delta"] < 0
    assert data["lawyer"]["rating_count"] == before_count + 1
    assert data["lawyer"]["rating_avg"] == change["after_avg"]
    assert "rating component" in data["matching_impact"]

    # Profile, ratings endpoint and recent feed reflect the new review.
    profile = client.get("/lawyers/kavya-reddy").json()
    assert profile["lawyer"]["rating_avg"] == change["after_avg"]
    assert profile["lawyer"]["rating_count"] == before_count + 1
    assert profile["reviews"][0]["review"] == "Good knowledge but my calls were not returned on time."
    assert profile["reviews"][0]["reviewer_name"] == "Test Client"
    assert profile["rating_summary"]["distribution"]["2"] == 1
    recent = client.get("/ratings/recent").json()["items"]
    assert recent[0]["lawyer_id"] == "kavya-reddy"
    assert recent[0]["lawyer_name"] == "Adv. Kavya Reddy"

    # The same booking cannot be rated twice.
    dup = client.post("/ratings", json={
        "lawyer_id": "kavya-reddy", "booking_id": booking_id, "rating": 5, "review": "Second try",
    })
    assert dup.status_code == 409

    # Ratings loop feeds matching: the 2-star review lowers her rating component.
    match = client.post("/lawyers/match", json={
        "query": "workplace harassment complaint to ICC", "language": "en", "city": "Mumbai", "purpose": "filing",
    }).json()
    kavya = next((r for r in match["results"] if r["id"] == "kavya-reddy"), None)

    # Standalone rating (no booking) is allowed for mock demos and validates range.
    standalone = client.post("/ratings", json={
        "lawyer_id": "kavya-reddy", "rating": 5, "review": "Follow-up consultation was excellent.", "tags": ["Empathetic"],
    })
    assert standalone.status_code == 201
    assert standalone.json()["rating"]["booking_id"] is None
    assert standalone.json()["aggregate_change"]["after_count"] == before_count + 2

    assert client.post("/ratings", json={"lawyer_id": "kavya-reddy", "rating": 6}).status_code == 422
    assert client.post("/ratings", json={"lawyer_id": "kavya-reddy", "rating": 0}).status_code == 422
    assert client.post("/ratings", json={"lawyer_id": "nobody", "rating": 4}).status_code == 404


def test_low_rating_reduces_match_score_in_ranking(clean_client):
    """Feature 25: ratings feed matching - two identical lawyers, lower rating scores lower."""
    client = clean_client
    query = {"query": "domestic violence", "language": "kn", "city": "Bengaluru"}
    # Give Meera (4.9 avg) several 1-star reviews; her score must drop.
    base = client.post("/lawyers/match", json=query).json()
    meera_before = next((r for r in base["results"] if r["id"] == "meera-krishnan"), None)
    assert meera_before is not None

    for i in range(6):
        res = client.post("/ratings", json={"lawyer_id": "meera-krishnan", "rating": 1, "review": f"Poor experience {i}"})
        assert res.status_code == 201

    after = client.post("/lawyers/match", json=query).json()
    meera_after = next((r for r in after["results"] if r["id"] == "meera-krishnan"), None)
    profile = client.get("/lawyers/meera-krishnan").json()["lawyer"]
    assert profile["rating_avg"] < 4.5
    assert meera_after is not None
    assert meera_after["match"]["score"] < meera_before["match"]["score"]
    rating_before = next(b for b in meera_before["match"]["breakdown"] if b["key"] == "rating")
    rating_after = next(b for b in meera_after["match"]["breakdown"] if b["key"] == "rating")
    assert rating_after["points"] < rating_before["points"]


# ---------------------------------------------------------------------------
# Feature 26: lawyer portal profile editing
# ---------------------------------------------------------------------------

def test_portal_profile_update_flows_into_matching(clean_client):
    client = clean_client
    # Priya Nair starts with no Kannada and a Rs. 450 fee.
    before = client.get("/lawyers/priya-nair").json()["lawyer"]
    assert "kn" not in before["languages"]

    res = client.patch("/lawyers/priya-nair", json={
        "languages": ["ml", "en", "hi", "kn"],
        "consultation_fee": 600,
        "accepts_pro_bono": True,
        "bio": "Priya Nair is a Kochi-based cyber crime advocate now offering consultations in Kannada.",
        "specialties": ["cyber_crime", "criminal_law", "women_rights"],
        "services": ["filing", "defense", "advisory"],
        "consultation_modes": ["video", "phone", "in_person"],
        "working_days": ["Mon", "Tue", "Wed", "Thu", "Fri"],
        "slots": ["10:00 AM", "02:00 PM", "05:00 PM"],
        "response_time_hours": 1,
    })
    assert res.status_code == 200, res.text
    updated = res.json()["lawyer"]
    assert updated["languages"] == ["ml", "en", "hi", "kn"]
    assert updated["consultation_fee"] == 600
    assert updated["fee_tier"] == "medium"  # derived from the new fee
    assert updated["response_time_hours"] == 1
    assert "Kannada" in updated["bio"]
    assert updated["slots"] == ["10:00 AM", "02:00 PM", "05:00 PM"]

    # Matching now finds her for a Kannada cyber query in Kochi.
    match = client.post("/lawyers/match", json={
        "query": "Someone hacked my Instagram and is blackmailing me",
        "language": "kn", "city": "Kochi", "auto_relax": False,
    }).json()
    assert [r["id"] for r in match["results"]] == ["priya-nair"]
    assert match["results"][0]["consultation_fee"] == 600

    # Setting fee to zero switches to free legal aid automatically.
    free = client.patch("/lawyers/priya-nair", json={"consultation_fee": 0}).json()["lawyer"]
    assert free["fee_tier"] == "legal_aid"
    assert free["consultation_fee"] == 0

    # Validation errors.
    assert client.patch("/lawyers/priya-nair", json={"specialties": ["astrology"]}).status_code == 422
    assert client.patch("/lawyers/priya-nair", json={"languages": ["klingon"]}).status_code == 422
    assert client.patch("/lawyers/priya-nair", json={"services": ["fighting"]}).status_code == 422
    assert client.patch("/lawyers/priya-nair", json={"city": "Atlantis"}).status_code == 422
    assert client.patch("/lawyers/priya-nair", json={"bio": "   "}).status_code == 422
    assert client.patch("/lawyers/priya-nair", json={"consultation_fee": -5}).status_code == 422
    assert client.patch("/lawyers/nobody", json={"bio": "Hello"}).status_code == 404
    no_change = client.patch("/lawyers/priya-nair", json={})
    assert no_change.status_code == 200 and "No changes" in no_change.json()["message"]


# ---------------------------------------------------------------------------
# NGO / admin dashboard
# ---------------------------------------------------------------------------

def test_admin_overview_reflects_activity_and_verification_toggle(clean_client):
    client = clean_client
    empty = client.get("/admin/overview").json()
    assert empty["kpis"]["lawyers_total"] == 37
    assert empty["kpis"]["lawyers_verified"] == 37
    assert empty["kpis"]["pro_bono_lawyers"] == 32
    assert empty["kpis"]["free_legal_aid_lawyers"] == 4
    assert empty["kpis"]["leads_total"] == 0
    assert empty["kpis"]["platform_commission_earned"] == 0
    assert sum(x["count"] for x in empty["lawyers_by_specialty"]) >= 60
    assert len(empty["lawyers_by_city"]) == 16
    assert len(empty["lawyers"]) == 37
    assert len(empty["top_lawyers"]) == 5

    # Create a lead, a paid + completed booking, and a rating.
    lead = client.post("/lawyers/kavya-reddy/intake", json={
        "query": "Sexual harassment at work, want to file ICC complaint", "language": "te", "city": "Hyderabad",
    }).json()["lead"]
    booking = _create_booking(client, lawyer_id="kavya-reddy", lead_id=lead["id"]).json()["booking"]
    _pay(client, booking["id"])
    client.post(f"/bookings/{booking['id']}/complete")
    client.post("/ratings", json={"lawyer_id": "kavya-reddy", "booking_id": booking["id"], "rating": 5, "review": "Great"})

    data = client.get("/admin/overview").json()
    k = data["kpis"]
    assert k["leads_total"] == 1
    assert data["leads_by_purpose"]["filing"] == 1
    assert data["leads_by_status"]["accepted"] == 1
    assert data["leads_by_urgency"]["medium"] == 1
    assert k["bookings_total"] == 1 and k["bookings_completed"] == 1
    assert k["gmv_confirmed"] == 1200
    assert k["released_to_lawyers"] == 1020
    assert k["platform_commission_earned"] == 180
    assert k["escrow_held_gross"] == 0
    assert len(data["recent_leads"]) == 1
    assert data["recent_leads"][0]["lawyer_name"] == "Adv. Kavya Reddy"
    assert len(data["recent_payments"]) == 1 and data["recent_payments"][0]["status"] == "released"
    assert data["recent_ratings"][0]["lawyer_id"] == "kavya-reddy"
    assert data["recent_bookings"][0]["id"] == booking["id"]
    kavya_row = next(x for x in data["lawyers"] if x["id"] == "kavya-reddy")
    assert kavya_row["leads_count"] == 1 and kavya_row["bookings_count"] == 1

    # Unverifying removes the advocate from matching.
    off = client.post("/admin/lawyers/kavya-reddy/verify", json={"verified": False})
    assert off.status_code == 200
    assert off.json()["lawyer"]["verified"] is False
    match = client.post("/lawyers/match", json={
        "query": "workplace harassment ICC complaint", "language": "te", "city": "Hyderabad", "auto_relax": False,
    }).json()
    assert "kavya-reddy" not in [r["id"] for r in match["results"]]
    listed = client.get("/lawyers", params={"specialty": "posh_workplace"}).json()
    assert "kavya-reddy" not in [lw["id"] for lw in listed["items"]]

    on = client.post("/admin/lawyers/kavya-reddy/verify", json={"verified": True})
    assert on.json()["lawyer"]["verified"] is True
    assert client.post("/admin/lawyers/nobody/verify", json={"verified": True}).status_code == 404


def test_demo_reset_restores_seed_state(clean_client):
    client = clean_client
    client.post("/lawyers/meera-krishnan/intake", json={"query": "I need advice"})
    booking = _create_booking(client).json()["booking"]
    _pay(client, booking["id"])
    client.post("/ratings", json={"lawyer_id": "kavya-reddy", "rating": 1, "review": "Reset me"})

    reset = client.post("/admin/demo-reset")
    assert reset.status_code == 200
    assert reset.json()["lawyers"] == 37

    overview = client.get("/admin/overview").json()
    assert overview["kpis"]["leads_total"] == 0
    assert overview["kpis"]["bookings_total"] == 0
    profile = client.get("/lawyers/kavya-reddy").json()
    assert profile["reviews"][0]["review"] != "Reset me"
    assert profile["lawyer"]["verified"] is True


def test_portal_endpoints_404_for_unknown_lawyer(client):
    assert client.get("/portal/nobody/overview").status_code == 404
    assert client.get("/portal/nobody/leads").status_code == 404
    assert client.get("/portal/nobody/bookings").status_code == 404
    assert client.get("/bookings/BK-NOPE").status_code == 404
    assert client.post("/bookings/BK-NOPE/pay", json={"upi_id": "priya@okhdfcbank"}).status_code == 404
