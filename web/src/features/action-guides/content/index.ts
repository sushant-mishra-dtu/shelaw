import dirFormRaw from "./generated/dir_form.json";
import checklistRaw from "./generated/evidence_checklist.json";
import zeroFirRaw from "./generated/zero_fir_guide.json";
import type {
  DirFieldType,
  DirFormContent,
  EvidenceChecklist,
  ZeroFirGuide,
} from "./types";

export const zeroFirGuide: ZeroFirGuide = zeroFirRaw satisfies ZeroFirGuide;
export const evidenceChecklist: EvidenceChecklist = checklistRaw satisfies EvidenceChecklist;
export const dirForm: DirFormContent = {
  ...dirFormRaw,
  form: {
    ...dirFormRaw.form,
    sections: dirFormRaw.form.sections.map((section) => ({
      ...section,
      fields: section.fields.map((field) => ({
        ...field,
        type: field.type as DirFieldType,
      })),
    })),
  },
};

export type {
  ChecklistGroup,
  DirChecklistOption,
  DirField,
  DirFieldType,
  DirFormContent,
  DirSection,
  EvidenceChecklist,
  ExplainerItem,
  IdentifiedSourcedText,
  Lang,
  LocalizedText,
  Source,
  SourcedText,
  ZeroFirGuide,
} from "./types";
