from __future__ import annotations

import logging

from .bhashini import Bhashini, BhashiniError
from .pacing import for_speech
from .schemas import TtsResponse

log = logging.getLogger("shelaw.voice")


def speak(bhashini: Bhashini, text: str, language: str) -> TtsResponse:
    """Bhashini when a key is set. Otherwise the phone's own voice reads it, which also keeps the text on the phone."""
    if bhashini.ready:
        try:
            audio = bhashini.tts(for_speech(text), language)
            return TtsResponse(audio_base64=audio, mime="audio/wav", engine="bhashini", fallback=None)
        except BhashiniError as exc:
            log.warning("bhashini voice failed (%s)", exc)
    return TtsResponse(audio_base64=None, mime="audio/wav", engine="none", fallback="web_speech")
