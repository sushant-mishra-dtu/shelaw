import type {
  DirField,
  DirFormContent,
  Lang,
  LocalizedText,
  Source,
} from "../content/types";
import type { DirDraftDocument } from "../dir/model";
import type { EvidenceSummary } from "../vault/model";

/**
 * Technical output guardrails. None of these are legal requirements of Form I
 * or of any other document.
 */
export const DOSSIER_LIMITS = {
  maxPages: 60,
  maxPhotos: 20,
  photoMaxEdge: 1600,
  maxPdfBytes: 32 * 1024 * 1024,
  pageWidthPt: 595.28,
  pageHeightPt: 841.89,
  renderScale: 2,
  jpegQuality: 0.86,
} as const;

export const DOSSIER_PAGE_WIDTH_PX = Math.round(
  DOSSIER_LIMITS.pageWidthPt * DOSSIER_LIMITS.renderScale,
);
export const DOSSIER_PAGE_HEIGHT_PX = Math.round(
  DOSSIER_LIMITS.pageHeightPt * DOSSIER_LIMITS.renderScale,
);

export type DossierErrorCode =
  | "cancelled"
  | "locked"
  | "corrupt"
  | "not_found"
  | "storage_changed"
  | "storage_unavailable"
  | "evidence_missing"
  | "evidence_corrupt"
  | "evidence_unreadable"
  | "font_unavailable"
  | "unsupported_browser"
  | "too_many_photos"
  | "photo_too_large"
  | "photo_decode_failed"
  | "too_many_pages"
  | "pdf_too_large"
  | "generation_failed"
  | "unknown";

export class DossierError extends Error {
  readonly code: DossierErrorCode;
  readonly evidenceId?: string;

  constructor(code: DossierErrorCode, evidenceId?: string, message = code) {
    super(message);
    this.name = "DossierError";
    this.code = code;
    if (evidenceId !== undefined) this.evidenceId = evidenceId;
  }
}

export interface DossierDirChoice {
  /** Stable, non-sensitive in-memory identifier. Never placed in a URL. */
  key: string;
  sectionId: string;
  sectionNumber: number;
  sectionTitle: LocalizedText;
  rowId?: string;
  rowNumber?: number;
  field: DirField;
  value: string | string[];
  sectionSource: string;
  optionSources: string[];
}

export interface DossierSourceEntry {
  key: string;
  source: Source;
}

export function dirChoiceKey(
  sectionId: string,
  fieldId: string,
  rowId?: string,
): string {
  return JSON.stringify([sectionId, rowId ?? null, fieldId]);
}

function selectedOptionIds(field: DirField, value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const selected = new Set(
    value.filter((item): item is string => typeof item === "string"),
  );
  return (field.options ?? [])
    .filter((option) => selected.has(option.id))
    .map((option) => option.id);
}

function nonBlankValue(
  field: DirField,
  value: unknown,
): string | string[] | null {
  if (field.type === "checklist") {
    const ids = selectedOptionIds(field, value);
    return ids.length > 0 ? ids : null;
  }
  if (typeof value !== "string" || value.trim() === "") return null;
  return value;
}

/**
 * Turns validated saved-draft answers into selectable, non-blank choices in
 * canonical section and field order. Blank answers never become choices.
 */
export function buildDirChoices(
  content: DirFormContent,
  draft: DirDraftDocument,
): DossierDirChoice[] {
  const choices: DossierDirChoice[] = [];

  function addChoices(
    sectionId: string,
    sectionNumber: number,
    sectionTitle: LocalizedText,
    fields: readonly DirField[],
    values: Record<string, unknown>,
    rowId?: string,
    rowNumber?: number,
  ) {
    for (const field of fields) {
      const value = nonBlankValue(field, values[field.id]);
      if (value === null) continue;
      const optionSources =
        field.type === "checklist"
          ? (field.options ?? [])
              .filter(
                (option) =>
                  Array.isArray(value) && value.includes(option.id) && option.source,
              )
              .map((option) => option.source as string)
          : [];
      choices.push({
        key: dirChoiceKey(sectionId, field.id, rowId),
        sectionId,
        sectionNumber,
        sectionTitle,
        ...(rowId !== undefined ? { rowId } : {}),
        ...(rowNumber !== undefined ? { rowNumber } : {}),
        field,
        value,
        sectionSource: content.form.source,
        optionSources: [...new Set(optionSources)],
      });
    }
  }

  for (const section of content.form.sections) {
    const answer = draft.sections[section.id];
    if (!answer) continue;

    if (section.repeat) {
      if (answer.kind !== "repeat") continue;
      answer.rows.forEach((row, index) => {
        addChoices(
          section.id,
          section.number,
          section.title,
          section.fields,
          row.values,
          row.id,
          index + 1,
        );
      });
    } else if (answer.kind === "single") {
      addChoices(
        section.id,
        section.number,
        section.title,
        section.fields,
        answer.values,
      );
    }
  }

  return choices;
}

export function dirChoiceTexts(
  choice: DossierDirChoice,
  lang: Lang,
): { label: string; values: string[] } {
  if (choice.field.type === "checklist") {
    const selected = Array.isArray(choice.value) ? choice.value : [];
    const values = (choice.field.options ?? [])
      .filter((option) => selected.includes(option.id))
      .map((option) => option.label[lang]);
    return { label: choice.field.label[lang], values };
  }
  return {
    label: choice.field.label[lang],
    values: [typeof choice.value === "string" ? choice.value : ""],
  };
}

export function selectedDirChoices(
  choices: readonly DossierDirChoice[],
  selectedKeys: ReadonlySet<string>,
): DossierDirChoice[] {
  return choices.filter((choice) => selectedKeys.has(choice.key));
}

export function selectedEvidence(
  summaries: readonly EvidenceSummary[],
  selectedIds: ReadonlySet<string>,
): EvidenceSummary[] {
  return summaries.filter((summary) => selectedIds.has(summary.id));
}

export function collectDossierSources(
  content: DirFormContent,
  includedDirChoices: readonly DossierDirChoice[],
): DossierSourceEntry[] {
  const keys = new Set<string>();
  for (const choice of includedDirChoices) {
    keys.add(choice.sectionSource);
    for (const sourceKey of choice.optionSources) keys.add(sourceKey);
  }
  return [...keys]
    .filter((key) => Object.prototype.hasOwnProperty.call(content.sources, key))
    .map((key) => ({ key, source: content.sources[key] as Source }));
}

export function countSelectedPhotos(evidence: readonly EvidenceSummary[]): number {
  return evidence.filter((item) => item.metadata?.kind === "photo").length;
}

export function evidenceDetailsOnly(evidence: EvidenceSummary): boolean {
  return (
    evidence.metadata?.kind === "document" ||
    evidence.metadata?.kind === "audio"
  );
}

export function dossierFileName(now: number): string {
  const date = new Date(now);
  if (!Number.isFinite(date.getTime())) return "shelaw-preparation-dossier.pdf";
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `shelaw-preparation-dossier-${year}-${month}-${day}.pdf`;
}

export function formatDossierDate(value: number, lang: Lang): string {
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  try {
    return new Intl.DateTimeFormat(lang === "hi" ? "hi-IN" : "en-IN", {
      day: "numeric",
      month: "long",
      year: "numeric",
    }).format(date);
  } catch {
    try {
      return date.toISOString().slice(0, 10);
    } catch {
      return "";
    }
  }
}
