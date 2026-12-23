import { VaultError, type StoredEvidence } from "./model";

export const EVIDENCE_DB_NAME = "shelaw-evidence";
export const EVIDENCE_STORE_NAME = "evidence";
const DB_VERSION = 1;

export interface EvidenceStorage {
  listRaw(): Promise<unknown[]>;
  getRaw(id: string): Promise<unknown>;
  putRaw(record: StoredEvidence): Promise<void>;
  deleteRaw(id: string): Promise<void>;
  close(): void;
}

let connection: IDBDatabase | null = null;
let opening: Promise<IDBDatabase> | null = null;
let connectionGeneration = 0;
const activeTransactions = new Set<IDBTransaction>();
const connectionLostListeners = new Set<() => void>();

function isQuotaError(error: unknown): boolean {
  if (typeof error !== "object" || error === null || !("name" in error)) return false;
  const name = String((error as { name: unknown }).name);
  return name === "QuotaExceededError" || name === "NS_ERROR_DOM_QUOTA_REACHED";
}

function errorName(error: unknown): string {
  if (typeof error !== "object" || error === null || !("name" in error)) return "";
  return String((error as { name: unknown }).name);
}

function mapStorageError(error: unknown): VaultError {
  if (error instanceof VaultError) return error;
  if (isQuotaError(error)) return new VaultError("quota");
  const name = errorName(error);
  if (name === "DataCloneError") return new VaultError("write_failed");
  if (name === "InvalidStateError" || name === "AbortError" || name === "TransactionInactiveError") {
    return new VaultError("storage_changed");
  }
  if (name === "VersionError") return new VaultError("storage_unavailable");
  return new VaultError("storage_unavailable");
}

function notifyConnectionLost() {
  for (const listener of [...connectionLostListeners]) listener();
}

function abortActiveTransactions() {
  for (const transaction of [...activeTransactions]) {
    try {
      transaction.abort();
    } catch {
      // The transaction may already be committing or finished.
    }
  }
  activeTransactions.clear();
}

function openDatabase(): Promise<IDBDatabase> {
  if (connection) return Promise.resolve(connection);
  if (opening) return opening;
  if (typeof indexedDB === "undefined") {
    return Promise.reject(new VaultError("storage_unavailable"));
  }

  let request: IDBOpenDBRequest;
  try {
    request = indexedDB.open(EVIDENCE_DB_NAME, DB_VERSION);
  } catch (error) {
    return Promise.reject(mapStorageError(error));
  }

  const epoch = connectionGeneration;
  const promise = new Promise<IDBDatabase>((resolve, reject) => {
    let finished = false;

    const fail = (error: VaultError) => {
      if (finished) return;
      finished = true;
      if (opening === promise) opening = null;
      reject(error);
    };

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(EVIDENCE_STORE_NAME)) {
        db.createObjectStore(EVIDENCE_STORE_NAME, { keyPath: "id" });
      }
    };

    request.onblocked = () => {
      fail(new VaultError("storage_blocked"));
    };

    request.onerror = () => {
      fail(mapStorageError(request.error));
    };

    request.onsuccess = () => {
      const db = request.result;
      if (finished || epoch !== connectionGeneration) {
        db.close();
        fail(new VaultError("storage_changed"));
        return;
      }
      finished = true;
      if (opening === promise) opening = null;
      connection = db;

      db.onversionchange = () => {
        if (connection === db) {
          connection = null;
          connectionGeneration += 1;
          abortActiveTransactions();
          db.close();
          notifyConnectionLost();
        } else {
          db.close();
        }
      };

      resolve(db);
    };
  });

  opening = promise;
  void promise.catch(() => {
    if (opening === promise) opening = null;
  });
  return promise;
}

async function runTransaction<T>(
  mode: IDBTransactionMode,
  action: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDatabase();
  return new Promise<T>((resolve, reject) => {
    let transaction: IDBTransaction;
    try {
      transaction = db.transaction(EVIDENCE_STORE_NAME, mode);
    } catch (error) {
      reject(mapStorageError(error));
      return;
    }

    activeTransactions.add(transaction);
    let request: IDBRequest<T>;
    try {
      request = action(transaction.objectStore(EVIDENCE_STORE_NAME));
    } catch (error) {
      activeTransactions.delete(transaction);
      try {
        transaction.abort();
      } catch {
        // No active transaction left to abort.
      }
      reject(mapStorageError(error));
      return;
    }

    let result: T;
    let settled = false;
    const settle = (finish: () => void) => {
      if (settled) return;
      settled = true;
      activeTransactions.delete(transaction);
      finish();
    };

    request.onsuccess = () => {
      result = request.result;
    };
    transaction.oncomplete = () => {
      settle(() => resolve(result));
    };
    transaction.onerror = () => {
      const error = transaction.error ?? request.error;
      settle(() => reject(mapStorageError(error)));
    };
    transaction.onabort = () => {
      const error = transaction.error ?? request.error;
      if (error) {
        settle(() => reject(mapStorageError(error)));
      } else {
        settle(() => reject(new VaultError("storage_changed")));
      }
    };
  });
}

export const evidenceStorage: EvidenceStorage = {
  listRaw() {
    return runTransaction<unknown[]>("readonly", (store) => store.getAll());
  },

  getRaw(id) {
    return runTransaction<unknown>("readonly", (store) => store.get(id));
  },

  async putRaw(record) {
    await runTransaction<IDBValidKey>("readwrite", (store) => store.put(record));
  },

  async deleteRaw(id) {
    await runTransaction<undefined>("readwrite", (store) => store.delete(id));
  },

  close() {
    closeEvidenceDatabase();
  },
};

/** Closes the connection, aborts in-flight work, and prevents the old open request from being reused. */
export function closeEvidenceDatabase(): void {
  connectionGeneration += 1;
  opening = null;
  const db = connection;
  connection = null;
  abortActiveTransactions();
  if (db) {
    try {
      db.close();
    } catch {
      // The browser may already have closed the connection.
    }
  }
}

/** Lets a mounted vault clear plaintext if another tab deletes or upgrades the database. */
export function subscribeEvidenceConnectionLost(listener: () => void): () => void {
  connectionLostListeners.add(listener);
  return () => {
    connectionLostListeners.delete(listener);
  };
}
