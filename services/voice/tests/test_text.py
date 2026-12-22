from datetime import datetime, timedelta

import pytest

from shelaw_voice.analyze import IST, analyze
from shelaw_voice.bhashini import Bhashini
from shelaw_voice.config import Settings
from shelaw_voice.languages import LANGUAGES, detect_language
from shelaw_voice.lexicon import concepts
from shelaw_voice.pacing import for_speech, sentences
from shelaw_voice.schemas import AnalyzeRequest, TranslateRequest
from shelaw_voice.translate import Translator, missing_terms
from shelaw_voice.transliterate import looks_like_hinglish, offline

NO_KEYS = Settings(mt_local=False)
OFFLINE = Translator(NO_KEYS, Bhashini(NO_KEYS))
HI = "मेरा पति रोज़ मुझे मारता है और सास दहेज मांगती है। कल रात उसने मुझे घर से निकालने की धमकी दी।"
MR = "ऑफिसमध्ये माझा मॅनेजर मला वारंवार स्पर्श करतो आणि तक्रार केली तर नोकरीवरून काढून टाकीन अशी धमकी देतो."
TA = "என் கணவர் என்னை தினமும் அடிக்கிறார். வரதட்சணை கேட்டு மிரட்டுகிறார்."


class FakeLocal:
    available = True

    def __init__(self, result: str | Exception) -> None:
        self.result = result

    def translate(self, lines: list[str], source: str, target: str) -> list[str]:
        if isinstance(self.result, Exception):
            raise self.result
        return [self.result]


def test_all_22_scheduled_languages_and_english() -> None:
    assert len(LANGUAGES) == 23
    assert sum(not lang.whisper for lang in LANGUAGES.values()) == 8


@pytest.mark.parametrize(
    ("text", "code"),
    [(HI, "hi"), (MR, "mr"), (TA, "ta"), ("আমার স্বামী", "bn"), ("મારા પતિ", "gu"), ("ਮੇਰਾ ਪਤੀ", "pa"), ("నా భర్త", "te"), ("My husband", "en"), ("میرا شوہر", "ur"), ("ᱤᱧ", "sat")],
)  # fmt: skip
def test_language_detection(text: str, code: str) -> None:
    assert detect_language(text) == code


def test_roman_hindi_becomes_devanagari() -> None:
    assert looks_like_hinglish("mera pati mujhe roz marta hai")
    assert not looks_like_hinglish("My husband beats me every day")
    assert offline("mera pati mujhe roz marta hai") == "मेरा पति मुझे रोज़ मारता है"
    assert offline("[PERSON_1] ne FIR ka number diya") == "[PERSON_1] ने FIR का नंबर दिया"


def test_with_no_engine_the_key_points_are_marked_as_degraded() -> None:
    r = OFFLINE.translate(TranslateRequest(text=HI))
    assert (r.source, r.engine, r.degraded) == ("hi", "lexicon", True)
    for phrase in ("my husband", "beats me", "demands dowry", "throw me out"):
        assert phrase in r.text
    back = OFFLINE.translate(TranslateRequest(text="You have rights.", source="en", target="ta"))
    assert (back.text, back.engine, back.degraded) == ("You have rights.", "none", True)


def test_roman_hindi_without_any_engine() -> None:
    r = OFFLINE.translate(TranslateRequest(text="mera pati mujhe roz marta hai aur dahej mangta hai"))
    assert r.source == "hi" and r.transliterated and "beats me" in r.text


def test_real_engine_is_used_and_protected_terms_are_checked() -> None:
    bh = Bhashini(NO_KEYS)
    ok = Translator(NO_KEYS, bh, FakeLocal("धारा 18 और [PERSON_1]"))  # type: ignore[arg-type]
    r = ok.translate(TranslateRequest(text="Section 18 and [PERSON_1]", source="en", target="hi"))
    assert (r.engine, r.degraded) == ("indictrans2", False)
    lost = Translator(NO_KEYS, bh, FakeLocal("धारा और"))  # type: ignore[arg-type]
    assert lost.translate(
        TranslateRequest(text="Section 18 and [PERSON_1]", source="en", target="hi")
    ).degraded
    broken = Translator(NO_KEYS, bh, FakeLocal(RuntimeError("no memory")))  # type: ignore[arg-type]
    assert broken.translate(TranslateRequest(text=HI)).engine == "lexicon"


def test_protected_terms_accept_native_digits() -> None:
    assert missing_terms("Section 18 of the BNS, call 181", "BNS धारा १८, 181 पर कॉल करें") == []
    assert missing_terms("PWDVA-19 and 112", "PWDVA-19") == ["112"]


def test_bhashini_translation(bhashini) -> None:  # type: ignore[no-untyped-def]
    client, seen = bhashini({"output": [{"source": "x", "target": "My husband beats me"}]})
    r = Translator(NO_KEYS, client).translate(TranslateRequest(text=HI))
    assert (r.engine, r.text) == ("bhashini", "My husband beats me")
    assert seen[0]["auth"] == "k"
    task = seen[0]["body"]["pipelineTasks"][0]
    assert task["config"]["language"] == {"sourceLanguage": "hi", "targetLanguage": "en"}
    down, _ = bhashini({}, 500)
    assert Translator(NO_KEYS, down).translate(TranslateRequest(text=HI)).engine == "lexicon"


@pytest.mark.parametrize(
    ("original", "language", "types", "level"),
    [
        (HI, "hi", ["domestic_violence", "dowry"], "elevated"),
        (MR, "mr", ["POSH", "sexual_harassment"], "elevated"),
        (TA, "ta", ["domestic_violence", "dowry"], "elevated"),
        ("mera pati mujhe abhi maar raha hai, bachao", "hi", ["domestic_violence"], "emergency"),
        ("वह मेरा पीछा करता है और बार बार मैसेज करता है", "hi", ["cyberstalking", "stalking"], "elevated"),
        ("त्याने माझे खाजगी फोटो व्हायरल केले", "mr", ["image_abuse"], "elevated"),
    ],
)
def test_analysis_in_each_language(original: str, language: str, types: list[str], level: str) -> None:
    english = OFFLINE.translate(TranslateRequest(text=original, source=language)).text
    r = analyze(AnalyzeRequest(text_en=english, text_original=original, language=language))
    assert r.incident_types == types
    assert r.urgency.level == level
    assert r.urgency.triggers


@pytest.mark.parametrize(
    ("text", "level"),
    [
        ("He is outside my door with a knife", "emergency"),
        ("I want to die", "emergency"),
        ("I am safe now. He said he will kill me last month", "elevated"),
        ("I am safe now but he is at my door", "emergency"),
        ("He never hit me", "none"),
        ("What does the law say about dowry?", "none"),
    ],
)
def test_urgency(text: str, level: str) -> None:
    assert analyze(AnalyzeRequest(text_en=text)).urgency.level == level


def test_people_and_dates() -> None:
    r = analyze(
        AnalyzeRequest(
            text_en="My husband [PERSON_1] beat me on 12 March 2026. [PERSON_2] saw it yesterday. He took 5 lakh rupees under section 18."
        )
    )
    people = {(p.relationship, p.label) for p in r.people}
    assert people == {("husband", "[PERSON_1]"), ("unknown", "[PERSON_2]")}
    yesterday = (datetime.now(IST).date() - timedelta(days=1)).isoformat()
    assert {d.iso for d in r.dates} == {"2026-03-12", yesterday}


def test_hindi_kal_means_yesterday_in_a_story() -> None:
    r = analyze(
        AnalyzeRequest(text_en="Key points: beats me.", text_original="कल रात उसने मारा", language="hi")
    )
    assert r.dates[0].iso == (datetime.now(IST).date() - timedelta(days=1)).isoformat()


def test_job_threat_alone_is_not_posh() -> None:
    assert analyze(AnalyzeRequest(text_en="My manager will fire me for being late")).incident_types == []


def test_lexicon_covers_the_four_test_languages() -> None:
    for c in concepts():
        assert {"en", "hi", "mr", "ta", "hi-Latn"} <= set(c.patterns), c.id


def test_spoken_text_is_short_and_has_no_codes() -> None:
    text = (
        "You can ask for a protection order [PWDVA-18]. See https://a.b. "
        + "It can stop him from calling you, " * 6
        + "or coming to work."
    )
    parts = sentences(text)
    assert all(len(p.split()) <= 18 for p in parts)
    assert "PWDVA" not in for_speech(text) and "http" not in for_speech(text)
