"""Translation both ways: IndicTrans2 on this machine, then Bhashini, then key points or the original text."""

from __future__ import annotations

import logging
import re
import threading
from importlib.util import find_spec
from typing import Any, ClassVar

from . import indic_processor
from .bhashini import Bhashini, BhashiniError
from .config import Settings
from .languages import LANGUAGES, detect_language
from .lexicon import key_points
from .schemas import TranslateRequest, TranslateResponse
from .transliterate import looks_like_hinglish, to_devanagari

log = logging.getLogger("shelaw.voice")

# Law references, help numbers and privacy placeholders must come out exactly as they went in.
PROTECTED = re.compile(
    r"\[[A-Z]+(?:_\d+)?\]"
    r"|\b(?:PWDVA|POSH|BNS|BNSS|DPA|ITA)(?:-\d+[A-Z]{0,2})?\b"
    r"|\b\d+(?:\(\d+\))*[A-Z]{0,2}(?:\([a-z]\))?(?!\w)"
)
_DIGITS = str.maketrans("०१२३४५६७८९০১২৩৪৫৬৭৮৯௦௧௨௩௪௫௬௭௮௯౦౧౨౩౪౫౬౭౮౯೦೧೨೩೪೫೬೭೮೯൦൧൨൩൪൫൬൭൮൯૦૧૨૩૪૫૬૭૮૯੦੧੨੩੪੫੬੭੮੯୦୧୨୩୪୫୬୭୮୯۰۱۲۳۴۵۶۷۸۹", "0123456789" * 10)  # fmt: skip


def missing_terms(source: str, result: str) -> list[str]:
    plain = result.translate(_DIGITS)
    return [t for t in dict.fromkeys(PROTECTED.findall(source.translate(_DIGITS))) if t not in plain]


class IndicTrans2:
    """AI4Bharat's 200M distilled models. They download on first use and need a Hugging Face token."""

    MODELS: ClassVar[dict[str, str]] = {
        "indic-en": "ai4bharat/indictrans2-indic-en-dist-200M",
        "en-indic": "ai4bharat/indictrans2-en-indic-dist-200M",
    }

    def __init__(self, settings: Settings) -> None:
        self.settings = settings
        self._loaded: dict[str, tuple[Any, Any]] = {}
        self._failed = not settings.mt_local or any(
            find_spec(m) is None for m in ("torch", "transformers", "indicnlp", "sacremoses", "regex")
        )
        self._lock = threading.Lock()

    @property
    def available(self) -> bool:
        return not self._failed

    def _load(self, direction: str) -> tuple[Any, Any]:
        if direction not in self._loaded:
            from transformers import AutoModelForSeq2SeqLM, AutoTokenizer

            name = self.MODELS[direction]
            token = self.settings.hf_token or None
            tokenizer = AutoTokenizer.from_pretrained(name, trust_remote_code=True, token=token)
            model = AutoModelForSeq2SeqLM.from_pretrained(name, trust_remote_code=True, token=token).eval()
            self._loaded[direction] = (tokenizer, model)
        return self._loaded[direction]

    def translate(self, lines: list[str], source: str, target: str) -> list[str]:
        """Raises on any failure, so the caller can move to the next engine."""
        src, tgt = LANGUAGES[source].flores, LANGUAGES[target].flores
        if source != "en" and target != "en":  # through English, which the distilled pair covers
            return self.translate(self.translate(lines, source, "en"), "en", target)
        with self._lock:
            try:
                import torch

                tokenizer, model = self._load("indic-en" if target == "en" else "en-indic")
                batch, held = indic_processor.before(lines, src, tgt)
                inputs = tokenizer(
                    batch, truncation=True, padding="longest", max_length=256, return_tensors="pt"
                )
                with torch.no_grad():
                    # The models' own code reads the cache in an older form than new transformers releases pass it.
                    # Sentences are short, so going without the cache is a small cost for a result that does not depend on it.
                    ids = model.generate(**inputs, max_length=256, num_beams=4, use_cache=False)
                decoded = tokenizer.batch_decode(
                    ids, skip_special_tokens=True, clean_up_tokenization_spaces=True
                )
                return [s.strip() for s in indic_processor.after(decoded, held, tgt)]
            except Exception:
                self._failed = not self._loaded  # a model that never loaded is not tried again
                raise


def split_lines(text: str) -> list[str]:
    return [p for p in re.split(r"(?<=[.!?।॥])\s+|\n+", text) if p.strip()]


class Translator:
    def __init__(self, settings: Settings, bhashini: Bhashini, local: IndicTrans2 | None = None) -> None:
        self.bhashini = bhashini
        self.local = local or IndicTrans2(settings)

    def translate(self, req: TranslateRequest) -> TranslateResponse:
        text, source, roman = req.text.strip(), req.source, None
        hinglish = req.transliterate or (source in {"auto", "hi"} and looks_like_hinglish(text))
        if hinglish and re.search(r"[A-Za-z]", text):
            roman, source = to_devanagari(text, self.bhashini), "hi"
        elif source == "auto":
            source = detect_language(text)
        body = roman or text

        def reply(out: str, engine: Any, degraded: bool) -> TranslateResponse:
            return TranslateResponse(
                text=out,
                source=source,
                target=req.target,
                engine=engine,
                degraded=degraded,
                transliterated=roman,
            )

        if source == req.target:
            return reply(body, "same", False)
        weak: tuple[str, Any] | None = None
        for engine, run in (("indictrans2", self._by_local), ("bhashini", self._by_bhashini)):
            out = run(body, source, req.target)
            if not out:
                continue
            if not missing_terms(body, out):
                return reply(out, engine, False)
            weak = weak or (out, engine)  # a number or placeholder was lost, so try the next engine first
        if weak:
            return reply(weak[0], weak[1], True)
        if req.target == "en":
            # Roman spelling and the original script are both searched, since either may match more words.
            points = key_points(
                f"{text}\n{body}" if roman else text, ("hi", "hi-Latn") if roman else (source,)
            )
            if points:
                return reply(points, "lexicon", True)
        return reply(body, "none", True)

    def _by_local(self, text: str, source: str, target: str) -> str | None:
        if not self.local.available:
            return None
        try:
            return " ".join(self.local.translate(split_lines(text), source, target)).strip() or None
        except Exception as exc:
            log.warning("local translation failed (%s)", type(exc).__name__)
            return None

    def _by_bhashini(self, text: str, source: str, target: str) -> str | None:
        if not self.bhashini.ready:
            return None
        try:
            return self.bhashini.translate(text, source, target)
        except BhashiniError as exc:
            log.warning("bhashini translation failed (%s)", exc)
            return None
