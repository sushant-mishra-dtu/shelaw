"""A slow or broken provider never keeps her waiting."""

from __future__ import annotations

import json
import time
from collections.abc import Iterator
from dataclasses import replace
from types import SimpleNamespace
from typing import Any

import pytest

from shelaw_rag import llm, retrieve
from shelaw_rag.config import Settings
from shelaw_rag.plan import Engine
from shelaw_rag.retrieve import Retriever
from shelaw_rag.schemas import RagQuery

GOOD = "every woman in a domestic relationship shall have the right to reside in the shared household"
ITEM = {
    "kind": "right",
    "text": "You have a right to live in the shared home.",
    "section_id": "PWDVA-17",
    "quote": GOOD,
}
WHOLE = json.dumps({"summary": "", "items": [ITEM]})
CUT = WHOLE[:-2] + ', {"kind": "option", "text": "You can ask'


class Stream:
    def __init__(self, text: str, stall_s: float) -> None:
        self.text, self.stall_s = text, stall_s

    def __enter__(self) -> Stream:
        return self

    def __exit__(self, *_: object) -> None: ...

    def __iter__(self) -> Iterator[Any]:
        for i in range(0, len(self.text), 20):
            yield SimpleNamespace(
                choices=[SimpleNamespace(delta=SimpleNamespace(content=self.text[i : i + 20]))]
            )
        time.sleep(self.stall_s)


def provider(monkeypatch: pytest.MonkeyPatch, text: str, stall_s: float) -> None:
    chat = SimpleNamespace(completions=SimpleNamespace(create=lambda **_: Stream(text, stall_s)))
    monkeypatch.setattr(llm, "OpenAI", lambda **_: SimpleNamespace(chat=chat))


def ask(settings: Settings) -> tuple[Any, float]:
    e = Engine(replace(settings, answer_budget_s=0.3))
    e.retriever._dense_failed = True
    started = time.monotonic()
    r = e.answer(RagQuery(query_en="My husband wants to throw me out"))
    return r, time.monotonic() - started


def test_a_whole_answer_is_used_as_it_is(live_settings: Settings, monkeypatch: pytest.MonkeyPatch) -> None:
    provider(monkeypatch, WHOLE, 0)
    r, _ = ask(live_settings)
    assert r.source == "live"
    assert [i.text for i in r.plan.rights] == [ITEM["text"]]
    assert not r.plan.next_steps


def test_a_slow_answer_is_cut_off_and_filled_from_notes(
    live_settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    provider(monkeypatch, CUT, 3)
    r, seconds = ask(live_settings)
    assert seconds < 1.5
    assert r.source == "live"
    assert [i.text for i in r.plan.rights] == [ITEM["text"]]
    assert r.plan.next_steps
    assert "You can ask" not in [i.text for i in r.plan.options]
    assert {c for i in r.plan.next_steps for c in i.citation_ids} <= {c.id for c in r.citations}


def test_a_silent_model_means_checked_notes(live_settings: Settings, monkeypatch: pytest.MonkeyPatch) -> None:
    provider(monkeypatch, "", 3)
    r, seconds = ask(live_settings)
    assert seconds < 1.5
    assert r.source == "retrieval_only"


def test_building_the_index_does_not_hold_up_a_question(
    live_settings: Settings, monkeypatch: pytest.MonkeyPatch
) -> None:
    builds: list[int] = []

    def slow(*_: object) -> None:
        builds.append(1)
        time.sleep(0.4)
        raise TimeoutError

    monkeypatch.setattr(retrieve, "Dense", slow)
    r = Retriever(live_settings)
    started = time.monotonic()
    assert r.search("custody of my child", ["domestic_violence"], [])
    assert r.search("custody of my child", ["domestic_violence"], [])
    assert time.monotonic() - started < 0.3
    time.sleep(0.6)
    assert r.ready_dense() is None and len(builds) == 1  # failed, so it waits before trying again
    r._retry_at = 0
    r.ready_dense()
    time.sleep(0.1)
    assert len(builds) == 2
