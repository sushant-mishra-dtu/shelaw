from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

from dotenv import load_dotenv

ROOT = Path(__file__).resolve().parent.parent
CORPUS_DIR = ROOT / "corpus"
CACHED_DIR = ROOT / "cached"

load_dotenv(ROOT / ".env", encoding="utf-8-sig")  # Windows editors may add a byte-order mark


@dataclass(frozen=True)
class Settings:
    api_key: str
    base_url: str
    llm_model: str
    embed_model: str
    timeout_s: float
    qdrant_path: str
    answer_budget_s: float = 8.0  # the longest a person waits for the model

    @property
    def live(self) -> bool:
        return bool(self.api_key)


def load_settings() -> Settings:
    env = os.environ.get
    return Settings(
        api_key=env("NVIDIA_API_KEY", "").strip(),
        base_url=env("RAG_BASE_URL", "https://integrate.api.nvidia.com/v1"),
        llm_model=env("RAG_LLM_MODEL", "nvidia/nemotron-3.5-lightning-30b-a3b"),
        embed_model=env("RAG_EMBED_MODEL", "nvidia/nemotron-3.5-embed-1b"),
        timeout_s=float(env("RAG_TIMEOUT_S", "20")),
        qdrant_path=env("RAG_QDRANT_PATH", ""),
        answer_budget_s=float(env("RAG_ANSWER_BUDGET_S", "8")),
    )
