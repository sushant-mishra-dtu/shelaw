import type { Sealed } from "@/features/safety/crypto";
import type { DirField, DirFormContent, DirSection } from "../content/types";

export const DIR_RECORD_ID = "current" as const;
export const DIR_FORMAT_VERSION = 1 as const;
export const DIR_SCHEMA_VERSION = 1 as const;
export const DIR_DRAFT_CONTEXT = "dir:draft:v1:current";

export interface DirLimits {
  /** Technical input guardrail, not a legal requirement of Form I. */
  maxFieldChars: number;
  /** Technical row guardrail per repeatable part, not a legal limit. */
  maxRepeatRows: number;
  /** Technical size guardrail for the serialized draft, not a legal limit. */
  maxDraftBytes: number;
  maxStepIdChars: number;
}

export const DIR_LIMITS: DirLimits = {
  maxFieldChars: 20_000,
  maxRepeatRows: 25,
  maxDraftBytes: 2 * 1024 * 1024,
  maxStepIdChars: 200,
};

export type DirErrorCode =
  | "locked"
  | "corrupt"
  | "incompatible"
  | "invalid_draft"
  | "too_long"
  | "too_many_rows"
  | "draft_too_large"
  | "quota"
  | "storage_unavailable"
  | "storage_blocked"
  | "storage_changed"
  | "write_failed"
  | "unknown";

export class DirError extends Error {
  readonly code: DirErrorCode;

  constructor(code: DirErrorCode, message = code) {
    super(message);
    this.name = "DirError";
    this.code = code;
  }
}

export type DirFieldValue = string | string[];
export type DirFieldValues = Record<string, DirFieldValue>;

export interface DirRepeatRow {
  id: string;
  values: DirFieldValues;
}

export type DirSectionAnswers =
  | { kind: "single"; values: DirFieldValues }
  | { kind: "repeat"; rows: DirRepeatRow[] };

export interface DirDraftContent {
  schema: typeof DIR_SCHEMA_VERSION;
  contentVersion: number;
  lastStepId?: string;
  sections: Record<string, DirSectionAnswers>;
}

export interface DirDraftDocument extends DirDraftContent {
  updatedAt: number;
}

export interface StoredDirDraft {
  id: typeof DIR_RECORD_ID;
  format: typeof DIR_FORMAT_VERSION;
  sealed: Sealed;
}

const ROW_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isRealmUint8Array(value: unknown): value is Uint8Array {
  return ArrayBuffer.isView(value) && Object.prototype.toString.call(value) === "[object Uint8Array]";
}

function isRealmArrayBuffer(value: unknown): value is ArrayBuffer {
  return Object.prototype.toString.call(value) === "[object ArrayBuffer]";
}

export function isSealedEnvelope(value: unknown): value is Sealed {
  if (!isRecord(value) || value.v !== 1) return false;
  if (!isRealmUint8Array(value.iv) || value.iv.byteLength !== 12) return false;
  return isRealmArrayBuffer(value.data) && value.data.byteLength > 0;
}

export function isStoredDirDraft(value: unknown): value is StoredDirDraft {
  if (!isRecord(value)) return false;
  return (
    value.id === DIR_RECORD_ID &&
    value.format === DIR_FORMAT_VERSION &&
    isSealedEnvelope(value.sealed)
  );
}

export function isRowId(value: unknown): value is string {
  return typeof value === "string" && ROW_ID_PATTERN.test(value);
}

export function newRowId(): string {
  return globalThis.crypto.randomUUID();
}

export function charLength(value: string): number {
  let count = 0;
  for (const character of value) count += character.length > 0 ? 1 : 0;
  return count;
}

export function sectionById(content: DirFormContent, sectionId: string): DirSection | null {
  return content.form.sections.find((section) => section.id === sectionId) ?? null;
}

export function usedDirSources(content: DirFormContent): string[] {
  const keys = new Set<string>([content.intro.source, content.form.source, content.signature.source]);
  for (const item of content.who_fills_it) keys.add(item.source);
  for (const item of content.officer_must) keys.add(item.source);
  for (const section of content.form.sections) {
    for (const field of section.fields) {
      for (const option of field.options ?? []) {
        if (option.source) keys.add(option.source);
      }
    }
  }
  return [...keys];
}

export function sectionSourceKeys(content: DirFormContent, section: DirSection): string[] {
  const keys = [content.form.source];
  for (const field of section.fields) {
    for (const option of field.options ?? []) {
      if (option.source) keys.push(option.source);
    }
  }
  return [...new Set(keys)];
}

function blankRow(makeId: () => string): DirRepeatRow {
  return { id: makeId(), values: {} };
}

export function createBlankDraft(
  content: DirFormContent,
  makeId: () => string = newRowId,
): DirDraftContent {
  const sections: Record<string, DirSectionAnswers> = {};
  for (const section of content.form.sections) {
    sections[section.id] = section.repeat
      ? { kind: "repeat", rows: [blankRow(makeId)] }
      : { kind: "single", values: {} };
  }
  return {
    schema: DIR_SCHEMA_VERSION,
    contentVersion: content.version,
    sections,
  };
}

/** Keeps one visible blank row for each repeatable part while it is being edited. */
export function ensureWorkingRows(
  draft: DirDraftContent,
  content: DirFormContent,
  makeId: () => string = newRowId,
): DirDraftContent {
  let changed = false;
  const sections: Record<string, DirSectionAnswers> = { ...draft.sections };
  for (const section of content.form.sections) {
    if (!section.repeat) continue;
    const answer = sections[section.id];
    if (answer?.kind === "repeat" && answer.rows.length === 0) {
      sections[section.id] = { kind: "repeat", rows: [blankRow(makeId)] };
      changed = true;
    }
  }
  return changed ? { ...draft, sections } : draft;
}

function normalizeFieldValues(
  section: DirSection,
  raw: unknown,
  limits: DirLimits,
): DirFieldValues {
  if (!isRecord(raw)) throw new DirError("invalid_draft");
  const fields = new Map<string, DirField>(section.fields.map((field) => [field.id, field]));
  const values: DirFieldValues = {};

  for (const [fieldId, rawValue] of Object.entries(raw)) {
    const field = fields.get(fieldId);
    if (!field) throw new DirError("invalid_draft");

    if (field.type === "checklist") {
      if (!Array.isArray(rawValue) || !rawValue.every((item) => typeof item === "string")) {
        throw new DirError("invalid_draft");
      }
      const options = field.options ?? [];
      const optionIds = new Set(options.map((option) => option.id));
      const selected = new Set<string>();
      for (const item of rawValue) {
        if (!optionIds.has(item)) throw new DirError("invalid_draft");
        selected.add(item);
      }
      const ordered = options.filter((option) => selected.has(option.id)).map((option) => option.id);
      if (ordered.length > 0) values[fieldId] = ordered;
      continue;
    }

    if (typeof rawValue !== "string") throw new DirError("invalid_draft");
    if (rawValue.trim() === "") continue;
    if (charLength(rawValue) > limits.maxFieldChars) throw new DirError("too_long");
    values[fieldId] = rawValue;
  }

  return values;
}

/**
 * Validates a working draft against the canonical form and returns the clean
 * shape that is safe to encrypt. Blank fields, blank repeat rows and checklist
 * entries with no selected options are omitted.
 */
export function sanitizeDirDraft(
  value: unknown,
  content: DirFormContent,
  limits: DirLimits = DIR_LIMITS,
): DirDraftContent {
  if (!isRecord(value) || value.schema !== DIR_SCHEMA_VERSION) {
    throw new DirError("invalid_draft");
  }
  if (value.contentVersion !== content.version) {
    throw new DirError("incompatible");
  }
  if (!isRecord(value.sections)) throw new DirError("invalid_draft");

  const knownSections = new Set(content.form.sections.map((section) => section.id));
  for (const key of Object.keys(value.sections)) {
    if (!knownSections.has(key)) throw new DirError("invalid_draft");
  }

  const sections: Record<string, DirSectionAnswers> = {};
  for (const section of content.form.sections) {
    const rawAnswer = value.sections[section.id];
    if (!isRecord(rawAnswer)) throw new DirError("invalid_draft");

    if (section.repeat) {
      if (rawAnswer.kind !== "repeat" || !Array.isArray(rawAnswer.rows)) {
        throw new DirError("invalid_draft");
      }
      if (rawAnswer.rows.length > limits.maxRepeatRows) {
        throw new DirError("too_many_rows");
      }
      const seen = new Set<string>();
      const rows: DirRepeatRow[] = [];
      for (const rawRow of rawAnswer.rows) {
        if (!isRecord(rawRow) || !isRowId(rawRow.id) || seen.has(rawRow.id)) {
          throw new DirError("invalid_draft");
        }
        seen.add(rawRow.id);
        const values = normalizeFieldValues(section, rawRow.values, limits);
        if (Object.keys(values).length > 0) rows.push({ id: rawRow.id, values });
      }
      sections[section.id] = { kind: "repeat", rows };
    } else {
      if (rawAnswer.kind !== "single") throw new DirError("invalid_draft");
      sections[section.id] = {
        kind: "single",
        values: normalizeFieldValues(section, rawAnswer.values, limits),
      };
    }
  }

  const clean: DirDraftContent = {
    schema: DIR_SCHEMA_VERSION,
    contentVersion: content.version,
    sections,
  };
  if (value.lastStepId !== undefined) {
    if (
      typeof value.lastStepId !== "string" ||
      value.lastStepId.length === 0 ||
      value.lastStepId.length > limits.maxStepIdChars
    ) {
      throw new DirError("invalid_draft");
    }
    clean.lastStepId = value.lastStepId;
  }
  return clean;
}

function serializedByteLength(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).byteLength;
}

export function buildDirDraftDocument(
  value: unknown,
  content: DirFormContent,
  limits: DirLimits,
  updatedAt: number,
): DirDraftDocument {
  if (!Number.isFinite(updatedAt) || updatedAt <= 0) {
    throw new DirError("write_failed");
  }
  const clean = sanitizeDirDraft(value, content, limits);
  const document: DirDraftDocument = { ...clean, updatedAt };
  if (serializedByteLength(document) > limits.maxDraftBytes) {
    throw new DirError("draft_too_large");
  }
  return document;
}

export function parseDirDraftDocument(
  value: unknown,
  content: DirFormContent,
  limits: DirLimits = DIR_LIMITS,
): DirDraftDocument {
  if (!isRecord(value)) throw new DirError("corrupt");
  if (value.schema !== DIR_SCHEMA_VERSION || value.contentVersion !== content.version) {
    throw new DirError("incompatible");
  }
  if (
    typeof value.updatedAt !== "number" ||
    !Number.isFinite(value.updatedAt) ||
    value.updatedAt <= 0
  ) {
    throw new DirError("corrupt");
  }

  let clean: DirDraftContent;
  try {
    clean = sanitizeDirDraft(value, content, limits);
  } catch (error) {
    if (error instanceof DirError && error.code === "incompatible") throw error;
    throw new DirError("corrupt");
  }
  const document: DirDraftDocument = { ...clean, updatedAt: value.updatedAt };
  if (serializedByteLength(document) > limits.maxDraftBytes) {
    throw new DirError("corrupt");
  }
  return document;
}

export function getFieldValue(
  values: DirFieldValues,
  field: DirField,
): string | string[] {
  const value = values[field.id];
  if (field.type === "checklist") {
    return Array.isArray(value) ? [...value] : [];
  }
  return typeof value === "string" ? value : "";
}

export function setDraftFieldValue(
  draft: DirDraftContent,
  sectionId: string,
  fieldId: string,
  value: DirFieldValue,
  rowId?: string,
): DirDraftContent {
  const answer = draft.sections[sectionId];
  if (!answer) return draft;

  if (answer.kind === "single") {
    if (rowId !== undefined) return draft;
    return {
      ...draft,
      sections: {
        ...draft.sections,
        [sectionId]: {
          kind: "single",
          values: { ...answer.values, [fieldId]: value },
        },
      },
    };
  }

  if (rowId === undefined) return draft;
  let found = false;
  const rows = answer.rows.map((row) => {
    if (row.id !== rowId) return row;
    found = true;
    return { ...row, values: { ...row.values, [fieldId]: value } };
  });
  if (!found) return draft;
  return {
    ...draft,
    sections: { ...draft.sections, [sectionId]: { kind: "repeat", rows } },
  };
}

export function appendRepeatRow(
  draft: DirDraftContent,
  sectionId: string,
  rowId: string,
): DirDraftContent {
  const answer = draft.sections[sectionId];
  if (answer?.kind !== "repeat" || !isRowId(rowId)) return draft;
  if (answer.rows.some((row) => row.id === rowId)) return draft;
  return {
    ...draft,
    sections: {
      ...draft.sections,
      [sectionId]: {
        kind: "repeat",
        rows: [...answer.rows, { id: rowId, values: {} }],
      },
    },
  };
}

export function removeRepeatRow(
  draft: DirDraftContent,
  sectionId: string,
  rowId: string,
): DirDraftContent {
  const answer = draft.sections[sectionId];
  if (answer?.kind !== "repeat" || answer.rows.length <= 1) return draft;
  if (!answer.rows.some((row) => row.id === rowId)) return draft;
  return {
    ...draft,
    sections: {
      ...draft.sections,
      [sectionId]: {
        kind: "repeat",
        rows: answer.rows.filter((row) => row.id !== rowId),
      },
    },
  };
}

export function isRepeatRowBlank(row: DirRepeatRow, section: DirSection): boolean {
  for (const field of section.fields) {
    const value = row.values[field.id];
    if (field.type === "checklist") {
      if (Array.isArray(value) && value.length > 0) return false;
    } else if (typeof value === "string" && value.trim() !== "") {
      return false;
    }
  }
  return true;
}
