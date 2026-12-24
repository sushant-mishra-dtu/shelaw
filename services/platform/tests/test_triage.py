from __future__ import annotations

import logging
import sys
from pathlib import Path
from typing import Any

import pytest
from fastapi.testclient import TestClient

from shelaw_platform import triage

SERVICE = Path(__file__).resolve().parents[1]


def ask(client: TestClient, text: str, **extra: Any) -> dict[str, Any]:
    reply = client.post("/triage", json={"text": text, **extra})
    assert reply.status_code == 200, reply.text
    assert reply.headers["cache-control"] == "no-store"
    body: dict[str, Any] = reply.json()
    assert [h["number"] for h in body["helplines"]] == ["112", "181"]
    assert body["disclaimer"] == "This is legal information, not legal advice."
    return body


def acts(body: dict[str, Any]) -> set[str]:
    return {c["id"].split("-")[0] for c in body["citations"]}


def test_the_server_starts_by_the_name_docker_uses() -> None:
    """The first version was a package called `platform`, which Python's own module of that name hides."""
    target = "shelaw_platform.main:app"
    assert f'"{target}"' in (SERVICE / "Dockerfile").read_text(encoding="utf-8")
    assert target.split(".")[0] not in sys.stdlib_module_names


def test_one_server_holds_every_endpoint(client: TestClient) -> None:
    assert client.get("/health").json() == {"status": "ok", "service": "shelaw-platform"}
    paths = set(client.get("/openapi.json").json()["paths"])
    assert {"/triage", "/asr", "/translate", "/analyze", "/tts", "/rag/query", "/health"} <= paths


def test_violence_at_home(client: TestClient) -> None:
    body = ask(client, "My husband beats me every day and his family wants dowry")
    assert body["status"] == "answered" and "PWDVA" in acts(body)
    assert {"domestic_violence", "dowry"} <= set(body["tags"])
    assert body["urgency"] == "elevated"
    ids = {c["id"] for c in body["citations"]}
    points = [p for k in ("rights", "options", "next_steps") for p in body["plan"][k]]
    assert points and all(set(p["citation_ids"]) <= ids for p in points)


def test_harassment_at_work(client: TestClient) -> None:
    body = ask(client, "My boss keeps touching me at the office")
    assert body["status"] == "answered" and "POSH" in acts(body) and "PWDVA" not in acts(body)


@pytest.mark.parametrize(
    "text",
    ["Who will win the cricket match?", "How do I file my income tax return?", "I like white kitchens"],
)
def test_anything_else_is_refused_and_not_called_domestic_violence(client: TestClient, text: str) -> None:
    body = ask(client, text)
    assert body["message"] == "I don't have verified information"
    assert (body["plan"], body["citations"], body["tags"], body["urgency"]) == (None, [], [], "none")


@pytest.mark.parametrize("language", [None, "auto", "en", "hi"])
def test_danger_in_hindi_whatever_language_the_phone_sent(client: TestClient, language: str | None) -> None:
    body = ask(client, "वह अभी दरवाज़े पर चाकू लेकर खड़ा है, मुझे बचाओ", language=language)
    assert body["urgency"] == "emergency"
    assert body["language"] == "hi"
    assert body["translation_degraded"] is True


def test_danger_in_hindi_typed_with_english_letters(client: TestClient) -> None:
    assert ask(client, "mera pati mujhe maar raha hai, bachao")["urgency"] == "emergency"


@pytest.mark.parametrize(
    "bad", [{}, {"text": "   "}, {"text": "a" * 4001}, {"text": "secret story", "language": "xx"}]
)
def test_errors_never_repeat_what_she_wrote(client: TestClient, bad: dict[str, Any]) -> None:
    reply = client.post("/triage", json=bad)
    assert reply.status_code == 422
    assert reply.json()["error"]["code"] == "invalid_request"
    assert "secret" not in reply.text and "aaaa" not in reply.text


class Broken:
    def __getattr__(self, _: str) -> Any:
        raise RuntimeError("secret story")


def test_the_legal_service_fails(
    client: TestClient, monkeypatch: pytest.MonkeyPatch, caplog: pytest.LogCaptureFixture
) -> None:
    monkeypatch.setattr(triage, "engine", Broken)
    with caplog.at_level(logging.DEBUG):
        home = ask(client, "My husband beats me")
        danger = ask(client, "He is outside my door right now with a knife")
        other = ask(client, "Who will win the cricket match?")
    assert home["source"] == "cached" and "PWDVA" in acts(home)
    assert danger["urgency"] == "emergency" and danger["plan"]
    assert other["status"] == "no_verified_information"
    assert "secret" not in caplog.text and "husband" not in caplog.text and "knife" not in caplog.text


def test_translation_and_analysis_fail(client: TestClient, monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setattr(triage, "services", Broken)
    assert ask(client, "वह अभी दरवाज़े पर चाकू लेकर खड़ा है, मुझे बचाओ")["urgency"] == "emergency"

    def fail(_: Any) -> None:
        raise RuntimeError

    monkeypatch.setattr(triage, "analyze", fail)
    body = ask(client, "Who will win the cricket match?")
    assert body["analysis"] is None
    assert body["urgency"] == "elevated", "an unchecked story must not be called safe"


def test_only_our_web_app_may_read_replies(client: TestClient) -> None:
    ours = client.get("/health", headers={"origin": "http://localhost:3000"})
    other = client.get("/health", headers={"origin": "https://example.com"})
    assert ours.headers["access-control-allow-origin"] == "http://localhost:3000"
    assert "access-control-allow-credentials" not in ours.headers
    assert "access-control-allow-origin" not in other.headers


def test_no_access_log_and_no_keys_in_the_image() -> None:
    assert "--no-access-log" in (SERVICE / "Dockerfile").read_text(encoding="utf-8")
    ignored = (SERVICE.parents[1] / ".dockerignore").read_text(encoding="utf-8").split()
    assert "**/.env" in ignored
