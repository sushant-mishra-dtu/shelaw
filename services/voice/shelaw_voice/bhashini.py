"""One small client for Bhashini's inference pipeline. Every caller has a fallback when this raises."""

from __future__ import annotations

import base64
from typing import Any

import httpx

from .config import Settings

# From Bhashini's own examples. Speech models vary by account, so those IDs come from BHASHINI_SERVICE_IDS.
DEFAULT_SERVICES = {
    "translation": "ai4bharat/indictrans-v2-all-gpu--t4",
    "transliteration": "ai4bharat/indicxlit--gpu-t4",
}


class BhashiniError(RuntimeError):
    pass


class Bhashini:
    def __init__(self, settings: Settings, transport: httpx.BaseTransport | None = None) -> None:
        self.settings = settings
        self._client = httpx.Client(timeout=settings.timeout_s, transport=transport)

    @property
    def ready(self) -> bool:
        return bool(self.settings.bhashini_key)

    def _call(
        self, task: str, language: dict[str, str], data: dict[str, Any], **config: Any
    ) -> dict[str, Any]:
        if not self.ready:
            raise BhashiniError("no key")
        services = {**DEFAULT_SERVICES, **self.settings.bhashini_services}
        service = services.get(f"{task}:{language['sourceLanguage']}") or services.get(task)
        body = {
            "pipelineTasks": [
                {
                    "taskType": task,
                    "config": {"language": language, **({"serviceId": service} if service else {}), **config},
                }
            ],
            "inputData": data,
        }
        try:
            res = self._client.post(
                self.settings.bhashini_url,
                json=body,
                headers={"Authorization": self.settings.bhashini_key, "Accept": "*/*"},
            )
            res.raise_for_status()
            return res.json()["pipelineResponse"][0]
        except (httpx.HTTPError, KeyError, IndexError, TypeError, ValueError) as exc:
            # The provider's message could repeat the text we sent, so only the type goes further.
            raise BhashiniError(type(exc).__name__) from None

    @staticmethod
    def _text(reply: dict[str, Any], key: str) -> str:
        try:
            value = reply["output"][0][key]
        except (KeyError, IndexError, TypeError):
            raise BhashiniError("unexpected reply") from None
        if isinstance(value, list):  # transliteration can return a ranked list
            value = value[0] if value else ""
        if not isinstance(value, str) or not value.strip():
            raise BhashiniError("empty reply")
        return value.strip()

    def asr(self, wav: bytes, language: str) -> str:
        audio = {"audio": [{"audioContent": base64.b64encode(wav).decode()}]}
        return self._text(self._call("asr", {"sourceLanguage": language}, audio), "source")

    def translate(self, text: str, source: str, target: str) -> str:
        pair = {"sourceLanguage": source, "targetLanguage": target}
        return self._text(self._call("translation", pair, {"input": [{"source": text}]}), "target")

    def transliterate(self, text: str, target: str) -> str:
        pair = {"sourceLanguage": "en", "targetLanguage": target}
        return self._text(self._call("transliteration", pair, {"input": [{"source": text}]}), "target")

    def tts(self, text: str, language: str) -> str:
        reply = self._call(
            "tts", {"sourceLanguage": language}, {"input": [{"source": text}]}, gender="female", speed=0.9
        )
        try:
            audio = reply["audio"][0]["audioContent"]
        except (KeyError, IndexError, TypeError):
            raise BhashiniError("unexpected reply") from None
        if not audio:
            raise BhashiniError("empty reply")
        return audio
