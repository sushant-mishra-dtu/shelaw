"""Lawyer matching (Member 4) lives on the same server, under its own path."""

from __future__ import annotations

import pytest
from fastapi.testclient import TestClient

from shelaw_platform import triage

BASE = "/lawyer-matching"
STORY = "My husband beats me and I cannot afford a lawyer. I want to file a complaint."


def test_it_answers_beside_the_other_services(client: TestClient) -> None:
    assert client.get(f"{BASE}/health").json()["lawyers"] == 37
    assert client.get("/health").json()["service"] == "shelaw-platform"
    top = client.post(f"{BASE}/lawyers/match", json={"query": STORY, "city": "Delhi"}).json()["results"]
    assert len(top) == 3 and top[0]["id"] == "ananya-sharma"


def test_only_our_web_app_may_use_it_from_a_browser(client: TestClient) -> None:
    ask = {"Access-Control-Request-Method": "PATCH", "Access-Control-Request-Headers": "content-type"}
    ours = client.options(f"{BASE}/lawyers/x", headers={"Origin": "http://localhost:3000", **ask})
    assert ours.status_code == 200 and ours.headers["access-control-allow-origin"] == "http://localhost:3000"
    for origin in ("http://localhost:9999", "https://example.com"):
        assert client.options(f"{BASE}/lawyers/x", headers={"Origin": origin, **ask}).status_code == 400
        reply = client.get(f"{BASE}/lawyers", headers={"Origin": origin})
        assert "access-control-allow-origin" not in reply.headers


def test_its_errors_do_not_repeat_the_story(client: TestClient) -> None:
    reply = client.post(f"{BASE}/lawyers/match", json={"query": STORY, "limit": 99})
    assert reply.status_code == 422 and "husband" not in reply.text
    assert reply.headers["cache-control"] == "no-store"


def test_silence_is_not_consent(client: TestClient) -> None:
    assert client.post(f"{BASE}/lawyers/ananya-sharma/intake", json={"query": STORY}).status_code == 400


@pytest.mark.parametrize(
    ("story", "issue"),
    [
        ("मेरे पति मुझे मारते हैं और दहेज मांगते हैं", "domestic_violence"),
        ("माझा नवरा मला मारतो", "domestic_violence"),
        ("என் கணவர் என்னை அடிக்கிறார்", "domestic_violence"),
        ("मेरा बॉस मुझे ऑफिस में छूता है", "workplace_harassment"),
    ],
)
def test_stories_in_other_scripts_find_the_right_lawyers(client: TestClient, story: str, issue: str) -> None:
    body = client.post(f"{BASE}/lawyers/match", json={"query": story}).json()
    assert issue in body["issue_detection"]["tags"]


@pytest.mark.parametrize(
    "story", ["वह अभी दरवाज़े पर चाकू लेकर खड़ा है, मुझे बचाओ", "He is at the door with a knife right now"]
)
def test_danger_is_marked_so_the_screen_shows_help_first(client: TestClient, story: str) -> None:
    assert client.post(f"{BASE}/lawyers/match", json={"query": story}).json()["urgency"] == "high"


def test_a_failed_translation_does_not_stop_matching(
    client: TestClient, monkeypatch: pytest.MonkeyPatch
) -> None:
    def broken(*_: object) -> None:
        raise RuntimeError

    monkeypatch.setattr(triage, "services", broken)
    monkeypatch.setattr(triage, "analyze", broken)
    assert len(client.post(f"{BASE}/lawyers/match", json={"query": STORY}).json()["results"]) == 3
