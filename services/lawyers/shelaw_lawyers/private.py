"""Privacy rules shared by every route: errors never repeat her words, logs hold error types only, nothing is cached."""

from __future__ import annotations

import logging
from collections.abc import Callable, Coroutine
from typing import Any

from fastapi import HTTPException, Request, Response
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from fastapi.routing import APIRoute

log = logging.getLogger("shelaw.lawyers")
NO_STORE = {"Cache-Control": "no-store"}


class PrivateRoute(APIRoute):
    def get_route_handler(self) -> Callable[[Request], Coroutine[Any, Any, Response]]:
        handler = super().get_route_handler()

        async def wrapped(request: Request) -> Response:
            try:
                response = await handler(request)
            except RequestValidationError as exc:
                # FastAPI's own reply also holds `input`, which is what she typed.
                detail = [{"loc": list(e["loc"]), "msg": e["msg"], "type": e["type"]} for e in exc.errors()]
                return JSONResponse({"detail": detail}, status_code=422, headers=NO_STORE)
            except HTTPException as exc:
                return JSONResponse({"detail": exc.detail}, status_code=exc.status_code, headers=NO_STORE)
            except Exception as exc:
                log.error("unhandled error (%s)", type(exc).__name__)
                return JSONResponse(
                    {"detail": "Something went wrong. Please try again."}, status_code=500, headers=NO_STORE
                )
            response.headers["Cache-Control"] = "no-store"
            return response

        return wrapped
