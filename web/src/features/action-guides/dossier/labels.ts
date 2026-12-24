import type { Lang, LocalizedText } from "../content/types";
import { repeatCopyFor } from "../dir/labels";
import { DOSSIER_LIMITS, type DossierErrorCode } from "./model";

/**
 * Interface and generated-dossier copy only. This is not legal content and
 * does not replace Member 2's canonical warnings or sources. Hindi wording
 * here is new interface copy and needs review by a native Hindi speaker.
 */
export const DOSSIER_LABELS = {
  pageTitle: { en: "Prepare a dossier PDF", hi: "डोज़ियर पीडीएफ़ तैयार करें" },
  checking: {
    en: "Checking your saved draft and evidence…",
    hi: "सहेजा हुआ मसौदा और साक्ष्य देखे जा रहे हैं…",
  },
  loading: {
    en: "Opening your saved DIR draft and evidence list…",
    hi: "सहेजा हुआ डीआईआर मसौदा और साक्ष्य सूची खोली जा रही है…",
  },

  noPasscodeTitle: { en: "Set a passcode first", hi: "पहले पासकोड सेट करें" },
  noPasscodeBody: {
    en: "A dossier can only be prepared while the app is unlocked. Set a passcode in Safety, then come back here.",
    hi: "डोज़ियर तभी तैयार किया जा सकता है जब ऐप अनलॉक हो। सेफ़्टी में पासकोड सेट करें, फिर यहाँ वापस आएँ।",
  },
  setPasscode: { en: "Go to Safety", hi: "सेफ़्टी पर जाएँ" },

  lockedTitle: { en: "Dossier preparation is locked", hi: "डोज़ियर तैयार करना बंद है" },
  lockedBody: {
    en: "Unlock the app to choose saved answers and evidence for a dossier.",
    hi: "डोज़ियर के लिए सहेजे हुए उत्तर और साक्ष्य चुनने के लिए ऐप अनलॉक करें।",
  },

  storageErrorTitle: {
    en: "Your saved material could not be opened",
    hi: "आपकी सहेजी हुई सामग्री नहीं खोली जा सकी",
  },
  retry: { en: "Try again", hi: "फिर कोशिश करें" },

  userPreparedNotice: {
    en: "This is a user-prepared dossier. It is not an officially filed Domestic Incident Report or any other legal document, and it is not legal advice. SheLaw has not verified or submitted it.",
    hi: "यह उपयोगकर्ता द्वारा तैयार किया गया डोज़ियर है। यह आधिकारिक रूप से दर्ज घरेलू घटना रिपोर्ट या कोई अन्य कानूनी दस्तावेज़ नहीं है, और यह कानूनी सलाह नहीं है। SheLaw ने इसे सत्यापित या जमा नहीं किया है।",
  },
  storageNote: {
    en: "Only material already saved on this device can be chosen. Nothing is uploaded, sent to an AI service or shared with anyone.",
    hi: "केवल इस डिवाइस पर पहले से सहेजी गई सामग्री चुनी जा सकती है। कुछ भी अपलोड, एआई सेवा को भेजा या किसी के साथ साझा नहीं किया जाता।",
  },
  pdfLimitation: {
    en: "The generated PDF stores its pages as images. Its text cannot be selected, searched or copied.",
    hi: "बनी हुई पीडीएफ़ के पृष्ठ चित्रों के रूप में रहते हैं। उसका पाठ चुना, खोजा या कॉपी नहीं जा सकता।",
  },
  downloadWarning: {
    en: "Downloading creates a separate PDF outside SheLaw's encrypted vault. It is not protected by your passcode encryption and may remain in Downloads or elsewhere on the device. SheLaw cannot guarantee that this downloaded file can be erased.",
    hi: "डाउनलोड करने पर SheLaw के एन्क्रिप्टेड वॉल्ट से बाहर एक अलग पीडीएफ़ बनती है। वह आपके पासकोड एन्क्रिप्शन से सुरक्षित नहीं रहती और डाउनलोड या डिवाइस की अन्य जगह पर रह सकती है। SheLaw यह गारंटी नहीं दे सकता कि डाउनलोड की गई यह फ़ाइल मिटाई जा सकेगी।",
  },
  limitsNote: {
    en: `Technical limits for this tool: A4 portrait, one language, up to ${DOSSIER_LIMITS.maxPages} pages, ${DOSSIER_LIMITS.maxPhotos} photos, about ${DOSSIER_LIMITS.photoMaxEdge}px on a photo's long edge, and about ${Math.round(DOSSIER_LIMITS.maxPdfBytes / (1024 * 1024))} MB for the PDF. These are not legal requirements.`,
    hi: `इस टूल की तकनीकी सीमाएँ: A4 पोर्ट्रेट, एक भाषा, अधिकतम ${DOSSIER_LIMITS.maxPages} पृष्ठ, ${DOSSIER_LIMITS.maxPhotos} तस्वीरें, तस्वीर के सबसे लंबे किनारे पर लगभग ${DOSSIER_LIMITS.photoMaxEdge}px, और पीडीएफ़ के लिए लगभग ${Math.round(DOSSIER_LIMITS.maxPdfBytes / (1024 * 1024))} MB। ये कानूनी आवश्यकताएँ नहीं हैं।`,
  },

  draftUnreadableTitle: {
    en: "Saved DIR draft could not be opened",
    hi: "सहेजा हुआ डीआईआर मसौदा नहीं खोला जा सका",
  },
  draftUnreadableBody: {
    en: "The saved draft is damaged, could not be verified or was made with another version of the form. It is not included and was not changed. You can still prepare an evidence-only dossier, or handle the draft on the DIR screen.",
    hi: "सहेजा हुआ मसौदा खराब है, सत्यापित नहीं हो सका या फ़ॉर्म के किसी दूसरे संस्करण में बना था। उसे शामिल नहीं किया गया और बदला नहीं गया। आप केवल साक्ष्य वाला डोज़ियर तैयार कर सकते हैं, या डीआईआर स्क्रीन पर मसौदे को संभाल सकते हैं।",
  },
  openDir: { en: "Open DIR preparation", hi: "डीआईआर तैयारी खोलें" },
  noDraftTitle: { en: "No saved DIR draft found", hi: "कोई सहेजा हुआ डीआईआर मसौदा नहीं मिला" },
  noDraftBody: {
    en: "Only answers already saved through the DIR preparation screen can be included. Unsaved answers are not used. Save the draft there first if you want answers in this dossier.",
    hi: "केवल डीआईआर तैयारी स्क्रीन पर पहले से सहेजे गए उत्तर शामिल किए जा सकते हैं। बिना सहेजे उत्तर उपयोग नहीं होते। यदि आप इस डोज़ियर में उत्तर चाहते हैं, तो पहले वहाँ मसौदा सहेजें।",
  },

  dirHeading: { en: "1. Choose saved DIR answers", hi: "1. सहेजे हुए डीआईआर उत्तर चुनें" },
  dirBody: {
    en: "Only non-blank saved answers are listed. Nothing is selected by default. One answer will be included only if you tick it.",
    hi: "केवल भरे हुए सहेजे उत्तर दिखाए गए हैं। डिफ़ॉल्ट रूप से कुछ भी नहीं चुना गया है। कोई उत्तर तभी शामिल होगा जब आप उस पर टिक करेंगे।",
  },
  noDirAnswers: {
    en: "The saved DIR draft has no non-blank answers to include.",
    hi: "सहेजे हुए डीआईआर मसौदे में शामिल करने के लिए कोई भरा हुआ उत्तर नहीं है।",
  },
  personalField: { en: "Identifies someone", hi: "किसी की पहचान बताता है" },
  checklistSelected: { en: "Selected options", hi: "चुने गए विकल्प" },

  evidenceHeading: { en: "2. Choose evidence", hi: "2. साक्ष्य चुनें" },
  evidenceBody: {
    en: "Text notes and photos are included in full. Documents and audio appear only as details; their encrypted file contents are not decrypted, extracted or embedded. Nothing is selected by default.",
    hi: "पाठ नोट और तस्वीरें पूरी तरह शामिल होती हैं। दस्तावेज़ और ऑडियो केवल विवरण के रूप में दिखते हैं; उनकी एन्क्रिप्टेड फ़ाइल सामग्री डिक्रिप्ट, निकाली या जोड़ी नहीं जाती। डिफ़ॉल्ट रूप से कुछ भी नहीं चुना गया है।",
  },
  noEvidence: {
    en: "No evidence is saved in this browser yet.",
    hi: "इस ब्राउज़र में अभी कोई साक्ष्य सहेजा नहीं गया है।",
  },
  unreadableEvidence: {
    en: "Unreadable evidence cannot be selected.",
    hi: "न पढ़ा जा सकने वाला साक्ष्य चुना नहीं जा सकता।",
  },
  evidenceDetailsOnlyHint: {
    en: "Details only: title, type, date, size, file name and note. The file content stays in the encrypted vault.",
    hi: "केवल विवरण: शीर्षक, प्रकार, तारीख़, आकार, फ़ाइल नाम और नोट। फ़ाइल की सामग्री एन्क्रिप्टेड वॉल्ट में ही रहती है।",
  },
  evidenceTextHint: {
    en: "The text note is included in the appendix.",
    hi: "पाठ नोट परिशिष्ट में शामिल होता है।",
  },
  evidencePhotoHint: {
    en: "A downscaled copy of the photo is included in the appendix.",
    hi: "तस्वीर की छोटी की गई प्रति परिशिष्ट में शामिल होती है।",
  },
  evidenceNoteLabel: { en: "Note", hi: "नोट" },
  kindPhoto: { en: "Photo", hi: "तस्वीर" },
  kindDocument: { en: "Document", hi: "दस्तावेज़" },
  kindText: { en: "Text note", hi: "पाठ नोट" },
  kindAudio: { en: "Audio", hi: "ऑडियो" },

  selectedSummary: { en: "Selected", hi: "चुने गए" },
  clearSelection: { en: "Clear selection", hi: "चयन हटाएँ" },
  reviewButton: { en: "Review inclusion", hi: "शामिल सामग्री देखें" },
  selectAtLeastOne: {
    en: "Select at least one saved answer or evidence item.",
    hi: "कम से कम एक सहेजा उत्तर या साक्ष्य आइटम चुनें।",
  },
  tooManyPhotosBeforeReview: {
    en: `Select no more than ${DOSSIER_LIMITS.maxPhotos} photos for one PDF. This is a technical limit, not a legal rule.`,
    hi: `एक पीडीएफ़ के लिए ${DOSSIER_LIMITS.maxPhotos} से अधिक तस्वीरें न चुनें। यह तकनीकी सीमा है, कानूनी नियम नहीं।`,
  },

  reviewHeading: { en: "Review what will be included", hi: "क्या शामिल होगा उसकी समीक्षा करें" },
  reviewNotice: {
    en: "Only the items listed below will be in the PDF. Go back to change the selection. The fixed notice, disclaimer and relevant source references are also added.",
    hi: "पीडीएफ़ में केवल नीचे दिए गए आइटम होंगे। चयन बदलने के लिए वापस जाएँ। तय सूचना, अस्वीकरण और संबंधित स्रोत संदर्भ भी जोड़े जाते हैं।",
  },
  includedDirHeading: { en: "DIR answers to include", hi: "शामिल किए जाने वाले डीआईआर उत्तर" },
  includedEvidenceHeading: { en: "Evidence to include", hi: "शामिल किया जाने वाला साक्ष्य" },
  noDirSelected: {
    en: "No DIR answers will be included.",
    hi: "कोई डीआईआर उत्तर शामिल नहीं होगा।",
  },
  noEvidenceSelected: {
    en: "No evidence will be included.",
    hi: "कोई साक्ष्य शामिल नहीं होगा।",
  },
  includedSourcesHeading: {
    en: "Source references to include",
    hi: "शामिल किए जाने वाले स्रोत संदर्भ",
  },
  noSourcesSelected: {
    en: "No source references are needed for the selected DIR answers.",
    hi: "चुने गए डीआईआर उत्तरों के लिए कोई स्रोत संदर्भ आवश्यक नहीं है।",
  },
  backToSelection: { en: "Back to selection", hi: "चयन पर वापस जाएँ" },
  generate: { en: "Generate PDF", hi: "पीडीएफ़ बनाएँ" },
  generating: { en: "Generating PDF…", hi: "पीडीएफ़ बन रही है…" },
  cancelGeneration: { en: "Cancel generation", hi: "बनाना रद्द करें" },
  generatedTitle: { en: "PDF ready to download", hi: "पीडीएफ़ डाउनलोड के लिए तैयार है" },
  download: { en: "Download PDF", hi: "पीडीएफ़ डाउनलोड करें" },
  downloadStarted: {
    en: "Download started. The PDF is now outside SheLaw's encrypted vault. Generate again if you need another copy.",
    hi: "डाउनलोड शुरू हो गया। पीडीएफ़ अब SheLaw के एन्क्रिप्टेड वॉल्ट से बाहर है। दूसरी प्रति चाहिए तो फिर से बनाएँ।",
  },
  cancelled: {
    en: "Generation was cancelled. Nothing was downloaded, and your selections are still here.",
    hi: "बनाना रद्द हो गया। कुछ डाउनलोड नहीं हुआ, और आपका चयन अभी भी यहीं है।",
  },
  downloadFailed: {
    en: "The browser could not start the download. The PDF is still ready here; try downloading again or generate a new copy.",
    hi: "ब्राउज़र डाउनलोड शुरू नहीं कर सका। पीडीएफ़ अभी यहीं तैयार है; फिर डाउनलोड करके देखें या नई प्रति बनाएँ।",
  },

  pdfTitle: { en: "Preparation dossier", hi: "तैयारी डोज़ियर" },
  pdfPreparedOn: { en: "Prepared on", hi: "तैयारी की तारीख़" },
  pdfDirHeading: { en: "DIR preparation answers", hi: "डीआईआर तैयारी के उत्तर" },
  pdfEvidenceHeading: { en: "Evidence appendix", hi: "साक्ष्य परिशिष्ट" },
  pdfSourcesHeading: { en: "Sources", hi: "स्रोत" },
  pdfSourceLabel: { en: "Source", hi: "स्रोत" },
  pdfCheckedLabel: { en: "Checked", hi: "जाँच की तारीख़" },
  pdfUrlLabel: { en: "Link", hi: "लिंक" },
  pdfNoteLabel: { en: "Note", hi: "नोट" },
  pdfAddedLabel: { en: "Added", hi: "जोड़ा गया" },
  pdfSizeLabel: { en: "Size", hi: "आकार" },
  pdfFileNameLabel: { en: "File name", hi: "फ़ाइल नाम" },
  pdfSourceKeyLabel: { en: "Reference", hi: "संदर्भ" },
  pdfDetailsOnlyNotice: {
    en: "Details only: the file content is not included in this PDF and remains in the encrypted vault.",
    hi: "केवल विवरण: फ़ाइल की सामग्री इस पीडीएफ़ में शामिल नहीं है और एन्क्रिप्टेड वॉल्ट में ही रहती है।",
  },
  pdfFooter: {
    en: "User-prepared dossier — not an official filing or legal advice",
    hi: "उपयोगकर्ता द्वारा तैयार डोज़ियर — आधिकारिक जमा या कानूनी सलाह नहीं",
  },
  pdfPage: { en: "Page", hi: "पृष्ठ" },
  pdfNoDirSelected: {
    en: "No DIR answers were selected.",
    hi: "कोई डीआईआर उत्तर नहीं चुना गया।",
  },
  pdfNoEvidenceSelected: {
    en: "No evidence was selected.",
    hi: "कोई साक्ष्य नहीं चुना गया।",
  },
  pdfSelectedEvidenceIntro: {
    en: "Selected evidence is reproduced below in the order shown. Documents and audio are listed for reference only.",
    hi: "चुना गया साक्ष्य नीचे दिखाए गए क्रम में दिया गया है। दस्तावेज़ और ऑडियो केवल संदर्भ के लिए सूचीबद्ध हैं।",
  },
} as const satisfies Record<string, LocalizedText>;

export function pickText(text: LocalizedText, lang: Lang): string {
  return text[lang];
}

export function dossierRowLabel(
  sectionId: string,
  rowNumber: number,
  lang: Lang,
): string {
  const copy = repeatCopyFor(sectionId);
  return `${copy.row[lang]} ${rowNumber}`;
}

export const DOSSIER_ERROR_MESSAGES: Record<DossierErrorCode, LocalizedText> = {
  cancelled: {
    en: "Generation was cancelled. No PDF was produced.",
    hi: "बनाना रद्द हो गया। कोई पीडीएफ़ नहीं बनी।",
  },
  locked: {
    en: "The app is locked. Unlock it before trying again.",
    hi: "ऐप बंद है। फिर कोशिश करने से पहले उसे अनलॉक करें।",
  },
  corrupt: {
    en: "The saved material is damaged or could not be verified. No PDF was produced.",
    hi: "सहेजी गई सामग्री खराब है या सत्यापित नहीं हो सकी। कोई पीडीएफ़ नहीं बनी।",
  },
  not_found: {
    en: "A selected item could not be found. No PDF was produced.",
    hi: "चुना गया कोई आइटम नहीं मिला। कोई पीडीएफ़ नहीं बनी।",
  },
  storage_changed: {
    en: "Encrypted storage changed in another tab or was erased. No PDF was produced. Reload this page and try again.",
    hi: "एन्क्रिप्टेड स्टोरेज किसी दूसरे टैब में बदला या मिट गया। कोई पीडीएफ़ नहीं बनी। यह पृष्ठ फिर से खोलकर कोशिश करें।",
  },
  storage_unavailable: {
    en: "This browser could not open its encrypted storage. No PDF was produced. Try a normal browser window or another browser.",
    hi: "यह ब्राउज़र अपना एन्क्रिप्टेड स्टोरेज नहीं खोल सका। कोई पीडीएफ़ नहीं बनी। सामान्य ब्राउज़र विंडो या दूसरा ब्राउज़र आज़माएँ।",
  },
  evidence_missing: {
    en: "A selected evidence item is missing. No PDF was produced. Unselect it or restore it and try again.",
    hi: "चुना गया एक साक्ष्य आइटम नहीं मिल रहा। कोई पीडीएफ़ नहीं बनी। उसे अनचुनें या वापस लाकर फिर कोशिश करें।",
  },
  evidence_corrupt: {
    en: "A selected evidence item is damaged or could not be verified. No PDF was produced. Unselect it or restore it and try again.",
    hi: "चुना गया एक साक्ष्य आइटम खराब है या सत्यापित नहीं हो सका। कोई पीडीएफ़ नहीं बनी। उसे अनचुनें या वापस लाकर फिर कोशिश करें।",
  },
  evidence_unreadable: {
    en: "A selected evidence item could not be read. No PDF was produced. Unselect it or try again.",
    hi: "चुना गया एक साक्ष्य आइटम पढ़ा नहीं जा सका। कोई पीडीएफ़ नहीं बनी। उसे अनचुनें या फिर कोशिश करें।",
  },
  font_unavailable: {
    en: "The bundled Devanagari font could not be loaded. No PDF was produced. Reload the page while online and try again.",
    hi: "बंडल किया गया देवनागरी फ़ॉन्ट लोड नहीं हो सका। कोई पीडीएफ़ नहीं बनी। ऑनलाइन रहते हुए पृष्ठ फिर खोलकर कोशिश करें।",
  },
  unsupported_browser: {
    en: "This browser cannot create the local PDF. No PDF was produced. Try a current browser with canvas and download support.",
    hi: "यह ब्राउज़र स्थानीय पीडीएफ़ नहीं बना सकता। कोई पीडीएफ़ नहीं बनी। कैनवास और डाउनलोड समर्थन वाला नया ब्राउज़र आज़माएँ।",
  },
  too_many_photos: {
    en: `No more than ${DOSSIER_LIMITS.maxPhotos} photos can be included in one PDF. This is a technical limit, not a legal rule. No PDF was produced. Unselect some photos and try again.`,
    hi: `एक पीडीएफ़ में ${DOSSIER_LIMITS.maxPhotos} से अधिक तस्वीरें शामिल नहीं की जा सकतीं। यह तकनीकी सीमा है, कानूनी नियम नहीं। कोई पीडीएफ़ नहीं बनी। कुछ तस्वीरें अनचुनकर फिर कोशिश करें।`,
  },
  photo_too_large: {
    en: "One selected photo is too large to decode safely on this device. No PDF was produced. Unselect that photo and try again.",
    hi: "चुनी गई एक तस्वीर इस डिवाइस पर सुरक्षित रूप से खोलने के लिए बहुत बड़ी है। कोई पीडीएफ़ नहीं बनी। उस तस्वीर को अनचुनकर फिर कोशिश करें।",
  },
  photo_decode_failed: {
    en: "One selected photo could not be decoded. No PDF was produced. Unselect that photo or restore it and try again.",
    hi: "चुनी गई एक तस्वीर नहीं खोली जा सकी। कोई पीडीएफ़ नहीं बनी। उस तस्वीर को अनचुनें या वापस लाकर फिर कोशिश करें।",
  },
  too_many_pages: {
    en: `The selected material needs more than ${DOSSIER_LIMITS.maxPages} pages. This is a technical limit, not a legal rule. No PDF was produced. Unselect some material and try again.`,
    hi: `चुनी गई सामग्री के लिए ${DOSSIER_LIMITS.maxPages} से अधिक पृष्ठ चाहिए। यह तकनीकी सीमा है, कानूनी नियम नहीं। कोई पीडीएफ़ नहीं बनी। कुछ सामग्री अनचुनकर फिर कोशिश करें।`,
  },
  pdf_too_large: {
    en: `The generated PDF would be larger than about ${Math.round(DOSSIER_LIMITS.maxPdfBytes / (1024 * 1024))} MB. This is a technical limit, not a legal rule. No PDF was produced. Unselect some material and try again.`,
    hi: `बनी हुई पीडीएफ़ लगभग ${Math.round(DOSSIER_LIMITS.maxPdfBytes / (1024 * 1024))} MB से बड़ी होगी। यह तकनीकी सीमा है, कानूनी नियम नहीं। कोई पीडीएफ़ नहीं बनी। कुछ सामग्री अनचुनकर फिर कोशिश करें।`,
  },
  generation_failed: {
    en: "A PDF could not be generated. No PDF was produced. Try again or unselect some material.",
    hi: "पीडीएफ़ नहीं बन सकी। कोई पीडीएफ़ नहीं दी गई। फिर कोशिश करें या कुछ सामग्री अनचुनें।",
  },
  unknown: {
    en: "Something went wrong and no PDF was produced. Try again.",
    hi: "कुछ गड़बड़ हुई और कोई पीडीएफ़ नहीं बनी। फिर कोशिश करें।",
  },
};
