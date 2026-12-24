import os

for key in (
    "NVIDIA_API_KEY",
    "HF_TOKEN",
    "BHASHINI_INFERENCE_API_KEY",
    "BHASHINI_SERVICE_IDS",
    "RAG_QDRANT_PATH",
):
    os.environ[key] = ""  # tests never reach a real provider
os.environ["VOICE_MT_LOCAL"] = "0"
os.environ.pop("PLATFORM_CORS", None)
os.environ.pop("SHELAW_DB_PATH", None)

import pytest
from fastapi.testclient import TestClient

from shelaw_platform.main import app


@pytest.fixture(scope="session")
def client() -> TestClient:
    return TestClient(app, raise_server_exceptions=False)
