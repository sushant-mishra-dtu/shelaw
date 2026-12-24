import type { Lang, LocalizedText } from "../content/types";
import { DIR_LIMITS, type DirErrorCode } from "./model";

/**
 * Interface copy only, not legal content. Member 2's canonical dir_form.json
 * supplies every legal label, hint, option and source. The Hindi wording here
 * is new interface copy and needs review by a Hindi speaker before release.
 */
export const DIR_LABELS = {
  checking: { en: "Checking for a saved draft…", hi: "सहेजा हुआ मसौदा देखा जा रहा है…" },
  loading: { en: "Opening your saved draft…", hi: "आपका सहेजा हुआ मसौदा खोला जा रहा है…" },

  noPasscodeTitle: { en: "Set a passcode first", hi: "पहले पासकोड सेट करें" },
  noPasscodeBody: {
    en: "DIR preparation drafts are encrypted and can only be opened while the app is unlocked. Set a passcode in Safety, then come back here.",
    hi: "डीआईआर की तैयारी के मसौदे एन्क्रिप्ट रहते हैं और ऐप अनलॉक होने पर ही खुल सकते हैं। सेफ़्टी में पासकोड सेट करें, फिर यहाँ वापस आएँ।",
  },
  setPasscode: { en: "Go to Safety", hi: "सेफ़्टी पर जाएँ" },

  lockedTitle: { en: "The draft is locked", hi: "मसौदा बंद है" },
  lockedBody: {
    en: "Unlock the app to open your saved preparation draft.",
    hi: "सहेजा हुआ तैयारी मसौदा खोलने के लिए ऐप को अनलॉक करें।",
  },

  storageErrorTitle: {
    en: "Your saved draft could not be opened",
    hi: "आपका सहेजा हुआ मसौदा नहीं खुल सका",
  },
  retry: { en: "Try again", hi: "फिर कोशिश करें" },

  unreadableTitle: {
    en: "Saved draft could not be opened",
    hi: "सहेजा हुआ मसौदा नहीं खुल सका",
  },
  unreadableBody: {
    en: "The saved draft is damaged, could not be verified, or was made with another version of the form. Clear it before starting a new draft.",
    hi: "सहेजा हुआ मसौदा खराब है, उसकी पुष्टि नहीं हो सकी, या वह फ़ॉर्म के किसी दूसरे संस्करण से बना है। नया मसौदा शुरू करने से पहले उसे साफ़ करें।",
  },

  preparationWarning: {
    en: "Preparation draft only. This app does not file or submit a Domestic Incident Report.",
    hi: "यह केवल तैयारी का मसौदा है। यह ऐप घरेलू घटना रिपोर्ट दाख़िल या जमा नहीं करता।",
  },
  storageNote: {
    en: "Drafts stay in this browser, encrypted. Nothing is uploaded or sent to an AI.",
    hi: "मसौदे इसी ब्राउज़र में एन्क्रिप्ट होकर रहते हैं। कुछ भी अपलोड या एआई को नहीं भेजा जाता।",
  },

  introHeading: { en: "Before you begin", hi: "शुरू करने से पहले" },
  whoFillsIt: { en: "Who fills it in", hi: "इसे कौन भरता है" },
  officerMust: { en: "What the officer must do", hi: "अधिकारी को क्या करना होता है" },
  formSections: { en: "What this draft covers", hi: "यह मसौदा किन हिस्सों को कवर करता है" },
  signatureHeading: { en: "Signature on the final paper", hi: "आख़िरी काग़ज़ पर हस्ताक्षर" },

  startDraft: { en: "Start draft", hi: "मसौदा शुरू करें" },
  continueDraft: { en: "Continue saved draft", hi: "सहेजा हुआ मसौदा जारी रखें" },
  reviewSavedDraft: { en: "Review saved draft", hi: "सहेजा हुआ मसौदा देखें" },

  statusNotSaved: { en: "Not saved yet", hi: "अभी सहेजा नहीं गया" },
  statusUnsaved: { en: "Unsaved changes", hi: "बिना सहेजे बदलाव" },
  statusSaving: { en: "Encrypting and saving…", hi: "एन्क्रिप्ट करके सहेजा जा रहा है…" },
  statusSaved: {
    en: "Saved in this browser (encrypted)",
    hi: "इसी ब्राउज़र में सहेजा गया (एन्क्रिप्टेड)",
  },
  saveDraft: { en: "Save draft", hi: "मसौदा सहेजें" },
  clearDraft: { en: "Clear draft", hi: "मसौदा साफ़ करें" },
  clearing: { en: "Clearing…", hi: "साफ़ किया जा रहा है…" },

  confirmClearTitle: { en: "Clear this draft?", hi: "यह मसौदा साफ़ करें?" },
  confirmClearBody: {
    en: "This removes the saved encrypted draft from this browser and clears the answers on this screen. It cannot be undone.",
    hi: "इससे सहेजा हुआ एन्क्रिप्टेड मसौदा इस ब्राउज़र से हट जाएगा और इस स्क्रीन के जवाब मिट जाएँगे। इसे वापस नहीं लाया जा सकता।",
  },
  confirmClearPhysical: {
    en: "Clearing from the vault does not guarantee secure physical erasure from the device or browser storage.",
    hi: "तिजोरी से साफ़ करने का यह मतलब नहीं कि डिवाइस या ब्राउज़र स्टोरेज से वह भौतिक रूप से हमेशा के लिए मिट गया है।",
  },
  cancel: { en: "Cancel", hi: "रद्द करें" },

  stepWord: { en: "Step", hi: "चरण" },
  ofWord: { en: "of", hi: "/" },
  next: { en: "Next", hi: "आगे" },
  skipForNow: { en: "Skip for now", hi: "अभी छोड़ें" },
  back: { en: "Back", hi: "पीछे" },
  reviewDraft: { en: "Review draft", hi: "मसौदा देखें" },
  skipNote: {
    en: "In this app you can leave any question blank and skip it. That is only how this preparation draft works; it does not decide what an official Form I requires.",
    hi: "इस ऐप में आप कोई भी सवाल ख़ाली छोड़कर आगे बढ़ सकती हैं। यह केवल इस तैयारी मसौदे का तरीका है; इससे यह तय नहीं होता कि आधिकारिक फ़ॉर्म I में क्या ज़रूरी है।",
  },
  previous: { en: "Back", hi: "पीछे" },

  reviewHeading: { en: "Review your draft", hi: "अपना मसौदा देखें" },
  reviewNotice: {
    en: "This is a preparation draft, not an officially filed Domestic Incident Report. Nothing is sent or submitted from this app.",
    hi: "यह तैयारी का मसौदा है, आधिकारिक रूप से दर्ज घरेलू घटना रिपोर्ट नहीं। इस ऐप से कुछ भी नहीं भेजा या जमा किया जाता।",
  },
  notAnswered: { en: "Not answered", hi: "जवाब नहीं दिया" },
  noneSelected: { en: "None selected", hi: "कुछ नहीं चुना" },
  edit: { en: "Edit", hi: "संपादित करें" },
  noRowsAnswered: { en: "Not answered", hi: "जवाब नहीं दिया" },
  repeatLimit: {
    en: `This preparation tool holds up to ${DIR_LIMITS.maxRepeatRows} entries in one repeatable part. That is a technical limit, not a legal rule.`,
    hi: `यह तैयारी टूल एक दोहराए जाने वाले भाग में ${DIR_LIMITS.maxRepeatRows} प्रविष्टियाँ रख सकता है। यह तकनीकी सीमा है, कोई कानूनी नियम नहीं।`,
  },
} as const satisfies Record<string, LocalizedText>;

export function pickText(text: LocalizedText, lang: Lang): string {
  return text[lang];
}

export interface RepeatCopy {
  row: LocalizedText;
  add: LocalizedText;
  remove: LocalizedText;
}

const DEFAULT_REPEAT_COPY: RepeatCopy = {
  row: { en: "Entry", hi: "प्रविष्टि" },
  add: { en: "Add another entry", hi: "एक और प्रविष्टि जोड़ें" },
  remove: { en: "Remove this entry", hi: "इस प्रविष्टि को हटाएँ" },
};

const REPEAT_COPY: Record<string, RepeatCopy> = {
  respondents: {
    row: { en: "Person", hi: "व्यक्ति" },
    add: { en: "Add another person", hi: "एक और व्यक्ति जोड़ें" },
    remove: { en: "Remove this person", hi: "इस व्यक्ति को हटाएँ" },
  },
  children: {
    row: { en: "Child", hi: "बच्चा" },
    add: { en: "Add another child", hi: "एक और बच्चा जोड़ें" },
    remove: { en: "Remove this child", hi: "इस बच्चे को हटाएँ" },
  },
  incidents: {
    row: { en: "Incident", hi: "घटना" },
    add: { en: "Add another incident", hi: "एक और घटना जोड़ें" },
    remove: { en: "Remove this incident", hi: "इस घटना को हटाएँ" },
  },
};

export function repeatCopyFor(sectionId: string): RepeatCopy {
  return REPEAT_COPY[sectionId] ?? DEFAULT_REPEAT_COPY;
}

export function formatStepCounter(current: number, total: number, lang: Lang): string {
  return lang === "hi"
    ? `${DIR_LABELS.stepWord.hi} ${current} ${DIR_LABELS.ofWord.hi} ${total}`
    : `${DIR_LABELS.stepWord.en} ${current} ${DIR_LABELS.ofWord.en} ${total}`;
}

export function formatRowNumber(sectionId: string, rowNumber: number, lang: Lang): string {
  return `${repeatCopyFor(sectionId).row[lang]} ${rowNumber}`;
}

export function formatRowCounter(
  sectionId: string,
  rowNumber: number,
  rowCount: number,
  lang: Lang,
): string {
  const label = repeatCopyFor(sectionId).row[lang];
  return lang === "hi"
    ? `${label} ${rowNumber} / ${rowCount}`
    : `${label} ${rowNumber} ${DIR_LABELS.ofWord.en} ${rowCount}`;
}

export function formatEditLabel(title: string, lang: Lang): string {
  return lang === "hi" ? `${title} — ${DIR_LABELS.edit.hi}` : `${DIR_LABELS.edit.en} ${title}`;
}

export const DIR_ERROR_MESSAGES: Record<DirErrorCode, LocalizedText> = {
  locked: {
    en: "The app is locked. Unlock it before trying again.",
    hi: "ऐप बंद है। फिर कोशिश करने से पहले उसे अनलॉक करें।",
  },
  corrupt: {
    en: "The saved draft is damaged or could not be verified, so it was not opened. Clear it before starting a new draft.",
    hi: "सहेजा हुआ मसौदा खराब है या उसकी पुष्टि नहीं हो सकी, इसलिए उसे नहीं खोला गया। नया मसौदा शुरू करने से पहले उसे साफ़ करें।",
  },
  incompatible: {
    en: "The saved draft was made with a different version of the form. Clear it before starting a new draft.",
    hi: "सहेजा हुआ मसौदा फ़ॉर्म के किसी दूसरे संस्करण से बना था। नया मसौदा शुरू करने से पहले उसे साफ़ करें।",
  },
  invalid_draft: {
    en: "The draft could not be saved because its data was not valid. Your answers are still on this screen.",
    hi: "मसौदे का डेटा मान्य न होने के कारण उसे सहेजा नहीं जा सका। आपके जवाब अभी भी इसी स्क्रीन पर हैं।",
  },
  too_long: {
    en: `One answer is longer than the ${DIR_LIMITS.maxFieldChars.toLocaleString("en-IN")}-character technical limit for one field. Shorten it and try again; your answers are still here.`,
    hi: `एक जवाब एक जगह की ${DIR_LIMITS.maxFieldChars.toLocaleString("en-IN")} अक्षरों की तकनीकी सीमा से लंबा है। उसे छोटा करके फिर कोशिश करें; आपके जवाब अभी भी यहीं हैं।`,
  },
  too_many_rows: {
    en: `This part has more than ${DIR_LIMITS.maxRepeatRows} entries, the technical limit for one repeatable part. Remove an entry and try again; your answers are still here.`,
    hi: `इस हिस्से में एक दोहराए जाने वाले भाग की तकनीकी सीमा ${DIR_LIMITS.maxRepeatRows} से ज़्यादा प्रविष्टियाँ हैं। एक प्रविष्टि हटाकर फिर कोशिश करें; आपके जवाब अभी भी यहीं हैं।`,
  },
  draft_too_large: {
    en: `This draft is larger than the ${Math.round(DIR_LIMITS.maxDraftBytes / (1024 * 1024))} MB technical limit for one saved draft. Shorten some answers and try again; your answers are still here.`,
    hi: `यह मसौदा एक सहेजे हुए मसौदे की ${Math.round(DIR_LIMITS.maxDraftBytes / (1024 * 1024))} MB तकनीकी सीमा से बड़ा है। कुछ जवाब छोटे करके फिर कोशिश करें; आपके जवाब अभी भी यहीं हैं।`,
  },
  quota: {
    en: "The browser did not have enough free storage to save this draft. Your answers are still here. Free some device storage or clear other data and try again.",
    hi: "इस मसौदे को सहेजने के लिए ब्राउज़र में पर्याप्त खाली स्टोरेज नहीं था। आपके जवाब अभी भी यहीं हैं। डिवाइस में जगह खाली करें या दूसरा डेटा साफ़ करके फिर कोशिश करें।",
  },
  storage_unavailable: {
    en: "This browser could not open encrypted storage. Your answers are still here. Try a normal browser window or another browser.",
    hi: "यह ब्राउज़र एन्क्रिप्टेड स्टोरेज नहीं खोल सका। आपके जवाब अभी भी यहीं हैं। सामान्य ब्राउज़र विंडो या दूसरा ब्राउज़र आज़माएँ।",
  },
  storage_blocked: {
    en: "Another tab is blocking encrypted storage. Close other tabs of this app and try again. Your answers are still here.",
    hi: "कोई दूसरा टैब एन्क्रिप्टेड स्टोरेज रोक रहा है। इस ऐप के दूसरे टैब बंद करके फिर कोशिश करें। आपके जवाब अभी भी यहीं हैं।",
  },
  storage_changed: {
    en: "The draft storage changed in another tab or was erased. Reopen this page to continue.",
    hi: "मसौदे का स्टोरेज किसी दूसरे टैब में बदला या मिटा दिया गया। आगे बढ़ने के लिए यह पेज फिर खोलें।",
  },
  write_failed: {
    en: "The draft could not be saved. Your answers are still here; try again.",
    hi: "मसौदा सहेजा नहीं जा सका। आपके जवाब अभी भी यहीं हैं; फिर कोशिश करें।",
  },
  unknown: {
    en: "Something went wrong. Your answers are still here; try again.",
    hi: "कुछ गलत हुआ। आपके जवाब अभी भी यहीं हैं; फिर कोशिश करें।",
  },
};
