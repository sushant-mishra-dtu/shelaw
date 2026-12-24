"""One server for the whole app: /triage, the voice and legal services it joins, and lawyer matching beside them.

Run it with `run.py dev-platform`, or `uvicorn shelaw_platform.main:app --port 8000 --no-access-log`.
The package is not called `platform`, because Python has a module of that name and would load it instead.
"""

from __future__ import annotations

import os

import uvicorn
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from shelaw_lawyers import story
from shelaw_lawyers.db import ensure_seeded
from shelaw_lawyers.main import app as lawyers_app
from shelaw_rag.router import router as rag_router
from shelaw_voice.router import router as voice_router

from .stories import read_story
from .triage import router as triage_router


def create_app() -> FastAPI:
    app = FastAPI(title="SheLaw Platform Orchestrator", version="1.0.0")
    # Only our own web app may read the replies. PLATFORM_CORS takes a comma separated list for a deployment.
    origins = [
        o.strip() for o in os.environ.get("PLATFORM_CORS", "http://localhost:3000").split(",") if o.strip()
    ]
    app.add_middleware(
        CORSMiddleware, allow_origins=origins, allow_methods=["GET", "POST", "PATCH"], allow_headers=["content-type"]
    )
    app.include_router(triage_router)
    app.include_router(voice_router)
    app.include_router(rag_router)
    # Mounted, not included: it has a /health and a /docs of its own. Mounting skips its start-up step, so that runs here.
    ensure_seeded()
    story.reader = read_story
    app.mount("/lawyer-matching", lawyers_app)
    return app


app = create_app()


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok", "service": "shelaw-platform"}


if __name__ == "__main__":
    # No access log: it would keep her IP address and the time she asked for help.
    uvicorn.run(app, host="127.0.0.1", port=8000, access_log=False)
