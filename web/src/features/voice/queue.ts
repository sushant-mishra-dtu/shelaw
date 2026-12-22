/**
 * Recordings that could not be sent wait here, encrypted, in this slice's own database.
 * The key cannot be exported from the browser, and everything is deleted after a day or once sent.
 */

const DB = "shelaw-voice-queue";
const MAX_AGE_MS = 24 * 60 * 60 * 1000;

interface Row {
  id: string;
  createdAt: number;
  language: string;
  type: string;
  iv: Uint8Array<ArrayBuffer>;
  data: ArrayBuffer;
}
export interface Waiting {
  id: string;
  language: string;
}

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const request = indexedDB.open(DB, 1);
    request.onupgradeneeded = () => {
      request.result.createObjectStore("clips", { keyPath: "id" });
      request.result.createObjectStore("keys");
    };
    request.onsuccess = () => {
      // Lets "clear everything" delete this database while a tab still has it open.
      request.result.onversionchange = () => request.result.close();
      resolve(request.result);
    };
    request.onerror = () => reject(request.error);
  });
}

async function run<T>(store: "clips" | "keys", mode: IDBTransactionMode, act: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(store, mode);
      const request = act(tx.objectStore(store));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error);
    });
  } finally {
    db.close();
  }
}

async function key(): Promise<CryptoKey> {
  const existing = await run<CryptoKey | undefined>("keys", "readonly", (s) => s.get("main"));
  if (existing) return existing;
  const fresh = await crypto.subtle.generateKey({ name: "AES-GCM", length: 256 }, false, ["encrypt", "decrypt"]);
  await run("keys", "readwrite", (s) => s.put(fresh, "main"));
  return fresh;
}

export async function enqueue(blob: Blob, language: string): Promise<string> {
  const id = crypto.randomUUID();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const data = await crypto.subtle.encrypt({ name: "AES-GCM", iv }, await key(), await blob.arrayBuffer());
  await run("clips", "readwrite", (s) => s.put({ id, createdAt: Date.now(), language, type: blob.type, iv, data } satisfies Row));
  return id;
}

export async function waiting(now = Date.now()): Promise<Waiting[]> {
  const rows = await run<Row[]>("clips", "readonly", (s) => s.getAll());
  const old = rows.filter((r) => now - r.createdAt > MAX_AGE_MS);
  for (const row of old) await remove(row.id);
  return rows.filter((r) => !old.includes(r)).sort((a, b) => a.createdAt - b.createdAt).map(({ id, language }) => ({ id, language }));
}

export async function read(id: string): Promise<{ blob: Blob; language: string } | null> {
  const row = await run<Row | undefined>("clips", "readonly", (s) => s.get(id));
  if (!row) return null;
  const plain = await crypto.subtle.decrypt({ name: "AES-GCM", iv: row.iv }, await key(), row.data);
  return { blob: new Blob([plain], { type: row.type }), language: row.language };
}

export const remove = (id: string) => run("clips", "readwrite", (s) => s.delete(id));
export const clearQueue = () => run("clips", "readwrite", (s) => s.clear());
