"""Checked answers for the three demo scenarios. They are fixed files, so they work with no network at all."""

from __future__ import annotations

import json
from functools import lru_cache

from .config import CACHED_DIR
from .schemas import RagResponse, Scenario, Tag, Urgency


@lru_cache(maxsize=8)
def _read(name: str) -> str:
    return (CACHED_DIR / f"{name}.json").read_text(encoding="utf-8")


def load(name: Scenario) -> RagResponse:
    return RagResponse.model_validate({**json.loads(_read(name)), "source": "cached"})


def for_tags(tags: list[Tag], urgency: Urgency) -> RagResponse | None:
    name: Scenario | None = (
        "dv_hindi" if "domestic_violence" in tags else "posh_marathi" if "POSH" in tags else None
    )
    if name is None:
        return None
    return load(name).model_copy(update={"tags": tags, "urgency": urgency, "localized": None})
