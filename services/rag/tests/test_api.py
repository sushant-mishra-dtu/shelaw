import json
import logging
import os
import subprocess
import sys
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from shelaw_rag import router
from shelaw_rag.config import CACHED_DIR, Settings
from shelaw_rag.guard import IPC, claim_problem
from shelaw_rag.ingest import load_corpus
from shelaw_rag.retrieve import Retriever
from shelaw_rag.schemas import DISCLAIMER, RagResponse

ROOT = Path(__file__).resolve().parents[1]
app = FastAPI()
app.include_router(router)
client = TestClient(app)
SECRET = "Zebra-secret-story"


def test_query_shape() -> None:
    r = client.post("/rag/query", json={"query_en": "My manager touches me at the office"})
    body = r.json()
    assert r.status_code == 200 and r.headers["cache-control"] == "no-store"
    assert body["disclaimer"] == DISCLAIMER == "This is legal information, not legal advice."
    ids = {c["id"] for c in body["citations"]}
    for group in ("rights", "options", "next_steps"):
        for item in body["plan"][group]:
            assert set(item["citation_ids"]) <= ids


@pytest.mark.parametrize(
    "payload",
    [{}, {"query_en": ""}, {"query_en": SECRET * 400}, {"query_en": SECRET, "demo_scenario": "nope"}],
)
def test_errors_never_echo_the_story(payload: dict) -> None:
    r = client.post("/rag/query", json=payload)
    assert r.status_code == 422
    assert set(r.json()["error"]) == {"code", "message"}
    assert "Zebra" not in r.text


def test_story_never_reaches_the_logs(caplog: pytest.LogCaptureFixture) -> None:
    with caplog.at_level(logging.DEBUG):
        client.post("/rag/query", json={"query_en": f"My husband beats me {SECRET}"})
    assert "Zebra" not in caplog.text


@pytest.mark.parametrize(("name", "lang"), [("dv_hindi", "hi"), ("posh_marathi", "mr"), ("emergency", "hi")])
def test_cached_answers_are_fully_sourced(name: str, lang: str) -> None:
    corpus = load_corpus()
    r = RagResponse.model_validate(
        {**json.loads((CACHED_DIR / f"{name}.json").read_text(encoding="utf-8")), "source": "cached"}
    )
    assert r.plan and r.localized
    quotes = {c.id: [c.quote, *c.more_quotes] for c in r.citations}
    for item in r.plan.items():
        sid = item.citation_ids[0]
        assert any(claim_problem(item.text, q, corpus[sid]) is None for q in quotes[sid])
        assert not IPC.search(item.text)
    local = r.localized[lang].plan
    assert [i.citation_ids for i in local.items()] == [i.citation_ids for i in r.plan.items()]
    assert all(i.text != j.text for i, j in zip(local.items(), r.plan.items(), strict=True))
    assert (
        client.post("/rag/query", json={"query_en": "x", "demo_scenario": name}).json()["source"] == "cached"
    )


@pytest.mark.parametrize("name", ["questions", "tuning", "holdout"])
def test_evaluation_sets(name: str) -> None:
    # A space, not "": Windows drops an empty variable, and the script would then read a real key from .env.
    run = subprocess.run(
        [sys.executable, "eval/run_eval.py", "--set", name],
        cwd=ROOT,
        capture_output=True,
        text=True,
        env={**os.environ, "NVIDIA_API_KEY": " "},
    )
    assert run.returncode == 0, run.stdout


def test_dense_search_runs_through_llamaindex_and_qdrant(monkeypatch: pytest.MonkeyPatch) -> None:
    """A stand-in embedder proves the wiring. Real embedding quality is checked by `make live-check`."""
    words = ["dowry", "stalking", "committee", "custody", "image", "shelter"]
    kinds: set[str] = set()

    class FakeOpenAI:
        def __init__(self, **_: object) -> None:
            self.embeddings = self

        def create(self, input: list[str], extra_body: dict, **_: object) -> SimpleNamespace:
            kinds.add(extra_body["input_type"])
            data = [
                SimpleNamespace(index=i, embedding=[float(t.lower().count(w)) + 0.01 for w in words])
                for i, t in enumerate(input)
            ]
            return SimpleNamespace(data=data)

    monkeypatch.setattr("openai.OpenAI", FakeOpenAI)
    r = Retriever(Settings("k", "http://x", "m", "e", 1, ""))
    dense = r.dense()
    assert dense is not None
    top = dense.search("custody")
    assert top[0][0].split("#")[0] in {"PWDVA-2", "PWDVA-21", "POSH-25"}
    assert kinds == {"query", "passage"}
    assert r.search("custody of my child", ["domestic_violence"], [])


def test_slice_imports_no_other_slice() -> None:
    for path in (ROOT / "shelaw_rag").glob("*.py"):
        assert "shelaw_voice" not in path.read_text(encoding="utf-8")
