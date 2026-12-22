from __future__ import annotations

import json
import os
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
load_dotenv(ROOT / ".env", encoding="utf-8-sig")  # Windows editors may add a byte-order mark


@dataclass(frozen=True)
class Settings:
    asr_model: str = "small"
    asr_device: str = "cpu"
    asr_compute: str = "int8"
    mt_local: bool = True
    hf_token: str = ""
    bhashini_key: str = ""
    bhashini_url: str = "https://dhruva-api.bhashini.gov.in/services/inference/pipeline"
    bhashini_services: dict[str, str] = field(default_factory=dict)
    timeout_s: float = 25.0


def load_settings() -> Settings:
    env = os.environ.get
    try:
        services = json.loads(env("BHASHINI_SERVICE_IDS") or "{}")
    except json.JSONDecodeError:
        services = {}
    return Settings(
        asr_model=env("VOICE_ASR_MODEL", "small"),
        asr_device=env("VOICE_ASR_DEVICE", "cpu"),
        asr_compute=env("VOICE_ASR_COMPUTE", "int8"),
        mt_local=env("VOICE_MT_LOCAL", "1") == "1",
        hf_token=env("HF_TOKEN", "").strip(),
        bhashini_key=env("BHASHINI_INFERENCE_API_KEY", "").strip(),
        bhashini_url=env("BHASHINI_URL", Settings.bhashini_url),
        bhashini_services=services if isinstance(services, dict) else {},
        timeout_s=float(env("VOICE_TIMEOUT_S", "25")),
    )
