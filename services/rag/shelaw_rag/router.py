from __future__ import annotations

import logging
from collections.abc import Callable, Coroutine
from functools import lru_cache
from typing import Any

from fastapi import APIRouter, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute

from .plan import Engine
from .schemas import ErrorBody, ErrorResponse, RagQuery, RagResponse

log = logging.getLogger("shelaw.rag")


def error(status: int, code: str, message: str) -> JSONResponse:
    body = ErrorResponse(error=ErrorBody(code=code, message=message))
    return JSONResponse(body.model_dump(), status_code=status, headers={"Cache-Control": "no-store"})


class PrivateRoute(APIRoute):
    """Errors never repeat what the person wrote, and nothing is cached on the way back."""

    def get_route_handler(self) -> Callable[[Request], Coroutine[Any, Any, Response]]:
        handler = super().get_route_handler()

        async def wrapped(request: Request) -> Response:
            try:
                response = await handler(request)
            except RequestValidationError:
                return error(
                    422, "invalid_request", "The request is missing a field or a value is not valid."
                )
            except Exception as exc:
                log.error("unhandled error (%s)", type(exc).__name__)
                return error(500, "internal_error", "Something went wrong. Please try again.")
            response.headers["Cache-Control"] = "no-store"
            return response

        return wrapped


router = APIRouter(prefix="/rag", tags=["rag"], route_class=PrivateRoute)


@lru_cache(maxsize=1)
def engine() -> Engine:
    return Engine()


@router.post(
    "/query",
    response_model=RagResponse,
    responses={422: {"model": ErrorResponse}, 500: {"model": ErrorResponse}},
)
def query(body: RagQuery) -> RagResponse:
    return engine().answer(body)


@router.get("/health")
def health() -> dict[str, Any]:
    e = engine()
    return {"ok": True, "sections": len(e.retriever.corpus), "live_model": e.settings.live}
