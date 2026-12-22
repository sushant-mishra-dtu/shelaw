"""Our port against the original package. Runs where both are installed: pip install IndicTransToolkit"""

import sys
from contextlib import nullcontext
from types import SimpleNamespace

import pytest

pytest.importorskip("sacremoses")
pytest.importorskip("indicnlp")
from shelaw_voice.config import Settings
from shelaw_voice.indic_processor import after, before
from shelaw_voice.languages import LANGUAGES
from shelaw_voice.translate import IndicTrans2

LINES = {
    "eng_Latn": ["My husband hits me (every day), since 12/03/2024!", "Section 498 : he said “come home”. Mail a.b@example.com", "It’s 50 % true; isn't it?"],
    "hin_Deva": ["मेरे पति मुझे रोज़ मारते हैं, और १२/०३/२०२४ से दहेज मांगते हैं।", "क्या मैं 181 पर कॉल करूँ ?"],
    "mar_Deva": ["ऑफिसमध्ये माझा बॉस मला अश्लील मेसेज पाठवतो."],
    "tam_Taml": ["என் கணவர் என்னை அடிக்கிறார். 12:30 மணிக்கு வந்தார்."],
    "ben_Beng": ["আমার স্বামী আমাকে মারে। ১২/০৩/২০২৪"],
    "urd_Arab": ["میرا شوہر مجھے مارتا ہے۔ کیا میں کال کروں؟"],
    "ory_Orya": ["ମୋ ସ୍ୱାମୀ ମୋତେ ମାରନ୍ତି।"],
    "guj_Gujr": ["મારા પતિ મને મારે છે."],
    "tel_Telu": ["నా భర్త నన్ను కొడతాడు."],
    "sat_Olck": ["ᱤᱧᱟᱜ ᱡᱟᱶᱟᱭ ᱫᱟᱞᱮᱫᱤᱧ ᱠᱟᱱᱟ᱾"],
    "mni_Mtei": ["ꯑꯩꯒꯤ ꯃꯄꯨꯔꯣꯏꯕꯅꯥ ꯐꯨꯏ꯫"],
}  # fmt: skip


def test_dates_and_addresses_survive_the_round_trip() -> None:
    ready, held = before(["Since 12/03/2024 he writes to a.b@example.com"], "eng_Latn", "hin_Deva")
    assert "12/03" not in ready[0] and "example" not in ready[0]
    back = after(["12 से < id1 > पर , < ID2 >"], held, "hin_Deva")[0]
    assert "12/03/2024" in back and "a.b@example.com" in back


def test_the_engine_puts_details_back(monkeypatch: pytest.MonkeyPatch) -> None:
    """A stand-in model proves the wiring. Real translation quality is checked by the live check."""
    monkeypatch.setitem(sys.modules, "torch", SimpleNamespace(no_grad=nullcontext))
    sent: list[str] = []

    class Tokenizer:
        def __call__(self, batch: list[str], **_: object) -> dict[str, list[str]]:
            sent.extend(batch)
            return {"ids": batch}

        def batch_decode(self, ids: list[str], **_: object) -> list[str]:
            return ["He has hit me since <ID1> ."]

    engine = IndicTrans2(Settings(mt_local=False))
    engine._loaded["indic-en"] = (Tokenizer(), SimpleNamespace(generate=lambda ids, **_: ids))
    assert engine.translate(["वह १२/०३/२०२४ से मारता है।"], "hi", "en") == ["He has hit me since 12/03/2024."]
    assert sent[0].startswith("hin_Deva eng_Latn") and "ID1" in sent[0] and "2024" not in sent[0]


@pytest.mark.parametrize("code", [lang.flores for lang in LANGUAGES.values()])
def test_matches_the_original(code: str) -> None:
    original = pytest.importorskip("IndicTransToolkit.processor").IndicProcessor(inference=True)
    lines = LINES.get(code) or LINES["hin_Deva"]
    target = "hin_Deva" if code == "eng_Latn" else "eng_Latn"
    ready, held = before(lines, code, target)
    assert ready == original.preprocess_batch(lines, src_lang=code, tgt_lang=target)
    # What a model might send back, with its placeholders spelled in different ways.
    replies = [f"{line.split(' ', 2)[2]} , < id1 > ( {n} ) ।" for n, line in enumerate(ready)]
    for language in (target, code):
        original.preprocess_batch(lines, src_lang=code, tgt_lang=target)
        assert after(replies, held, language) == original.postprocess_batch(replies, lang=language)
