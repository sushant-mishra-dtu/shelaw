import type { LocalizedText } from "../content/types";

/**
 * Interface copy only, not legal content. The Hindi wording here is new
 * interface copy and needs review by a Hindi speaker before release.
 */
export const POLICE_LABELS = {
  title: { en: "Find a police station", hi: "पुलिस थाना खोजें" },
  emergencyHeading: { en: "Emergency", hi: "आपातकाल" },
  emergencyText: {
    en: "If you or someone else is in immediate danger, call 112 now.",
    hi: "अगर आपको या किसी और को तुरंत ख़तरा है, तो अभी 112 पर कॉल करें।",
  },
  call112: { en: "Call 112", hi: "112 पर कॉल करें" },
  zeroFirText: {
    en: "To report a serious offence, read the Zero FIR guide.",
    hi: "गंभीर अपराध की रिपोर्ट करने के लिए ज़ीरो एफ़आईआर गाइड पढ़ें।",
  },
  zeroFirLink: { en: "Open the Zero FIR guide", hi: "ज़ीरो एफ़आईआर गाइड खोलें" },

  jurisdictionHeading: {
    en: "Nearest is not the same as official jurisdiction",
    hi: "पास का थाना और आधिकारिक क्षेत्राधिकार एक नहीं हैं",
  },
  jurisdictionIntro: {
    en: "This guide does not confirm which police station has official jurisdiction over your area.",
    hi: "यह गाइड यह पुष्टि नहीं करती कि आपके इलाके पर किस पुलिस थाने का आधिकारिक क्षेत्राधिकार है।",
  },
  nearestTerm: { en: "Nearby police station", hi: "पास का पुलिस थाना" },
  nearestExplanation: {
    en: "A station close to the place you have in mind. It may not be the station that officially handles that area.",
    hi: "आपके बताए स्थान के पास का थाना। यह ज़रूरी नहीं कि वही थाना उस इलाके को आधिकारिक रूप से संभालता हो।",
  },
  jurisdictionTerm: { en: "Official jurisdiction", hi: "आधिकारिक क्षेत्राधिकार" },
  jurisdictionExplanation: {
    en: "The police station responsible for an area. This guide has no verified jurisdiction boundaries for States or UTs.",
    hi: "किसी इलाके के लिए ज़िम्मेदार पुलिस थाना। इस गाइड में राज्यों या केंद्रशासित प्रदेशों के लिए सत्यापित क्षेत्राधिकार सीमाएँ नहीं हैं।",
  },
  confirmJurisdiction: {
    en: "To check which station has jurisdiction, ask the police station or call 112.",
    hi: "यह जाँचने के लिए कि किस थाने का क्षेत्राधिकार है, पुलिस थाने से पूछें या 112 पर कॉल करें।",
  },

  locationHeading: { en: "Choose a State or UT", hi: "राज्य या केंद्रशासित प्रदेश चुनें" },
  stateLabel: { en: "State or Union Territory", hi: "राज्य या केंद्रशासित प्रदेश" },
  statePlaceholder: { en: "Select a State or UT", hi: "राज्य या केंद्रशासित प्रदेश चुनें" },
  statesGroup: { en: "States", hi: "राज्य" },
  unionTerritoriesGroup: { en: "Union Territories", hi: "केंद्रशासित प्रदेश" },
  localityLabel: {
    en: "City, district or locality (optional)",
    hi: "शहर, ज़िला या इलाक़ा (चाहें तो)",
  },
  localityHint: {
    en: "Use this only as a note on this screen. It is not used to search for or rank a police station.",
    hi: "इसे केवल इसी स्क्रीन पर नोट की तरह लिखें। इसका इस्तेमाल पुलिस थाना खोजने या क्रम तय करने के लिए नहीं होता।",
  },
  memoryNote: {
    en: "Nothing you choose or type here is saved or sent anywhere. Your State/UT choice is used only to show that official portal. Location information is cleared if the app locks.",
    hi: "यहाँ चुनी या लिखी कोई भी बात कहीं सहेजी या भेजी नहीं जाती। आपका राज्य/केंद्रशासित प्रदेश चुनाव केवल उसका आधिकारिक पोर्टल दिखाने के लिए इस्तेमाल होता है। ऐप लॉक होने पर जगह की जानकारी हट जाती है।",
  },
  contextPrefix: { en: "On this screen only", hi: "केवल इसी स्क्रीन पर" },
  clearLocation: { en: "Clear location information", hi: "जगह की जानकारी हटाएँ" },

  sourcesHeading: { en: "Official pages to check", hi: "देखने के लिए आधिकारिक पेज" },
  sourcesNote: {
    en: "This guide has no copied station list and cannot find the nearest station or confirm jurisdiction. Open an official page to check station details.",
    hi: "इस गाइड में थानों की कोई कॉपी की हुई सूची नहीं है और यह नज़दीकी थाना नहीं खोज सकती या क्षेत्राधिकार की पुष्टि नहीं कर सकती। थाने की जानकारी देखने के लिए आधिकारिक पेज खोलें।",
  },
  selectedStatePortal: {
    en: "Selected State/UT police portal",
    hi: "चुने हुए राज्य/केंद्रशासित प्रदेश का पुलिस पोर्टल",
  },
  noStateSelected: {
    en: "Choose a State or UT above to see its official police portal. The official national and dedicated locators below are still available.",
    hi: "राज्य/केंद्रशासित प्रदेश पुलिस का आधिकारिक पोर्टल देखने के लिए ऊपर राज्य या केंद्रशासित प्रदेश चुनें। नीचे दिए आधिकारिक राष्ट्रीय और समर्पित लोकेटर फिर भी उपलब्ध हैं।",
  },
  locatorsHeading: {
    en: "National and dedicated official locators",
    hi: "राष्ट्रीय और समर्पित आधिकारिक लोकेटर",
  },
  openOfficial: { en: "Open official page", hi: "आधिकारिक पेज खोलें" },
  opensNewTab: { en: "opens in a new tab", hi: "नए टैब में खुलता है" },
  offlineNote: {
    en: "Official links need an internet connection and are managed by the police or NCRB. If a link does not open, call 112.",
    hi: "आधिकारिक लिंक के लिए इंटरनेट चाहिए और उन्हें पुलिस या एनसीआरबी संभालते हैं। अगर लिंक न खुले, तो 112 पर कॉल करें।",
  },
} as const satisfies Record<string, LocalizedText>;
