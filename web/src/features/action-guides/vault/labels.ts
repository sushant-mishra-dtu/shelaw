import type { Lang, LocalizedText } from "../content/types";
import type { EvidenceKind, VaultErrorCode } from "./model";

/**
 * Interface copy only, not legal content. The Hindi wording is new interface
 * copy and needs review by a Hindi speaker before release.
 */
export const VAULT_LABELS = {
  title: { en: "Evidence vault", hi: "सबूतों की तिजोरी" },
  checking: { en: "Checking the vault…", hi: "तिजोरी जाँची जा रही है…" },
  loading: { en: "Opening your saved items…", hi: "आपके सहेजे हुए सबूत खोले जा रहे हैं…" },

  noPasscodeTitle: { en: "Set a passcode first", hi: "पहले पासकोड सेट करें" },
  noPasscodeBody: {
    en: "The evidence vault can only be opened while the app is unlocked. Set a passcode in Safety, then come back here.",
    hi: "सबूतों की तिजोरी ऐप के अनलॉक रहने पर ही खुल सकती है। सेफ़्टी में पासकोड सेट करें, फिर यहाँ वापस आएँ।",
  },
  setPasscode: { en: "Go to Safety", hi: "सेफ़्टी पर जाएँ" },

  lockedTitle: { en: "The vault is locked", hi: "तिजोरी बंद है" },
  lockedBody: {
    en: "Unlock the app to see your saved evidence.",
    hi: "सहेजे हुए सबूत देखने के लिए ऐप को अनलॉक करें।",
  },

  storageErrorTitle: { en: "The vault could not be opened", hi: "तिजोरी नहीं खुल सकी" },
  retry: { en: "Try again", hi: "फिर कोशिश करें" },

  safetyHeading: { en: "Before you save anything", hi: "कुछ भी सहेजने से पहले" },
  passcodeWarning: {
    en: "Nobody can recover a forgotten passcode. If it is forgotten, the saved evidence cannot be opened.",
    hi: "भूला हुआ पासकोड कोई वापस नहीं दिला सकता। पासकोड भूलने पर सहेजे हुए सबूत खोले नहीं जा सकेंगे।",
  },
  clearingWarning: {
    en: "Clearing this browser's site data, using private browsing, or running out of storage may erase the vault.",
    hi: "ब्राउज़र का साइट डेटा मिटाने, प्राइवेट ब्राउज़िंग इस्तेमाल करने, या स्टोरेज खत्म होने से तिजोरी मिट सकती है।",
  },
  backupWarning: {
    en: "The vault is not a backup. Keep another safe copy of evidence you cannot afford to lose.",
    hi: "यह तिजोरी बैकअप नहीं है। जो सबूत आप खोना नहीं चाहतीं, उनकी एक और सुरक्षित कॉपी रखें।",
  },
  perTabNote: {
    en: "Locking applies to this tab. Other open tabs of this app keep their own unlocked state until they lock themselves.",
    hi: "लॉक इसी टैब पर लागू होता है। इस ऐप के दूसरे खुले टैब अपने आप लॉक होने तक अनलॉक रह सकते हैं।",
  },
  acknowledge: {
    en: "I understand: a forgotten passcode cannot be recovered, clearing browser data may erase the vault, and the vault is not a backup.",
    hi: "मैं समझती हूँ: भूला हुआ पासकोड वापस नहीं मिल सकता, ब्राउज़र डेटा मिटाने से तिजोरी मिट सकती है, और यह तिजोरी बैकअप नहीं है।",
  },
  acknowledgeRequired: {
    en: "Tick the box above before saving anything.",
    hi: "कुछ भी सहेजने से पहले ऊपर का बॉक्स चुनें।",
  },

  addHeading: { en: "Add evidence", hi: "सबूत जोड़ें" },
  typeLegend: { en: "What are you adding?", hi: "आप क्या जोड़ रही हैं?" },
  kindText: { en: "Text note", hi: "लिखा हुआ नोट" },
  kindPhoto: { en: "Photo", hi: "फ़ोटो" },
  kindDocument: { en: "Document", hi: "दस्तावेज़" },
  kindAudio: { en: "Audio file", hi: "ऑडियो फ़ाइल" },
  titleLabel: { en: "Title", hi: "शीर्षक" },
  noteLabel: { en: "Optional note", hi: "चाहें तो नोट" },
  textLabel: { en: "Your note", hi: "आपका नोट" },
  choosePhoto: { en: "Choose a photo", hi: "फ़ोटो चुनें" },
  chooseDocument: { en: "Choose a document", hi: "दस्तावेज़ चुनें" },
  chooseAudio: { en: "Choose an audio file", hi: "ऑडियो फ़ाइल चुनें" },
  photoHint: {
    en: "JPEG, PNG, WebP or GIF, up to 20 MB. The file's contents are checked, not just its name.",
    hi: "JPEG, PNG, WebP या GIF, 20 MB तक। केवल नाम नहीं, फ़ाइल की सामग्री भी जाँची जाती है।",
  },
  audioHint: {
    en: "An existing audio file, up to 20 MB. Recording with the microphone is not part of this vault yet.",
    hi: "पहले से मौजूद ऑडियो फ़ाइल, 20 MB तक। माइक्रोफ़ोन से रिकॉर्ड करना अभी इस तिजोरी में नहीं है।",
  },
  documentHint: {
    en: "Any document, up to 20 MB. Documents are stored as encrypted files and can only be downloaded to view.",
    hi: "कोई भी दस्तावेज़, 20 MB तक। दस्तावेज़ एन्क्रिप्टेड फ़ाइल के रूप में रहते हैं और देखने के लिए केवल डाउनलोड किए जा सकते हैं।",
  },
  textHint: {
    en: "Up to 100 KB. Your text is encrypted before it is saved.",
    hi: "100 KB तक। आपका टेक्स्ट सहेजने से पहले एन्क्रिप्ट किया जाता है।",
  },
  save: { en: "Save to vault", hi: "तिजोरी में सहेजें" },
  saving: { en: "Encrypting and saving…", hi: "एन्क्रिप्ट करके सहेजा जा रहा है…" },
  noFileSelected: { en: "No file chosen", hi: "कोई फ़ाइल नहीं चुनी गई" },
  selectedFile: { en: "Selected file", hi: "चुनी हुई फ़ाइल" },
  characterCount: { en: "characters", hi: "अक्षर" },

  listHeading: { en: "Saved evidence", hi: "सहेजे हुए सबूत" },
  empty: { en: "Nothing is saved in the vault yet.", hi: "तिजोरी में अभी कुछ सहेजा नहीं गया है।" },
  unreadableTitle: { en: "Could not open this item", hi: "यह आइटम नहीं खुल सका" },
  unreadableBody: {
    en: "The saved data is damaged or could not be verified. You can remove it from the vault.",
    hi: "सहेजा हुआ डेटा खराब है या उसकी पुष्टि नहीं हो सकी। आप उसे तिजोरी से हटा सकती हैं।",
  },
  added: { en: "Added", hi: "जोड़ा गया" },
  view: { en: "View", hi: "देखें" },
  opening: { en: "Opening…", hi: "खोला जा रहा है…" },
  delete: { en: "Delete", hi: "हटाएँ" },
  cancel: { en: "Cancel", hi: "रद्द करें" },
  deleting: { en: "Deleting…", hi: "हटाया जा रहा है…" },

  confirmDeleteTitle: { en: "Delete this evidence?", hi: "यह सबूत हटाएँ?" },
  confirmDeleteBody: {
    en: "This removes it from the vault and cannot be undone.",
    hi: "इससे यह तिजोरी से हट जाएगा और वापस नहीं आएगा।",
  },
  physicalEraseNote: {
    en: "Deleting from the vault does not guarantee secure physical erasure from the device or browser storage.",
    hi: "तिजोरी से हटाने का यह मतलब नहीं कि डिवाइस या ब्राउज़र स्टोरेज से उसे भौतिक रूप से हमेशा के लिए मिटा दिया गया है।",
  },

  viewerClose: { en: "Close", hi: "बंद करें" },
  viewerOpening: { en: "Opening evidence…", hi: "सबूत खोला जा रहा है…" },
  noteHeading: { en: "Your note", hi: "आपका नोट" },
  download: { en: "Download a copy", hi: "कॉपी डाउनलोड करें" },
  downloadWarning: {
    en: "A downloaded copy leaves the vault and is not protected by it. Delete downloaded files yourself when you no longer need them.",
    hi: "डाउनलोड की गई कॉपी तिजोरी से बाहर निकल जाती है और उसकी सुरक्षा में नहीं रहती। ज़रूरत खत्म होने पर डाउनलोड की गई फ़ाइलें खुद हटाएँ।",
  },
  documentViewerHint: {
    en: "Documents are not previewed inside the app. Download a copy to open it with another app.",
    hi: "दस्तावेज़ ऐप के अंदर नहीं दिखाए जाते। किसी दूसरे ऐप में खोलने के लिए कॉपी डाउनलोड करें।",
  },
  imageAlt: { en: "Saved evidence photo", hi: "सहेजी हुई सबूत फ़ोटो" },
  saved: { en: "Saved to the vault.", hi: "तिजोरी में सहेज दिया गया।" },
  deleted: { en: "Deleted from the vault.", hi: "तिजोरी से हटा दिया गया।" },

  errorHeading: { en: "Something went wrong", hi: "कुछ गलत हुआ" },
} as const satisfies Record<string, LocalizedText>;

export function pickText(text: LocalizedText, lang: Lang): string {
  return text[lang];
}

export function kindLabel(kind: EvidenceKind, lang: Lang): string {
  switch (kind) {
    case "text":
      return VAULT_LABELS.kindText[lang];
    case "photo":
      return VAULT_LABELS.kindPhoto[lang];
    case "document":
      return VAULT_LABELS.kindDocument[lang];
    case "audio":
      return VAULT_LABELS.kindAudio[lang];
  }
}

export const VAULT_ERROR_MESSAGES: Record<VaultErrorCode, LocalizedText> = {
  locked: {
    en: "The vault is locked. Unlock the app before trying again.",
    hi: "तिजोरी बंद है। फिर कोशिश करने से पहले ऐप को अनलॉक करें।",
  },
  corrupt: {
    en: "This item could not be opened because its saved data is damaged or could not be verified.",
    hi: "सहेजा हुआ डेटा खराब है या उसकी पुष्टि नहीं हो सकी, इसलिए यह आइटम नहीं खुल सका।",
  },
  not_found: {
    en: "That item is no longer in the vault.",
    hi: "वह आइटम अब तिजोरी में नहीं है।",
  },
  invalid_title: {
    en: "Enter a title of up to 120 characters.",
    hi: "120 अक्षरों तक का शीर्षक लिखें।",
  },
  invalid_note: {
    en: "The optional note must be 2,000 characters or fewer.",
    hi: "चाहें तो दिया गया नोट 2,000 अक्षरों या उससे कम होना चाहिए।",
  },
  empty_text: {
    en: "Write something before saving.",
    hi: "सहेजने से पहले कुछ लिखें।",
  },
  text_too_large: {
    en: "That note is too long. Text notes can be up to 100 KB.",
    hi: "यह नोट बहुत लंबा है। लिखे हुए नोट 100 KB तक हो सकते हैं।",
  },
  empty_file: {
    en: "Choose a file that is not empty.",
    hi: "ऐसी फ़ाइल चुनें जो खाली न हो।",
  },
  file_too_large: {
    en: "That file is larger than 20 MB.",
    hi: "यह फ़ाइल 20 MB से बड़ी है।",
  },
  invalid_file_name: {
    en: "That file name cannot be used. Rename the file and try again.",
    hi: "इस फ़ाइल के नाम का इस्तेमाल नहीं हो सकता। फ़ाइल का नाम बदलकर फिर कोशिश करें।",
  },
  file_read_failed: {
    en: "The file could not be read. Choose it again or save a copy and retry.",
    hi: "फ़ाइल पढ़ी नहीं जा सकी। उसे फिर चुनें या कॉपी सहेजकर फिर कोशिश करें।",
  },
  unsupported_photo: {
    en: "That file is not a supported photo. Use a JPEG, PNG, WebP or GIF image.",
    hi: "यह फ़ाइल समर्थित फ़ोटो नहीं है। JPEG, PNG, WebP या GIF इमेज इस्तेमाल करें।",
  },
  unsupported_audio: {
    en: "That file is not a supported audio file.",
    hi: "यह फ़ाइल समर्थित ऑडियो फ़ाइल नहीं है।",
  },
  unsupported_kind: {
    en: "Choose a supported type of evidence.",
    hi: "सबूत का समर्थित प्रकार चुनें।",
  },
  invalid_input: {
    en: "Check the form and try again.",
    hi: "फ़ॉर्म जाँचें और फिर कोशिश करें।",
  },
  total_limit: {
    en: "The vault is full. Delete something you no longer need before adding more.",
    hi: "तिजोरी भर गई है। और जोड़ने से पहले जो ज़रूरी नहीं है उसे हटाएँ।",
  },
  quota: {
    en: "The browser did not have enough free storage for this item. Delete something you no longer need or free space on the device.",
    hi: "इस आइटम के लिए ब्राउज़र में पर्याप्त खाली स्टोरेज नहीं था। जो ज़रूरी नहीं है उसे हटाएँ या डिवाइस में जगह खाली करें।",
  },
  storage_unavailable: {
    en: "This browser could not open encrypted storage. Try a normal browser window, or another browser.",
    hi: "यह ब्राउज़र एन्क्रिप्टेड स्टोरेज नहीं खोल सका। सामान्य ब्राउज़र विंडो या दूसरा ब्राउज़र आज़माएँ।",
  },
  storage_blocked: {
    en: "Close other tabs of this app and try again.",
    hi: "इस ऐप के दूसरे टैब बंद करके फिर कोशिश करें।",
  },
  storage_changed: {
    en: "The vault changed in another tab or was erased. Reopen the vault to continue.",
    hi: "तिजोरी किसी दूसरे टैब में बदली या मिटा दी गई। आगे बढ़ने के लिए तिजोरी फिर खोलें।",
  },
  write_failed: {
    en: "The item could not be saved. Nothing was added.",
    hi: "आइटम सहेजा नहीं जा सका। कुछ भी नहीं जोड़ा गया।",
  },
  unknown: {
    en: "Something went wrong. Nothing was saved.",
    hi: "कुछ गलत हुआ। कुछ भी सहेजा नहीं गया।",
  },
};
