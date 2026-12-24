"""Seed data: 37 fictional, verified advocates across 16 Indian cities.

All names, firms, phone numbers, Bar Council numbers and reviews are demo data.
No real advocate or client is represented.

Run:  python -m app.seed --reset     (from the backend/ folder)
"""

from __future__ import annotations

import json
import random
import sys
from datetime import datetime, timedelta, timezone
from typing import Any

from . import taxonomy as tx
from .db import get_conn, get_db_path, init_db

STATE_COUNCIL: dict[str, str] = {
    "Delhi": "Bar Council of Delhi",
    "Maharashtra": "Bar Council of Maharashtra & Goa",
    "Karnataka": "Karnataka State Bar Council",
    "Tamil Nadu": "Bar Council of Tamil Nadu & Puducherry",
    "West Bengal": "Bar Council of West Bengal",
    "Telangana": "Bar Council of Telangana",
    "Uttar Pradesh": "Bar Council of Uttar Pradesh",
    "Rajasthan": "Bar Council of Rajasthan",
    "Gujarat": "Bar Council of Gujarat",
    "Bihar": "Bar Council of Bihar",
    "Madhya Pradesh": "State Bar Council of Madhya Pradesh",
    "Kerala": "Bar Council of Kerala",
    "Chandigarh": "Bar Council of Punjab & Haryana",
    "Odisha": "Odisha State Bar Council",
    "Assam": "Bar Council of Assam, Nagaland, Mizoram, Manipur and Tripura",
}

STATE_CODE: dict[str, str] = {
    "Delhi": "DEL", "Maharashtra": "MH", "Karnataka": "KAR", "Tamil Nadu": "TN",
    "West Bengal": "WB", "Telangana": "TS", "Uttar Pradesh": "UP", "Rajasthan": "RJ",
    "Gujarat": "GJ", "Bihar": "BR", "Madhya Pradesh": "MP", "Kerala": "KL",
    "Chandigarh": "PB", "Odisha": "OD", "Assam": "AS",
}

CITY_COURTS: dict[str, list[str]] = {
    "Delhi": ["Delhi High Court", "Tis Hazari District Court", "Karkardooma District Court"],
    "Mumbai": ["Bombay High Court", "Mumbai City Civil & Sessions Court"],
    "Pune": ["Bombay High Court", "District Court, Pune", "Family Court, Pune"],
    "Bengaluru": ["Karnataka High Court", "Bengaluru City Civil Court"],
    "Chennai": ["Madras High Court", "Chennai Family Court"],
    "Kolkata": ["Calcutta High Court", "City Civil Court, Kolkata"],
    "Hyderabad": ["Telangana High Court", "City Civil Court, Hyderabad"],
    "Lucknow": ["Allahabad High Court (Lucknow Bench)", "Family Court, Lucknow"],
    "Jaipur": ["Rajasthan High Court", "District Court, Jaipur"],
    "Ahmedabad": ["Gujarat High Court", "City Civil Court, Ahmedabad"],
    "Patna": ["Patna High Court", "Family Court, Patna"],
    "Bhopal": ["Madhya Pradesh High Court", "District Court, Bhopal"],
    "Kochi": ["Kerala High Court", "Family Court, Ernakulam"],
    "Chandigarh": ["Punjab & Haryana High Court", "District Court, Chandigarh"],
    "Bhubaneswar": ["Orissa High Court", "Family Court, Bhubaneswar"],
    "Guwahati": ["Gauhati High Court", "District Court, Kamrup"],
}

SPECIALTY_BLURB: dict[str, str] = {
    "domestic_violence": "domestic violence protection, residence orders and safety planning under the PWDVA, 2005",
    "family_law": "divorce, separation, maintenance and matrimonial disputes",
    "dowry": "dowry prohibition complaints and recovery of stridhan",
    "posh_workplace": "POSH workplace harassment complaints and Internal Committee proceedings",
    "labour_employment": "unpaid wages, wrongful termination, maternity benefits and workplace rights",
    "criminal_defense": "bail, anticipatory bail and criminal trial defence",
    "criminal_law": "FIRs, criminal complaints and victim representation",
    "cyber_crime": "online stalking, morphed images, hacking and cyber fraud",
    "property_inheritance": "daughters' inheritance, partition and succession disputes",
    "women_rights": "women's constitutional rights and gender justice matters",
    "mediation_adr": "family and court-annexed mediation, conciliation and Lok Adalat settlements",
    "child_rights": "child custody, guardianship and POCSO matters",
    "legal_aid": "free legal aid through DLSA and NALSA panel representation",
}

SERVICE_BLURB: dict[str, str] = {
    "advisory": "legal advice",
    "mediation": "mediation",
    "filing": "filing and drafting",
    "defense": "defence and bail",
}


def L(
    id: str, name: str, firm: str, city: str, languages: list[str], specialties: list[str],
    services: list[str], fee: int, pro_bono: bool, years: int, cases: int, response: int,
    rep: float,
) -> dict[str, Any]:
    return {
        "id": id, "name": name, "firm": firm, "city": city, "languages": languages,
        "specialties": specialties, "services": services, "consultation_fee": fee,
        "accepts_pro_bono": pro_bono, "years_experience": years, "cases_handled": cases,
        "response_time_hours": response, "rep": rep,
    }


ROSTER: list[dict[str, Any]] = [
    L("meera-krishnan", "Adv. Meera Krishnan", "Krishnan & Associates", "Bengaluru",
      ["en", "kn", "hi", "ta"], ["domestic_violence", "family_law", "mediation_adr"],
      ["advisory", "mediation", "filing"], 1200, True, 16, 940, 2, 4.9),
    L("ananya-sharma", "Adv. Ananya Sharma", "Sharma Legal Aid Chambers", "Delhi",
      ["hi", "en", "pa"], ["domestic_violence", "dowry", "women_rights"],
      ["advisory", "filing", "defense"], 1000, True, 12, 720, 3, 4.8),
    L("farah-siddiqui", "Adv. Farah Siddiqui", "Siddiqui Law Practice", "Lucknow",
      ["hi", "ur", "en"], ["family_law", "dowry", "women_rights"],
      ["advisory", "filing", "mediation"], 500, True, 9, 410, 4, 4.7),
    L("kavya-reddy", "Adv. Kavya Reddy", "Reddy Workplace Law", "Hyderabad",
      ["te", "en", "hi"], ["posh_workplace", "labour_employment", "women_rights"],
      ["advisory", "filing", "mediation"], 1200, True, 11, 530, 3, 4.8),
    L("ritu-bansal", "Adv. Ritu Bansal", "Bansal & Co. Advocates", "Delhi",
      ["hi", "en"], ["posh_workplace", "labour_employment"],
      ["advisory", "filing"], 2200, True, 15, 880, 2, 4.9),
    L("sneha-deshmukh", "Adv. Sneha Deshmukh", "Deshmukh Cyber Law Chambers", "Pune",
      ["mr", "hi", "en"], ["cyber_crime", "criminal_law", "women_rights"],
      ["filing", "advisory", "defense"], 900, True, 8, 360, 2, 4.6),
    L("priya-nair", "Adv. Priya Nair", "Nair Legal Clinic", "Kochi",
      ["ml", "en", "hi"], ["cyber_crime", "criminal_law"],
      ["filing", "defense", "advisory"], 450, True, 7, 290, 3, 4.7),
    L("ayesha-khan", "Adv. Ayesha Khan", "Awaaz Legal", "Mumbai",
      ["hi", "ur", "mr", "en"], ["domestic_violence", "dowry", "family_law"],
      ["advisory", "filing", "mediation"], 500, True, 10, 610, 2, 4.8),
    L("tanvi-bhatt", "Adv. Tanvi Bhatt", "Bhatt Property & Family Law", "Ahmedabad",
      ["gu", "hi", "en"], ["property_inheritance", "family_law", "women_rights"],
      ["advisory", "filing", "mediation"], 1100, True, 13, 640, 4, 4.6),
    L("nandini-rao", "Adv. Nandini Rao", "Rao Criminal Law Associates", "Bengaluru",
      ["kn", "en", "hi"], ["criminal_defense", "criminal_law"],
      ["defense", "filing", "advisory"], 2500, False, 18, 1250, 3, 4.7),
    L("shalini-verma", "Adv. Shalini Verma", "Verma Defence Chambers", "Delhi",
      ["hi", "en"], ["criminal_defense", "criminal_law"],
      ["defense", "advisory"], 1500, True, 14, 1020, 2, 4.8),
    L("gargi-chatterjee", "Adv. Gargi Chatterjee", "Chatterjee Legal Practice", "Kolkata",
      ["bn", "hi", "en"], ["domestic_violence", "women_rights", "criminal_law"],
      ["filing", "advisory", "defense"], 500, True, 11, 560, 3, 4.9),
    L("manpreet-kaur", "Adv. Manpreet Kaur", "Kaur & Kaur Law Office", "Chandigarh",
      ["pa", "hi", "en"], ["family_law", "dowry", "domestic_violence"],
      ["advisory", "mediation", "filing"], 800, True, 9, 430, 3, 4.7),
    L("lakshmi-iyer", "Adv. Lakshmi Iyer", "Iyer Matrimonial Chambers", "Chennai",
      ["ta", "en"], ["family_law", "child_rights", "mediation_adr"],
      ["advisory", "mediation", "filing"], 1800, True, 17, 880, 4, 4.8),
    L("rukmini-devi", "Adv. Rukmini Devi", "Bihar Women's Legal Aid Centre", "Patna",
      ["hi", "en"], ["domestic_violence", "dowry", "women_rights"],
      ["filing", "advisory"], 0, True, 12, 760, 6, 4.6),
    L("zoya-sheikh", "Adv. Zoya Sheikh", "Sheikh Legal Aid Chambers", "Bhopal",
      ["hi", "ur", "en"], ["women_rights", "family_law", "legal_aid", "child_rights"],
      ["advisory", "filing", "mediation"], 0, True, 8, 520, 5, 4.5),
    L("deepa-joshi", "Adv. Deepa Joshi", "Joshi Property Law", "Jaipur",
      ["hi", "en"], ["property_inheritance", "family_law"],
      ["advisory", "filing", "mediation"], 900, True, 12, 510, 3, 4.6),
    L("pooja-chauhan", "Adv. Pooja Chauhan", "Awadh Legal Support", "Lucknow",
      ["hi", "en"], ["posh_workplace", "labour_employment", "legal_aid"],
      ["advisory", "filing", "mediation"], 400, True, 6, 210, 3, 4.5),
    L("indumati-menon", "Adv. Indumati Menon", "Kerala Legal Aid Collective", "Kochi",
      ["ml", "en", "hi"], ["legal_aid", "women_rights", "family_law"],
      ["advisory", "filing", "mediation"], 0, True, 20, 1400, 6, 4.9),
    L("ritika-sood", "Adv. Ritika Sood", "Sood Mediation Chambers", "Mumbai",
      ["hi", "en", "mr"], ["mediation_adr", "family_law"],
      ["mediation", "advisory"], 2000, True, 15, 620, 3, 4.8),
    L("swati-kulkarni", "Adv. Swati Kulkarni", "Kulkarni Family Solutions", "Pune",
      ["mr", "hi", "en"], ["mediation_adr", "family_law", "dowry"],
      ["mediation", "advisory", "filing"], 1000, True, 10, 470, 3, 4.6),
    L("heena-patel", "Adv. Heena Patel", "Patel Cyber & Women's Legal", "Ahmedabad",
      ["gu", "hi", "en"], ["cyber_crime", "women_rights"],
      ["advisory", "filing", "defense"], 500, True, 7, 240, 2, 4.5),
    L("aruna-pandey", "Adv. Aruna Pandey", "Pandey Family Law Chambers", "Bhopal",
      ["hi", "en"], ["child_rights", "family_law"],
      ["advisory", "filing", "mediation"], 700, True, 9, 340, 4, 4.7),
    L("bhavna-singh", "Adv. Bhavna Singh", "Singh Workplace Advocates", "Delhi",
      ["hi", "en"], ["posh_workplace", "labour_employment", "women_rights"],
      ["advisory", "filing", "mediation"], 1400, False, 10, 480, 3, 4.6),
    L("arjun-mehta", "Adv. Arjun Mehta", "Mehta Criminal Defence LLP", "Mumbai",
      ["en", "hi", "mr"], ["criminal_defense", "criminal_law", "cyber_crime"],
      ["defense", "advisory"], 3000, False, 19, 1600, 4, 4.7),
    L("rohit-deshmukh", "Adv. Rohit Deshmukh", "Deshmukh Property & Legal", "Pune",
      ["mr", "hi", "en"], ["property_inheritance", "family_law", "criminal_law"],
      ["advisory", "filing", "defense"], 1200, True, 13, 710, 4, 4.5),
    L("vikram-rathore", "Adv. Vikram Rathore", "Rathore Defence Chambers", "Jaipur",
      ["hi", "en"], ["criminal_law", "criminal_defense"],
      ["defense", "filing"], 1500, False, 16, 980, 3, 4.3),
    L("sameer-qureshi", "Adv. Sameer Qureshi", "Qureshi Legal Associates", "Hyderabad",
      ["ur", "hi", "te", "en"], ["criminal_law", "cyber_crime"],
      ["filing", "defense", "advisory"], 500, True, 9, 390, 3, 4.6),
    L("karthik-subramanian", "Adv. Karthik Subramanian", "Subramanian Workplace Law", "Chennai",
      ["ta", "en", "hi"], ["posh_workplace", "labour_employment"],
      ["advisory", "filing", "mediation"], 1300, True, 11, 460, 3, 4.5),
    L("aditya-sen", "Adv. Aditya Sen", "Sen Cyber & Criminal Law", "Kolkata",
      ["bn", "hi", "en"], ["cyber_crime", "criminal_defense"],
      ["defense", "filing", "advisory"], 1000, True, 8, 330, 4, 4.4),
    L("nikhil-kulkarni", "Adv. Nikhil Kulkarni", "Kulkarni Mediation & Property", "Bengaluru",
      ["kn", "mr", "hi", "en"], ["property_inheritance", "mediation_adr", "family_law"],
      ["mediation", "advisory", "filing"], 1700, False, 14, 590, 4, 4.4),
    L("imran-shaikh", "Adv. Imran Shaikh", "Deccan Legal Aid Trust", "Hyderabad",
      ["hi", "ur", "te", "en"], ["legal_aid", "women_rights", "labour_employment"],
      ["advisory", "filing"], 0, True, 15, 1100, 5, 4.8),
    L("anjali-gokhale", "Adv. Anjali Gokhale", "Gokhale Women's Legal Practice", "Pune",
      ["mr", "hi", "en"], ["dowry", "domestic_violence", "legal_aid"],
      ["filing", "defense", "advisory"], 500, True, 8, 350, 3, 4.7),
    L("simran-gill", "Adv. Simran Gill", "Gill Cyber & Workplace Law", "Delhi",
      ["pa", "hi", "en"], ["cyber_crime", "posh_workplace"],
      ["advisory", "filing"], 1100, True, 7, 230, 2, 4.6),
    L("sasmita-mohanty", "Adv. Sasmita Mohanty", "Utkal Legal Aid Centre", "Bhubaneswar",
      ["or", "hi", "bn", "en"], ["domestic_violence", "women_rights", "legal_aid"],
      ["filing", "advisory", "mediation"], 400, True, 9, 380, 4, 4.6),
    L("junmoni-bora", "Adv. Junmoni Bora", "Bora Legal Chambers", "Guwahati",
      ["as", "hi", "bn", "en"], ["domestic_violence", "dowry", "child_rights"],
      ["filing", "advisory"], 500, True, 8, 260, 4, 4.5),
    L("aparna-saxena", "Adv. Aparna Saxena", "Saxena Family & Mediation Chambers", "Delhi",
      ["hi", "en"], ["family_law", "child_rights", "mediation_adr"],
      ["advisory", "mediation", "filing"], 1200, True, 11, 520, 3, 4.7),
]

REVIEWER_NAMES: list[str] = [
    "Priya S.", "Aarti M.", "Sunita K.", "Neha R.", "Kavita J.", "Meena T.",
    "Shalini B.", "Rekha P.", "Farida A.", "Anjali D.", "Ritu V.", "Sneha G.",
    "Pooja N.", "Deepa L.", "Nisha C.", "Geeta H.", "Anonymous", "R. K.",
    "S. Iyer", "M. Devi", "Zoya F.", "Lata W.", "Bhavna P.", "Kiran S.",
    "Manisha V.", "Divya T.", "Roshni A.", "Komal B.", "Anonymous", "N. Das",
]

GENERIC_REVIEWS: list[str] = [
    "Explained every step in simple language and never made me feel judged.",
    "Responded on WhatsApp within the hour and shared a clear checklist.",
    "Very patient during the first consultation. I finally understood my options.",
    "Helped me draft my complaint and told me exactly which documents to carry.",
    "Practical, calm and honest about what could and could not be done.",
    "The intake summary I shared saved a lot of repetitive explanation.",
    "Guided me through the filing process without pushing me toward court.",
    "Respectful, punctual and thorough. Highly recommended for women seeking help.",
    "Answered all my follow-up questions and explained the next hearing clearly.",
    "Made a stressful situation feel manageable. Fees were transparent from the start.",
    "Referred me to a legal aid centre for the part of my matter outside their practice.",
    "Clear about timelines and never over-promised. I felt heard.",
    "Explained the difference between mediation and going to court very patiently.",
    "Quick to spot the urgency in my case and told me about the helpline too.",
    "Detailed, empathetic and always replied to messages the same day.",
    "Took the time to read my documents before the call and gave focused advice.",
    "Honest about the strengths and weaknesses of my case from day one.",
    "Very supportive during a difficult time and kept everything confidential.",
]

SPECIALTY_REVIEWS: dict[str, list[str]] = {
    "domestic_violence": [
        "Helped me understand protection orders and residence rights under the PWDVA.",
        "Walked me through a safety plan and the documents needed for a DIR.",
        "Handled my protection order hearing with sensitivity and preparation.",
    ],
    "family_law": [
        "Explained divorce options, maintenance and custody in plain terms.",
        "Guided me through a mutual consent separation without unnecessary litigation.",
        "Helped me file for maintenance and prepared me for the first hearing.",
    ],
    "dowry": [
        "Explained how to list dowry demands and stridhan in my complaint.",
        "Supported me while I recorded the dowry demands and filed the complaint.",
    ],
    "posh_workplace": [
        "Helped me write a clear POSH complaint to the Internal Committee.",
        "Explained my rights during the ICC inquiry and protected me from retaliation.",
        "Advised me on evidence to keep for my workplace harassment complaint.",
    ],
    "labour_employment": [
        "Recovered my unpaid salary after a well-drafted legal notice.",
        "Explained maternity benefits and helped me respond to my employer.",
    ],
    "criminal_defense": [
        "Secured anticipatory bail for my brother and explained every condition.",
        "Prepared us calmly for the police questioning and bail hearing.",
    ],
    "criminal_law": [
        "Helped me file a clear police complaint when the station refused at first.",
        "Accompanied me through the FIR process and kept me updated on every date.",
    ],
    "cyber_crime": [
        "Helped me report a fake profile and get the obscene content taken down.",
        "Guided me through the cybercrime portal complaint and evidence preservation.",
    ],
    "property_inheritance": [
        "Asserted my share in my father's property and explained the partition route.",
        "Explained how to get mutation records and negotiate a fair family settlement.",
    ],
    "women_rights": [
        "Explained my constitutional rights and connected me to a legal aid panel.",
        "Very clear about the options when several laws applied to my situation.",
    ],
    "mediation_adr": [
        "Helped us reach a written settlement without dragging the family to trial.",
        "Conducted the joint session fairly and kept both sides calm.",
    ],
    "child_rights": [
        "Focused on my child's wellbeing and explained custody and visitation clearly.",
        "Helped me get interim custody and a clear visitation schedule.",
    ],
    "legal_aid": [
        "Provided free legal aid through the DLSA panel without any cost to me.",
        "As a pro-bono client I received the same attention as any paying client.",
    ],
}

REVIEW_TAGS: list[str] = [
    "Clear explanation", "Empathetic", "Quick response", "Practical next steps",
    "Good with paperwork", "Patient listener", "Transparent fees", "Confidential",
]


def _fee_tier(fee: int) -> str:
    if fee <= 0:
        return "legal_aid"
    if fee <= 500:
        return "low"
    if fee <= 1500:
        return "medium"
    return "high"


def _build_bio(person: dict[str, Any], courts: list[str]) -> str:
    first = person["name"].replace("Adv. ", "").split(" ")[0]
    top_specs = person["specialties"][:2]
    blurbs = [SPECIALTY_BLURB[s] for s in top_specs]
    if len(blurbs) == 1:
        focus = blurbs[0]
    else:
        focus = f"{blurbs[0]} and {blurbs[1]}"
    services = ", ".join(SERVICE_BLURB[s] for s in person["services"])
    langs = ", ".join(tx.LANGUAGES[c] for c in person["languages"])
    return (
        f"{first} is a {person['city']}-based advocate with {person['years_experience']} years "
        f"of experience at {person['firm']}. Practice focuses on {focus}. "
        f"Appears before the {courts[0]} and {courts[1]}. Speaks {langs}. "
        f"Consultations are offered for {services}."
    )


def _ratings_for(rep: float, count: int, rng: random.Random) -> list[int]:
    """Build `count` integer stars in {4,5} (exactly rep*count where possible)."""
    total = round(rep * count)
    base = 4 * count
    diff = max(-count, min(count, total - base))
    stars = [4] * count
    indices = list(range(count))
    rng.shuffle(indices)
    if diff > 0:
        for i in indices[:diff]:
            stars[i] = 5
    elif diff < 0:
        for i in indices[:-diff]:
            stars[i] = 3
    rng.shuffle(stars)
    return stars


def build_seed_rows(now: datetime | None = None) -> tuple[list[dict[str, Any]], list[dict[str, Any]], list[dict[str, Any]]]:
    """Return (lawyer rows, rating rows, stats) ready for insertion."""
    now = now or datetime.now(timezone.utc)
    rng = random.Random(20260404)

    lawyer_rows: list[dict[str, Any]] = []
    rating_rows: list[dict[str, Any]] = []
    all_reviews_used: set[tuple[str, str]] = set()

    for idx, p in enumerate(ROSTER):
        state = tx.CITIES[p["city"]]
        courts = CITY_COURTS[p["city"]]
        fee = p["consultation_fee"]
        tier = _fee_tier(fee)
        digits = f"9190001{idx + 1:05d}"
        local = p["name"].replace("Adv. ", "").lower().replace(" ", ".")
        p["phone"] = f"+91 90001 {idx + 1:05d}"
        phone_link = f"+{digits}"

        if idx % 4 == 0:
            modes = ["video", "phone"]
        elif idx % 5 == 0:
            modes = ["phone", "in_person"]
        elif tier == "legal_aid":
            modes = ["phone", "in_person"]
        else:
            modes = ["video", "phone", "in_person"]

        if idx % 4 == 0:
            days = ["Mon", "Tue", "Wed", "Thu", "Fri"]
        elif idx % 5 == 0:
            days = ["Tue", "Wed", "Thu", "Fri", "Sat"]
        else:
            days = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]

        if idx % 3 == 0:
            slots = ["11:00 AM", "12:30 PM", "04:00 PM", "06:00 PM"]
        elif idx % 3 == 1:
            slots = ["09:30 AM", "11:00 AM", "02:30 PM", "04:30 PM"]
        else:
            slots = ["10:00 AM", "11:30 AM", "03:00 PM", "05:00 PM"]

        lawyer_rows.append({
            "id": p["id"],
            "name": p["name"],
            "firm": p["firm"],
            "bio": _build_bio(p, courts),
            "city": p["city"],
            "state": state,
            "courts": courts,
            "languages": p["languages"],
            "specialties": p["specialties"],
            "services": p["services"],
            "consultation_modes": modes,
            "working_days": days,
            "slots": slots,
            "fee_tier": tier,
            "consultation_fee": fee,
            "accepts_pro_bono": bool(p["accepts_pro_bono"]),
            "years_experience": p["years_experience"],
            "cases_handled": p["cases_handled"],
            "response_time_hours": p["response_time_hours"],
            "whatsapp": phone_link,
            "phone": phone_link,
            "email": f"{local}@shelaw-demo.in",
            "bar_council_state": STATE_COUNCIL[state],
            "bar_reg_no": f"{STATE_CODE[state]}/{now.year - p['years_experience']}/{1000 + (idx * 137) % 9000:04d} (demo)",
            "verified": True,
            "created_at": (now - timedelta(days=420 + idx * 11)).isoformat(),
        })

        # Seeded reviews: deterministic count 6..14, exact target average.
        count = 6 + (idx * 5) % 9
        stars = _ratings_for(p["rep"], count, rng)

        pool = list(GENERIC_REVIEWS)
        for spec in p["specialties"][:2]:
            pool.extend(SPECIALTY_REVIEWS.get(spec, []))
        rng.shuffle(pool)

        for j, star in enumerate(stars):
            review = _make_unique_review(pool, all_reviews_used, p["id"], j)
            n_tags = 1 + ((idx + j) % 2)
            tags = rng.sample(REVIEW_TAGS, k=n_tags)
            reviewer = REVIEWER_NAMES[(idx * 7 + j * 3) % len(REVIEWER_NAMES)]
            days_ago = 8 + ((idx * 37 + j * 53) % 500)
            rating_rows.append({
                "lawyer_id": p["id"],
                "booking_id": None,
                "reviewer_name": reviewer,
                "rating": star,
                "review": review,
                "tags": tags,
                "created_at": (now - timedelta(days=days_ago, hours=(idx + j) % 20)).isoformat(),
            })

    return lawyer_rows, rating_rows, []


def _make_unique_review(pool: list[str], used: set[tuple[str, str]], lawyer_id: str, j: int) -> str:
    for text in pool:
        if (lawyer_id, text) not in used:
            used.add((lawyer_id, text))
            return text
    # Pool exhausted for this lawyer: repeat a pool line with a unique suffix.
    base = pool[j % len(pool)]
    return f"{base} (Consultation {j + 1})"


def _insert(conn, table: str, row: dict[str, Any], json_fields: tuple[str, ...] = ()) -> None:
    data = dict(row)
    for field in json_fields:
        if field in data and not isinstance(data[field], str):
            data[field] = json.dumps(data[field], ensure_ascii=False)
    cols = ", ".join(data.keys())
    placeholders = ", ".join(["?"] * len(data))
    conn.execute(f"INSERT INTO {table} ({cols}) VALUES ({placeholders})", list(data.values()))


def seed_database(force: bool = False) -> dict[str, int]:
    """Insert lawyers + seeded reviews and recompute aggregates."""
    with get_conn() as conn:
        existing = conn.execute("SELECT COUNT(*) AS c FROM lawyers").fetchone()["c"]
        if existing and not force:
            return {"lawyers": existing, "ratings": conn.execute("SELECT COUNT(*) AS c FROM ratings").fetchone()["c"]}
        if force:
            for table in ("payments", "bookings", "ratings", "leads", "lawyers"):
                conn.execute(f"DELETE FROM {table}")
            conn.execute("DELETE FROM sqlite_sequence WHERE name = 'ratings'")

        lawyer_rows, rating_rows, _ = build_seed_rows()

        for row in lawyer_rows:
            _insert(
                conn, "lawyers", row,
                json_fields=("courts", "languages", "specialties", "services",
                             "consultation_modes", "working_days", "slots"),
            )
        for row in rating_rows:
            _insert(conn, "ratings", row, json_fields=("tags",))

        conn.execute(
            """
            UPDATE lawyers SET
              rating_avg = COALESCE((SELECT ROUND(AVG(rating), 2) FROM ratings r WHERE r.lawyer_id = lawyers.id), 0),
              rating_count = COALESCE((SELECT COUNT(*) FROM ratings r WHERE r.lawyer_id = lawyers.id), 0)
            """
        )
        return {"lawyers": len(lawyer_rows), "ratings": len(rating_rows)}


def main() -> None:
    if "--reset" in sys.argv:
        init_db(reset=True)
        stats = seed_database(force=True)
    else:
        init_db(reset=False)
        stats = seed_database(force=False)
    print(f"Seeded SheLaw database at {get_db_path()}")
    print(json.dumps(stats))


if __name__ == "__main__":
    main()
