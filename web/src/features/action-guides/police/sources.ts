import type { LocalizedText } from "../content/types";

/**
 * Official police source registry for Stage 4.
 *
 * Each source keeps its official name, URL, coverage note and checked date
 * together. No station-level records or jurisdiction boundaries are bundled.
 * Links and coverage must be re-checked manually when this registry is updated.
 * The Hindi coverage notes are new interface copy and need review by a Hindi
 * speaker before release.
 */
export type StateUtKind = "state" | "union_territory";
export type SourceCategory = "state_portal" | "national_locator" | "dedicated_locator";

export interface StateUtOption {
  readonly id: string;
  readonly name: string;
  readonly kind: StateUtKind;
  readonly sourceId: string;
}

export interface OfficialSource {
  readonly id: string;
  readonly name: string;
  readonly url: string;
  readonly checked: string;
  readonly coverageNote: LocalizedText;
  readonly category: SourceCategory;
  readonly stateUtId?: string;
}

export const SOURCE_CHECKED_DATE = "2026-12-24";
export const DELHI_STATE_UT_ID = "delhi";
export const NCRB_LOCATOR_ID = "ncrb-digital-police-citizen-services";
export const DELHI_KYPS_ID = "delhi-police-kyps";

const STATE_PORTAL_COVERAGE: LocalizedText = {
  en: "Official State/UT police portal. No station list or jurisdiction boundaries are bundled in this guide.",
  hi: "राज्य/केंद्रशासित प्रदेश पुलिस का आधिकारिक पोर्टल। इस गाइड में थानों की सूची या क्षेत्राधिकार की सीमाएँ शामिल नहीं हैं।",
};

interface StateUtDefinition {
  id: string;
  name: string;
  kind: StateUtKind;
  sourceName: string;
  url: string;
}

const STATE_UT_DEFINITIONS: readonly StateUtDefinition[] = [
  {
    id: "andhra-pradesh",
    name: "Andhra Pradesh",
    kind: "state",
    sourceName: "Andhra Pradesh Police",
    url: "https://appolice.gov.in/",
  },
  {
    id: "arunachal-pradesh",
    name: "Arunachal Pradesh",
    kind: "state",
    sourceName: "Arunachal Pradesh Police",
    url: "https://arunpol.nic.in/",
  },
  {
    id: "assam",
    name: "Assam",
    kind: "state",
    sourceName: "Assam Police",
    url: "https://police.assam.gov.in/",
  },
  {
    id: "bihar",
    name: "Bihar",
    kind: "state",
    sourceName: "Bihar Police",
    url: "https://police.bihar.gov.in/",
  },
  {
    id: "chhattisgarh",
    name: "Chhattisgarh",
    kind: "state",
    sourceName: "Chhattisgarh Police",
    url: "https://cgpolice.gov.in/",
  },
  {
    id: "goa",
    name: "Goa",
    kind: "state",
    sourceName: "Goa Police",
    url: "https://citizen.goapolice.gov.in/",
  },
  {
    id: "gujarat",
    name: "Gujarat",
    kind: "state",
    sourceName: "Gujarat Police",
    url: "https://police.gujarat.gov.in/",
  },
  {
    id: "haryana",
    name: "Haryana",
    kind: "state",
    sourceName: "Haryana Police",
    url: "https://haryanapolice.gov.in/",
  },
  {
    id: "himachal-pradesh",
    name: "Himachal Pradesh",
    kind: "state",
    sourceName: "Himachal Pradesh Police",
    url: "https://hppolice.gov.in/",
  },
  {
    id: "jharkhand",
    name: "Jharkhand",
    kind: "state",
    sourceName: "Jharkhand Police",
    url: "https://jhpolice.gov.in/",
  },
  {
    id: "karnataka",
    name: "Karnataka",
    kind: "state",
    sourceName: "Karnataka State Police",
    url: "https://ksp.karnataka.gov.in/",
  },
  {
    id: "kerala",
    name: "Kerala",
    kind: "state",
    sourceName: "Kerala Police",
    url: "https://keralapolice.gov.in/",
  },
  {
    id: "madhya-pradesh",
    name: "Madhya Pradesh",
    kind: "state",
    sourceName: "Madhya Pradesh Police",
    url: "https://mppolice.gov.in/",
  },
  {
    id: "maharashtra",
    name: "Maharashtra",
    kind: "state",
    sourceName: "Maharashtra Police",
    url: "https://mahapolice.gov.in/",
  },
  {
    id: "manipur",
    name: "Manipur",
    kind: "state",
    sourceName: "Manipur Police",
    url: "https://manipurpolice.gov.in/",
  },
  {
    id: "meghalaya",
    name: "Meghalaya",
    kind: "state",
    sourceName: "Meghalaya Police",
    url: "https://megpolice.gov.in/",
  },
  {
    id: "mizoram",
    name: "Mizoram",
    kind: "state",
    sourceName: "Mizoram Police",
    url: "https://police.mizoram.gov.in/",
  },
  {
    id: "nagaland",
    name: "Nagaland",
    kind: "state",
    sourceName: "Nagaland Police",
    url: "https://police.nagaland.gov.in/",
  },
  {
    id: "odisha",
    name: "Odisha",
    kind: "state",
    sourceName: "Odisha Police",
    url: "https://police.odisha.gov.in/",
  },
  {
    id: "punjab",
    name: "Punjab",
    kind: "state",
    sourceName: "Punjab Police",
    url: "https://punjabpolice.gov.in/",
  },
  {
    id: "rajasthan",
    name: "Rajasthan",
    kind: "state",
    sourceName: "Rajasthan Police",
    url: "https://police.rajasthan.gov.in/",
  },
  {
    id: "sikkim",
    name: "Sikkim",
    kind: "state",
    sourceName: "Sikkim Police",
    url: "https://police.sikkim.gov.in/",
  },
  {
    id: "tamil-nadu",
    name: "Tamil Nadu",
    kind: "state",
    sourceName: "Tamil Nadu Police",
    url: "https://www.police.tn.gov.in/",
  },
  {
    id: "telangana",
    name: "Telangana",
    kind: "state",
    sourceName: "Telangana Police",
    url: "https://tspolice.gov.in/",
  },
  {
    id: "tripura",
    name: "Tripura",
    kind: "state",
    sourceName: "Tripura Police",
    url: "https://police.tripura.gov.in/",
  },
  {
    id: "uttar-pradesh",
    name: "Uttar Pradesh",
    kind: "state",
    sourceName: "Uttar Pradesh Police",
    url: "https://uppolice.gov.in/",
  },
  {
    id: "uttarakhand",
    name: "Uttarakhand",
    kind: "state",
    sourceName: "Uttarakhand Police",
    url: "https://uttarakhandpolice.uk.gov.in/",
  },
  {
    id: "west-bengal",
    name: "West Bengal",
    kind: "state",
    sourceName: "West Bengal Police",
    url: "https://wbpolice.gov.in/",
  },
  {
    id: "andaman-and-nicobar-islands",
    name: "Andaman and Nicobar Islands",
    kind: "union_territory",
    sourceName: "Andaman and Nicobar Islands Police",
    url: "https://police.andamannicobar.gov.in/",
  },
  {
    id: "chandigarh",
    name: "Chandigarh",
    kind: "union_territory",
    sourceName: "Chandigarh Police",
    url: "https://chandigarhpolice.gov.in/",
  },
  {
    id: "dadra-and-nagar-haveli-and-daman-and-diu",
    name: "Dadra and Nagar Haveli and Daman and Diu",
    kind: "union_territory",
    sourceName: "Dadra and Nagar Haveli and Daman and Diu Police",
    url: "https://police.ddd.gov.in/",
  },
  {
    id: DELHI_STATE_UT_ID,
    name: "Delhi",
    kind: "union_territory",
    sourceName: "Delhi Police",
    url: "https://delhipolice.gov.in/",
  },
  {
    id: "jammu-and-kashmir",
    name: "Jammu and Kashmir",
    kind: "union_territory",
    sourceName: "Jammu and Kashmir Police",
    url: "https://jkpolice.gov.in/",
  },
  {
    id: "ladakh",
    name: "Ladakh",
    kind: "union_territory",
    sourceName: "Ladakh Police",
    url: "https://police.ladakh.gov.in/",
  },
  {
    id: "lakshadweep",
    name: "Lakshadweep",
    kind: "union_territory",
    sourceName: "Lakshadweep Police",
    url: "https://lakshadweeppolice.gov.in/",
  },
  {
    id: "puducherry",
    name: "Puducherry",
    kind: "union_territory",
    sourceName: "Puducherry Police",
    url: "https://police.py.gov.in/",
  },
];

export const STATE_UT_OPTIONS: readonly StateUtOption[] = STATE_UT_DEFINITIONS.map(
  ({ id, name, kind }) => ({
    id,
    name,
    kind,
    sourceId: `state-${id}`,
  }),
);

export const OFFICIAL_SOURCES: readonly OfficialSource[] = [
  ...STATE_UT_DEFINITIONS.map((definition) => ({
    id: `state-${definition.id}`,
    stateUtId: definition.id,
    name: definition.sourceName,
    url: definition.url,
    checked: SOURCE_CHECKED_DATE,
    category: "state_portal" as const,
    coverageNote: STATE_PORTAL_COVERAGE,
  })),
  {
    id: NCRB_LOCATOR_ID,
    name: "NCRB Digital Police Citizen Services (Locate Nearest PS)",
    url: "https://digitalpolicecitizenservices.gov.in/centercitizen/login.htm",
    checked: SOURCE_CHECKED_DATE,
    category: "national_locator",
    coverageNote: {
      en: "Official NCRB citizen-services portal. It lists the 'Locate Nearest PS' service. No station list is bundled here, and this guide cannot confirm jurisdiction from it.",
      hi: "एनसीआरबी का आधिकारिक नागरिक सेवा पोर्टल। इसमें 'Locate Nearest PS' सेवा दी गई है। यहाँ थानों की कोई सूची अपने साथ नहीं रखी गई है, और यह गाइड इससे क्षेत्राधिकार की पुष्टि नहीं कर सकती।",
    },
  },
  {
    id: DELHI_KYPS_ID,
    stateUtId: DELHI_STATE_UT_ID,
    name: "Delhi Police – Know Your Police Station (KYPS)",
    url: "https://delhipolice.gov.in/kyps",
    checked: SOURCE_CHECKED_DATE,
    category: "dedicated_locator",
    coverageNote: {
      en: "Delhi Police's official Know Your Police Station page. Delhi only; no other State/UT is covered. No station list is bundled here, and this guide does not confirm jurisdiction.",
      hi: "दिल्ली पुलिस का आधिकारिक Know Your Police Station पेज। केवल दिल्ली के लिए; किसी अन्य राज्य/केंद्रशासित प्रदेश के लिए नहीं। यहाँ थानों की कोई सूची अपने साथ नहीं रखी गई है, और यह गाइड क्षेत्राधिकार की पुष्टि नहीं करती।",
    },
  },
];

const sourceById = new Map(OFFICIAL_SOURCES.map((source) => [source.id, source]));
const stateUtById = new Map(STATE_UT_OPTIONS.map((stateUt) => [stateUt.id, stateUt]));

export const NATIONAL_AND_DEDICATED_SOURCES: readonly OfficialSource[] =
  OFFICIAL_SOURCES.filter(
    (source) =>
      source.category === "national_locator" || source.category === "dedicated_locator",
  );

export function getStateUt(id: string): StateUtOption | undefined {
  return stateUtById.get(id);
}

export function getSourceById(id: string): OfficialSource | undefined {
  return sourceById.get(id);
}
