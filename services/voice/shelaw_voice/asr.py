"""Speech to text. Whisper on this machine, Bhashini for languages Whisper lacks, else the app falls back."""

from __future__ import annotations

import io
import logging
import math
import threading
from importlib.util import find_spec
from typing import Any

from .audio import normalise
from .bhashini import Bhashini, BhashiniError
from .config import Settings
from .languages import LANGUAGES
from .schemas import AsrResponse

log = logging.getLogger("shelaw.voice")
MIN_SPEECH_S = 0.4


class Transcriber:
    def __init__(self, settings: Settings, bhashini: Bhashini) -> None:
        self.settings = settings
        self.bhashini = bhashini
        self._model: Any = None
        self._failed = find_spec("faster_whisper") is None
        self._lock = threading.Lock()

    @property
    def whisper_installed(self) -> bool:
        return not self._failed

    def _whisper(self) -> Any:
        if self._model is None and not self._failed:
            try:
                from faster_whisper import WhisperModel

                self._model = WhisperModel(
                    self.settings.asr_model,
                    device=self.settings.asr_device,
                    compute_type=self.settings.asr_compute,
                )
            except Exception as exc:  # weights not downloaded, no memory, and so on
                log.warning("whisper unavailable (%s)", type(exc).__name__)
                self._failed = True
        return self._model

    def transcribe(self, data: bytes, hint: str | None) -> AsrResponse:
        wav, seconds = normalise(data)
        hint = hint if hint in LANGUAGES else None
        if seconds < MIN_SPEECH_S:
            return self._nothing(hint, seconds)
        use_whisper = hint is None or LANGUAGES[hint].whisper
        steps = [self._by_whisper, self._by_bhashini] if use_whisper else [self._by_bhashini]
        for step in steps:
            result = step(wav, seconds, hint)
            if result is not None:
                return result
        return self._nothing(hint, seconds)

    def _by_whisper(self, wav: bytes, seconds: float, hint: str | None) -> AsrResponse | None:
        with self._lock:  # one model, one recording at a time
            model = self._whisper()
            if model is None:
                return None
            try:
                segments, info = model.transcribe(
                    io.BytesIO(wav),
                    language=hint,
                    vad_filter=True,
                    beam_size=5,
                    condition_on_previous_text=False,
                )
                # Whisper can invent words over silence. Those segments score badly on both numbers.
                kept = [s for s in segments if not (s.no_speech_prob > 0.6 and s.avg_logprob < -1.0)]
            except Exception as exc:
                log.warning("whisper failed (%s)", type(exc).__name__)
                return None
        text = " ".join(s.text.strip() for s in kept).strip()
        if not text:
            return None
        score = math.exp(sum(s.avg_logprob for s in kept) / len(kept))
        language = info.language if info.language in LANGUAGES else hint
        return AsrResponse(
            transcript=text,
            language=language,
            confidence=round(min(1.0, max(0.0, score)), 3),
            duration_s=round(seconds, 2),
            engine="whisper",
            fallback=None,
        )

    def _by_bhashini(self, wav: bytes, seconds: float, hint: str | None) -> AsrResponse | None:
        if not self.bhashini.ready or hint is None:
            return None
        try:
            text = self.bhashini.asr(wav, hint)
        except BhashiniError as exc:
            log.warning("bhashini speech failed (%s)", exc)
            return None
        # Bhashini gives no score, so the app always asks the person to check the text.
        return AsrResponse(
            transcript=text,
            language=hint,
            confidence=0.5,
            duration_s=round(seconds, 2),
            engine="bhashini",
            fallback=None,
        )

    @staticmethod
    def _nothing(hint: str | None, seconds: float) -> AsrResponse:
        browser = hint is not None and LANGUAGES[hint].web_speech
        return AsrResponse(
            transcript="",
            language=hint,
            confidence=0.0,
            duration_s=round(seconds, 2),
            engine="none",
            fallback="web_speech" if browser else "typed",
        )
