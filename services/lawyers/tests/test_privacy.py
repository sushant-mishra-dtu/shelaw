"""What she writes stays out of files, error replies, logs and caches."""

from __future__ import annotations

import logging

import pytest
from fastapi.testclient import TestClient

from shelaw_lawyers import db, main

STORY = "My husband beats me and I hid the knife"


@pytest.fixture()
def memory(monkeypatch):
    monkeypatch.delenv("SHELAW_DB_PATH")
    db.init_db(reset=True)
    with TestClient(main.app, raise_server_exceptions=False) as client:
        yield client
    db.init_db(reset=True)


def test_nothing_reaches_a_file_and_a_restart_forgets(memory, monkeypatch, tmp_path):
    monkeypatch.chdir(tmp_path)
    lead = memory.post("/lawyers/ananya-sharma/intake", json={"query": STORY, "consent": True}).json()["lead"]
    assert memory.get(f"/intakes/{lead['id']}").status_code == 200
    with db.get_conn() as conn:
        assert [row["file"] for row in conn.execute("PRAGMA database_list")] == [""]
    assert not list(tmp_path.iterdir())
    db.init_db(reset=True)  # what a new start of the server begins with
    db.ensure_seeded()
    assert memory.get(f"/intakes/{lead['id']}").status_code == 404


def test_errors_never_repeat_the_story(client):
    for body in ({"query": STORY, "limit": 99}, {"query": [STORY]}, {"query": STORY * 200}):
        reply = client.post("/lawyers/match", json=body)
        assert reply.status_code == 422 and "knife" not in reply.text
        assert reply.json()["detail"][0]["msg"]
        assert reply.headers["cache-control"] == "no-store"


def test_a_crash_names_only_the_error_type(memory, monkeypatch, caplog):
    def broken(**_):
        raise RuntimeError(STORY)

    monkeypatch.setattr(main.matching, "build_context", broken)
    with caplog.at_level(logging.DEBUG):
        reply = memory.post("/lawyers/match", json={"query": STORY})
    assert reply.status_code == 500 and "knife" not in reply.text
    assert "RuntimeError" in caplog.text and "knife" not in caplog.text


def test_replies_are_not_cached(client):
    assert client.get("/lawyers").headers["cache-control"] == "no-store"
    assert client.get("/lawyers/nobody").headers["cache-control"] == "no-store"


def test_many_requests_at_once_in_memory(memory):
    from concurrent.futures import ThreadPoolExecutor

    def one(i: int) -> int:
        if i % 2:
            return memory.get("/admin/overview").status_code
        return memory.post("/lawyers/ananya-sharma/intake", json={"query": STORY, "consent": True}).status_code

    with ThreadPoolExecutor(8) as pool:
        assert set(pool.map(one, range(40))) == {200}
    assert memory.get("/portal/ananya-sharma/leads").json()["total"] == 20
