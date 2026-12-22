export interface Language {
  code: string;
  name: string;
  native: string;
  dir: "ltr" | "rtl";
  /** BCP 47 tag for the browser's own speech features. */
  tag: string;
  /** Whisper can transcribe it. The rest need Bhashini or typing. */
  whisper: boolean;
}

export const LANGUAGES: readonly Language[] = [
  { code: "hi", name: "Hindi", native: "हिन्दी", dir: "ltr", tag: "hi-IN", whisper: true },
  { code: "en", name: "English", native: "English", dir: "ltr", tag: "en-IN", whisper: true },
  { code: "mr", name: "Marathi", native: "मराठी", dir: "ltr", tag: "mr-IN", whisper: true },
  { code: "ta", name: "Tamil", native: "தமிழ்", dir: "ltr", tag: "ta-IN", whisper: true },
  { code: "as", name: "Assamese", native: "অসমীয়া", dir: "ltr", tag: "as-IN", whisper: true },
  { code: "bn", name: "Bengali", native: "বাংলা", dir: "ltr", tag: "bn-IN", whisper: true },
  { code: "brx", name: "Bodo", native: "बर'", dir: "ltr", tag: "brx-IN", whisper: false },
  { code: "doi", name: "Dogri", native: "डोगरी", dir: "ltr", tag: "doi-IN", whisper: false },
  { code: "gu", name: "Gujarati", native: "ગુજરાતી", dir: "ltr", tag: "gu-IN", whisper: true },
  { code: "kn", name: "Kannada", native: "ಕನ್ನಡ", dir: "ltr", tag: "kn-IN", whisper: true },
  { code: "ks", name: "Kashmiri", native: "کٲشُر", dir: "rtl", tag: "ks-IN", whisper: false },
  { code: "gom", name: "Konkani", native: "कोंकणी", dir: "ltr", tag: "gom-IN", whisper: false },
  { code: "mai", name: "Maithili", native: "मैथिली", dir: "ltr", tag: "mai-IN", whisper: false },
  { code: "ml", name: "Malayalam", native: "മലയാളം", dir: "ltr", tag: "ml-IN", whisper: true },
  { code: "mni", name: "Manipuri", native: "ꯃꯤꯇꯩ ꯂꯣꯟ", dir: "ltr", tag: "mni-IN", whisper: false },
  { code: "ne", name: "Nepali", native: "नेपाली", dir: "ltr", tag: "ne-NP", whisper: true },
  { code: "or", name: "Odia", native: "ଓଡ଼ିଆ", dir: "ltr", tag: "or-IN", whisper: false },
  { code: "pa", name: "Punjabi", native: "ਪੰਜਾਬੀ", dir: "ltr", tag: "pa-IN", whisper: true },
  { code: "sa", name: "Sanskrit", native: "संस्कृतम्", dir: "ltr", tag: "sa-IN", whisper: true },
  { code: "sat", name: "Santali", native: "ᱥᱟᱱᱛᱟᱲᱤ", dir: "ltr", tag: "sat-IN", whisper: false },
  { code: "sd", name: "Sindhi", native: "سنڌي", dir: "rtl", tag: "sd-IN", whisper: true },
  { code: "te", name: "Telugu", native: "తెలుగు", dir: "ltr", tag: "te-IN", whisper: true },
  { code: "ur", name: "Urdu", native: "اردو", dir: "rtl", tag: "ur-IN", whisper: true },
];

const BY_CODE = new Map(LANGUAGES.map((l) => [l.code, l]));
export const languageOf = (code: string): Language => BY_CODE.get(code) ?? LANGUAGES[0]!;
