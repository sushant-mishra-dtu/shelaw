"""Rule-based scope, tags and urgency. Deterministic, so every flag can be explained and tested."""

from __future__ import annotations

import re
from dataclasses import dataclass, field
from typing import get_args

from .schemas import Tag, Urgency

TAGS: tuple[Tag, ...] = get_args(Tag)


def _rx(*parts: str) -> re.Pattern[str]:
    return re.compile(r"\b(?:" + "|".join(parts) + r")", re.I)


HOME = _rx(
    r"husband",
    r"in-?\s?laws?\b",
    r"(?:mother|father|sister|brother)-in-law",
    r"live-?in",
    r"marital home",
    r"matrimonial",
    r"my (?:partner|boyfriend|spouse|father|brother|son|uncle|family)\b",
    r"his (?:family|parents|mother)\b",
    r"(?:we are|been|I am|got) married",
    r"comes? home",
    r"(?:our|my) wedding",
    r"my (?:kids|children)\b",
    r"after (?:my )?marriage",
    r"shared household",
    r"sasural",
)
ABUSE = _rx(
    r"beat(?:s|ing|en)?\b",
    r"hits?\b",
    r"hitting",
    r"slap",
    r"kick",
    r"punch",
    r"hurt",
    r"assault",
    r"abus",
    r"violen",
    r"threat",
    r"tortur",
    r"cruel",
    r"harass",
    r"locks? me",
    r"locked me",
    r"burn",
    r"chok",
    r"strangl",
    r"insult",
    r"humiliat",
    r"taunt",
    r"(?:throw|threw|thrown|throwing|kick|kicked|push|pushed) (?:me )?out",
    r"evict",
    r"won'?t let me",
    r"doesn'?t let me",
    r"does not let me",
    r"not allow",
    r"no money",
    r"stop(?:s|ped)? giving",
    r"tak(?:es|en|ing) my salary",
    r"forc(?:es|ed|ing) (?:me|himself)",
    r"rap(?:e|es|ed|ing)\b",
    r"acid",
    r"drag",
    r"control",
    r"scared of",
    r"afraid of",
    r"not safe",
    r"fight",
)
WORK = _rx(
    r"work(?:place|ing)?\b",
    r"office",
    r"boss",
    r"manager",
    r"colleague",
    r"co-?worker",
    r"supervisor",
    r"employer",
    r"company",
    r"factory",
    r"job\b",
    r"HR\b",
    r"intern(?:ship)?\b",
    r"senior at",
    r"team lead",
    r"domestic worker",
    r"employee",
)
SEXUAL = _rx(
    r"harass",
    r"touch",
    r"grop",
    r"molest",
    r"sexual",
    r"obscene",
    r"vulgar",
    r"dirty (?:jokes?|messages?|comments?)",
    r"lewd",
    r"porn",
    r"nude",
    r"comment(?:s|ed|ing)? (?:on|about) my (?:body|figure|clothes|looks|dress)",
    r"favou?rs?\b",
    r"grab",
    r"rub(?:s|bed)?\b",
    r"brush(?:es|ed) against",
    r"unwelcome",
    r"stares?\b",
    r"inappropriate",
    r"hug",
    r"kiss",
    r"late.night messages",
)
ONLINE = _rx(
    r"online",
    r"instagram",
    r"facebook",
    r"whatsapp",
    r"telegram",
    r"snapchat",
    r"social media",
    r"internet",
    r"e-?mails?\b",
    r"messag",
    r"texts?\b",
    r"calls?\b",
    r"fake (?:account|profile|id)",
    r"phone",
    r"cyber",
    r"location",
    r"spyware",
    r"hack",
)
PERSIST = _rx(
    r"stalk",
    r"follow(?:s|ed|ing)? me",
    r"track(?:s|ed|ing)? (?:me|my (?:phone|location|movements))",
    r"monitor(?:s|ed|ing)? (?:me|my)",
    r"keeps? (?:on )?(?:messag|call|text|contact|follow|send)",
    r"repeatedly",
    r"again and again",
    r"won'?t stop",
    r"even after I (?:said no|blocked|told)",
    r"new numbers?",
    r"non-?stop",
    r"reading my (?:messages|emails|chats)",
    r"check(?:s|ing) my phone",
)
IMAGE = _rx(
    r"photo", r"picture", r"pics?\b", r"video", r"image", r"nudes?\b", r"screenshot", r"deepfake", r"morph"
)
SPREAD = _rx(
    r"shar",
    r"leak",
    r"post",
    r"upload",
    r"viral",
    r"publish",
    r"sen[dt]",
    r"circulat",
    r"blackmail",
    r"threat",
    r"morph",
    r"deepfake",
    r"without my (?:consent|permission|knowledge)",
    r"forward",
)
PRIVATE_ACT = _rx(
    r"bath",
    r"chang(?:e|ing) (?:room|clothes)",
    r"toilet",
    r"washroom",
    r"undress",
    r"bedroom",
    r"trial room",
    r"shower",
)
RECORD = _rx(r"film", r"record", r"camera", r"photo", r"video", r"watch", r"peep", r"captur")
MONEY = _rx(
    r"car\b",
    r"money",
    r"cash",
    r"gold",
    r"lakhs?\b",
    r"crores?\b",
    r"jewell?er",
    r"bike",
    r"scooter",
    r"flat\b",
    r"furniture",
    r"gifts?\b",
    r"rupees",
)
DEMAND = _rx(r"demand", r"ask(?:s|ed|ing)? (?:for|my)", r"want(?:s|ed)?\b", r"bring", r"pressur")

# Terms of art that put a question in scope by themselves.
DIRECT: dict[Tag, re.Pattern[str]] = {
    "domestic_violence": _rx(
        r"domestic violence",
        r"DV act",
        r"PWDVA",
        r"protection officer",
        r"protection orders?\b",
        r"residence orders?\b",
        r"shared household",
        r"domestic incident report",
        r"shelter home",
        r"498-?\s?A",
        r"stridhan",
        r"economic abuse",
        r"emotional abuse",
        r"custody orders?\b",
        r"monetary relief",
    ),
    "POSH": _rx(
        r"POSH\b(?! (?:car|house|hotel|area|restaurant|flat))",
        r"internal (?:complaints? )?committee",
        r"local (?:complaints? )?committee",
        r"ICC\b(?! (?:world|cricket|trophy|ranking))",
        r"workplace harassment",
        r"sexual harassment (?:at|in|of women at) (?:the |my )?(?:work|office)",
    ),
    "dowry": _rx(r"dowry", r"dahej"),
    "voyeurism": _rx(r"voyeur", r"hidden camera", r"spy ?cam"),
    "cyberstalking": _rx(r"cyber-?\s?stalk", r"online stalk"),
    "stalking": _rx(r"stalk", r"follow(?:s|ed|ing) me"),
    "sexual_harassment": _rx(
        r"sexual(?:ly)? harass",
        r"molest",
        r"grop(?:e|ed|ing)",
        r"eve.?teas",
        r"outrag\w+ (?:her|my|the) modesty",
        r"cat-?call",
        r"insult\w* (?:my|her|the) modesty",
        r"tried to (?:undress|strip|disrobe)",
        r"tore my clothes",
        r"obscene gesture",
        r"touch(?:ed|es|ing) me (?:inappropriately|without|wrongly|in the|on the|there)",
        r"(?:sexual|lewd|vulgar|obscene) (?:remark|comment|gesture|advance|favou?r)",
    ),
    "image_abuse": _rx(
        r"revenge porn",
        r"morphed (?:photo|picture|image|video)",
        r"(?:intimate|private|nude) (?:photo|picture|pic|image|video)s?",
    ),
}


def _near(a: re.Pattern[str], b: re.Pattern[str], text: str) -> bool:
    return bool(a.search(text) and b.search(text))


def detect_tags(text: str, hints: list[str] | None = None) -> list[Tag]:
    found: set[Tag] = {t for t, rx in DIRECT.items() if rx.search(text)}
    if _near(HOME, ABUSE, text):
        found.add("domestic_violence")
    if _near(WORK, SEXUAL, text):
        found |= {"POSH", "sexual_harassment"}
    if _near(ONLINE, PERSIST, text):
        found |= {"cyberstalking", "stalking"}
    if (
        _near(IMAGE, SPREAD, text)
        and re.search(r"\b(?:my|of me|her|private|intimate|nude|naked|morph\w*|ex)\b", text, re.I)
        and re.search(
            r"\b(?:private|intimate|nudes?|naked|morph\w*|blackmail\w*|threat\w*|without my|leak\w*|viral|ex\b|obscene|deepfakes?)\b",
            text,
            re.I,
        )
    ):
        found.add("image_abuse")
    if _near(PRIVATE_ACT, RECORD, text):
        found.add("voyeurism")
    if _near(HOME, MONEY, text) and DEMAND.search(text):
        found.add("dowry")
    if "dowry" in found and _near(HOME, ABUSE, text):
        found.add("domestic_violence")
    if "voyeurism" in found:
        found.add("image_abuse")
    found |= {h for h in (hints or []) if h in TAGS}
    return [t for t in TAGS if t in found]


@dataclass(frozen=True)
class Uncovered:
    label: str
    rx: re.Pattern[str]
    severe: bool = False
    blocks: bool = False  # refuse even when the story also fits the domestic violence Act


UNCOVERED: tuple[Uncovered, ...] = (
    Uncovered(
        "rape or sexual assault",
        _rx(
            r"rap(?:e|ed|es|ing|ist)\b",
            r"gang.?rape",
            r"forced (?:sex|intercourse)",
            r"forc\w+ (?:me )?(?:to have |into )sex",
            r"penetrat",
            r"sexual(?:ly)? assault",
        ),
        True,
    ),
    Uncovered("an acid attack", _rx(r"acid (?:attack|on|at)", r"thr(?:ew|ow|own|owing) acid"), True),
    Uncovered(
        "a death linked to dowry",
        _rx(
            r"dowry death",
            r"(?:died|dead|killed|death|murdered|suicide)\b.{0,120}\b(?:dowry|in-?laws|marriage)",
            r"(?:dowry|in-?laws|marriage)\b.{0,120}\b(?:died|found dead|was killed|murdered|her death)",
        ),
        True,
        True,
    ),
    Uncovered(
        "sexual offences against a child",
        _rx(
            r"POCSO",
            r"child (?:sexual )?abuse",
            r"(?:minor|child|daughter|girl|\d{1,2}.year.old)\b.{0,60}\b(?:touched|molest\w*|sexually)",
        ),
        True,
        True,
    ),
    Uncovered("murder", _rx(r"murder(?:ed)?\b"), True),
    Uncovered("trafficking", _rx(r"traffick", r"sold me", r"forced (?:me )?into prostitution"), True),
    Uncovered("divorce", _rx(r"divorc", r"annul(?:ment|led)?\b", r"judicial separation", r"talaq", r"khula")),
    Uncovered(
        "inheritance or property shares",
        _rx(
            r"inherit",
            r"ancestral property",
            r"succession",
            r"\bwill\b (?:of|by|from) my",
            r"share in (?:my |the )?(?:father|parent|family)",
        ),
    ),
    Uncovered("tax", _rx(r"income tax", r"GST\b", r"tax return")),
    Uncovered(
        "wages or maternity leave",
        _rx(
            r"maternity",
            r"unpaid (?:wages|salary)",
            r"provident fund",
            r"gratuity",
            r"equal pay",
            r"minimum wage",
        ),
    ),
    Uncovered("abortion", _rx(r"abortion", r"terminat\w+ (?:my |a |the )?pregnan")),
    Uncovered("consumer or cheque disputes", _rx(r"cheque bounce", r"consumer (?:court|forum)", r"refund")),
    Uncovered("traffic or licences", _rx(r"driving licen[cs]e", r"traffic (?:fine|challan)", r"challan")),
    Uncovered("caste atrocities", _rx(r"SC/ST act", r"caste atrocit", r"casteist")),
    Uncovered("bail or arrest rules", _rx(r"anticipatory bail", r"get bail")),
    Uncovered("passports, visas or citizenship", _rx(r"passport", r"visa\b", r"citizenship")),
    Uncovered("tenancy", _rx(r"landlord", r"rent agreement", r"tenant")),
    Uncovered("defamation", _rx(r"defam")),
)


def uncovered_topics(text: str) -> list[Uncovered]:
    return [u for u in UNCOVERED if u.rx.search(text)]


ACT_NAMES: dict[str, re.Pattern[str]] = {
    "PWDVA": _rx(
        r"PWDVA", r"DV act", r"domestic violence act", r"protection of women from domestic violence"
    ),
    "POSH": _rx(r"POSH(?: act)?", r"sexual harassment of women at workplace"),
    "BNS": _rx(r"BNS\b", r"bharatiya nyaya"),
    "DPA": _rx(r"dowry prohibition act", r"dowry act"),
    "ITA": _rx(r"IT act", r"information technology act"),
    "IPC": _rx(r"IPC\b", r"indian penal code"),
    "OTHER": _rx(
        r"BNSS\b",
        r"CrPC\b",
        r"bharatiya nagarik",
        r"POCSO",
        r"constitution",
        r"article \d+",
        r"evidence act",
        r"hindu marriage act",
    ),
}
SECTION_REF = re.compile(
    r"\b(?:sections?|sec\.?|s\.|u/s)\s*(\d+\s?-?[A-Z]{0,2})\b|\b(?:IPC|BNS|PWDVA|POSH)\s+(\d+\s?-?[A-Z]{0,2})\b",
    re.I,
)

# Old IPC numbers people still quote, and where the BNS puts them. Answers cite only the BNS.
IPC_TO_BNS = {
    "498A": ("BNS-85", "BNS-86"),
    "354": ("BNS-74",),
    "354A": ("BNS-75",),
    "354B": ("BNS-76",),
    "354C": ("BNS-77",),
    "354D": ("BNS-78",),
    "509": ("BNS-79",),
}


@dataclass
class SectionRefs:
    known: list[str] = field(default_factory=list)
    unknown: list[str] = field(default_factory=list)


def section_refs(text: str, corpus_ids: set[str]) -> SectionRefs:
    """Sections the user named. One we do not hold is reported so the guard can refuse instead of guessing."""
    refs = SectionRefs()
    for m in SECTION_REF.finditer(text):
        number = re.sub(r"[\s-]", "", (m.group(1) or m.group(2))).upper()
        window = text[max(0, m.start() - 45) : m.end() + 60]
        acts = [a for a, rx in ACT_NAMES.items() if rx.search(window)]
        if number in IPC_TO_BNS and (not acts or "IPC" in acts):
            refs.known.extend(IPC_TO_BNS[number])
            continue
        if not acts:
            continue
        hits = [f"{a}-{number}" for a in acts if f"{a}-{number}" in corpus_ids]
        if hits:
            refs.known.extend(hits)
        else:
            refs.unknown.append(number)
    return refs


SAFE_NOW = re.compile(
    r"\b(?:not in (?:any |immediate )?danger|no immediate danger|I(?: a|')m safe(?: now)?|we are safe)\b",
    re.I,
)
NEGATED = re.compile(
    r"\b(?:(?:did|does|do|has|have|is|was)(?: not|n't)|never) (?:been )?(?:hit|beat|hurt|threaten(?:ed)?|kill)\w*",
    re.I,
)
PRESENT = re.compile(r"\b(?:right now|knife|gun|bleeding|outside (?:the|my) door)\b", re.I)
EMERGENCY = _rx(
    r"right now",
    r"(?:is|are) (?:at|outside|breaking|banging on) (?:the |my )?door",
    r"(?:he|they|husband) (?:is|are) (?:beating|hitting|attacking|hurting|chasing|coming)",
    r"going to kill",
    r"will kill (?:me|us|my)",
    r"trying to kill",
    r"tried to kill",
    r"kill me\b",
    r"(?:has|with|got|holding|pulled) a (?:knife|gun|weapon|rod)",
    r"knife",
    r"\bgun\b",
    r"bleeding",
    r"unconscious",
    r"can'?t breathe",
    r"chok(?:ed|ing) me",
    r"strangl",
    r"locked (?:me )?(?:in|inside|up)",
    r"help me (?:now|please)",
    r"in danger",
    r"emergency",
    r"(?:pour|threw|throw)\w* (?:kerosene|petrol|acid)",
    r"set (?:me )?on fire",
    r"kidnap",
    r"abduct",
    r"broke(?:n)? my (?:arm|leg|hand|nose|rib|bone|finger|jaw|tooth|teeth)",
    r"being (?:beaten|attacked|followed)",
    r"save me",
)
SELF_HARM = _rx(
    r"suicid",
    r"kill(?:ing)? myself",
    r"end(?:ing)? my life",
    r"want to die",
    r"don'?t want to live",
    r"no reason to live",
    r"hurt(?:ing)? myself",
)
ELEVATED = _rx(
    r"beat(?:s|en|ing)?\b",
    r"hits? me",
    r"slap",
    r"kick(?:s|ed) me",
    r"punch",
    r"assault",
    r"threat",
    r"afraid",
    r"scared",
    r"terrified",
    r"stalk",
    r"follow(?:s|ed|ing) me",
    r"blackmail",
    r"(?:throw|threw|thrown|kicked) (?:me )?out",
    r"molest",
    r"grop",
    r"injur",
    r"unsafe",
    r"tortur",
)


def detect_urgency(text: str) -> tuple[Urgency, list[str]]:
    if hit := SELF_HARM.search(text):
        return "emergency", [hit.group(0)]
    cleaned = NEGATED.sub(" ", SAFE_NOW.sub(" ", text))
    emergencies = [m.group(0) for m in EMERGENCY.finditer(cleaned)]
    if emergencies and (not SAFE_NOW.search(text) or PRESENT.search(cleaned)):
        return "emergency", emergencies[:5]
    elevated = [m.group(0) for m in ELEVATED.finditer(cleaned)]
    if emergencies or elevated:
        return "elevated", [*emergencies, *elevated][:5]
    return "none", []


def raise_to(level: Urgency, floor: Urgency) -> Urgency:
    order: tuple[Urgency, ...] = ("none", "elevated", "emergency")
    return max(level, floor, key=order.index)
