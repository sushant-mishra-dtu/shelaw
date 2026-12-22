import io
import logging
import subprocess
import tempfile
import wave
from pathlib import Path
from types import SimpleNamespace

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from shelaw_voice import router
from shelaw_voice.asr import Transcriber
from shelaw_voice.audio import AudioError, normalise
from shelaw_voice.bhashini import Bhashini
from shelaw_voice.config import Settings
from shelaw_voice.tts import speak

app = FastAPI()
app.include_router(router)
client = TestClient(app)


class FakeWhisper:
    def __init__(self, *segments: tuple[str, float, float], language: str = "hi") -> None:
        self.segments = segments
        self.language = language
        self.heard: bytes = b""

    def transcribe(self, audio: io.BytesIO, language: str | None, **_: object):  # type: ignore[no-untyped-def]
        self.heard = audio.read()
        rows = [SimpleNamespace(text=t, avg_logprob=p, no_speech_prob=n) for t, p, n in self.segments]
        return iter(rows), SimpleNamespace(language=language or self.language)


def transcriber(model: object | None, bh: Bhashini | None = None) -> Transcriber:
    settings = Settings()
    t = Transcriber(settings, bh or Bhashini(settings))
    t._model, t._failed = model, model is None
    return t


@pytest.mark.parametrize(
    ("ext", "codec"),
    [("webm", "libopus"), ("ogg", "libopus"), ("mp4", "aac"), ("wav", "pcm_s16le"), ("mp3", "libmp3lame")],
)
def test_audio_is_cleaned(recording, ext: str, codec: str) -> None:  # type: ignore[no-untyped-def]
    raw = recording(ext, codec)
    assert b"Asha" in raw
    out, seconds = normalise(raw)
    assert b"Asha" not in out and b"LIST" not in out and b"28.61" not in out
    with wave.open(io.BytesIO(out)) as w:
        assert (w.getnchannels(), w.getframerate(), w.getsampwidth()) == (1, 16000, 2)
        assert abs(w.getnframes() / 16000 - seconds) < 0.01
    assert 1.8 < seconds < 4.0  # the clip was eight seconds, six of them silent


@pytest.mark.parametrize(
    "data",
    [
        b"",
        b"not audio at all",
        b"#EXTM3U\nhttp://127.0.0.1/secret\n",
        b"ffconcat version 1.0\nfile /etc/passwd\n",
    ],
)
def test_bad_audio_is_refused(data: bytes) -> None:
    with pytest.raises(AudioError):
        normalise(data)


def test_whisper_result(recording) -> None:  # type: ignore[no-untyped-def]
    model = FakeWhisper(("मेरा पति मुझे मारता है", -0.2, 0.1), ("Thanks for watching", -1.6, 0.9))
    r = transcriber(model).transcribe(recording(), None)
    assert r.transcript == "मेरा पति मुझे मारता है"  # words invented over silence are dropped
    assert (r.language, r.engine, r.fallback) == ("hi", "whisper", None)
    assert 0.7 < r.confidence < 0.9
    assert model.heard.startswith(b"RIFF")


def test_language_whisper_lacks_goes_to_bhashini(recording, bhashini) -> None:  # type: ignore[no-untyped-def]
    bh, seen = bhashini({"output": [{"source": "बर'"}]})
    r = transcriber(FakeWhisper(("wrong", -0.1, 0.0)), bh).transcribe(recording(), "brx")
    assert (r.engine, r.transcript) == ("bhashini", "बर'")
    assert seen[0]["body"]["pipelineTasks"][0]["config"]["serviceId"] == "bodo-model"
    assert set(seen[0]["body"]["inputData"]["audio"][0]) == {"audioContent"}


@pytest.mark.parametrize(("hint", "fallback"), [("hi", "web_speech"), ("sat", "typed"), (None, "typed")])
def test_no_engine_tells_the_app_what_to_offer(recording, hint: str | None, fallback: str) -> None:  # type: ignore[no-untyped-def]
    r = transcriber(None).transcribe(recording(), hint)
    assert (r.transcript, r.engine, r.fallback) == ("", "none", fallback)


def test_silence_is_not_sent_to_a_model(recording) -> None:  # type: ignore[no-untyped-def]
    model = FakeWhisper(("invented", -0.1, 0.0))
    r = transcriber(model).transcribe(recording(tone=0.05), "hi")
    assert r.transcript == "" and model.heard == b""


def test_asr_endpoint_ignores_the_file_name(recording, caplog) -> None:  # type: ignore[no-untyped-def]
    with caplog.at_level(logging.DEBUG):
        r = client.post(
            "/asr",
            files={"audio": ("asha-9876543210.webm", recording(), "audio/webm")},
            data={"language_hint": "hi"},
        )
    assert r.status_code == 200 and r.headers["cache-control"] == "no-store"
    assert r.json()["fallback"] == "web_speech"
    assert "asha" not in (caplog.text + r.text).lower()


def test_no_recording_is_left_behind(recording) -> None:  # type: ignore[no-untyped-def]
    normalise(recording())
    left = [p for root in ("/dev/shm", tempfile.gettempdir()) for p in Path(root).glob("shelaw-*")]
    assert left == []


def test_errors_never_echo_input() -> None:
    bad = [
        client.post("/translate", json={"text": "Zebra story", "target": "xx"}),
        client.post("/analyze", json={"text_original": "Zebra story"}),
        client.post("/tts", json={"text": "Zebra " * 900}),
        client.post("/asr", files={"audio": ("Zebra.webm", b"Zebra", "audio/webm")}),
        client.post("/asr", content=b"x", headers={"content-length": str(50 * 1024 * 1024)}),
    ]
    assert [r.status_code for r in bad] == [422, 422, 422, 422, 413]
    for r in bad:
        assert set(r.json()["error"]) == {"code", "message"} and "Zebra" not in r.text


def test_translate_and_analyze_endpoints() -> None:
    r = client.post(
        "/translate", json={"text": "मेरा पति मुझे मारता है", "source": "auto", "target": "en"}
    ).json()
    assert r["degraded"] is True
    a = client.post(
        "/analyze", json={"text_en": r["text"], "text_original": "मेरा पति मुझे मारता है", "language": "hi"}
    ).json()
    assert a["incident_types"] == ["domestic_violence"]
    assert client.get("/voice/capabilities").json()["translation"] == "key_points"


def test_tts(bhashini) -> None:  # type: ignore[no-untyped-def]
    assert client.post("/tts", json={"text": "नमस्ते", "language": "hi"}).json()["fallback"] == "web_speech"
    bh, seen = bhashini({"audio": [{"audioContent": "UklGRg=="}]})
    r = speak(bh, "You are safe here. [PWDVA-18]", "en")
    assert (r.audio_base64, r.engine) == ("UklGRg==", "bhashini")
    assert seen[0]["body"]["inputData"]["input"][0]["source"] == "You are safe here."


def test_slice_imports_no_other_slice() -> None:
    root = Path(__file__).resolve().parents[1] / "shelaw_voice"
    assert not any("shelaw_rag" in p.read_text(encoding="utf-8") for p in root.glob("*.py"))


def test_ffmpeg_is_present() -> None:
    assert subprocess.run(["ffmpeg", "-version"], capture_output=True).returncode == 0
