import json
from pathlib import Path
from typing import Any, Dict, Optional

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

app = FastAPI(title="SheLaw Platform Orchestrator", version="1.0.0")

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# Path to Member 2's cached demo JSON fallbacks
CACHED_RAG_DIR = Path(__file__).resolve().parent.parent / "rag" / "cached"


class TriageRequest(BaseModel):
    text: str
    language: Optional[str] = "en"


def load_cached_fallback(filename: str) -> Dict[str, Any]:
    path = CACHED_RAG_DIR / filename
    if path.exists():
        with open(path, "r", encoding="utf-8") as f:
            return json.load(f)
    return {
        "plan": "You can contact the Women Helpline (181) or Emergency Response (112) immediately.",
        "citations": [],
        "tags": ["general"],
    }


def detect_urgency(text: str) -> str:
    lowered = text.lower()
    high_risk_keywords = [
        "kill", "beat", "hit", "danger", "emergency", "blood", "weapon",
        "threat", "unsafe", "maar", "bachao", "madad", "112", "181",
    ]
    if any(word in lowered for word in high_risk_keywords):
        return "high"
    return "medium"


@app.get("/health")
def health() -> Dict[str, str]:
    return {"status": "ok", "service": "shelaw-platform"}


@app.post("/triage")
def triage(payload: TriageRequest) -> Dict[str, Any]:
    # Zero-log rule: do NOT log payload.text or request bodies.
    text = payload.text.strip()
    urgency = detect_urgency(text)
    lowered = text.lower()

    if urgency == "high":
        fallback = load_cached_fallback("emergency.json")
        tags = ["emergency"]
    elif "office" in lowered or "boss" in lowered or "workplace" in lowered or "posh" in lowered:
        fallback = load_cached_fallback("posh_marathi.json")
        tags = ["posh", "workplace"]
    else:
        fallback = load_cached_fallback("dv_hindi.json")
        tags = ["domestic_violence", "pwdva"]

    return {
        "urgency": urgency,
        "language": payload.language or "en",
        "plan": fallback.get("plan", fallback),
        "citations": fallback.get("citations", []),
        "tags": tags,
        "source": "cached_fallback",
    }