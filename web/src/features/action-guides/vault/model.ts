import type { Sealed } from "@/features/safety/crypto";

export type EvidenceKind = "photo" | "document" | "text" | "audio";

export interface VaultLimits {
  maxFileBytes: number;
  maxTextBytes: number;
  maxTitleChars: number;
  maxNoteChars: number;
  maxTotalBytes: number;
}

export const VAULT_LIMITS: VaultLimits = {
  maxFileBytes: 20 * 1024 * 1024,
  maxTextBytes: 100 * 1024,
  maxTitleChars: 120,
  maxNoteChars: 2000,
  maxTotalBytes: 100 * 1024 * 1024,
};

export const EVIDENCE_FORMAT_VERSION = 1 as const;
export const MAX_FILE_NAME_CHARS = 255;

export type VaultErrorCode =
  | "locked"
  | "corrupt"
  | "not_found"
  | "invalid_title"
  | "invalid_note"
  | "empty_text"
  | "text_too_large"
  | "empty_file"
  | "file_too_large"
  | "invalid_file_name"
  | "file_read_failed"
  | "unsupported_photo"
  | "unsupported_audio"
  | "unsupported_kind"
  | "invalid_input"
  | "total_limit"
  | "quota"
  | "storage_unavailable"
  | "storage_blocked"
  | "storage_changed"
  | "write_failed"
  | "unknown";

export class VaultError extends Error {
  readonly code: VaultErrorCode;

  constructor(code: VaultErrorCode, message = code) {
    super(message);
    this.name = "VaultError";
    this.code = code;
  }
}

export interface EvidenceSource {
  fileName: string;
  mime: string;
  bytes: number;
  lastModified?: number;
}

export interface EvidenceMetadata {
  schema: typeof EVIDENCE_FORMAT_VERSION;
  kind: EvidenceKind;
  title: string;
  note?: string;
  addedAt: number;
  contentBytes: number;
  source?: EvidenceSource;
}

export interface EvidenceSummary {
  id: string;
  /** Null when an existing stored record cannot be authenticated or validated. */
  metadata: EvidenceMetadata | null;
}

export interface EvidenceEntry {
  id: string;
  metadata: EvidenceMetadata;
  content: Uint8Array<ArrayBuffer>;
}

export interface StoredEvidence {
  id: string;
  format: typeof EVIDENCE_FORMAT_VERSION;
  metadata: Sealed;
  content: Sealed;
}

export type NewEvidenceInput =
  | { kind: "text"; title: string; note?: string; text: string }
  | { kind: "photo" | "audio" | "document"; title: string; note?: string; file: File };

export type PreviewMime =
  | "image/jpeg"
  | "image/png"
  | "image/gif"
  | "image/webp"
  | "audio/mpeg"
  | "audio/wav"
  | "audio/ogg"
  | "audio/flac"
  | "audio/mp4"
  | "audio/webm"
  | "audio/aac";

export const PHOTO_MIMES: readonly PreviewMime[] = [
  "image/jpeg",
  "image/png",
  "image/gif",
  "image/webp",
];

export const AUDIO_MIMES: readonly PreviewMime[] = [
  "audio/mpeg",
  "audio/wav",
  "audio/ogg",
  "audio/flac",
  "audio/mp4",
  "audio/webm",
  "audio/aac",
];

export const DOCUMENT_MIME = "application/octet-stream";

const ID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

export function isEvidenceId(value: unknown): value is string {
  return typeof value === "string" && ID_PATTERN.test(value);
}

export function charLength(value: string): number {
  let count = 0;
  for (const character of value) count += character.length > 0 ? 1 : 0;
  return count;
}

export function normalizeTitle(value: unknown, limits = VAULT_LIMITS): string {
  if (typeof value !== "string") throw new VaultError("invalid_title");
  const title = value.trim();
  const length = charLength(title);
  if (length < 1 || length > limits.maxTitleChars) throw new VaultError("invalid_title");
  return title;
}

export function normalizeNote(value: unknown, limits = VAULT_LIMITS): string | undefined {
  if (value === undefined) return undefined;
  if (typeof value !== "string") throw new VaultError("invalid_note");
  const note = value.trim();
  if (!note) return undefined;
  if (charLength(note) > limits.maxNoteChars) throw new VaultError("invalid_note");
  return note;
}

export function encodeTextNote(value: unknown, limits = VAULT_LIMITS): Uint8Array<ArrayBuffer> {
  if (typeof value !== "string") throw new VaultError("invalid_input");
  if (!value.trim()) throw new VaultError("empty_text");
  const bytes = new TextEncoder().encode(value);
  if (bytes.byteLength > limits.maxTextBytes) throw new VaultError("text_too_large");
  return bytes;
}

export function sanitizeFileName(name: unknown): string {
  if (typeof name !== "string") throw new VaultError("invalid_file_name");
  const base = name.split(/[\\/]/).pop() ?? "";
  const withoutControls = base.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  if (!withoutControls) throw new VaultError("invalid_file_name");
  return [...withoutControls].slice(0, MAX_FILE_NAME_CHARS).join("");
}

function ascii(bytes: Uint8Array, offset: number, text: string): boolean {
  if (bytes.byteLength < offset + text.length) return false;
  for (let index = 0; index < text.length; index += 1) {
    if (bytes[offset + index] !== text.charCodeAt(index)) return false;
  }
  return true;
}

export type MediaSniffResult =
  | { kind: "photo"; mime: PreviewMime }
  | { kind: "audio"; mime: PreviewMime };

/**
 * Identify the small previewable set from the bytes themselves.
 * Browser MIME declarations and file extensions are never trusted for previews.
 */
export function sniffMedia(bytes: Uint8Array): MediaSniffResult | null {
  if (bytes.byteLength >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff) {
    return { kind: "photo", mime: "image/jpeg" };
  }
  if (
    bytes.byteLength >= 8 &&
    bytes[0] === 0x89 &&
    bytes[1] === 0x50 &&
    bytes[2] === 0x4e &&
    bytes[3] === 0x47 &&
    bytes[4] === 0x0d &&
    bytes[5] === 0x0a &&
    bytes[6] === 0x1a &&
    bytes[7] === 0x0a
  ) {
    return { kind: "photo", mime: "image/png" };
  }
  if (ascii(bytes, 0, "GIF87a") || ascii(bytes, 0, "GIF89a")) {
    return { kind: "photo", mime: "image/gif" };
  }
  if (ascii(bytes, 0, "RIFF") && ascii(bytes, 8, "WEBP")) {
    return { kind: "photo", mime: "image/webp" };
  }
  if (ascii(bytes, 0, "RIFF") && ascii(bytes, 8, "WAVE")) {
    return { kind: "audio", mime: "audio/wav" };
  }
  if (ascii(bytes, 0, "OggS")) {
    return { kind: "audio", mime: "audio/ogg" };
  }
  if (ascii(bytes, 0, "fLaC")) {
    return { kind: "audio", mime: "audio/flac" };
  }
  if (bytes.byteLength >= 4 && bytes[0] === 0x1a && bytes[1] === 0x45 && bytes[2] === 0xdf && bytes[3] === 0xa3) {
    return { kind: "audio", mime: "audio/webm" };
  }
  if (ascii(bytes, 4, "ftyp")) {
    const brand = bytes.byteLength >= 12 ? String.fromCharCode(...bytes.slice(8, 12)) : "";
    if (["M4A ", "M4B ", "mp41", "mp42", "isom", "dash"].includes(brand)) {
      return { kind: "audio", mime: "audio/mp4" };
    }
  }
  if (ascii(bytes, 0, "ID3")) {
    return { kind: "audio", mime: "audio/mpeg" };
  }
  if (bytes.byteLength >= 2) {
    if (bytes[0] === 0xff && (bytes[1]! & 0xf6) === 0xf0) {
      return { kind: "audio", mime: "audio/aac" };
    }
    if (bytes[0] === 0xff && (bytes[1]! & 0xe0) === 0xe0 && (bytes[1]! & 0x06) !== 0) {
      return { kind: "audio", mime: "audio/mpeg" };
    }
  }
  return null;
}

function isMimeIn(mime: unknown, allowed: readonly string[]): mime is PreviewMime {
  return typeof mime === "string" && allowed.includes(mime);
}

function isSource(value: unknown, limits: VaultLimits): value is EvidenceSource {
  if (!isRecord(value)) return false;
  if (typeof value.fileName !== "string") return false;
  if (value.fileName.length < 1 || charLength(value.fileName) > MAX_FILE_NAME_CHARS) return false;
  if (value.fileName !== value.fileName.trim()) return false;
  if (typeof value.mime !== "string" || value.mime.length > 100) return false;
  if (typeof value.bytes !== "number" || !Number.isSafeInteger(value.bytes) || value.bytes < 1 || value.bytes > limits.maxFileBytes) {
    return false;
  }
  if (value.lastModified !== undefined && (typeof value.lastModified !== "number" || !Number.isFinite(value.lastModified))) {
    return false;
  }
  return true;
}

export function isEvidenceMetadata(value: unknown, limits = VAULT_LIMITS): value is EvidenceMetadata {
  if (!isRecord(value) || value.schema !== EVIDENCE_FORMAT_VERSION) return false;
  if (value.kind !== "photo" && value.kind !== "document" && value.kind !== "text" && value.kind !== "audio") return false;
  if (typeof value.title !== "string" || value.title !== value.title.trim()) return false;
  const titleLength = charLength(value.title);
  if (titleLength < 1 || titleLength > limits.maxTitleChars) return false;
  if (value.note !== undefined) {
    if (typeof value.note !== "string" || value.note !== value.note.trim() || !value.note) return false;
    if (charLength(value.note) > limits.maxNoteChars) return false;
  }
  if (typeof value.addedAt !== "number" || !Number.isFinite(value.addedAt) || value.addedAt <= 0) return false;
  if (
    typeof value.contentBytes !== "number" ||
    !Number.isSafeInteger(value.contentBytes) ||
    value.contentBytes < 1
  ) {
    return false;
  }

  if (value.kind === "text") {
    return value.source === undefined && value.contentBytes <= limits.maxTextBytes;
  }

  if (!isSource(value.source, limits)) return false;
  if (value.contentBytes !== value.source.bytes || value.contentBytes > limits.maxFileBytes) return false;
  if (value.kind === "photo") return isMimeIn(value.source.mime, PHOTO_MIMES);
  if (value.kind === "audio") return isMimeIn(value.source.mime, AUDIO_MIMES);
  return value.source.mime === DOCUMENT_MIME;
}

function isRealmUint8Array(value: unknown): value is Uint8Array {
  return (
    ArrayBuffer.isView(value) &&
    Object.prototype.toString.call(value) === "[object Uint8Array]"
  );
}

function isRealmArrayBuffer(value: unknown): value is ArrayBuffer {
  return Object.prototype.toString.call(value) === "[object ArrayBuffer]";
}

export function isSealedEnvelope(value: unknown): value is Sealed {
  if (!isRecord(value) || value.v !== 1) return false;
  if (!isRealmUint8Array(value.iv) || value.iv.byteLength !== 12) return false;
  return isRealmArrayBuffer(value.data) && value.data.byteLength > 0;
}

export function isStoredEvidence(value: unknown): value is StoredEvidence {
  if (!isRecord(value)) return false;
  if (!isEvidenceId(value.id) || value.format !== EVIDENCE_FORMAT_VERSION) return false;
  return isSealedEnvelope(value.metadata) && isSealedEnvelope(value.content);
}

export function sortSummaries(entries: EvidenceSummary[]): EvidenceSummary[] {
  return [...entries].sort((left, right) => {
    const leftTime = left.metadata?.addedAt ?? -1;
    const rightTime = right.metadata?.addedAt ?? -1;
    if (leftTime !== rightTime) return rightTime - leftTime;
    return left.id.localeCompare(right.id);
  });
}

export function totalContentBytes(entries: EvidenceSummary[]): number {
  return entries.reduce((total, entry) => total + (entry.metadata?.contentBytes ?? 0), 0);
}

export function formatBytes(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(bytes < 10 * 1024 ? 1 : 0)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export function safeDownloadName(name: string, fallback: string): string {
  const base = name.replace(/[\u0000-\u001f\u007f]/g, "").split(/[\\/]/).pop()?.trim() ?? "";
  const cleaned = [...base].slice(0, MAX_FILE_NAME_CHARS).join("");
  return cleaned || fallback;
}
