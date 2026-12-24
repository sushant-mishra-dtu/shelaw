import {
  LockedError,
  decryptBytes,
  decryptJson,
  encryptBytes,
  encryptJson,
  isUnlocked,
  type Sealed,
} from "@/features/safety/crypto";
import {
  DOCUMENT_MIME,
  EVIDENCE_FORMAT_VERSION,
  VAULT_LIMITS,
  VaultError,
  encodeTextNote,
  isEvidenceId,
  isEvidenceMetadata,
  isStoredEvidence,
  normalizeNote,
  normalizeTitle,
  sanitizeFileName,
  sniffMedia,
  sortSummaries,
  totalContentBytes,
  type EvidenceEntry,
  type EvidenceMetadata,
  type EvidenceSource,
  type EvidenceSummary,
  type NewEvidenceInput,
  type StoredEvidence,
  type VaultLimits,
} from "./model";
import { evidenceStorage, type EvidenceStorage } from "./storage";

export interface VaultCrypto {
  encryptBytes(bytes: BufferSource, context?: string): Promise<Sealed>;
  decryptBytes(sealed: Sealed, context?: string): Promise<Uint8Array<ArrayBuffer>>;
  encryptJson(value: unknown, context?: string): Promise<Sealed>;
  decryptJson<T>(sealed: Sealed, context?: string): Promise<T>;
  isUnlocked(): boolean;
}

export interface EvidenceVaultApi {
  add(input: NewEvidenceInput, signal?: AbortSignal): Promise<EvidenceSummary>;
  list(): Promise<EvidenceSummary[]>;
  read(id: string): Promise<EvidenceEntry>;
  remove(id: string): Promise<void>;
  close(): void;
}

export interface EvidenceVaultOptions {
  crypto?: VaultCrypto;
  storage?: EvidenceStorage;
  limits?: Partial<VaultLimits>;
  now?: () => number;
  newId?: () => string;
}

const productionCrypto: VaultCrypto = {
  encryptBytes,
  decryptBytes,
  encryptJson,
  decryptJson,
  isUnlocked,
};

const WRITE_LOCK_NAME = "shelaw-evidence-write";

function isLockedError(error: unknown): boolean {
  return error instanceof LockedError || (error instanceof Error && error.name === "LockedError");
}

function metadataContext(id: string): string {
  return `evidence:v${EVIDENCE_FORMAT_VERSION}:${id}:metadata`;
}

function contentContext(id: string): string {
  return `evidence:v${EVIDENCE_FORMAT_VERSION}:${id}:content`;
}

function isFileLike(value: unknown): value is File {
  if (typeof value !== "object" || value === null) return false;
  const file = value as Partial<File>;
  return (
    typeof file.name === "string" &&
    typeof file.size === "number" &&
    typeof file.lastModified === "number" &&
    typeof file.arrayBuffer === "function"
  );
}

function rawRecordId(value: unknown): string | null {
  if (typeof value !== "object" || value === null || !("id" in value)) return null;
  const id = (value as { id: unknown }).id;
  return isEvidenceId(id) ? id : null;
}

export function createEvidenceVault(options: EvidenceVaultOptions = {}): EvidenceVaultApi {
  const crypto = options.crypto ?? productionCrypto;
  const storage = options.storage ?? evidenceStorage;
  const limits: VaultLimits = { ...VAULT_LIMITS, ...options.limits };
  const now = options.now ?? Date.now;
  const newId = options.newId ?? (() => globalThis.crypto.randomUUID());

  let localWriteQueue: Promise<void> = Promise.resolve();

  function withLocalWriteLock<T>(task: () => Promise<T>): Promise<T> {
    const run = localWriteQueue.then(
      () => task(),
      () => task(),
    );
    localWriteQueue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  function withWriteLock<T>(task: () => Promise<T>): Promise<T> {
    const lockManager = typeof navigator === "undefined" ? undefined : navigator.locks;
    if (lockManager && typeof lockManager.request === "function") {
      return lockManager.request(WRITE_LOCK_NAME, { mode: "exclusive" }, () => withLocalWriteLock(task));
    }
    return withLocalWriteLock(task);
  }

  function assertReady(signal?: AbortSignal) {
    if (signal?.aborted || !crypto.isUnlocked()) throw new VaultError("locked");
  }

  function readError(error: unknown): VaultError {
    if (error instanceof VaultError) return error;
    if (isLockedError(error)) return new VaultError("locked");
    return new VaultError("corrupt");
  }

  function writeError(error: unknown): VaultError {
    if (error instanceof VaultError) return error;
    if (isLockedError(error)) return new VaultError("locked");
    return new VaultError("write_failed");
  }

  async function decryptMetadata(id: string, sealed: Sealed): Promise<EvidenceMetadata> {
    let value: unknown;
    try {
      value = await crypto.decryptJson<unknown>(sealed, metadataContext(id));
    } catch (error) {
      throw readError(error);
    }
    if (!isEvidenceMetadata(value, limits)) throw new VaultError("corrupt");
    return value;
  }

  async function readSummaries(): Promise<EvidenceSummary[]> {
    assertReady();
    const rawEntries = await storage.listRaw();
    assertReady();
    const entries: EvidenceSummary[] = [];

    for (const raw of rawEntries) {
      const id = rawRecordId(raw);
      if (!id) continue;
      if (!isStoredEvidence(raw)) {
        entries.push({ id, metadata: null });
        continue;
      }
      try {
        const metadata = await decryptMetadata(id, raw.metadata);
        entries.push({ id, metadata });
      } catch (error) {
        if (error instanceof VaultError && error.code === "locked") throw error;
        entries.push({ id, metadata: null });
      }
    }

    assertReady();
    return sortSummaries(entries);
  }

  function makeMetadata(
    kind: EvidenceMetadata["kind"],
    title: string,
    note: string | undefined,
    contentBytes: number,
    source: EvidenceSource | undefined,
  ): EvidenceMetadata {
    const addedAt = now();
    if (!Number.isFinite(addedAt) || addedAt <= 0) throw new VaultError("write_failed");
    const metadata: EvidenceMetadata = {
      schema: EVIDENCE_FORMAT_VERSION,
      kind,
      title,
      addedAt,
      contentBytes,
    };
    if (note !== undefined) metadata.note = note;
    if (source !== undefined) metadata.source = source;
    return metadata;
  }

  async function persist(
    metadata: EvidenceMetadata,
    content: Uint8Array<ArrayBuffer>,
    signal?: AbortSignal,
  ): Promise<EvidenceSummary> {
    const id = newId();
    if (!isEvidenceId(id)) throw new VaultError("write_failed");

    let sealedMetadata: Sealed;
    let sealedContent: Sealed;
    try {
      assertReady(signal);
      sealedMetadata = await crypto.encryptJson(metadata, metadataContext(id));
      assertReady(signal);
      sealedContent = await crypto.encryptBytes(content, contentContext(id));
      assertReady(signal);
    } catch (error) {
      throw writeError(error);
    }

    const record: StoredEvidence = {
      id,
      format: EVIDENCE_FORMAT_VERSION,
      metadata: sealedMetadata,
      content: sealedContent,
    };
    await storage.putRaw(record);
    return { id, metadata };
  }

  return {
    add(input, signal) {
      return withWriteLock(async () => {
        assertReady(signal);
        const kind = input?.kind;
        if (kind !== "text" && kind !== "photo" && kind !== "document" && kind !== "audio") {
          throw new VaultError("unsupported_kind");
        }
        const title = normalizeTitle(input.title, limits);
        const note = normalizeNote(input.note, limits);

        let content: Uint8Array<ArrayBuffer> | null = null;
        try {
          if (kind === "text") {
            content = encodeTextNote(input.text, limits);
            const existing = await readSummaries();
            assertReady(signal);
            if (totalContentBytes(existing) + content.byteLength > limits.maxTotalBytes) {
              throw new VaultError("total_limit");
            }
            const metadata = makeMetadata(kind, title, note, content.byteLength, undefined);
            return await persist(metadata, content, signal);
          }

          if (!isFileLike(input.file)) throw new VaultError("invalid_input");
          const file = input.file;
          if (!Number.isFinite(file.size) || file.size < 1) throw new VaultError("empty_file");
          if (file.size > limits.maxFileBytes) throw new VaultError("file_too_large");

          const existing = await readSummaries();
          assertReady(signal);
          if (totalContentBytes(existing) + file.size > limits.maxTotalBytes) {
            throw new VaultError("total_limit");
          }

          let buffer: ArrayBuffer;
          try {
            buffer = await file.arrayBuffer();
          } catch {
            throw new VaultError("file_read_failed");
          }
          assertReady(signal);
          content = new Uint8Array(buffer);
          if (content.byteLength < 1) throw new VaultError("empty_file");
          if (content.byteLength > limits.maxFileBytes) throw new VaultError("file_too_large");

          if (totalContentBytes(existing) + content.byteLength > limits.maxTotalBytes) {
            throw new VaultError("total_limit");
          }

          const fileName = sanitizeFileName(file.name);
          let mime: string;
          if (kind === "photo") {
            const sniffed = sniffMedia(content);
            if (!sniffed || sniffed.kind !== "photo") throw new VaultError("unsupported_photo");
            mime = sniffed.mime;
          } else if (kind === "audio") {
            const sniffed = sniffMedia(content);
            if (!sniffed || sniffed.kind !== "audio") throw new VaultError("unsupported_audio");
            mime = sniffed.mime;
          } else {
            mime = DOCUMENT_MIME;
          }

          const source: EvidenceSource = {
            fileName,
            mime,
            bytes: content.byteLength,
          };
          if (Number.isFinite(file.lastModified) && file.lastModified >= 0) {
            source.lastModified = file.lastModified;
          }

          const metadata = makeMetadata(kind, title, note, content.byteLength, source);
          return await persist(metadata, content, signal);
        } finally {
          content?.fill(0);
        }
      });
    },

    list() {
      return readSummaries();
    },

    async read(id) {
      assertReady();
      if (!isEvidenceId(id)) throw new VaultError("not_found");
      const raw = await storage.getRaw(id);
      assertReady();
      if (raw === undefined) throw new VaultError("not_found");
      if (!isStoredEvidence(raw) || raw.id !== id) throw new VaultError("corrupt");

      const metadata = await decryptMetadata(id, raw.metadata);
      assertReady();
      if (raw.content.v !== 1) throw new VaultError("corrupt");

      let content: Uint8Array<ArrayBuffer>;
      try {
        content = await crypto.decryptBytes(raw.content, contentContext(id));
      } catch (error) {
        throw readError(error);
      }

      try {
        assertReady();
        if (content.byteLength !== metadata.contentBytes) throw new VaultError("corrupt");
        if (content.byteLength < 1 || content.byteLength > limits.maxFileBytes) {
          throw new VaultError("corrupt");
        }
        if (metadata.kind === "photo" || metadata.kind === "audio") {
          const sniffed = sniffMedia(content);
          if (
            !sniffed ||
            sniffed.kind !== metadata.kind ||
            sniffed.mime !== metadata.source?.mime
          ) {
            throw new VaultError("corrupt");
          }
        } else if (metadata.kind === "text") {
          if (content.byteLength > limits.maxTextBytes) throw new VaultError("corrupt");
          try {
            new TextDecoder("utf-8", { fatal: true }).decode(content);
          } catch {
            throw new VaultError("corrupt");
          }
        }
      } catch (error) {
        content.fill(0);
        throw readError(error);
      }

      return { id, metadata, content };
    },

    remove(id) {
      return withWriteLock(async () => {
        assertReady();
        if (!isEvidenceId(id)) throw new VaultError("not_found");
        await storage.deleteRaw(id);
      });
    },

    close() {
      storage.close();
    },
  };
}

export const evidenceVault = createEvidenceVault();
