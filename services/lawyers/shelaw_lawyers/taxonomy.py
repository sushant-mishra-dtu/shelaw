"""
SheLaw | Member 4 - Lawyer Matching
Specialty taxonomy + purpose classifier (Features 20 & 21).

This module is the single source of truth for:
  * the list of practice specialties,
  * the plain-language issue tags a survivor / intake pipeline can emit,
  * the weighted map from issue tags to specialties,
  * the keyword rules that classify a need into one of four purposes:
    advisory, mediation, filing, defense,
  * the legal-aid (pro bono / free legal aid) signal detector.

Everything here is deterministic and rule-based so it can be unit tested and
explained on screen. No personal data leaves this module.
"""

from __future__ import annotations

import re
from typing import Any

# ---------------------------------------------------------------------------
# Reference data
# ---------------------------------------------------------------------------

LANGUAGES: dict[str, str] = {
    "hi": "Hindi",
    "en": "English",
    "mr": "Marathi",
    "bn": "Bengali",
    "ta": "Tamil",
    "te": "Telugu",
    "kn": "Kannada",
    "gu": "Gujarati",
    "ml": "Malayalam",
    "pa": "Punjabi",
    "or": "Odia",
    "ur": "Urdu",
    "as": "Assamese",
}

# Canonical city -> state. Aliases are folded by normalize_city().
CITIES: dict[str, str] = {
    "Delhi": "Delhi",
    "Mumbai": "Maharashtra",
    "Pune": "Maharashtra",
    "Bengaluru": "Karnataka",
    "Chennai": "Tamil Nadu",
    "Kolkata": "West Bengal",
    "Hyderabad": "Telangana",
    "Lucknow": "Uttar Pradesh",
    "Jaipur": "Rajasthan",
    "Ahmedabad": "Gujarat",
    "Patna": "Bihar",
    "Bhopal": "Madhya Pradesh",
    "Kochi": "Kerala",
    "Chandigarh": "Chandigarh",
    "Bhubaneswar": "Odisha",
    "Guwahati": "Assam",
}

CITY_ALIASES: dict[str, str] = {
    "new delhi": "Delhi",
    "delhi ncr": "Delhi",
    "ncr": "Delhi",
    "bombay": "Mumbai",
    "bangalore": "Bengaluru",
    "bengaluru": "Bengaluru",
    "madras": "Chennai",
    "calcutta": "Kolkata",
    "cochin": "Kochi",
    "ernakulam": "Kochi",
    "baroda": "Ahmedabad",
    "gandhinagar": "Ahmedabad",
    "prayagraj": "Lucknow",
    "allahabad": "Lucknow",
    "gurugram": "Delhi",
    "gurgaon": "Delhi",
    "noida": "Delhi",
    "faridabad": "Delhi",
    "cuttack": "Bhubaneswar",
    "dispur": "Guwahati",
    "mohali": "Chandigarh",
    "panaji": "Pune",
}

LANGUAGE_ALIASES: dict[str, str] = {
    "hindi": "hi",
    "english": "en",
    "marathi": "mr",
    "bengali": "bn",
    "bangla": "bn",
    "tamil": "ta",
    "telugu": "te",
    "kannada": "kn",
    "gujarati": "gu",
    "malayalam": "ml",
    "punjabi": "pa",
    "odia": "or",
    "oriya": "or",
    "urdu": "ur",
    "assamese": "as",
}

# Ordered from least to most expensive.
FEE_TIERS: dict[str, dict[str, Any]] = {
    "legal_aid": {
        "label": "Free legal aid",
        "description": "Charges no consultation fee (DLSA / NALSA panel or pro-bono practice).",
        "max_fee": 0,
    },
    "low": {
        "label": "Low fee",
        "description": "Consultation fee up to Rs. 500.",
        "max_fee": 500,
    },
    "medium": {
        "label": "Standard fee",
        "description": "Consultation fee between Rs. 501 and Rs. 1,500.",
        "max_fee": 1500,
    },
    "high": {
        "label": "Premium fee",
        "description": "Consultation fee above Rs. 1,500.",
        "max_fee": None,
    },
}
FEE_TIER_ORDER = ["legal_aid", "low", "medium", "high"]

CONSULTATION_MODES: dict[str, str] = {
    "video": "Video call",
    "phone": "Phone call",
    "in_person": "In person",
}

PURPOSES: dict[str, dict[str, str]] = {
    "advisory": {
        "label": "Legal advice & rights guidance",
        "short": "Advisory",
        "description": "Understand your rights, options and next steps before deciding what to do.",
        "icon": "compass",
    },
    "mediation": {
        "label": "Mediation & settlement",
        "short": "Mediation",
        "description": "Resolve the matter through counselling, negotiation or a joint settlement.",
        "icon": "handshake",
    },
    "filing": {
        "label": "Filing a complaint or petition",
        "short": "Filing",
        "description": "Draft and file an FIR, complaint, ICC complaint, notice or petition.",
        "icon": "document",
    },
    "defense": {
        "label": "Defending a case or arrest",
        "short": "Defense",
        "description": "Respond to a case, notice, FIR or arrest and defend your side in court.",
        "icon": "shield",
    },
}

# ---------------------------------------------------------------------------
# Specialties (Feature 21)
# ---------------------------------------------------------------------------

SPECIALTIES: dict[str, dict[str, str]] = {
    "domestic_violence": {
        "label": "Domestic Violence & Protection Orders",
        "short": "Domestic violence",
        "description": "PWDVA protection, residence and monetary relief orders; safety planning.",
    },
    "family_law": {
        "label": "Family & Matrimonial Law",
        "short": "Family law",
        "description": "Divorce, separation, maintenance, restitution and matrimonial disputes.",
    },
    "dowry": {
        "label": "Dowry Prohibition",
        "short": "Dowry",
        "description": "Dowry demand complaints, recovery of stridhan and linked cruelty matters.",
    },
    "posh_workplace": {
        "label": "Workplace Sexual Harassment (POSH)",
        "short": "POSH",
        "description": "POSH complaints, Internal Committee proceedings and employer duties.",
    },
    "labour_employment": {
        "label": "Employment & Labour Rights",
        "short": "Employment",
        "description": "Unpaid wages, wrongful termination, maternity benefits and workplace rights.",
    },
    "criminal_defense": {
        "label": "Criminal Defense & Bail",
        "short": "Criminal defense",
        "description": "Bail, anticipatory bail, responding to FIRs and trial defense.",
    },
    "criminal_law": {
        "label": "Criminal Law & Victim Representation",
        "short": "Criminal law",
        "description": "FIRs, complaints and representation for survivors of crime.",
    },
    "cyber_crime": {
        "label": "Cyber Crime & Online Safety",
        "short": "Cyber crime",
        "description": "Online stalking, morphed images, hacking, financial fraud and takedown.",
    },
    "property_inheritance": {
        "label": "Property, Succession & Inheritance",
        "short": "Property",
        "description": "Daughters' inheritance, partition, family property and succession.",
    },
    "women_rights": {
        "label": "Women's Rights & Gender Justice",
        "short": "Women's rights",
        "description": "Constitutional rights, equality, trafficking and cross-cutting gender justice.",
    },
    "mediation_adr": {
        "label": "Mediation & Alternative Dispute Resolution",
        "short": "Mediation",
        "description": "Court-annexed and private mediation, conciliation and Lok Adalat.",
    },
    "child_rights": {
        "label": "Child Rights, Custody & POCSO",
        "short": "Child rights",
        "description": "Child custody, guardianship, POCSO and child protection matters.",
    },
    "legal_aid": {
        "label": "Legal Aid & Pro Bono",
        "short": "Legal aid",
        "description": "Free legal services through DLSA / NALSA panels and pro-bono practice.",
    },
}

# ---------------------------------------------------------------------------
# Issue taxonomy -> specialty weights (Feature 21)
# Each issue maps to weighted specialties; 1.0 = core expertise.
# ---------------------------------------------------------------------------

ISSUES: dict[str, dict[str, Any]] = {
    "domestic_violence": {
        "label": "Domestic violence / abuse at home",
        "short": "Domestic violence",
        "description": "Physical, emotional, sexual or economic abuse by a partner or family member.",
        "default_purpose": "filing",
        "specialties": {
            "domestic_violence": 1.0,
            "family_law": 0.55,
            "criminal_law": 0.35,
            "women_rights": 0.3,
            "mediation_adr": 0.15,
        },
        "keywords": [
            "domestic violence", "domestic abuse", "husband beats", "husband hits",
            "beats me", "hits me", "beats my", "physical abuse", "beaten by husband",
            "in-laws torture", "in laws torture", "in-laws are abusive", "harassment at home",
            "harassed at home", "violence at home", "abusive husband", "abusive marriage",
            "abusive in-laws", "abusive partner", "husband threatens me", "husband tortures",
            "marital cruelty", "cruelty by husband", "matrimonial cruelty",
            "ghar mein maar", "pitai", "maarpeet", "maar peet", "pati maarta",
            "pati maar", "sasural wale", "sasural mein", "498a", "dv act", "pwdva",
        ],
    },
    "dowry_harassment": {
        "label": "Dowry demand / harassment",
        "short": "Dowry",
        "description": "Demands for money or gifts linked to marriage, including stridhan.",
        "default_purpose": "filing",
        "specialties": {
            "dowry": 1.0,
            "domestic_violence": 0.7,
            "criminal_law": 0.4,
            "family_law": 0.35,
            "women_rights": 0.2,
        },
        "keywords": [
            "dowry", "dahej", "dowry demand", "dowry harassment", "dowry torture",
            "dowry case", "dowry prohibition", "demanding money for marriage",
            "dowry gifts", "gifts demanded", "stridhan", "streedhan",
        ],
    },
    "workplace_harassment": {
        "label": "Workplace harassment (POSH)",
        "short": "Workplace harassment",
        "description": "Sexual harassment or gender discrimination at work; POSH Act, 2013.",
        "default_purpose": "filing",
        "specialties": {
            "posh_workplace": 1.0,
            "labour_employment": 0.45,
            "women_rights": 0.25,
            "criminal_law": 0.15,
        },
        "keywords": [
            "workplace harassment", "harassment at work", "harassment at workplace",
            "harassed at work", "harassed at office", "harassed at the office",
            "harassed by boss", "harassed by my boss", "harassed by manager",
            "harassed by my manager", "harassed by supervisor", "harassed by colleague",
            "harassed by employer", "harassed by senior", "harassed by hr",
            "posh", "posh act", "icc", "internal committee", "internal complaints committee",
            "sexual harassment at work", "sexual harassment at the workplace",
            "sexual harassment at office", "sexual harassment by manager",
            "sexual harassment by boss", "sexual harassment by colleague",
            "unwanted advances at work", "quid pro quo", "sexual favours",
            "sexual favors", "inappropriate comments at work", "hostile work environment",
            "gender discrimination at work", "maternity discrimination",
            "fired after complaining", "retaliation for complaint", "office mein harassment",
        ],
    },
    "labour_rights": {
        "label": "Unpaid wages / unfair treatment at work",
        "short": "Employment dispute",
        "description": "Withheld salary, wrongful termination, maternity benefits or unsafe work.",
        "default_purpose": "advisory",
        "specialties": {
            "labour_employment": 1.0,
            "posh_workplace": 0.2,
            "women_rights": 0.2,
        },
        "keywords": [
            "salary not paid", "unpaid salary", "withheld salary", "salary withheld",
            "not paid salary", "not paid my salary", "has not paid my salary",
            "has not paid salary", "hasn't paid salary", "salary has not been paid",
            "salary pending", "pending salary", "my salary is pending", "not paid wages",
            "wrongful termination",
            "wrongfully terminated", "fired without", "terminated without notice",
            "terminated without", "maternity leave", "maternity benefits", "maternity benefit",
            "pf not", "provident fund not", "gratuity not", "gratuity unpaid",
            "employer not paying", "wages not paid", "minimum wages", "no salary",
            "no contract", "forced overtime", "unsafe working conditions",
            "domestic worker", "domestic workers", "labour dispute", "labor dispute",
            "exploited at work", "employer refuses to pay", "notice period pay",
        ],
    },
    "cyber_stalking": {
        "label": "Cyberstalking / online abuse",
        "short": "Cyberstalking",
        "description": "Online stalking, morphed images, fake profiles, hacking or sextortion.",
        "default_purpose": "filing",
        "specialties": {
            "cyber_crime": 1.0,
            "criminal_law": 0.45,
            "women_rights": 0.25,
            "criminal_defense": 0.15,
        },
        "keywords": [
            "cyberstalking", "cyber stalking", "online stalking", "online harassment",
            "stalking on instagram", "stalking on facebook", "stalking on whatsapp",
            "stalking online", "instagram", "facebook", "whatsapp threats",
            "threatening messages", "abusive messages", "morphed", "morphed photo",
            "morphed images", "morphed pictures", "fake profile", "fake account",
            "fake social media", "obscene messages", "obscene photos", "obscene images",
            "leaked photos", "leaked videos", "leaked pictures", "revenge porn",
            "intimate images", "intimate photos", "deepfake", "deep fake", "upskirt",
            "hacked", "hacked my", "hacking", "otp fraud", "online fraud",
            "cyber fraud", "cyber crime", "cybercrime", "sextortion", "blackmail online",
            "doxxing", "online threats", "telegram", "snapchat", "video call harassment",
            "morphed", "fake nude", "mms",
        ],
    },
    "divorce_separation": {
        "label": "Divorce / separation",
        "short": "Divorce",
        "description": "Divorce, judicial separation, annulment or living apart.",
        "default_purpose": "advisory",
        "specialties": {
            "family_law": 1.0,
            "mediation_adr": 0.5,
            "women_rights": 0.2,
            "child_rights": 0.15,
        },
        "keywords": [
            "divorce", "talaq", "separation", "judicial separation",
            "separated from husband", "separated from my husband", "husband left me",
            "left me and", "abandoned by husband", "deserted by husband",
            "desertion", "matrimonial dispute", "mutual consent divorce",
            "dissolution of marriage", "annulment", "second marriage",
            "husband married again", "husband remarried", "bigamy", "live-in relationship",
            "live in relationship", "breakup", "cheating husband", "husband is cheating",
            "husband having an affair", "adultery", "restoration of conjugal rights",
        ],
    },
    "maintenance_alimony": {
        "label": "Maintenance / alimony",
        "short": "Maintenance",
        "description": "Monthly support for a spouse or children; unpaid household expenses.",
        "default_purpose": "filing",
        "specialties": {
            "family_law": 1.0,
            "women_rights": 0.35,
            "legal_aid": 0.15,
        },
        "keywords": [
            "maintenance", "alimony", "monthly support", "child support",
            "husband not paying", "not paying for children", "not giving money",
            "not giving money for household", "not paying household expenses",
            "financial support from husband", "guzara", "kharcha nahi", "expenses for children",
            "school fees", "maintenance case", "maintenance application",
            "interim maintenance", "rupees for food", "no money for food",
        ],
    },
    "child_custody": {
        "label": "Child custody / child protection",
        "short": "Child custody",
        "description": "Custody, guardianship, visitation, child safety and POCSO matters.",
        "default_purpose": "advisory",
        "specialties": {
            "child_rights": 1.0,
            "family_law": 0.85,
            "women_rights": 0.15,
        },
        "keywords": [
            "custody", "child custody", "children custody", "custody of my child",
            "custody of my children", "custody of my son", "custody of my daughter",
            "son custody", "daughter custody", "visitation", "visitation rights",
            "guardianship", "guardian of my child", "child maintenance",
            "child sexual abuse", "child abuse", "pocso", "child marriage",
            "bal vivah", "child labour", "child trafficking", "takes my child",
            "took my child", "keeps my child", "access to my child",
        ],
    },
    "property_inheritance": {
        "label": "Property / inheritance rights",
        "short": "Property",
        "description": "Daughters' share, ancestral property, partition, succession and wills.",
        "default_purpose": "advisory",
        "specialties": {
            "property_inheritance": 1.0,
            "family_law": 0.3,
            "women_rights": 0.2,
        },
        "keywords": [
            "property", "inheritance", "ancestral", "ancestral property", "house share",
            "share in property", "share in the house", "father's property",
            "fathers property", "mother's property", "family property", "land dispute",
            "flat", "partition", "succession", "legal heir", "daughter's right",
            "daughters right", "daughter's share", "jagah", "zameen", "makaan",
            "hissa", "mutation", "registry", "will dispute", "denied my share",
            "brother not giving share", "sold the house without me",
        ],
    },
    "sexual_assault": {
        "label": "Sexual assault / molestation",
        "short": "Sexual assault",
        "description": "Rape, molestation, sexual assault, POCSO and related crimes.",
        "default_purpose": "filing",
        "specialties": {
            "criminal_law": 1.0,
            "women_rights": 0.7,
            "child_rights": 0.25,
        },
        "keywords": [
            "sexual assault", "raped", "rape", "attempted rape", "molestation",
            "molested", "molested me", "groped", "sexually assaulted",
            "sexual abuse", "sexually abused", "balatkar", "chedchad", "chedchad",
            "forced sex", "outraging modesty", "sexual harassment on street",
            "sexual harassment in public", "touched me inappropriately",
        ],
    },
    "stalking_harassment": {
        "label": "Stalking / threats / harassment",
        "short": "Stalking & threats",
        "description": "Physical stalking, threats, blackmail, eve-teasing or neighbour/landlord abuse.",
        "default_purpose": "filing",
        "specialties": {
            "criminal_law": 1.0,
            "women_rights": 0.5,
            "criminal_defense": 0.25,
            "cyber_crime": 0.25,
        },
        "keywords": [
            "stalking", "stalked", "stalker", "follows me", "following me",
            "harassed by neighbour", "harassed by my neighbour", "neighbour harassment",
            "neighbor harassment", "landlord harassing", "landlord harassment",
            "eve teasing", "eve-teasing", "catcalling", "obscene calls",
            "threatening calls", "threatens me", "threatening me", "threatens to kill",
            "death threats", "death threat", "blackmail", "blackmailing",
            "dhamki", "dhamkiyaan", "peecha karta", "harassment on street",
            "public harassment", "acid attack", "throws acid", "throws stones",
            "broke into my house", "forced entry", "someone is following me",
            "ex-boyfriend", "ex boyfriend", "ex-husband threatening",
            "ex husband threatening", "repeatedly calling me", "obscene messages",
            "strips in front of", "threatened me",
        ],
    },
    "arrest_or_bail": {
        "label": "Arrest, bail or false case",
        "short": "Arrest & bail",
        "description": "Arrest, bail, police custody, false FIR or a case filed against you.",
        "default_purpose": "defense",
        "specialties": {
            "criminal_defense": 1.0,
            "criminal_law": 0.45,
        },
        "keywords": [
            "arrested", "arrest", "under arrest", "bail", "anticipatory bail",
            "bail application", "police custody", "judicial custody", "remand",
            "fir against me", "fir against my", "case against me", "case against my",
            "complaint against me", "false case", "false fir", "false complaint",
            "accused", "accused of", "chargesheet", "charge sheet", "challan",
            "police called me", "police summoned", "summoned by court", "summons",
            "arrest warrant", "nbw", "non-bailable warrant", "husband filed a case",
            "husband filed case", "husband filed fir", "in-laws filed", "in laws filed",
            "in-laws filed a case", "dowry case against me", "quash the fir",
            "quashing", "my son arrested", "my husband arrested", "my brother arrested",
            "my father arrested", "my friend arrested", "my son is in custody",
            "my husband is in custody", "my brother is in custody", "notice from court",
            "received a notice", "received summons", "court notice", "defend",
            "i have been accused", "they filed a case", "they filed an fir",
            "police is looking for me", "warrant against me", "498a against me",
        ],
    },
    "trafficking": {
        "label": "Trafficking / forced labour",
        "short": "Trafficking",
        "description": "Human trafficking, forced or bonded labour, abduction for exploitation.",
        "default_purpose": "filing",
        "specialties": {
            "women_rights": 1.0,
            "criminal_law": 0.7,
            "labour_employment": 0.3,
            "legal_aid": 0.2,
        },
        "keywords": [
            "trafficking", "trafficked", "human trafficking", "sold me",
            "forced labour", "forced labor", "bonded labour", "bonded labor",
            "brothel", "forced sex work", "forced prostitution", "trafficked me",
            "abducted me", "kidnapped me", "kept me locked", "not allowed to leave",
            "confined me", "held against my will",
        ],
    },
}

# ---------------------------------------------------------------------------
# Purpose keyword rules (Feature 20). Phrase -> weight.
# Multi-word phrases are more specific and carry more weight.
# ---------------------------------------------------------------------------

PURPOSE_KEYWORDS: dict[str, list[tuple[str, float]]] = {
    "advisory": [
        ("legal advice", 2.5), ("need advice", 2.2), ("want advice", 2.2),
        ("what are my rights", 2.5), ("know my rights", 2.3), ("my rights", 1.6),
        ("legal opinion", 2.2), ("legal guidance", 2.0), ("seek guidance", 1.8),
        ("need guidance", 1.8), ("consultation", 1.6), ("consult a lawyer", 1.8),
        ("what can i do", 1.8), ("what should i do", 1.8), ("what are my options", 2.2),
        ("what are my legal options", 2.4), ("is it legal", 1.6), ("is this legal", 1.6),
        ("can i file", 1.2), ("explain my rights", 2.2), ("legal information", 1.4),
        ("salah", 1.5), ("jankari", 1.5), ("jaanna", 1.2), ("kya karu", 1.4),
        ("kya karoon", 1.4), ("adhikar", 1.2), ("advice", 1.4), ("advise", 1.4),
        ("guidance", 1.4), ("clarify", 1.2), ("understand my", 1.2),
    ],
    "mediation": [
        ("mediation", 3.0), ("mediate", 2.6), ("mediation centre", 2.8),
        ("mediation center", 2.8), ("settlement", 2.0), ("compromise", 2.0),
        ("amicable settlement", 2.8), ("reconcile", 2.4), ("reconciliation", 2.6),
        ("counselling", 1.8), ("counseling", 1.8), ("marriage counsellor", 2.6),
        ("marriage counselor", 2.6), ("family counselling", 2.4),
        ("mutual consent", 1.8), ("mutual settlement", 2.6), ("joint session", 2.2),
        ("joint sessions", 2.2), ("lok adalat", 2.4), ("negotiate", 2.0),
        ("negotiation", 2.0), ("settle the matter", 2.2), ("settle this amicably", 2.6),
        ("family meeting", 1.8), ("without going to court", 2.0), ("out of court", 1.8),
        ("patch up", 2.0), ("samjhauta", 2.0), ("sulahnama", 2.0), ("milap", 1.6),
        ("counsellor", 1.6), ("counselor", 1.6), ("save my marriage", 2.0),
        ("want to separate peacefully", 2.0), ("amicably", 2.2),
    ],
    "filing": [
        ("file a complaint", 3.0), ("file complaint", 3.0), ("file an fir", 3.0),
        ("file fir", 3.0), ("register fir", 3.0), ("register an fir", 3.0),
        ("lodge fir", 3.0), ("lodge a complaint", 2.8), ("zero fir", 2.6),
        ("fir", 2.2), ("police complaint", 2.6), ("written complaint", 2.4),
        ("draft a notice", 2.4), ("draft legal notice", 2.6), ("legal notice", 2.0),
        ("send a notice", 2.0), ("send notice", 2.0), ("file a case", 2.8),
        ("file case", 2.6), ("file a petition", 3.0), ("file petition", 2.8),
        ("file a suit", 2.8), ("file suit", 2.6), ("icc complaint", 2.8),
        ("complaint to icc", 2.8), ("complaint with icc", 2.8), ("file with icc", 2.6),
        ("complaint to the internal committee", 2.8), ("start proceedings", 2.2),
        ("initiate proceedings", 2.2), ("register a case", 2.4), ("shikayat", 2.0),
        ("report him", 2.0), ("report them", 2.0), ("report the", 1.6),
        ("file divorce", 2.6), ("file for divorce", 2.8), ("file maintenance", 2.6),
        ("file dowry case", 2.8), ("file a dowry case", 2.8), ("draft a complaint", 2.8),
        ("draft my complaint", 2.8), ("draft the complaint", 2.8), ("draft a petition", 2.8),
        ("how do i file", 2.6), ("how to file", 2.6), ("want to file", 2.4),
        ("need to file", 2.4), ("file against", 2.4), ("complaint", 1.2),
        ("petition", 1.4), ("application", 0.8), ("draft", 1.2), ("fir darj", 2.2),
        ("complaint darj", 2.2), ("case darj", 2.0), ("file a police", 2.6),
        ("file a legal notice", 2.8), ("send legal notice", 2.8),
    ],
    "defense": [
        ("arrested", 3.0), ("arrest", 2.4), ("under arrest", 2.8), ("bail", 2.8),
        ("anticipatory bail", 3.0), ("bail application", 2.8), ("police custody", 2.6),
        ("judicial custody", 2.6), ("remand", 2.4), ("defend", 2.6), ("defense", 2.4),
        ("defence", 2.4), ("accused", 2.4), ("accused of", 2.4), ("case against me", 3.0),
        ("case against my", 2.8), ("fir against me", 3.0), ("fir against my", 2.8),
        ("complaint against me", 2.8), ("complaint against my", 2.6),
        ("notice against me", 2.6), ("received a notice", 2.2), ("received summons", 2.6),
        ("summoned", 2.4), ("summons", 2.0), ("arrest warrant", 2.8), ("warrant", 2.0),
        ("nbw", 2.4), ("chargesheet", 2.2), ("charge sheet", 2.2), ("challan", 1.8),
        ("husband filed", 2.6), ("husband has filed", 2.6), ("in-laws filed", 2.6),
        ("in laws filed", 2.6), ("quash", 2.4), ("quashing", 2.4),
        ("false case", 2.4), ("false fir", 2.4), ("false complaint", 2.4),
        ("respond to the notice", 2.6), ("reply to notice", 2.6), ("reply to the notice", 2.6),
        ("contest the case", 2.2), ("fight the case", 2.0), ("contest", 1.4),
        ("i have been accused", 2.8), ("they filed a case", 2.6),
        ("they filed an fir", 2.8), ("police called me", 2.2), ("police is looking for me", 2.6),
        ("notice from court", 2.4), ("court notice", 2.2), ("498a against me", 2.8),
        ("dowry case against me", 2.8), ("divorce case against me", 2.8),
        ("husband filed a divorce", 2.6), ("defamation case", 2.0),
        ("protect me from arrest", 2.8), ("avoid arrest", 2.6), ("my son arrested", 2.8),
        ("my husband arrested", 2.8), ("my brother arrested", 2.8),
        ("my father arrested", 2.8), ("my son is in custody", 2.8),
        ("my husband is in custody", 2.8), ("my brother is in custody", 2.6),
        ("act against me", 2.2), ("case filed against me", 2.8),
    ],
}

LEGAL_AID_KEYWORDS: list[str] = [
    "cannot afford", "can't afford", "cant afford", "cannot pay", "can't pay",
    "cant pay", "unable to pay", "no money", "no money to pay", "no income",
    "no earnings", "not earning", "without income", "financially unable",
    "financially weak", "below poverty", "bpl", "free legal aid", "free legal help",
    "free legal advice", "free lawyer", "free consultation", "for free",
    "free of cost", "legal aid", "legal services authority", "nalsa", "dlsa",
    "pro bono", "probono", "pro-bono", "muft", "muft salah", "paisa nahi",
    "paise nahi", "garib", "can't pay fees", "cant pay fees", "cannot pay fees",
]

URGENCY_HIGH_KEYWORDS: list[str] = [
    "danger", "in danger", "threat", "threatens", "threatening", "threatened",
    "attack", "attacked", "beats", "beating", "hits me", "violence", "suicide",
    "kill me", "kill myself", "acid", "weapon", "knife", "gun", "locked",
    "trapped", "emergency", "unsafe", "scared", "fear for my life", "dhamki",
    "maar", "pitai", "jaldi", "right now", "tonight", "immediately", "urgent",
]
URGENCY_MEDIUM_KEYWORDS: list[str] = [
    "harassed", "harassment", "stalking", "blackmail", "abuse", "abusive",
    "arrest", "arrested", "bail", "court date", "hearing", "notice",
    "summons", "eviction", "evicted", "lost my job", "terminated", "died",
    "deadline", "threatens to", "morphed", "leaked",
]

# If no issue tags are detected, specialty fit falls back to these weights by purpose.
PURPOSE_SPECIALTY_FALLBACK: dict[str, dict[str, float]] = {
    "advisory": {
        "women_rights": 1.0, "family_law": 0.85, "legal_aid": 0.6,
        "labour_employment": 0.5, "property_inheritance": 0.45,
    },
    "mediation": {
        "mediation_adr": 1.0, "family_law": 0.7, "domestic_violence": 0.2,
    },
    "filing": {
        "domestic_violence": 1.0, "dowry": 0.9, "family_law": 0.8,
        "criminal_law": 0.7, "posh_workplace": 0.7, "cyber_crime": 0.65,
        "women_rights": 0.5, "labour_employment": 0.45, "child_rights": 0.45,
        "property_inheritance": 0.4, "legal_aid": 0.3,
    },
    "defense": {
        "criminal_defense": 1.0, "criminal_law": 0.7, "women_rights": 0.2,
    },
}

DISCLAIMER = "This is legal information, not legal advice."

# ---------------------------------------------------------------------------
# Normalisation helpers
# ---------------------------------------------------------------------------

_WORD_CHAR = r"[\w\u0900-\u097F]"


def _phrase_regex(phrase: str) -> re.Pattern[str]:
    """Whole-word/phrase matcher that tolerates simple plural suffixes."""
    escaped = re.escape(phrase.lower()).replace(r"\ ", r"\s+")
    return re.compile(rf"(?<!{_WORD_CHAR}){escaped}(?:s|es)?(?!{_WORD_CHAR})", re.IGNORECASE)


_REGEX_CACHE: dict[str, re.Pattern[str]] = {}


def _has_phrase(text: str, phrase: str) -> bool:
    pat = _REGEX_CACHE.get(phrase)
    if pat is None:
        pat = _phrase_regex(phrase)
        _REGEX_CACHE[phrase] = pat
    return bool(pat.search(text))


def normalize_city(value: str | None) -> str | None:
    """Return canonical city name or None when unknown/empty."""
    if value is None:
        return None
    raw = value.strip()
    if not raw:
        return None
    lowered = raw.lower()
    if lowered in CITY_ALIASES:
        return CITY_ALIASES[lowered]
    for city in CITIES:
        if city.lower() == lowered:
            return city
    return None


def normalize_language(value: str | None) -> str | None:
    """Return canonical language code or None when unknown/empty."""
    if value is None:
        return None
    raw = value.strip().lower()
    if not raw:
        return None
    if raw in LANGUAGES:
        return raw
    if raw in LANGUAGE_ALIASES:
        return LANGUAGE_ALIASES[raw]
    return None


# ---------------------------------------------------------------------------
# Feature 20: purpose classification + legal aid signal
# ---------------------------------------------------------------------------

def detect_legal_aid(query: str) -> dict[str, Any]:
    text = (query or "").lower()
    matched = [kw for kw in LEGAL_AID_KEYWORDS if _has_phrase(text, kw)]
    return {"legal_aid": bool(matched), "signals": matched}


def classify_purpose(
    query: str,
    issue_tags: list[str] | None = None,
    explicit_purpose: str | None = None,
) -> dict[str, Any]:
    """Classify the user's need into advisory / mediation / filing / defense.

    Explicit purpose always wins (source = "explicit"). Otherwise weighted
    keyword rules score each purpose and the issue tags add a weak prior via
    their default_purpose.
    """
    valid_issues = [t for t in (issue_tags or []) if t in ISSUES]

    if explicit_purpose:
        if explicit_purpose not in PURPOSES:
            raise ValueError(f"Unknown purpose: {explicit_purpose}")
        return {
            "purpose": explicit_purpose,
            "label": PURPOSES[explicit_purpose]["label"],
            "short": PURPOSES[explicit_purpose]["short"],
            "confidence": 1.0,
            "confidence_label": "high",
            "source": "explicit",
            "scores": {p: (1.0 if p == explicit_purpose else 0.0) for p in PURPOSES},
            "signals": [{"purpose": explicit_purpose, "phrase": "selected by user", "weight": 1.0}],
            "runner_up": None,
        }

    text = (query or "").lower()
    raw_scores: dict[str, float] = {p: 0.0 for p in PURPOSES}
    signals: list[dict[str, Any]] = []

    for purpose, rules in PURPOSE_KEYWORDS.items():
        for phrase, weight in rules:
            if _has_phrase(text, phrase):
                raw_scores[purpose] += weight
                signals.append({"purpose": purpose, "phrase": phrase, "weight": weight})

    # Weak prior from issue tags (only when the user did not give purpose words).
    prior_used = False
    if not signals and valid_issues:
        for tag in valid_issues:
            default = ISSUES[tag]["default_purpose"]
            raw_scores[default] += 1.0
            signals.append({
                "purpose": default,
                "phrase": f"default purpose for issue '{ISSUES[tag]['short']}'",
                "weight": 1.0,
                "kind": "issue_prior",
            })
            prior_used = True

    total = sum(raw_scores.values())
    if total <= 0:
        return {
            "purpose": "advisory",
            "label": PURPOSES["advisory"]["label"],
            "short": PURPOSES["advisory"]["short"],
            "confidence": 0.35,
            "confidence_label": "low",
            "source": "default",
            "scores": {p: 0.0 for p in PURPOSES},
            "signals": [],
            "runner_up": None,
            "note": "No clear purpose signals were found, so we defaulted to advisory. "
                    "You can pick a different purpose on screen.",
        }

    ranked = sorted(raw_scores.items(), key=lambda kv: (-kv[1], list(PURPOSES).index(kv[0])))
    top_purpose, top_score = ranked[0]
    second_purpose, second_score = ranked[1]
    share = top_score / total
    margin = (top_score - second_score) / unique_denominator(top_score, second_score, total)

    if prior_used:
        # Only an issue prior was available: treat as moderate confidence.
        confidence = 0.55 if top_score > second_score else 0.4
        source = "issue_default"
    else:
        confidence = 0.5 + 0.45 * share
        confidence = min(0.97, confidence + 0.1 * max(0.0, margin))
        source = "keywords"
        if top_score < 1.5:
            confidence = min(confidence, 0.52)

    confidence = round(confidence, 2)
    if confidence >= 0.78:
        conf_label = "high"
    elif confidence >= 0.55:
        conf_label = "medium"
    else:
        conf_label = "low"

    # Normalised 0..1 scores for UI bars.
    scores_norm = {p: round(raw_scores[p] / max(raw_scores.values()), 3) for p in PURPOSES}

    return {
        "purpose": top_purpose,
        "label": PURPOSES[top_purpose]["label"],
        "short": PURPOSES[top_purpose]["short"],
        "confidence": confidence,
        "confidence_label": conf_label,
        "source": source,
        "scores": scores_norm,
        "signals": signals,
        "runner_up": {
            "purpose": second_purpose,
            "short": PURPOSES[second_purpose]["short"],
            "score": round(scores_norm[second_purpose], 3),
        } if second_score > 0 else None,
    }


def unique_denominator(top: float, second: float, total: float) -> float:
    """Scale margin by the top score so a clean winner reads strongly."""
    return top if top > 0 else total


# ---------------------------------------------------------------------------
# Feature 21: issue detection + specialty mapping
# ---------------------------------------------------------------------------

def detect_issues(query: str, max_tags: int = 4) -> list[dict[str, Any]]:
    """Detect issue tags in free text using the taxonomy keyword lists."""
    text = (query or "").lower()
    found: list[dict[str, Any]] = []
    if not text.strip():
        return found
    for tag, meta in ISSUES.items():
        matches: list[str] = []
        score = 0.0
        for kw in meta["keywords"]:
            if _has_phrase(text, kw):
                matches.append(kw)
                # Multi-word phrases are more specific than single words.
                score += 2.0 if " " in kw else 1.0
        if matches:
            found.append({
                "tag": tag,
                "label": meta["label"],
                "short": meta["short"],
                "score": score,
                "matched_keywords": matches[:6],
            })
    found.sort(key=lambda item: (-item["score"], list(ISSUES).index(item["tag"])))
    return found[:max_tags]


def resolve_issue_tags(
    query: str,
    provided_tags: list[str] | None = None,
) -> dict[str, Any]:
    """Combine explicit tags with tags detected from text.

    Explicit tags are trusted and kept first; detected tags are appended when
    they are not already present. Unknown explicit tags are reported back.
    """
    valid_provided: list[str] = []
    unknown: list[str] = []
    for tag in provided_tags or []:
        clean = tag.strip().lower()
        if not clean:
            continue
        if clean in ISSUES:
            if clean not in valid_provided:
                valid_provided.append(clean)
        elif clean not in unknown:
            unknown.append(clean)

    detected = detect_issues(query)
    merged: list[str] = list(valid_provided)
    for item in detected:
        if item["tag"] not in merged:
            merged.append(item["tag"])
    merged = merged[:5]

    return {
        "tags": merged,
        "provided": valid_provided,
        "detected": detected,
        "unknown_tags": unknown,
    }


def map_issues_to_specialties(issue_tags: list[str]) -> dict[str, Any]:
    """Weighted specialty map for a list of issue tags.

    Returns:
      weights: specialty_id -> summed weight across issues
      normalized: specialty_id -> share of total weight (0..1), sorted desc
      denominator: theoretical maximum weight (sum of each issue's top weight)
      per_issue: list of {tag, label, specialties:[{id, label, weight}]}
    """
    weights: dict[str, float] = {}
    per_issue: list[dict[str, Any]] = []
    denominator = 0.0
    for tag in issue_tags:
        meta = ISSUES.get(tag)
        if not meta:
            continue
        top_weight = max(meta["specialties"].values())
        denominator += top_weight
        mapped = []
        for spec, weight in sorted(meta["specialties"].items(), key=lambda kv: -kv[1]):
            weights[spec] = weights.get(spec, 0.0) + weight
            mapped.append({
                "id": spec,
                "label": SPECIALTIES[spec]["label"],
                "short": SPECIALTIES[spec]["short"],
                "weight": weight,
            })
        per_issue.append({
            "tag": tag,
            "label": meta["label"],
            "specialties": mapped,
        })

    total = sum(weights.values()) or 1.0
    normalized = {
        spec: round(weight / total, 3)
        for spec, weight in sorted(weights.items(), key=lambda kv: (-kv[1], kv[0]))
    }
    return {
        "weights": {k: round(v, 3) for k, v in sorted(weights.items(), key=lambda kv: (-kv[1], kv[0]))},
        "normalized": normalized,
        "denominator": round(denominator, 3),
        "per_issue": per_issue,
    }


def urgency_from_text(query: str) -> tuple[str, list[str]]:
    """Lightweight urgency cue used only to pre-fill the intake summary."""
    text = (query or "").lower()
    high = [kw for kw in URGENCY_HIGH_KEYWORDS if _has_phrase(text, kw)]
    if high:
        return "high", high[:5]
    medium = [kw for kw in URGENCY_MEDIUM_KEYWORDS if _has_phrase(text, kw)]
    if medium:
        return "medium", medium[:5]
    return "low", []


def specialty_label(spec_id: str) -> str:
    return SPECIALTIES.get(spec_id, {}).get("label", spec_id)


def purpose_label(purpose_id: str) -> str:
    return PURPOSES.get(purpose_id, {}).get("label", purpose_id)


def serialize_taxonomy() -> dict[str, Any]:
    """Public taxonomy payload for GET /taxonomy and the frontend."""
    return {
        "purposes": [
            {"id": pid, **meta} for pid, meta in PURPOSES.items()
        ],
        "specialties": [
            {"id": sid, **meta} for sid, meta in SPECIALTIES.items()
        ],
        "issues": [
            {
                "id": iid,
                "label": meta["label"],
                "short": meta["short"],
                "description": meta["description"],
                "default_purpose": meta["default_purpose"],
                "specialties": [
                    {"id": s, "label": SPECIALTIES[s]["label"], "weight": w}
                    for s, w in sorted(meta["specialties"].items(), key=lambda kv: -kv[1])
                ],
            }
            for iid, meta in ISSUES.items()
        ],
        "languages": [{"code": c, "name": n} for c, n in LANGUAGES.items()],
        "cities": [{"name": c, "state": s} for c, s in CITIES.items()],
        "fee_tiers": [{"id": k, **v} for k, v in FEE_TIERS.items()],
        "consultation_modes": [{"id": k, "label": v} for k, v in CONSULTATION_MODES.items()],
        "matching_weights": {"specialty": 35, "purpose": 15, "language": 15, "location": 10, "fee": 10, "rating": 15},
        "disclaimer": DISCLAIMER,
    }
