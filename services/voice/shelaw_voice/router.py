from __future__ import annotations

import logging
from collections.abc import Callable, Coroutine
from functools import lru_cache
from typing import Annotated, Any

from fastapi import APIRouter, File, Form, Request, Response, UploadFile
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute

from .analyze import analyze as run_analyze
from .asr import Transcriber
from .audio import MAX_BYTES, AudioError
from .bhashini import Bhashini
from .config import load_settings
from .languages import LANGUAGES
from .schemas import (
    AnalyzeRequest,
    AnalyzeResponse,
    AsrResponse,
    ErrorBody,
    ErrorResponse,
    TranslateRequest,
    TranslateResponse,
    TtsRequest,
    TtsResponse,
)
from .translate import Translator
from .tts import speak

log = logging.getLogger("shelaw.voice")


def error(status: int, code: str, message: str) -> JSONResponse:
    body = ErrorResponse(error=ErrorBody(code=code, message=message))
    return JSONResponse(body.model_dump(), status_code=status, headers={"Cache-Control": "no-store"})


class PrivateRoute(APIRoute):
    """Errors never repeat what the person said, and nothing is cached on the way back."""

    def get_route_handler(self) -> Callable[[Request], Coroutine[Any, Any, Response]]:
        handler = super().get_route_handler()

        async def wrapped(request: Request) -> Response:
            length = request.headers.get("content-length", "0")
            if length.isdigit() and int(length) > MAX_BYTES + 64 * 1024:
                return error(
                    413, "audio_too_large", "The recording is too long. Please record under three minutes."
                )
            try:
                response = await handler(request)
            except RequestValidationError:
                return error(
                    422, "invalid_request", "The request is missing a field or a value is not valid."
                )
            except AudioError as exc:
                return error(422, exc.code, exc.message)
            except Exception as exc:
                log.error("unhandled error (%s)", type(exc).__name__)
                return error(500, "internal_error", "Something went wrong. Please try again.")
            response.headers["Cache-Control"] = "no-store"
            return response

        return wrapped


ERRORS: dict[int | str, dict[str, Any]] = {s: {"model": ErrorResponse} for s in (413, 422, 500)}
router = APIRouter(tags=["voice"], route_class=PrivateRoute, responses=ERRORS)


class Services:
    def __init__(self) -> None:
        self.settings = load_settings()
        self.bhashini = Bhashini(self.settings)
        self.transcriber = Transcriber(self.settings, self.bhashini)
        self.translator = Translator(self.settings, self.bhashini)


@lru_cache(maxsize=1)
def services() -> Services:
    return Services()


@router.post("/asr", response_model=AsrResponse)
def asr(
    audio: Annotated[UploadFile, File()], language_hint: Annotated[str | None, Form()] = None
) -> AsrResponse:
    # The upload's own file name and type are ignored: both can carry details about her or her phone.
    return services().transcriber.transcribe(audio.file.read(MAX_BYTES + 1), language_hint)


@router.post("/translate", response_model=TranslateResponse)
def translate(body: TranslateRequest) -> TranslateResponse:
    return services().translator.translate(body)


@router.post("/analyze", response_model=AnalyzeResponse)
def analyze(body: AnalyzeRequest) -> AnalyzeResponse:
    return run_analyze(body)


@router.post("/tts", response_model=TtsResponse)
def tts(body: TtsRequest) -> TtsResponse:
    return speak(services().bhashini, body.text, body.language)


@router.get("/voice/capabilities")
def capabilities() -> dict[str, Any]:
    """What this server can do now, so the app can show the right choices before she records."""
    s = services()
    whisper, bhashini = s.transcriber.whisper_installed, s.bhashini.ready
    return {
        "speech": sorted(c for c, lang in LANGUAGES.items() if (whisper and lang.whisper) or bhashini),
        "translation": "indictrans2"
        if s.translator.local.available
        else "bhashini"
        if bhashini
        else "key_points",
        "spoken_replies": "bhashini" if bhashini else "phone",
    }
