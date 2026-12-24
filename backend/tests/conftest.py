"""Shared pytest fixtures. Uses a temporary SQLite file, never the dev database."""

from __future__ import annotations

import os
import sys
import tempfile
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parent.parent
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

TMP_DB = Path(tempfile.gettempdir()) / "shelaw_member4_test.db"
os.environ["SHELAW_DB_PATH"] = str(TMP_DB)

from fastapi.testclient import TestClient  # noqa: E402

from app.db import ensure_seeded, init_db  # noqa: E402
from app.main import app  # noqa: E402
from app.seed import seed_database  # noqa: E402


@pytest.fixture(scope="session")
def client():
    """Read-mostly client; the temporary DB is seeded once per test session."""
    if TMP_DB.exists():
        TMP_DB.unlink()
    init_db(reset=True)
    ensure_seeded()
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture()
def clean_client():
    """Function-scoped client with a freshly seeded DB before and after each test."""
    seed_database(force=True)
    with TestClient(app) as test_client:
        yield test_client
    seed_database(force=True)
