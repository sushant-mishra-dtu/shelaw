import os

for key in ("HF_TOKEN", "BHASHINI_INFERENCE_API_KEY", "BHASHINI_SERVICE_IDS"):
    os.environ[key] = ""  # tests never reach a real provider
os.environ["VOICE_MT_LOCAL"] = "0"

import json
import subprocess
from collections.abc import Callable
from pathlib import Path

import httpx
import pytest

from shelaw_voice.bhashini import Bhashini
from shelaw_voice.config import Settings


@pytest.fixture()
def recording(tmp_path: Path) -> Callable[..., bytes]:
    """A two-second tone with silence around it and personal tags in the file, in the formats phones produce."""

    def make(ext: str = "webm", codec: str = "libopus", silence: float = 3.0, tone: float = 2.0) -> bytes:
        path = tmp_path / f"asha-phone.{ext}"
        graph = (
            f"anullsrc=r=48000:cl=mono:d={silence}[a];sine=f=300:r=48000:d={tone}[b];anullsrc=r=48000:cl=mono:d={silence}[c];"
            "[a][b][c]concat=n=3:v=0:a=1"
        )
        subprocess.run(
            ["ffmpeg", "-v", "error", "-y", "-filter_complex", graph, "-c:a", codec, "-metadata", "title=Asha story",
             "-metadata", "artist=Asha", "-metadata", "location=+28.61+77.20/", str(path)],
            check=True,
        )  # fmt: skip
        return path.read_bytes()

    return make


@pytest.fixture()
def bhashini() -> Callable[[dict], tuple[Bhashini, list[dict]]]:
    def make(reply: dict, status: int = 200) -> tuple[Bhashini, list[dict]]:
        seen: list[dict] = []

        def handle(request: httpx.Request) -> httpx.Response:
            seen.append({"body": json.loads(request.content), "auth": request.headers.get("authorization")})
            return httpx.Response(
                status, json={"pipelineResponse": [reply]} if status == 200 else {"error": "x"}
            )

        settings = Settings(bhashini_key="k", bhashini_services={"asr:brx": "bodo-model"})
        return Bhashini(settings, transport=httpx.MockTransport(handle)), seen

    return make
