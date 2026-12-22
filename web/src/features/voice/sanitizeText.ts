/** Hides identifying details on the phone before any text is sent. Relationships such as "husband" stay. */

export interface Sanitized {
  text: string;
  /** How many details were hidden, by kind. Never the details themselves. */
  hidden: { names: number; contacts: number; ids: number };
}

const CONTACTS: [RegExp, string][] = [
  [/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g, "[EMAIL]"],
  [/\bhttps?:\/\/\S+|\bwww\.\S+/gi, "[LINK]"],
  [/(?<![\w@])@[a-z0-9_.]{3,}/gi, "[ID]"],
];
const IDS: [RegExp, string][] = [
  [/\b[A-Z]{5}\d{4}[A-Z]\b/g, "[ID]"], // PAN
  [/\b[A-Z]{2}[ -]?\d{1,2}[ -]?[A-Z]{1,3}[ -]?\d{4}\b/g, "[ID]"], // vehicle number
  [/\b[A-Z]{3}\d{7}\b/g, "[ID]"], // voter card
];
// Nine or more digits, in any Indian script, with spaces or dashes: phone, Aadhaar, account numbers.
const LONG_NUMBER = /(?<![\p{L}\p{N}])\+?\p{Nd}(?:[\s-]?\p{Nd}){8,}(?![\p{L}\p{N}])/gu;

const WORD = String.raw`[\p{L}\p{M}'’]+`;
const NAME_LATIN = String.raw`\p{Lu}[\p{L}\p{M}'’]+(?:\s+\p{Lu}[\p{L}\p{M}'’]+)?`;
// Each pattern has one group: the name.
const NAME_PATTERNS: RegExp[] = [
  new RegExp(String.raw`(?:my name is|i am called|(?:his|her) name is|named|called)\s+(${NAME_LATIN})`, "gu"),
  new RegExp(String.raw`(?:[Mm]y name is|[Mm]era naam|[Mm]eraa naam|[Uu]ska naam)\s+(${WORD})`, "gu"),
  new RegExp(String.raw`(?:[Hh]usband|[Ww]ife|[Bb]oss|[Mm]anager|[Cc]olleague|[Bb]rother|[Ss]ister|[Ff]ather|[Mm]other|[Nn]eighbou?r|in-law|[Bb]oyfriend|[Ff]riend),?\s+(${NAME_LATIN})`, "gu"),
  new RegExp(String.raw`(?<![\p{L}\p{M}])(?:Mr|Mrs|Ms|Dr|Shri|Smt)\.?\s+(${NAME_LATIN})`, "gu"),
  new RegExp(String.raw`(?:मेरा नाम|उसका नाम|उनका नाम|पति का नाम|माझे नाव|माझं नाव|त्याचे नाव|त्याचं नाव|என் பெயர்|அவர் பெயர்|அவன் பெயர்|আমার নাম|నా పేరు|ನನ್ನ ಹೆಸರು|എന്റെ പേര്|મારું નામ|ਮੇਰਾ ਨਾਮ|ମୋ ନାମ|میرا نام)\s+(${WORD})`, "gu"),
  new RegExp(String.raw`(?:श्री|श्रीमती|डॉ\.?|डॉक्टर|திரு\.?|திருமதி)\s+(${WORD})`, "gu"),
];
// Words that follow these patterns but are not names.
const NOT_NAMES = new Set(
  "I He She They We It The And But When Then Because Is Was Has Had Beats Beat Hits Hit Me My His Her In On At Of Last Every Monday Tuesday Wednesday Thursday Friday Saturday Sunday India Delhi Police Court है और ने को से".split(" "),
);

const escape = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

/** Hides one name everywhere it appears and reuses its number. */
export function hideName(text: string, name: string): string {
  const clean = name.trim();
  if (clean.length < 2 || clean.startsWith("[")) return text;
  const used = [...text.matchAll(/\[PERSON_(\d+)\]/g)].map((m) => Number(m[1]));
  const next = `[PERSON_${Math.max(0, ...used) + 1}]`;
  // Indian languages add endings to a name, so an ending in the same script is allowed after it.
  const ending = /^[\x00-\x7F]+$/.test(clean) ? "(?:['’]s)?(?![\\p{L}\\p{M}])" : "[\\p{L}\\p{M}]{0,3}(?![\\p{L}\\p{M}])";
  return text.replace(new RegExp(`(?<![\\p{L}\\p{M}\\[])${escape(clean)}${ending}`, "giu"), next);
}

export function findNames(text: string): string[] {
  const found = new Set<string>();
  for (const rx of NAME_PATTERNS) {
    for (const m of text.matchAll(rx)) {
      const words = (m[1] ?? "").split(/\s+/);
      while (words.length && NOT_NAMES.has(words.at(-1)!)) words.pop();
      if (words.length && !NOT_NAMES.has(words[0]!)) found.add(words.join(" "));
    }
  }
  return [...found];
}

export function sanitizeText(input: string): Sanitized {
  let contacts = 0;
  let ids = 0;
  let text = input.replace(/[\u200B-\u200F\u202A-\u202E\u2060\uFEFF]/g, (c) => (c === "\u200C" || c === "\u200D" ? c : ""));
  for (const [rx, tag] of CONTACTS) text = text.replace(rx, () => (contacts++, tag));
  for (const [rx, tag] of IDS) text = text.replace(rx, () => (ids++, tag));
  text = text.replace(LONG_NUMBER, () => (contacts++, "[NUMBER]"));
  const names = findNames(text);
  for (const name of names) text = hideName(text, name);
  return { text, hidden: { names: names.length, contacts, ids } };
}
