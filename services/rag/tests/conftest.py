import os

os.environ["NVIDIA_API_KEY"] = ""  # tests never reach a real provider
os.environ["RAG_QDRANT_PATH"] = ""

import pytest

from shelaw_rag.config import Settings
from shelaw_rag.plan import Engine


@pytest.fixture(scope="session")
def engine() -> Engine:
    return Engine()


@pytest.fixture()
def live_settings() -> Settings:
    return Settings(
        api_key="test",
        base_url="http://localhost:1",
        llm_model="m",
        embed_model="e",
        timeout_s=1,
        qdrant_path="",
        answer_budget_s=1,
    )
