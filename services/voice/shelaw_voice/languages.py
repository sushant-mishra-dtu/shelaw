"""The 22 scheduled languages plus English, and what each engine calls them."""

from __future__ import annotations

import re
from dataclasses import dataclass


@dataclass(frozen=True)
class Language:
    code: str
    name: str
    flores: str
    whisper: bool
    web_speech: bool


# Whisper lacks Bodo, Dogri, Kashmiri, Konkani, Maithili, Manipuri, Odia and Santali.
_ROWS = [
    ("as", "Assamese", "asm_Beng", True, False),
    ("bn", "Bengali", "ben_Beng", True, True),
    ("brx", "Bodo", "brx_Deva", False, False),
    ("doi", "Dogri", "doi_Deva", False, False),
    ("en", "English", "eng_Latn", True, True),
    ("gom", "Konkani", "gom_Deva", False, False),
    ("gu", "Gujarati", "guj_Gujr", True, True),
    ("hi", "Hindi", "hin_Deva", True, True),
    ("kn", "Kannada", "kan_Knda", True, True),
    ("ks", "Kashmiri", "kas_Arab", False, False),
    ("mai", "Maithili", "mai_Deva", False, False),
    ("ml", "Malayalam", "mal_Mlym", True, True),
    ("mni", "Manipuri", "mni_Mtei", False, False),
    ("mr", "Marathi", "mar_Deva", True, True),
    ("ne", "Nepali", "npi_Deva", True, True),
    ("or", "Odia", "ory_Orya", False, False),
    ("pa", "Punjabi", "pan_Guru", True, True),
    ("sa", "Sanskrit", "san_Deva", True, False),
    ("sat", "Santali", "sat_Olck", False, False),
    ("sd", "Sindhi", "snd_Arab", True, False),
    ("ta", "Tamil", "tam_Taml", True, True),
    ("te", "Telugu", "tel_Telu", True, True),
    ("ur", "Urdu", "urd_Arab", True, True),
]
LANGUAGES: dict[str, Language] = {row[0]: Language(*row) for row in _ROWS}

_SCRIPTS: tuple[tuple[str, str], ...] = (
    (r"[\u0900-\u097F]", "hi"),
    (r"[\u0980-\u09FF]", "bn"),
    (r"[\u0A00-\u0A7F]", "pa"),
    (r"[\u0A80-\u0AFF]", "gu"),
    (r"[\u0B00-\u0B7F]", "or"),
    (r"[\u0B80-\u0BFF]", "ta"),
    (r"[\u0C00-\u0C7F]", "te"),
    (r"[\u0C80-\u0CFF]", "kn"),
    (r"[\u0D00-\u0D7F]", "ml"),
    (r"[\u0600-\u06FF]", "ur"),
    (r"[\u1C50-\u1C7F]", "sat"),
    (r"[\uABC0-\uABFF]", "mni"),
    (r"[A-Za-z]", "en"),
)
_MARATHI = re.compile(r"[ळ]|(?:आहे|नाही|माझ|मला|आणि|करत(?:ो|े|ात)|होत(?:ा|ी|े)|त्या(?:ने|ला|ची)|कार्यालय|नवर)")
_NEPALI = re.compile(r"(?:छ(?:ु|न्)?(?=[\s।]|$)|मलाई|हुन्छ|गर्छ|मेरो|श्रीमान)")


def detect_language(text: str) -> str:
    """Best guess from the script, with word hints where several languages share one."""
    counts = [(len(re.findall(rx, text)), code) for rx, code in _SCRIPTS]
    top, code = max(counts, key=lambda p: p[0])
    if top == 0:
        return "en"
    if code == "hi" and _MARATHI.search(text):
        return "mr"
    if code == "hi" and _NEPALI.search(text):
        return "ne"
    if code == "bn" and re.search(r"[ৰৱ]", text):
        return "as"
    return code


def is_latin(text: str) -> bool:
    latin = len(re.findall(r"[A-Za-z]", text))
    return latin > 0 and latin >= 0.8 * len(re.findall(r"[^\W\d_]", text))
