"""Text clean-up that IndicTrans2 needs before and after it runs.

A plain-Python port of `processor.pyx` from IndicTransToolkit 1.1.1 (https://pypi.org/project/IndicTransToolkit/).
The original has no ready-made Windows build, so installing it there needs a C++ compiler. This one runs anywhere.
`tests/test_indic_processor.py` compares the two where the original is installed.

MIT License

Copyright (c) Varun Gumma.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE
"""

from __future__ import annotations

from functools import lru_cache
from typing import Any

import regex as re

FLORES_TO_ISO = {
    "asm_Beng": "as",
    "awa_Deva": "hi",
    "ben_Beng": "bn",
    "bho_Deva": "hi",
    "brx_Deva": "hi",
    "doi_Deva": "hi",
    "eng_Latn": "en",
    "gom_Deva": "kK",
    "gon_Deva": "hi",
    "guj_Gujr": "gu",
    "hin_Deva": "hi",
    "hne_Deva": "hi",
    "kan_Knda": "kn",
    "kas_Arab": "ur",
    "kas_Deva": "hi",
    "kha_Latn": "en",
    "lus_Latn": "en",
    "mag_Deva": "hi",
    "mai_Deva": "hi",
    "mal_Mlym": "ml",
    "mar_Deva": "mr",
    "mni_Beng": "bn",
    "mni_Mtei": "hi",
    "npi_Deva": "ne",
    "ory_Orya": "or",
    "pan_Guru": "pa",
    "san_Deva": "hi",
    "sat_Olck": "or",
    "snd_Arab": "ur",
    "snd_Deva": "hi",
    "tam_Taml": "ta",
    "tel_Telu": "te",
    "urd_Arab": "ur",
    "unr_Deva": "hi",
}
_KEEP_SCRIPT = {"Arab", "Aran", "Olck", "Mtei", "Latn"}

_PUNCTUATION: list[tuple[Any, Any]] = [
    (re.compile(r"\r"), ""),
    (re.compile(r"\(\s*"), "("),
    (re.compile(r"\s*\)"), ")"),
    (re.compile(r"\s:\s?"), ":"),
    (re.compile(r"\s;\s?"), ";"),
    (re.compile(r"[`´‘‚’]"), "'"),
    (re.compile(r"[„“”«»]"), '"'),
    (re.compile(r"[–—]"), "-"),
    (re.compile(r"\.\.\."), "..."),
    (re.compile(r"\xa0%"), "%"),
    (re.compile(r"nº\xa0"), "nº "),
    (re.compile(r"\xa0ºC"), " ºC"),
    (re.compile(r"\xa0[?!;]"), lambda m: m.group(0).strip()),
    (re.compile(r",\xa0"), ", "),
    (re.compile(r"[ ]{2,}"), " "),
    (re.compile(r"\) ([\.!:?;,])"), r")\1"),
    (re.compile(r"(\d) %"), r"\1%"),
    (re.compile(r"\"([,\.]+)"), r'\1"'),
    (re.compile(r"(\d)\xa0(\d)"), r"\1.\2"),
]
_URL = re.compile(r"\b(?<![\w/.])(?:(?:https?|ftp)://)?(?:(?:[\w-]+\.)+(?!\.))(?:[\w/\-?#&=%.]+)+(?!\.\w+)\b")
_NUMERAL = re.compile(
    r"(~?\d+\.?\d*\s?%?\s?-?\s?~?\d+\.?\d*\s?%|~?\d+%|\d+[-\/.,:']\d+[-\/.,:'+]\d+(?:\.\d+)?|\d+[-\/.:'+]\d+(?:\.\d+)?)"
)
_EMAIL = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z|a-z]{2,}")
_OTHER = re.compile(r"[A-Za-z0-9]*[#|@]\w+")
# Ways the model has been seen to write "ID" in other scripts.
_ID_WORDS = [
    "آی ڈی ",
    "ꯑꯥꯏꯗꯤ",
    "आईडी",
    "आई . डी . ",
    "आई . डी .",
    "आई. डी. ",
    "आई. डी.",
    "आय. डी. ",
    "आय. डी.",
    "आय . डी . ",
    "आय . डी .",
    "आइ . डी . ",
    "आइ . डी .",
    "आइ. डी. ",
    "आइ. डी.",
    "ऐटि",
    "آئی ڈی ",
    "ᱟᱭᱰᱤ ᱾",
    "आयडी",
    "ऐडि",
    "आइडि",
    "ᱟᱭᱰᱤ",
]
# Any script's digits become 0 to 9, for the scripts the models know.
_DIGITS = (
    {
        start + n: str(n)
        for start in (0x9E6, 0xAE6, 0xCE6, 0x966, 0xABF0, 0xB66, 0xA66, 0x1C50, 0x6F0)
        for n in range(10)
    }
    | {0x660: "0"}
    | {0xC66 + n: str(n) for n in range(1, 10)}
)


@lru_cache(maxsize=1)
def _english() -> tuple[Any, Any, Any]:
    from sacremoses import MosesDetokenizer, MosesPunctNormalizer, MosesTokenizer

    return MosesPunctNormalizer(), MosesTokenizer(lang="en"), MosesDetokenizer(lang="en")


def _spellings(n: int) -> list[str]:
    """Every way placeholder number n can come back from the model."""
    out = []
    for name in ("ID", "id"):
        out += [f"<{name}{n}>", f"< {name}{n} >", f"[{name}{n}]", f"[ {name}{n} ]", f"[{name} {n}]"]
        out += [f"<{name}{n}]", f"< {name}{n}]", f"<{name}{n} ]"]
    for w in _ID_WORDS:
        out += [f"<{w}{n}>", f"< {w}{n} >", f"< {w} {n} >", f"<{w} {n}]", f"< {w} {n} ]", f"[{w}{n}]"]
        out += [f"[{w} {n}]", f"[ {w}{n} ]", f"[ {w} {n} ]", f"{w} {n}", f"{w}{n}"]
    return out


def _hold_fixed_parts(text: str) -> tuple[str, dict[str, str]]:
    """Swaps emails, links and long numbers for placeholders, so the model cannot change them."""
    held: dict[str, str] = {}
    number = 1
    for pattern in (_EMAIL, _URL, _NUMERAL, _OTHER):
        for match in dict.fromkeys(pattern.findall(text)):
            if pattern is _URL and len(match.replace(".", "")) < 4:
                continue
            if pattern is _NUMERAL and len(match.replace(" ", "").replace(".", "").replace(":", "")) < 4:
                continue
            held |= dict.fromkeys(_spellings(number), match)
            text = text.replace(match, f"<ID{number}>")
            number += 1
    return re.sub(r"\s+", " ", text).replace(">/", ">").replace("]/", "]"), held


def before(lines: list[str], source: str, target: str) -> tuple[list[str], list[dict[str, str]]]:
    """Text ready for the tokenizer, and the placeholders that `after` puts back. Languages are FLORES codes."""
    iso = FLORES_TO_ISO.get(source, "hi")
    ready, held = [], []
    for line in lines:
        for pattern, replacement in _PUNCTUATION:
            line = pattern.sub(replacement, line)
        line, parts = _hold_fixed_parts(line.strip().translate(_DIGITS))
        if iso == "en":
            normaliser, tokenizer, _ = _english()
            line = " ".join(tokenizer.tokenize(normaliser.normalize(line.strip()), escape=False))
        else:
            from indicnlp.normalize.indic_normalize import IndicNormalizerFactory
            from indicnlp.tokenize import indic_tokenize
            from indicnlp.transliterate.unicode_transliterate import UnicodeIndicTransliterator

            line = IndicNormalizerFactory().get_normalizer(iso).normalize(line.strip())
            line = " ".join(indic_tokenize.trivial_tokenize(line, iso))
            if source.split("_")[1] not in _KEEP_SCRIPT:
                line = UnicodeIndicTransliterator.transliterate(line, iso, "hi").replace(" ् ", "्")
        ready.append(f"{source} {target} {line.strip()}")
        held.append(parts)
    return ready, held


def after(lines: list[str], held: list[dict[str, str]], target: str) -> list[str]:
    """Undoes `before` on the model's output."""
    language, script = target.split("_", 1)
    iso = FLORES_TO_ISO.get(target, "hi")
    out = []
    for line, parts in zip(lines, held, strict=True):
        if script in ("Arab", "Aran"):
            line = line.replace(" ؟", "؟").replace(" ۔", "۔").replace(" ،", "،").replace("ٮ۪", "ؠ")
        if language == "ory":
            line = line.replace("ଯ଼", "ୟ")
        for placeholder, original in parts.items():
            line = line.replace(placeholder, original)
        if target == "eng_Latn":
            out.append(_english()[2].detokenize(line.split(" ")))
            continue
        from indicnlp.tokenize import indic_detokenize
        from indicnlp.transliterate.unicode_transliterate import UnicodeIndicTransliterator

        out.append(
            indic_detokenize.trivial_detokenize(
                UnicodeIndicTransliterator.transliterate(line, "hi", iso), iso
            )
        )
    return out
