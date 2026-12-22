export type Tag =
  | "domestic_violence"
  | "POSH"
  | "cyberstalking"
  | "dowry"
  | "sexual_harassment"
  | "stalking"
  | "voyeurism"
  | "image_abuse";
export type Urgency = "none" | "elevated" | "emergency";
export type Scenario = "dv_hindi" | "posh_marathi" | "emergency";

export interface PlanItem {
  text: string;
  citation_ids: string[];
}
export interface Plan {
  summary: string;
  rights: PlanItem[];
  options: PlanItem[];
  next_steps: PlanItem[];
}
export interface Citation {
  id: string;
  act: string;
  section: string;
  heading: string;
  quote: string;
  more_quotes?: string[];
  source_url: string;
  note?: string | null;
}
export interface LocalizedPlan {
  message: string;
  disclaimer: string;
  plan: Plan;
}
export interface RagResponse {
  status: "answered" | "no_verified_information";
  message: string;
  plan?: Plan | null;
  citations: Citation[];
  tags: Tag[];
  urgency: Urgency;
  disclaimer: string;
  source: "live" | "retrieval_only" | "cached";
  localized?: Record<string, LocalizedPlan> | null;
}
export interface RagQuery {
  query_en: string;
  incident_types?: string[];
  demo_scenario?: Scenario;
}

export const NO_INFO = "I don't have verified information";
export const DISCLAIMER = "This is legal information, not legal advice.";
