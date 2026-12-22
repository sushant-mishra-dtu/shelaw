"""Rewrites the JSON Schema block in CONTRACT.md from the code. Run: python make_contract.py"""

import json
import re
from pathlib import Path

from shelaw_voice import schemas as s

path = Path(__file__).resolve().parent / "CONTRACT.md"
MODELS = (
    s.AsrResponse,
    s.TranslateRequest,
    s.TranslateResponse,
    s.AnalyzeRequest,
    s.AnalyzeResponse,
    s.TtsRequest,
    s.TtsResponse,
    s.ErrorResponse,
)
blocks = "\n\n".join(
    f"### {m.__name__}\n\n```json\n{json.dumps(m.model_json_schema(), indent=1)}\n```" for m in MODELS
)
marker = "<!-- schemas: generated -->"
text = path.read_text(encoding="utf-8").split(marker)[0]
path.write_text(
    re.sub(r"\n+$", "\n\n", text) + marker + "\n\n" + blocks + "\n", encoding="utf-8", newline="\n"
)
