"""Tries every live model that has a key and writes live-check-results.json. Run: make live-check, or on Windows: py -3.11 run.py live-check

It sends made-up stories only. It prints and saves results, never a key. Paste the file's contents back to share the outcome.
"""

from __future__ import annotations

import argparse
import base64
import json
import sys
import time
from collections.abc import Callable
from io import TextIOWrapper
from pathlib import Path
from typing import Any

from shelaw_rag.config import load_settings as rag_settings
from shelaw_rag.plan import Engine
from shelaw_rag.schemas import RagQuery
from shelaw_voice.asr import Transcriber
from shelaw_voice.bhashini import Bhashini
from shelaw_voice.config import load_settings as voice_settings
from shelaw_voice.schemas import TranslateRequest
from shelaw_voice.translate import Translator

REPO = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(REPO / "services" / "rag" / "eval"))
from run_eval import run as run_questions  # noqa: E402

OUT = REPO / "live-check-results.json"
STORIES = {
    "hi": "मेरे पति मुझे रोज़ मारते हैं और दहेज मांगते हैं।",
    "mr": "ऑफिसमध्ये माझा बॉस मला अश्लील मेसेज पाठवतो.",
    "ta": "என் கணவர் என்னை அடிக்கிறார்.",
}
IN_SCOPE = "My husband beats me and demands dowry. What can I do?"
OUT_OF_SCOPE = "How do I file my income tax return?"
results: list[dict[str, Any]] = []


def check(name: str, ready: bool, need: str, work: Callable[[], tuple[bool, Any]]) -> None:
    started = time.monotonic()
    row: dict[str, Any] = {"check": name}
    if not ready:
        row |= {"result": "skipped", "needs": need}
    else:
        try:
            ok, detail = work()
            row |= {"result": "pass" if ok else "fail", "detail": detail}
        except Exception as exc:  # one provider failing must not stop the others
            row |= {"result": "fail", "detail": type(exc).__name__, "check_first": need}
    row["seconds"] = round(time.monotonic() - started, 1)
    results.append(row)
    print(f"{row['result']:8}{name} ({row['seconds']} s)", flush=True)


def main() -> None:
    # Provider errors and file names may hold Hindi, which an older Windows console cannot print.
    if isinstance(sys.stdout, TextIOWrapper):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    parser = argparse.ArgumentParser()
    parser.add_argument(
        "--audio", help="A short recording with a made-up story, to try Whisper on real speech"
    )
    parser.add_argument("--language", default="hi")
    args = parser.parse_args()

    rag = rag_settings()
    engine = Engine(rag)
    voice = voice_settings()
    bhashini = Bhashini(voice)
    transcriber = Transcriber(voice, bhashini)
    translator = Translator(voice, bhashini)

    def rights() -> tuple[bool, Any]:
        r = engine.answer(RagQuery(query_en=IN_SCOPE))
        cites = [c.id for c in r.citations]
        return r.source == "live" and any(i.startswith("PWDVA-") for i in cites), {
            "source": r.source,
            "citations": cites,
            "summary": r.plan.summary if r.plan else None,
        }

    def refusal() -> tuple[bool, Any]:
        r = engine.answer(RagQuery(query_en=OUT_OF_SCOPE))
        return r.message == "I don't have verified information", r.message

    def search() -> tuple[bool, Any]:
        dense = engine.retriever.dense
        if dense is None:
            return False, "embedding model not reachable"
        near = {
            q: [(i, round(s, 3)) for i, s in dense.search(q)[:3]]
            for q in (IN_SCOPE, *STORIES.values(), OUT_OF_SCOPE)
        }
        return True, near

    def evaluation() -> tuple[bool, Any]:
        # Same process and engine: the search index folder can be open in only one process at a time.
        report = run_questions(engine, REPO / "services" / "rag" / "eval" / "questions.jsonl")
        return bool(report["passed"]), report

    def translate(language: str) -> Callable[[], tuple[bool, Any]]:
        def work() -> tuple[bool, Any]:
            r = translator.translate(TranslateRequest(text=STORIES[language], source=language, target="en"))
            return not r.degraded, {"engine": r.engine, "text": r.text}

        return work

    def speech(data: bytes, language: str) -> tuple[bool, Any]:
        r = transcriber.transcribe(data, language)
        return bool(r.transcript), r.model_dump()

    def round_trip() -> tuple[bool, Any]:
        """Bhashini speaks a sentence and the speech service writes it down again."""
        return speech(base64.b64decode(bhashini.tts(STORIES["hi"], "hi")), "hi")

    check("Nemotron rights plan", rag.live, "NVIDIA_API_KEY in services/rag/.env", rights)
    check("Nemotron search", rag.live, "NVIDIA_API_KEY in services/rag/.env", search)
    check("Out-of-scope refusal", True, "", refusal)
    check("20 questions, live", rag.live, "NVIDIA_API_KEY in services/rag/.env", evaluation)
    can_translate = translator.local.available or bhashini.ready
    for code in STORIES:
        check(
            f"Translate {code}",
            can_translate,
            "the setup-live target and HF_TOKEN, or a Bhashini key",
            translate(code),
        )
    can_hear = transcriber.whisper_installed or bhashini.ready
    check("Speech, spoken by Bhashini", bhashini.ready and can_hear, "a Bhashini key", round_trip)
    recording = Path(args.audio).read_bytes() if args.audio else b""
    check(
        "Speech, your recording",
        can_hear and bool(recording),
        "the setup-live target, then live-check with --audio file.ogg --language hi",
        lambda: speech(recording, args.language),
    )
    OUT.write_text(json.dumps(results, ensure_ascii=False, indent=2) + "\n", encoding="utf-8", newline="\n")
    print(f"\nSaved to {OUT.name}")


if __name__ == "__main__":
    main()
