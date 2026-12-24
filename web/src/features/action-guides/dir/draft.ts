import {
  LockedError,
  decryptJson,
  encryptJson,
  isUnlocked,
  type Sealed,
} from "@/features/safety/crypto";
import { dirForm } from "../content";
import type { DirFormContent } from "../content/types";
import {
  DIR_DRAFT_CONTEXT,
  DIR_FORMAT_VERSION,
  DIR_LIMITS,
  DIR_RECORD_ID,
  DirError,
  buildDirDraftDocument,
  isStoredDirDraft,
  parseDirDraftDocument,
  type DirDraftContent,
  type DirDraftDocument,
  type DirLimits,
  type StoredDirDraft,
} from "./model";
import {
  dirStorage,
  mapDirStorageError,
  type DirStorage,
} from "./storage";

export interface DirDraftCrypto {
  encryptJson(value: unknown, context?: string): Promise<Sealed>;
  decryptJson<T>(sealed: Sealed, context?: string): Promise<T>;
  isUnlocked(): boolean;
}

export interface DirDraftApi {
  load(signal?: AbortSignal): Promise<DirDraftDocument | null>;
  save(draft: DirDraftContent, signal?: AbortSignal): Promise<DirDraftDocument>;
  clear(signal?: AbortSignal): Promise<void>;
  close(): void;
}

export interface DirDraftOptions {
  content?: DirFormContent;
  crypto?: DirDraftCrypto;
  storage?: DirStorage;
  limits?: Partial<DirLimits>;
  now?: () => number;
}

const productionCrypto: DirDraftCrypto = {
  encryptJson,
  decryptJson,
  isUnlocked,
};

const WRITE_LOCK_NAME = "shelaw-dir-draft-write";

function isLockedError(error: unknown): boolean {
  return (
    error instanceof LockedError ||
    (error instanceof Error && error.name === "LockedError")
  );
}

export function createDirDraftApi(options: DirDraftOptions = {}): DirDraftApi {
  const content = options.content ?? dirForm;
  const crypto = options.crypto ?? productionCrypto;
  const storage = options.storage ?? dirStorage;
  const limits: DirLimits = { ...DIR_LIMITS, ...options.limits };
  const now = options.now ?? Date.now;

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
      return lockManager.request(WRITE_LOCK_NAME, { mode: "exclusive" }, () =>
        withLocalWriteLock(task),
      );
    }
    return withLocalWriteLock(task);
  }

  function assertReady(signal?: AbortSignal): void {
    if (signal?.aborted || !crypto.isUnlocked()) throw new DirError("locked");
  }

  function readError(error: unknown): DirError {
    if (error instanceof DirError) return error;
    if (isLockedError(error)) return new DirError("locked");
    return new DirError("corrupt");
  }

  function writeError(error: unknown): DirError {
    if (error instanceof DirError) return error;
    if (isLockedError(error)) return new DirError("locked");
    return new DirError("write_failed");
  }

  function storageError(error: unknown): DirError {
    if (error instanceof DirError) return error;
    if (isLockedError(error)) return new DirError("locked");
    return mapDirStorageError(error);
  }

  return {
    async load(signal) {
      assertReady(signal);
      let raw: unknown;
      try {
        raw = await storage.getRaw(DIR_RECORD_ID);
      } catch (error) {
        throw storageError(error);
      }
      assertReady(signal);
      if (raw === undefined) return null;
      if (!isStoredDirDraft(raw)) throw new DirError("corrupt");

      let value: unknown;
      try {
        value = await crypto.decryptJson<unknown>(raw.sealed, DIR_DRAFT_CONTEXT);
      } catch (error) {
        throw readError(error);
      }
      assertReady(signal);

      try {
        return parseDirDraftDocument(value, content, limits);
      } catch (error) {
        if (error instanceof DirError && error.code === "incompatible") throw error;
        throw new DirError("corrupt");
      }
    },

    save(draft, signal) {
      return withWriteLock(async () => {
        assertReady(signal);
        let document: DirDraftDocument;
        try {
          document = buildDirDraftDocument(draft, content, limits, now());
        } catch (error) {
          throw writeError(error);
        }

        let sealed: Sealed;
        try {
          sealed = await crypto.encryptJson(document, DIR_DRAFT_CONTEXT);
        } catch (error) {
          throw writeError(error);
        }
        assertReady(signal);

        const record: StoredDirDraft = {
          id: DIR_RECORD_ID,
          format: DIR_FORMAT_VERSION,
          sealed,
        };
        try {
          await storage.putRaw(record);
        } catch (error) {
          throw storageError(error);
        }
        assertReady(signal);
        return document;
      });
    },

    clear(signal) {
      return withWriteLock(async () => {
        assertReady(signal);
        try {
          await storage.deleteRaw(DIR_RECORD_ID);
        } catch (error) {
          throw storageError(error);
        }
      });
    },

    close() {
      storage.close();
    },
  };
}

export const dirDraft = createDirDraftApi();
