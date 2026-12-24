# SheLaw · Lawyer Matching (Features 20–27)

A standalone, end-to-end implementation of **Member 4's slice** from the SheLaw HackRush 2026 build plan: finding the right lawyer for a woman's situation, explaining why each advocate matches, and taking her all the way through intake, booking, mock UPI escrow, a completed consultation and a review that feeds back into matching.

> **This is legal information, not legal advice.** Every advocate, firm, review, phone number, Bar Council registration number and payment in this project is fictional or simulated. No real lawyer is contacted, no real money moves and no real UPI network is used.

---

## 1. What is built (Features 20–27)

| # | Feature (from the plan) | What this project does | Where to see it |
|---|---|---|---|
| 20 | **Purpose classification** — advisory, mediation, filing or defense; legal aid vs private | Keyword/pattern classifier with confidence, trigger words and an override. Detects legal-aid cues ("cannot afford a lawyer") and switches the budget to ₹0, prioritising pro-bono / legal-aid advocates. | `/match` (classification panel), `POST /lawyers/classify`, `POST /lawyers/match` |
| 21 | **Specialty taxonomy** — issue-to-specialty mapping | 4 purposes, 13 specialties, 13 issue areas, 13 languages, 16 cities. Each issue tag maps to weighted specialties; a story can detect several issues. | `/match`, `GET /taxonomy` |
| 22 | **Filters** — language, location, fee tier, pro-bono | Hard filters for verified status, purpose handled, language, city (widens to state → India), budget (widens by 25% only when a positive budget was set) and pro-bono. Widening happens only if fewer than 3 *relevant* advocates remain, and every relaxation is reported. | `/match` preferences panel, `/lawyers` directory filters |
| 23 | **Top 3 recommendations** — match score and profile preview | Explainable score out of 100 with a per-criterion breakdown, reasons list, badges, relaxed-filter labels and a full profile page. | `/match` result cards, `/lawyers/[id]`, `POST /lawyers/match`, `GET /lawyers/{id}` |
| 24 | **Direct contact + intake summary** | Consent-gated structured intake (name, contact, story, language, city, urgency, mode, notes) saved as a lead, plus pre-filled `wa.me` WhatsApp and `tel:` links. Nothing is sent until the client taps share. | "Share intake & contact" on any match card or profile |
| 25 | **Ratings and reviews loop** | 1–5★ reviews with tags, optional link to a completed booking, one review per booking. Aggregates are recomputed immediately and the rating component of every match score changes on the next match. | `/ratings`, profile reviews, portal "Reviews" |
| 26 | **Lawyer portal and subscription** — listing, profile, lead inbox, Bar Council badge | Mock sign-in as any of the 37 advocates. Overview KPIs, prioritised lead inbox with status workflow, bookings/earnings ledger, live profile editor (fee, pro-bono, services, languages, specialties, modes, days, slots, bio) and reviews. The NGO dashboard shows network coverage, demand mix, referral funnel, escrow/commission ledger, top advocates and a verify/unverify toggle. | `/portal`, `/ngo` |
| 27 | **Booking, commission, escrow** — 12–15% commission, UPI gateway (mock) | Slot → mode → date → time → mock UPI collect (with simulated failure and retry) → funds held in mock escrow → advocate marks complete → payout + platform commission released. Cancellation before completion refunds in full (mock). Free legal-aid bookings skip payment entirely. | `/booking`, `/portal` (Bookings & earnings) |

**Deliverables from the plan**

- `POST /lawyers/match` — ranked, explainable top-N matching.
- `GET /lawyers/{id}` — public profile with reviews, contact links and rating summary.
- Portal pages — `/portal` (advocate) and `/ngo` (NGO dashboard).
- A standalone test page — `/test`, which runs **15 live end-to-end checks** against the real FastAPI + SQLite backend.

---

## 2. Screens

| Route | Audience | What it shows |
|---|---|---|
| `/` | Everyone | Landing page: how matching works, sample explained match card, feature map, demo scenarios. |
| `/match` | Woman seeking help | Story box, example scenarios, auto-classification, preferences, top 3 explained matches, widening trail, intake sharing. |
| `/lawyers` | Woman seeking help | Searchable/filterable directory of verified advocates sorted by rating. |
| `/lawyers/[id]` | Woman seeking help | Full fictional profile: bio, specialties, services, fees, languages, working days, slots, contact links, rating distribution and reviews. |
| `/booking` | Woman seeking help | 3-step booking flow: slot → mock UPI → confirmed, with escrow timeline and receipt. |
| `/ratings` | Woman seeking help | Write a review, see the before/after aggregate and the matching impact; view recent reviews. |
| `/portal` | Advocate (desktop-first, responsive) | Mock sign-in → Overview, Lead inbox, Bookings & earnings, Profile editor, Reviews. |
| `/ngo` | NGO / admin (desktop-first, responsive) | KPIs, demand mix, lead funnel, urgency mix, escrow & commission ledger, top advocates, verification directory. |
| `/test` | Reviewer / evaluator | One-click run of 15 live end-to-end checks with per-check evidence, raw JSON and copy-report. |

All pages are responsive; the portal and NGO dashboard are laid out for laptop/desktop demo use and collapse cleanly to tablet and phone widths.

---

## 3. Architecture

```
┌──────────────────────────────┐        ┌──────────────────────────────────────┐
│  Next.js 16 App Router       │        │  FastAPI (Python)                    │
│  React 19 + TypeScript       │        │                                      │
│  hand-written CSS            │ /api/py│  main.py       routes + validation   │
│                              │ ─────► │  matching.py   classifier, scoring,  │
│  /  /match  /lawyers/[id]    │ rewrite│                filters, relaxation   │
│  /booking  /ratings          │        │  intake.py     structured summary    │
│  /portal  /ngo  /test        │        │  taxonomy.py   purposes, specialties,│
│                              │        │                issues, languages,     │
│  lib/api.ts typed fetch      │        │                cities, weights       │
└──────────────────────────────┘        │  seed.py       37 fictional advocates│
                                        │                + 366 seeded ratings   │
                                        │  db.py         SQLite (stdlib)       │
                                        └──────────────────┬───────────────────┘
                                                           │
                                                  backend/data/shelaw.db
```

- The browser only talks to the Next.js origin. Next.js rewrites `/api/py/:path*` to the backend (`BACKEND_URL`, default `http://127.0.0.1:8000`).
- The backend also enables CORS for `localhost` / `127.0.0.1` on any port, so it can be called directly (curl, Swagger at `http://127.0.0.1:8000/docs`).
- Database: SQLite through Python's built-in `sqlite3`. Default file `backend/data/shelaw.db`; override with `SHELAW_DB_PATH`. The schema is created and seeded automatically on startup if empty.

### Project structure

```
shelaw-lawyer-matching/
├── README.md
├── run-backend.ps1 / run-frontend.ps1 / run-tests.ps1
├── backend/
│   ├── requirements.txt
│   ├── app/
│   │   ├── main.py          FastAPI app + all endpoints
│   │   ├── matching.py      purpose classifier, issue detection, scoring, widening
│   │   ├── intake.py        structured intake summary + WhatsApp text
│   │   ├── taxonomy.py      purposes, specialties, issues, languages, cities, weights
│   │   ├── seed.py          37 fictional verified advocates + 366 seeded reviews
│   │   ├── schemas.py       Pydantic request models
│   │   └── db.py            SQLite connection, schema, helpers
│   ├── data/shelaw.db       created on first run
│   └── tests/               84 pytest tests (API flows + taxonomy/matching)
└── frontend/
    ├── app/                 App Router pages (incl. page-specific client components)
    ├── components/          header/footer, icons, avatar, stars, pills, modal, intake modal, match card, charts
    ├── lib/                 api client, types, formatting, hooks, localStorage helpers
    ├── app/globals.css      design system + all component/page styles + responsive rules
    └── next.config.mjs      /api/py rewrite → BACKEND_URL
```

---

## 4. Run locally

**Prerequisites:** Python 3.11+ (built and tested on Python 3.15.3) and Node.js 20+ (built and tested on Node 26.15.1 / npm 11.21.3).

### Terminal 1 — backend

```powershell
cd "C:\Users\sanagodara\Documents\Default Project\shelaw-lawyer-matching\backend"
python -m pip install -r requirements.txt
python -m uvicorn app.main:app --host 127.0.0.1 --port 8000 --reload
```

or `.\run-backend.ps1` from the project root. Health check: <http://127.0.0.1:8000/health>. Interactive API docs: <http://127.0.0.1:8000/docs>.

### Terminal 2 — frontend

```powershell
cd "C:\Users\sanagodara\Documents\Default Project\shelaw-lawyer-matching\frontend"
npm.cmd install          # only if node_modules is missing
npm.cmd run dev          # http://localhost:3000
```

or `.\run-frontend.ps1` from the project root. For a production check: `npm.cmd run build` then `npm.cmd run start -- --hostname 127.0.0.1 --port 3000`.

| Variable | Default | Used by |
|---|---|---|
| `SHELAW_DB_PATH` | `backend/data/shelaw.db` | backend (tests use a temp DB) |
| `BACKEND_URL` | `http://127.0.0.1:8000` | Next.js rewrite target |
| `NEXT_PUBLIC_API_BASE` | `/api/py` | frontend API base (not normally changed) |

### Tests

```powershell
cd backend
python -m pytest -q                 # 84 tests
```

or `.\run-tests.ps1` from the root (runs pytest + `npm.cmd run build`).

The pytest suite uses a temporary database per test session; it never touches `backend/data/shelaw.db`.

---

## 5. Standalone test page (`/test`)

Open <http://localhost:3000/test> and click **Run all 15 checks**. It calls the real backend through the same API the website uses (no mocks inside the test page) and prints evidence for each check:

1. API is up and the fictional roster is seeded (37 advocates, 366 reviews).
2. Purpose, specialty, issue and filter taxonomy is complete (weights sum to 100).
3. The classifier separates advisory, mediation, filing and defense; explicit override wins; legal-aid cue detected.
4. Issue detection maps to weighted specialties (domestic violence + dowry story).
5. Legal aid → ₹0 budget; top 3 returned with explainable breakdowns whose points sum to the score; the evidence line lists the strict pool, widened pool and relaxation codes (Ananya Sharma ranks first for the Delhi legal-aid story).
6. Strict pool of 1 widens in order (`location_state` → `location_any`) and labels every widened result.
7. Thin city coverage widens location for a POSH complaint (Mumbai → Delhi/Hyderabad).
8. Public profile returns reviews and fictional contact links (`wa.me`, `tel:`).
9. Consent=false → 400; intake creates a high-urgency lead; summary includes the disclaimer and an encoded WhatsApp link.
10. Booking → simulated UPI failure stays retryable → retry → escrow held; 15% commission on a ₹1,200 fee (₹180 commission, ₹1,020 payout); complete → escrow released.
11. Free legal-aid booking is confirmed without payment (0% commission, pay returns 409, completes with nothing to release); paid cancellation refunds (mock).
12. A new review on a completed booking updates aggregates and changes the match score immediately; duplicate review blocked.
13. PATCH adds Kannada to Priya Nair → strict Kannada + Kochi match returns her → languages restored.
14. Bad input is rejected with clear 4xx errors (unknown city 422, bad UPI 422, unknown booking 404, 6★ rating 422, double-pay 409, etc.).
15. NGO overview totals reflect live activity; unverifying Adv. Meera Krishnan hides her from `/lawyers` and matching; re-verified at the end.

**Important:** the checks are mutating — they create a lead, four bookings, payments, a refund, a release, a review, a profile edit and a verification toggle. Run **Reset demo data** (button on `/test`, `/ngo`, or the portal) or `POST /admin/demo-reset` before demoing. Clean seed state = 37 advocates + 366 ratings only, no leads/bookings/payments; the first run on clean seed is expected to show **15 / 15 passed**.

---

## 6. How matching works

### 6.1 Purpose classification and issue detection

- Text is normalised (lower-case, Hinglish/Hindi cues included) and scored against purpose patterns and issue-tag rules.
- Output: `purpose` (`advisory`, `mediation`, `filing`, `defense`), confidence 0–1 with label, top trigger words/signals, runner-up, and issue detection listing detected issue tags with their trigger words.
- A caller-supplied `purpose` (the UI "Looking for…" radio) overrides the classifier and is reported as the source.
- **Legal-aid detection:** phrases such as "cannot afford", "free lawyer", "legal aid", "no money" set `legal_aid=true`. If no explicit `max_fee` was supplied, budget becomes ₹0. Advocates who accept pro-bono / legal-aid matters (or charge ₹0) then have an effective fee of ₹0 and pass the budget filter.

### 6.2 Score (sums to 100 over active criteria)

| Criterion | Base weight | Fit |
|---|---|---|
| Specialty fit | 35 | Weighted overlap between detected issues' mapped specialties (normalised per issue, then averaged) and the advocate's specialties. |
| Purpose fit | 15 | 1 if the advocate lists the classified purpose as a service, else 0. |
| Language | 15 | 1 if the advocate speaks the preferred language. Optional — excluded when no language is requested. |
| Location | 10 | 1 in the preferred city, 0.45 elsewhere in the same state, 0 otherwise. Optional — excluded when no city is requested. |
| Fee / budget | 10 | 1 if the effective fee fits the budget (pro-bono = 0 for legal-aid seekers); 0.4 if within the 25% slack after widening; 0 otherwise. Optional — excluded when no budget is requested. |
| Client rating | 15 | `(avg − 2.5) ÷ 2.5`, clamped to 0–1. New advocates with zero reviews get a neutral 0.6 (60%). |

Points per criterion = `(weight × 100 ÷ total active weight) × fit`. When optional criteria are not requested, they are left out of the denominator so every score is still out of 100. Example: with no budget requested, active weight is 90 and the rating criterion is worth up to 16.67 points.

The breakdown returned for every result includes the weight, active flag, fraction, max points, earned points and a human-readable detail (e.g. "Speaks Telugu (also English, Hindi)", "4.83 stars from 12 client reviews"). The profile page shows the same formula and the `/ratings` page shows exactly how a new review changes the 15% rating component.

### 6.3 Filters, hard rules and widening

- Only **verified** advocates are eligible. Unverified advocates are hidden from `GET /lawyers` and matching unless `include_unverified=true` (NGO/admin view).
- Purpose is a strong filter: the advocate must list the classified purpose in `services`.
- Strict pool = verified + purpose + active preferences (language, city, budget, pro-bono).
- If `auto_relax` is on and fewer than `limit` relevant advocates (specialty fit ≥ 0.35) pass strict filters, filters are widened **one step at a time, in this order**:

  1. `location_state` — same state as the requested city
  2. `location_any` — anywhere in India
  3. `fee_slack` — allow up to 25% above a positive budget (never for ₹0 legal-aid budget)
  4. `language` — drop the language filter
  5. `pro_bono` — include paid advocates
  6. `purpose` — include related practice areas

- Each relaxation is returned in `relaxations` with a label and reason, and every affected result carries `match.relaxed_filters`. A relevant-fit floor keeps local generalists from displacing genuine specialists while widening; if the widened pool is still short, the floor is relaxed as a final top-up.
- Fee tiers shown in the UI and filters: `legal_aid` (₹0), `low` (≤ ₹500), `medium` (≤ ₹1,500), `high` (> ₹1,500).
- Supported languages: Hindi, English, Marathi, Bengali, Tamil, Telugu, Kannada, Gujarati, Malayalam, Punjabi, Odia, Urdu, Assamese. Unknown city names return 422 with the supported list.

---

## 7. Booking, commission, escrow and ratings rules

### 7.1 Commission (mock)

| Consultation fee | Platform commission | Advocate payout on release |
|---|---|---|
| ₹0 (free legal aid / pro bono) | 0% | ₹0 — no payment step, booking confirmed directly |
| ₹1 – ₹1,000 | 12% | fee − 12% |
| Above ₹1,000 | 15% | fee − 15% |

Amounts are rounded to whole rupees. The commission is deducted from the advocate's payout (the client pays the consultation fee).

### 7.2 States

- **Booking status:** `pending_payment` → `confirmed` → `completed`, or `cancelled`.
- **Payment status:** `unpaid`, `failed`, `escrow_held`, `released`, `refunded`, `not_required` (free bookings).
- **Lead status:** `new`, `contacted`, `accepted`, `declined`, `consulted`, `closed`.

### 7.3 Behaviour

- `POST /bookings` validates the slot against the advocate's working days and time slots and the chosen mode against the modes they offer. A free advocate (fee ₹0) is confirmed immediately with `payment_status="not_required"`. A lead can only be attached if it belongs to the same advocate (422 otherwise); attached `new`/`contacted` leads move to `accepted`.
- `POST /bookings/{id}/pay` accepts a mock UPI ID matching `name@bank` (e.g. `priya@okhdfcbank`), returns 422 on bad format, and 409 unless the booking is awaiting payment. `simulate_failure: true` records a failed attempt (`payment_status="failed"`, booking stays `pending_payment`) and allows retrying the same booking. Success records a payment with a mock transaction reference and holds the gross fee in mock escrow (`escrow_held`).
- `POST /bookings/{id}/complete` requires `confirmed`; repeats return 409. It releases the payout and records the platform commission (`released`).
- `POST /bookings/{id}/cancel` refunds in full before completion (mock), is idempotent on an already-cancelled booking and returns 409 on a completed booking.
- `POST /lawyers/{id}/intake` requires `consent=true` (400 otherwise), classifies the story, stores the lead (new, with urgency) and returns a structured summary that always ends with "This is legal information, not legal advice." The WhatsApp link carries the same summary URL-encoded.
- `PATCH /lawyers/{id}` updates the advocate's live profile. Setting the fee to ₹0 automatically turns `accepts_pro_bono` on. Changes are visible in the directory, profile and the very next match.
- `POST /ratings` takes `lawyer_id`, `rating` 1–5, optional `booking_id`, review, tags and display name. If `booking_id` is supplied it must belong to that advocate (422), be `completed` (409 otherwise) and not already have a review (409 otherwise). Standalone reviews without a booking are allowed for demo convenience. Aggregates (`rating_avg`, `rating_count`) are recomputed from the reviews table immediately, so the next match uses the new rating.

---

## 8. Mock data

- **37 fictional verified advocates** across 16 cities and 13 languages, covering all 13 specialties and 4 purposes. 32 accept pro-bono matters and 4 are free legal-aid advocates.
- **366 seeded client reviews** feeding initial ratings.
- **No seeded leads, bookings or payments** — the portal/NGO empty states explain how to create them; reset returns to this state.
- Phone numbers are synthetic (`+91 90001 0000N`); WhatsApp links are `https://wa.me/91900010000N?...` and call links are `tel:+91900010000N`. Bar registration numbers end in `(demo)`.
- All names, firms, bios and reviews are fictional. Payments are **mock UPI** only: no real payment network is contacted, no UPI PIN is collected and no money moves.
- Reset anytime: `POST /admin/demo-reset`, or the **Reset demo data** button on `/test`, `/ngo`, or after signing in to `/portal` (the `/test` page also has a confirmation modal).

---

## 9. API reference

Base URL: `http://127.0.0.1:8000` (or `/api/py` through the Next.js site). Full interactive docs: `/docs`.

| Method | Path | Purpose |
|---|---|---|
| GET | `/health` | Service health, seeded counts, disclaimer flag. |
| GET | `/taxonomy` | Purposes, specialties, issues, languages, cities, weights, rating/commission policy. |
| POST | `/lawyers/classify` | Classify a story / issue tags into purpose + legal-aid + issues without matching. |
| POST | `/lawyers/match` | Ranked, explainable matches (default top 3). |
| GET | `/lawyers` | Directory (search, city, language, specialty, pro-bono, fee tier, include_unverified). |
| GET | `/lawyers/{id}` | Public profile, reviews, rating summary, contact links. |
| PATCH | `/lawyers/{id}` | Update live profile fields (portal). |
| GET | `/lawyers/{id}/ratings` | Reviews for one advocate. |
| POST | `/lawyers/{id}/intake` | Consent-gated intake summary + lead creation. |
| GET | `/intakes/{lead_id}` | Fetch a stored intake/lead. |
| PATCH | `/leads/{lead_id}` | Update lead status. |
| POST | `/bookings` | Create a booking (paid or free legal aid). |
| GET | `/bookings` | List bookings (filter by lawyer / lead / status). |
| GET | `/bookings/{id}` | Booking with payments and escrow breakdown. |
| POST | `/bookings/{id}/pay` | Mock UPI collect (with `simulate_failure` switch). |
| POST | `/bookings/{id}/complete` | Mark complete and release escrow. |
| POST | `/bookings/{id}/cancel` | Cancel/refund before completion. |
| POST | `/ratings` | Submit a review (optionally linked to a completed booking). |
| GET | `/ratings/recent` | Recent reviews feed. |
| GET | `/portal/{lawyer_id}/overview` | Portal dashboard: stats, leads, bookings with payments, reviews, rating summary, commission policy. |
| GET | `/portal/{lawyer_id}/leads` | Leads for one advocate. |
| GET | `/portal/{lawyer_id}/bookings` | Bookings for one advocate. |
| GET | `/admin/overview` | NGO dashboard: KPIs, demand/status/urgency distributions, specialty & city coverage, top advocates, recent rows, roster. |
| POST | `/admin/lawyers/{id}/verify` | Toggle verification (`{"verified": false}` or `true`). |
| POST | `/admin/demo-reset` | Restore clean seeded state. |

### Example: match

```bash
curl -s -X POST http://127.0.0.1:8000/lawyers/match \
  -H "Content-Type: application/json" \
  -d '{
    "query": "My husband beats me and demands dowry. I cannot afford a lawyer and want to file a complaint.",
    "language": "hi",
    "city": "Delhi"
  }'
```

Response shape (abridged):

```json
{
  "classification": {"purpose": "filing", "label": "Filing a complaint or petition", "confidence": 0.97, "source": "auto", "signals": ["file a complaint", "want to file"]},
  "legal_aid": {"legal_aid": true, "signals": ["cannot afford"]},
  "filters_applied": {"city": "Delhi", "language": "hi", "max_fee": 0, "pro_bono_only": false, "auto_relax": true},
  "weights": {"base": {"specialty": 35, "purpose": 15, "language": 15, "location": 10, "fee": 10, "rating": 15}, "active_total": 100},
  "strict_pool_size": 1,
  "pool_size": 4,
  "relaxations": [{"code": "location_state", "label": "Widen location to the same state", "detail": "..."}],
  "results": [
    {
      "id": "ananya-sharma",
      "name": "Adv. Ananya Sharma",
      "city": "Delhi", "state": "Delhi",
      "consultation_fee": 1000, "effective_fee": 0,
      "whatsapp_url": "https://wa.me/91900010002?text=...", "call_url": "tel:+91900010002",
      "match": {
        "rank": 1, "score": 98.9, "score_display": "99%",
        "breakdown": [{"key": "specialty", "weight": 35, "active": true, "fraction": 0.97, "max_points": 35.0, "points": 33.95, "detail": "..."}],
        "reasons": ["Core: Domestic Violence & Protection Orders, Dowry Prohibition", "Handles filing matters", "..."],
        "relaxed_filters": []
      }
    }
  ],
  "notes": ["..."],
  "disclaimer": "This is legal information, not legal advice."
}
```

### Example: profile and intake

```bash
curl -s http://127.0.0.1:8000/lawyers/ananya-sharma

curl -s -X POST http://127.0.0.1:8000/lawyers/ananya-sharma/intake \
  -H "Content-Type: application/json" \
  -d '{
    "client_name": "Test User",
    "contact": "+91 98765 43210",
    "query": "My husband beats me and demands dowry. I cannot afford a lawyer and want to file a complaint.",
    "language": "hi",
    "city": "Delhi",
    "preferred_mode": "whatsapp",
    "consent": true
  }'
```

### Example: booking → pay → complete → rate

```bash
# 1. Create (choose a date that falls on the advocate's working days; slots come from GET /lawyers/{id})
curl -s -X POST http://127.0.0.1:8000/bookings \
  -H "Content-Type: application/json" \
  -d '{"lawyer_id": "ananya-sharma", "slot_date": "2026-12-29", "slot_time": "11:00 AM", "mode": "phone", "purpose": "filing"}'

# 2. Pay into mock escrow (use the returned booking id)
curl -s -X POST http://127.0.0.1:8000/bookings/BK-XXXXXX-XXXX/pay \
  -H "Content-Type: application/json" \
  -d '{"upi_id": "priya@okhdfcbank", "simulate_failure": false}'

# 3. Advocate marks it complete → escrow released (payout + commission)
curl -s -X POST http://127.0.0.1:8000/bookings/BK-XXXXXX-XXXX/complete

# 4. Client rates the completed consultation
curl -s -X POST http://127.0.0.1:8000/ratings \
  -H "Content-Type: application/json" \
  -d '{"lawyer_id": "ananya-sharma", "booking_id": "BK-XXXXXX-XXXX", "rating": 5, "review": "Clear explanation and a practical checklist.", "tags": ["Clear explanation"], "reviewer_name": "Sneha K."}'

# 5. Reset the demo database
curl -s -X POST http://127.0.0.1:8000/admin/demo-reset
```

> The `/test` page and the browser UI are the easiest way to exercise these flows; the seed's fixed slots/dates are generated relative to "today", so the UI always offers valid upcoming dates.

---

## 10. Suggested demo script (about 6 minutes)

1. **Landing (`/`)** — 20 seconds on the sample explained card and "This is legal information, not legal advice." strip.
2. **Match (`/match`)** — click the **Domestic violence · legal aid** example (or type a story in Hinglish) → **Get my top 3 matches**. Point out: auto-classification with trigger words, legal-aid detection, top 3 cards with scores, and the two location relaxations labelled on results. Open the breakdown on the top card.
3. **Intake** — click **Share intake & contact**, add a name and phone, tick consent, **Create intake summary**. Show the structured summary, the pre-filled WhatsApp link and the call button. Choose **Continue to booking** (the lead is attached).
4. **Booking (`/booking`)** — pick purpose, mode, date, slot → **Continue to mock UPI payment**. Turn on **Simulate a failed UPI payment** and pay to show the retry-safe failure, then pay again with `priya@okhdfcbank` → confirmed with receipt and escrow timeline.
5. **Portal (`/portal`)** — open as **Adv. Ananya Sharma** → **Lead inbox** (accept/consult the lead) → **Bookings & earnings** → **Mark complete & release** (show ₹ payout and ₹ commission) → **Open client review form**.
6. **Ratings (`/ratings`)** — submit a 5★ review for that booking; show before → after aggregate and the rating-component change; open the profile to see the new review live.
7. **NGO dashboard (`/ngo`)** — show KPIs (leads, bookings, GMV, released, commission earned), charts, top advocates and the directory; **Unverify** an advocate to show they disappear from matching, then re-verify.
8. **Test page (`/test`)** — **Reset demo data**, then **Run all 15 checks** → 15 / 15 passed. Copy the JSON report if needed.

---

## 11. Design notes and limits

- **Palette & type:** deep plum/indigo (`#2B1B3D`), marigold (`#E8A33D`), teal (`#167D7F`), cream (`#FBF6EE`) with Fraunces headings and Plus Jakarta Sans body text (bundled locally via Fontsource; no external font requests).
- **No UI framework:** plain CSS design tokens and components in `app/globals.css`; icons are inline SVG components.
- **Mock sign-in only:** `/portal` stores the chosen advocate id in the browser's `localStorage`; there is no authentication, password or server session. This is intentional for a local hackathon demo.
- **No real integrations:** WhatsApp and call actions are plain `wa.me` / `tel:` links opened by the browser; UPI is simulated; no messages are sent automatically from the server.
- **SQLite concurrency:** fine for the local demo and test page (single process). Each request opens its own connection; the `/test` page runs its checks sequentially.
- **Purpose of the data:** every advocate, firm, phone number, registration number, review and payment is fictional or simulated for HackRush 2026. Nothing here is legal advice or a real marketplace.
