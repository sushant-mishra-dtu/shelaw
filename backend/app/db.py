"""SQLite storage for the SheLaw Lawyer Matching slice (PostgreSQL-ready schema)."""

from __future__ import annotations

import os
import sqlite3
from contextlib import contextmanager
from pathlib import Path
from typing import Iterator

BACKEND_DIR = Path(__file__).resolve().parent.parent
DEFAULT_DB_PATH = BACKEND_DIR / "data" / "shelaw.db"

SCHEMA = """
CREATE TABLE IF NOT EXISTS lawyers (
    id TEXT PRIMARY KEY,
    name TEXT NOT NULL,
    firm TEXT NOT NULL DEFAULT '',
    bio TEXT NOT NULL DEFAULT '',
    city TEXT NOT NULL,
    state TEXT NOT NULL,
    courts TEXT NOT NULL DEFAULT '[]',
    languages TEXT NOT NULL DEFAULT '[]',
    specialties TEXT NOT NULL DEFAULT '[]',
    services TEXT NOT NULL DEFAULT '[]',
    consultation_modes TEXT NOT NULL DEFAULT '[]',
    working_days TEXT NOT NULL DEFAULT '[]',
    slots TEXT NOT NULL DEFAULT '[]',
    fee_tier TEXT NOT NULL,
    consultation_fee INTEGER NOT NULL DEFAULT 0,
    accepts_pro_bono INTEGER NOT NULL DEFAULT 0,
    years_experience INTEGER NOT NULL DEFAULT 0,
    cases_handled INTEGER NOT NULL DEFAULT 0,
    response_time_hours INTEGER NOT NULL DEFAULT 4,
    rating_avg REAL NOT NULL DEFAULT 0,
    rating_count INTEGER NOT NULL DEFAULT 0,
    whatsapp TEXT NOT NULL,
    phone TEXT NOT NULL,
    email TEXT NOT NULL DEFAULT '',
    bar_council_state TEXT NOT NULL DEFAULT '',
    bar_reg_no TEXT NOT NULL DEFAULT '',
    verified INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ratings (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    lawyer_id TEXT NOT NULL REFERENCES lawyers(id) ON DELETE CASCADE,
    booking_id TEXT,
    reviewer_name TEXT NOT NULL DEFAULT 'Anonymous',
    rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
    review TEXT NOT NULL DEFAULT '',
    tags TEXT NOT NULL DEFAULT '[]',
    created_at TEXT NOT NULL
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_ratings_booking
    ON ratings(booking_id) WHERE booking_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_ratings_lawyer ON ratings(lawyer_id);

CREATE TABLE IF NOT EXISTS leads (
    id TEXT PRIMARY KEY,
    lawyer_id TEXT NOT NULL REFERENCES lawyers(id),
    client_name TEXT NOT NULL DEFAULT '',
    contact TEXT NOT NULL DEFAULT '',
    query TEXT NOT NULL DEFAULT '',
    purpose TEXT NOT NULL,
    issue_tags TEXT NOT NULL DEFAULT '[]',
    language TEXT,
    city TEXT,
    urgency TEXT NOT NULL DEFAULT 'low',
    preferred_mode TEXT NOT NULL DEFAULT 'phone',
    preferred_time TEXT NOT NULL DEFAULT '',
    message TEXT NOT NULL DEFAULT '',
    summary_text TEXT NOT NULL,
    whatsapp_url TEXT NOT NULL,
    call_url TEXT NOT NULL,
    status TEXT NOT NULL DEFAULT 'new',
    source TEXT NOT NULL DEFAULT 'lawyer_matching',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_leads_lawyer ON leads(lawyer_id);
CREATE INDEX IF NOT EXISTS idx_leads_status ON leads(status);

CREATE TABLE IF NOT EXISTS bookings (
    id TEXT PRIMARY KEY,
    lead_id TEXT,
    lawyer_id TEXT NOT NULL REFERENCES lawyers(id),
    slot_date TEXT NOT NULL,
    slot_time TEXT NOT NULL,
    mode TEXT NOT NULL,
    purpose TEXT NOT NULL DEFAULT 'advisory',
    fee INTEGER NOT NULL DEFAULT 0,
    commission_rate REAL NOT NULL DEFAULT 0,
    commission_amount INTEGER NOT NULL DEFAULT 0,
    lawyer_payout INTEGER NOT NULL DEFAULT 0,
    status TEXT NOT NULL DEFAULT 'pending_payment',
    payment_status TEXT NOT NULL DEFAULT 'unpaid',
    notes TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_bookings_lawyer ON bookings(lawyer_id);
CREATE INDEX IF NOT EXISTS idx_bookings_lead ON bookings(lead_id);

CREATE TABLE IF NOT EXISTS payments (
    id TEXT PRIMARY KEY,
    booking_id TEXT NOT NULL REFERENCES bookings(id) ON DELETE CASCADE,
    upi_id TEXT NOT NULL DEFAULT '',
    amount INTEGER NOT NULL,
    method TEXT NOT NULL DEFAULT 'upi_mock',
    status TEXT NOT NULL DEFAULT 'pending',
    txn_ref TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_payments_booking ON payments(booking_id);
"""


def get_db_path() -> Path:
    override = os.environ.get("SHELAW_DB_PATH")
    if override:
        return Path(override)
    return DEFAULT_DB_PATH


@contextmanager
def get_conn() -> Iterator[sqlite3.Connection]:
    path = get_db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(path), timeout=15)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_db(reset: bool = False) -> None:
    path = get_db_path()
    path.parent.mkdir(parents=True, exist_ok=True)
    if reset and path.exists():
        path.unlink()
    with get_conn() as conn:
        conn.executescript(SCHEMA)


def ensure_seeded() -> None:
    """Create schema and seed demo data on first run (never overwrites data)."""
    init_db(reset=False)
    with get_conn() as conn:
        count = conn.execute("SELECT COUNT(*) AS c FROM lawyers").fetchone()["c"]
    if count == 0:
        from .seed import seed_database

        seed_database()
