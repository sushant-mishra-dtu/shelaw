"""Runs this slice alone on :8001 for its test page. It is not the project's backend; Member 6 owns that."""

from __future__ import annotations

import os

import uvicorn
from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .router import router


def create_app() -> FastAPI:
    app = FastAPI(title="SheLaw voice slice")
    origins = os.environ.get("VOICE_DEV_CORS", "http://localhost:3000").split(",")
    app.add_middleware(
        CORSMiddleware, allow_origins=origins, allow_methods=["GET", "POST"], allow_headers=["content-type"]
    )
    app.include_router(router)
    return app


if __name__ == "__main__":
    uvicorn.run(create_app(), host="127.0.0.1", port=8001, access_log=False)
