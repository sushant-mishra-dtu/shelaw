"""Builds the offline rights guides from the checked cached answers. Run: python make_guides.py"""

import json
from pathlib import Path
from typing import Any

HERE = Path(__file__).resolve().parent
OUT = HERE.parents[1] / "web" / "public" / "guides"
GUIDES = {
    "dv_hindi": ("home", {"en": "Violence at home and dowry", "hi": "घर में हिंसा और दहेज"}),
    "posh_marathi": ("work", {"en": "Harassment at work", "mr": "कामाच्या ठिकाणी छळ"}),
    "emergency": ("danger", {"en": "When you are in danger", "hi": "जब आप ख़तरे में हों"}),
}


def build() -> dict[str, str]:
    files: dict[str, str] = {}
    index = []
    for name, (guide_id, title) in GUIDES.items():
        data = json.loads((HERE / "cached" / f"{name}.json").read_text(encoding="utf-8"))
        plans: dict[str, Any] = {"en": data["plan"], **{k: v["plan"] for k, v in data["localized"].items()}}
        guide = {
            "id": guide_id,
            "title": title,
            "disclaimer": {
                "en": data["disclaimer"],
                **{k: v["disclaimer"] for k, v in data["localized"].items()},
            },
            "plans": plans,
            "sources": {
                c["id"]: {k: c[k] for k in ("act", "section", "heading", "source_url")}
                for c in data["citations"]
            },
        }
        files[f"{guide_id}.json"] = json.dumps(guide, ensure_ascii=False, indent=1) + "\n"
        index.append({"id": guide_id, "title": title})
    files["index.json"] = json.dumps({"guides": index}, ensure_ascii=False, indent=1) + "\n"
    return files


if __name__ == "__main__":
    OUT.mkdir(parents=True, exist_ok=True)
    for name, text in build().items():
        (OUT / name).write_text(text, encoding="utf-8", newline="\n")
