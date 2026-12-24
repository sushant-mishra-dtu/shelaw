import { DirError, type StoredDirDraft } from "./model";

export const DIR_DB_NAME = "shelaw-vault";
export const DIR_STORE_NAME = "dir-drafts";
const DB_VERSION = 1;

export interface DirStorage {
  getRaw(id: string): Promise<unknown>;
  putRaw(record: StoredDirDraft): Promise<void>;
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

export function mapDirStorageError(error: unknown): DirError {
  if (error instanceof DirError) return error;
  if (isQuotaError(error)) return new DirError("quota");
  const name = errorName(error);
  if (name === "DataCloneError") return new DirError("write_failed");
  if (
    name === "InvalidStateError" ||
    name === "AbortError" ||
    name === "TransactionInactiveError"
  ) {
    return new DirError("storage_changed");
  }
  return new DirError("storage_unavailable");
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
    return Promise.reject(new DirError("storage_unavailable"));
  }

  let request: IDBOpenDBRequest;
  try {
    request = indexedDB.open(DIR_DB_NAME, DB_VERSION);
  } catch (error) {
    return Promise.reject(mapDirStorageError(error));
  }

  const epoch = connectionGeneration;
  const promise = new Promise<IDBDatabase>((resolve, reject) => {
    let finished = false;

    const fail = (error: DirError) => {
      if (finished) return;
      finished = true;
      if (opening === promise) opening = null;
      reject(error);
    };

    request.onupgradeneeded = () => {
      const db = request.result;
      if (!db.objectStoreNames.contains(DIR_STORE_NAME)) {
        db.createObjectStore(DIR_STORE_NAME, { keyPath: "id" });
      }
    };

    request.onblocked = () => {
      fail(new DirError("storage_blocked"));
    };

    request.onerror = () => {
      fail(mapDirStorageError(request.error));
    };

    request.onsuccess = () => {
      const db = request.result;
      if (finished || epoch !== connectionGeneration) {
        db.close();
        fail(new DirError("storage_changed"));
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
      transaction = db.transaction(DIR_STORE_NAME, mode);
    } catch (error) {
      reject(mapDirStorageError(error));
      return;
    }

    activeTransactions.add(transaction);
    let request: IDBRequest<T>;
    try {
      request = action(transaction.objectStore(DIR_STORE_NAME));
    } catch (error) {
      activeTransactions.delete(transaction);
      try {
        transaction.abort();
      } catch {
        // No active transaction left to abort.
      }
      reject(mapDirStorageError(error));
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
      settle(() => reject(mapDirStorageError(error)));
    };
    transaction.onabort = () => {
      const error = transaction.error ?? request.error;
      if (error) {
        settle(() => reject(mapDirStorageError(error)));
      } else {
        settle(() => reject(new DirError("storage_changed")));
      }
    };
  });
}

export const dirStorage: DirStorage = {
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
    closeDirDatabase();
  },
};

/** Closes the connection, aborts in-flight work, and prevents an old open request from being reused. */
export function closeDirDatabase(): void {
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

/** Lets a mounted screen drop decrypted answers if another tab deletes or upgrades the database. */
export function subscribeDirConnectionLost(listener: () => void): () => void {
  connectionLostListeners.add(listener);
  return () => {
    connectionLostListeners.delete(listener);
  };
}
