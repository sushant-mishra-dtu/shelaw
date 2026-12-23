export type Lang = "en" | "hi";

export interface LocalizedText {
  en: string;
  hi: string;
}

export interface Source {
  title: string;
  url: string | null;
  checked: string;
  note?: string;
}

export interface SourcedText {
  source: string;
  text: LocalizedText;
}

export interface IdentifiedSourcedText extends SourcedText {
  id: string;
}

export interface ZeroFirGuide {
  version: number;
  disclaimer: LocalizedText;
  sources: Record<string, Source>;
  feature: number;
  title: LocalizedText;
  summary: SourcedText;
  danger: SourcedText;
  steps: IdentifiedSourcedText[];
  rights: SourcedText[];
  if_refused: SourcedText[];
  bring: SourcedText[];
}

export interface ExplainerItem extends IdentifiedSourcedText {
  why: LocalizedText;
}

export interface ChecklistGroup {
  id: string;
  tags: string[];
  title: LocalizedText;
  items: ExplainerItem[];
}

export interface EvidenceChecklist {
  version: number;
  disclaimer: LocalizedText;
  sources: Record<string, Source>;
  feature: number;
  title: LocalizedText;
  note: SourcedText;
  groups: ChecklistGroup[];
  packaging: ExplainerItem[];
  safety: SourcedText[];
}

export type DirFieldType = "text" | "textarea" | "number" | "tel" | "checklist";

export interface DirChecklistOption {
  id: string;
  label: LocalizedText;
  source?: string;
}

export interface DirField {
  id: string;
  type: DirFieldType;
  label: LocalizedText;
  hint?: LocalizedText;
  personal?: boolean;
  options?: DirChecklistOption[];
}

export interface DirSection {
  id: string;
  number: number;
  title: LocalizedText;
  repeat?: boolean;
  fields: DirField[];
}

export interface DirFormContent {
  version: number;
  disclaimer: LocalizedText;
  sources: Record<string, Source>;
  feature: number;
  title: LocalizedText;
  intro: SourcedText;
  form: {
    source: string;
    sections: DirSection[];
  };
  signature: SourcedText;
  who_fills_it: SourcedText[];
  officer_must: SourcedText[];
}
