"""Roman-script Hindi to Devanagari: Bhashini first, then a word table and spelling rules."""

from __future__ import annotations

import logging
import re

from .bhashini import Bhashini, BhashiniError
from .languages import is_latin
from .lexicon import hinglish

log = logging.getLogger("shelaw.voice")

# Words that are common in Roman Hindi and rare in English.
_MARKERS = set(
    "hai hain mujhe mera meri mere nahi nahin aur kya usne uska uski uske raha rahi rahe woh wo ko se ka ki ke ne bhi toh pati saas sasural dahej "
    "ghar maarta marta karta karte diya kiya tha thi bahut abhi roz kaise kyun ho hoon hun main mein".split()
)

_CONS = [
    ("chh", "छ"), ("ksh", "क्ष"), ("gy", "ज्ञ"), ("kh", "ख"), ("gh", "घ"), ("ch", "च"), ("jh", "झ"), ("th", "थ"), ("dh", "ध"),
    ("ph", "फ"), ("bh", "भ"), ("sh", "श"), ("tt", "ट्ट"), ("k", "क"), ("g", "ग"), ("j", "ज"), ("t", "त"), ("d", "द"), ("n", "न"),
    ("p", "प"), ("b", "ब"), ("m", "म"), ("y", "य"), ("r", "र"), ("l", "ल"), ("v", "व"), ("w", "व"), ("s", "स"), ("h", "ह"),
    ("f", "फ़"), ("z", "ज़"), ("q", "क़"), ("x", "क्स"), ("c", "क"),
]  # fmt: skip
_VOWELS = [
    ("aa", "आ", "ा"), ("ai", "ऐ", "ै"), ("au", "औ", "ौ"), ("ee", "ई", "ी"), ("ii", "ई", "ी"), ("oo", "ऊ", "ू"), ("uu", "ऊ", "ू"),
    ("a", "अ", ""), ("i", "इ", "ि"), ("u", "उ", "ु"), ("e", "ए", "े"), ("o", "ओ", "ो"),
]  # fmt: skip


def looks_like_hinglish(text: str) -> bool:
    if not is_latin(text):
        return False
    words = re.findall(r"[a-z]+", text.lower())
    return len(words) >= 2 and sum(w in _MARKERS for w in words) / len(words) >= 0.2


def spell(word: str) -> str:
    """Letter rules for a word the table does not know. Good enough to read, weaker on unusual spellings."""
    word = word.lower()
    out, i, after_cons = "", 0, False
    while i < len(word):
        for roman, deva in _CONS:
            if word.startswith(roman, i):
                out += ("्" if after_cons else "") + deva
                i += len(roman)
                after_cons = True
                break
        else:
            for roman, full, sign in _VOWELS:
                if word.startswith(roman, i):
                    final_a = roman == "a" and i + 1 == len(word) and i > 0
                    out += ("ा" if final_a else sign) if after_cons else full
                    i += len(roman)
                    after_cons = False
                    break
            else:
                out += word[i]
                i += 1
                after_cons = False
    return out


def offline(text: str) -> str:
    table = hinglish()

    def convert(m: re.Match[str]) -> str:
        word = m.group(0)
        if word.isupper() and len(word) > 1:  # FIR, POSH, placeholders
            return word
        return table.get(word.lower()) or spell(word)

    return re.sub(
        r"\[[A-Z]+(?:_\d+)?\]|[A-Za-z]+", lambda m: m.group(0) if m.group(0)[0] == "[" else convert(m), text
    )


def to_devanagari(text: str, bhashini: Bhashini) -> str:
    if bhashini.ready and "[" not in text:
        try:
            return bhashini.transliterate(text, "hi")
        except BhashiniError as exc:
            log.warning("bhashini transliteration failed (%s)", exc)
    return offline(text)
