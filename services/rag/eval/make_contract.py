"""Rewrites the JSON Schema block in CONTRACT.md from the code. Run: python eval/make_contract.py"""

import json
import re
from pathlib import Path

from shelaw_rag.schemas import ErrorResponse, RagQuery, RagResponse

path = Path(__file__).resolve().parents[1] / "CONTRACT.md"
blocks = "\n\n".join(
    f"### {m.__name__}\n\n```json\n{json.dumps(m.model_json_schema(), indent=1)}\n```"
    for m in (RagQuery, RagResponse, ErrorResponse)
)
marker = "<!-- schemas: generated -->"
text = path.read_text(encoding="utf-8").split(marker)[0]
path.write_text(
    re.sub(r"\n+$", "\n\n", text) + marker + "\n\n" + blocks + "\n", encoding="utf-8", newline="\n"
)
