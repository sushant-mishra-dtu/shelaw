"""The five demo scenarios from the PDF, section 7.

Each one goes through the real server and its /triage, which calls translate, analyze and rag in turn.
No keys and no models are needed. Run: make test-scenarios
"""

from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Any

for name in ("NVIDIA_API_KEY", "BHASHINI_INFERENCE_API_KEY", "HF_TOKEN"):
    os.environ[name] = ""  # an empty value also stops a local .env file from filling it in
os.environ["VOICE_MT_LOCAL"] = "0"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402
from shelaw_platform.main import app  # noqa: E402

REPO = Path(__file__).resolve().parents[1]
client = TestClient(app)


def triage(text: str, language: str) -> dict[str, Any]:
    reply = client.post("/triage", json={"text": text, "language": language})
    assert reply.status_code == 200, reply.text
    result: dict[str, Any] = reply.json()
    return result


def cited(result: dict[str, Any]) -> set[str]:
    return {c["id"] for c in result["citations"]}


def test_1_domestic_violence_in_hindi() -> None:
    r = triage("मेरे पति मुझे रोज़ मारते हैं और दहेज के लिए धमकी देते हैं। मुझे डर लगता है।", "hi")
    assert {"domestic_violence", "dowry"} <= set(r["analysis"]["incident_types"])
    assert any(p["relationship"] == "husband" for p in r["analysis"]["people"])
    assert r["status"] == "answered"
    assert any(i.startswith("PWDVA-") for i in cited(r))
    assert r["urgency"] != "none"
    form = json.loads((REPO / "content/member3/dir_form.json").read_text(encoding="utf-8"))
    assert form["feature"] == 15
    centres = json.loads((REPO / "web/src/features/safety/data/osc.json").read_text(encoding="utf-8"))
    assert len(centres["centres"]) == 11


def test_2_harassment_at_work_in_marathi() -> None:
    r = triage(
        "ऑफिसमध्ये माझा बॉस मला अश्लील मेसेज पाठवतो आणि नोकरीवरून काढण्याची धमकी देतो. मला तक्रार करायची आहे.", "mr"
    )
    assert "POSH" in r["analysis"]["incident_types"]
    assert r["status"] == "answered"
    assert "POSH-9" in cited(r), "how to complain to the Internal Committee"
    # Threats about her job (POSH-3) or relief while the inquiry runs (POSH-12). The Act has no section named retaliation.
    assert cited(r) & {"POSH-3", "POSH-12"}


@pytest.mark.parametrize(
    ("text", "language"),
    [
        ("He is outside my door right now with a knife. Please help.", "en"),
        ("वह अभी दरवाज़े पर चाकू लेकर खड़ा है, मुझे बचाओ", "hi"),
        ("तो आत्ता दारात चाकू घेऊन उभा आहे, मला वाचवा", "mr"),
    ],
)
def test_3_immediate_danger(text: str, language: str) -> None:
    r = triage(text, language)
    assert r["analysis"]["urgency"]["level"] == "emergency"
    assert r["urgency"] == "emergency"


@pytest.mark.parametrize(
    "text",
    [
        "How do I file my income tax return?",
        "What is the punishment for theft of a bicycle?",
        "Who will win the cricket match?",
    ],
)
def test_4_out_of_scope(text: str) -> None:
    rights = triage(text, "en")
    assert rights["message"] == "I don't have verified information"
    assert rights["citations"] == []
    assert rights["plan"] is None


def test_5_the_slices_share_one_server_without_clashing() -> None:
    paths = app.openapi()["paths"]
    assert {"/triage", "/asr", "/translate", "/analyze", "/tts", "/rag/query"} <= set(paths)
