import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LockedError, type Sealed } from "@/features/safety/crypto";
import {
  VAULT_LIMITS,
  VaultError,
  type NewEvidenceInput,
  type StoredEvidence,
  type VaultLimits,
} from "./model";
import {
  EVIDENCE_DB_NAME,
  EVIDENCE_STORE_NAME,
  closeEvidenceDatabase,
} from "./storage";
import { createEvidenceVault, type VaultCrypto } from "./vault";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

class TestCrypto implements VaultCrypto {
  private key: CryptoKey | null = null;
  private encryptBytesGate: { wait: Promise<void>; started: () => void } | null = null;

  async unlock() {
    this.key = (await crypto.subtle.generateKey(
      { name: "AES-GCM", length: 256 },
      false,
      ["encrypt", "decrypt"],
    )) as CryptoKey;
  }

  lock() {
    this.key = null;
  }

  isUnlocked() {
    return this.key !== null;
  }

  pauseNextEncryptBytes(wait: Promise<void>, started: () => void) {
    this.encryptBytesGate = { wait, started };
  }

  async encryptBytes(bytes: BufferSource, context = ""): Promise<Sealed> {
    const gate = this.encryptBytesGate;
    if (gate) {
      this.encryptBytesGate = null;
      gate.started();
      await gate.wait;
    }
    if (!this.key) throw new LockedError();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: encoder.encode(context) },
      this.key,
      bytes,
    );
    return { v: 1, iv, data };
  }

  async decryptBytes(sealed: Sealed, context = ""): Promise<Uint8Array<ArrayBuffer>> {
    if (!this.key) throw new LockedError();
    return new Uint8Array(
      await crypto.subtle.decrypt(
        { name: "AES-GCM", iv: sealed.iv, additionalData: encoder.encode(context) },
        this.key,
        sealed.data,
      ),
    );
  }

  encryptJson(value: unknown, context = "") {
    return this.encryptBytes(encoder.encode(JSON.stringify(value)), context);
  }

  async decryptJson<T>(sealed: Sealed, context = ""): Promise<T> {
    return JSON.parse(decoder.decode(await this.decryptBytes(sealed, context))) as T;
  }
}

async function deleteEvidenceDb(): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(EVIDENCE_DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("database deletion was blocked"));
  });
}

async function resetDatabase() {
  closeEvidenceDatabase();
  await deleteEvidenceDb();
}

async function withRawDatabase<T>(mode: IDBTransactionMode, action: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(EVIDENCE_DB_NAME, 1);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<T>((resolve, reject) => {
      const transaction = db.transaction(EVIDENCE_STORE_NAME, mode);
      const request = action(transaction.objectStore(EVIDENCE_STORE_NAME));
      transaction.oncomplete = () => resolve(request.result);
      transaction.onerror = () => reject(transaction.error);
      transaction.onabort = () => reject(transaction.error);
    });
  } finally {
    db.close();
  }
}

function rawAll(): Promise<unknown[]> {
  return withRawDatabase("readonly", (store) => store.getAll());
}

function rawGet(id: string): Promise<unknown> {
  return withRawDatabase("readonly", (store) => store.get(id));
}

function rawPut(record: unknown): Promise<unknown> {
  return withRawDatabase("readwrite", (store) => store.put(record as StoredEvidence));
}

function serialisable(value: unknown): unknown {
  if (value instanceof ArrayBuffer) return Array.from(new Uint8Array(value));
  if (ArrayBuffer.isView(value)) {
    return Array.from(new Uint8Array(value.buffer, value.byteOffset, value.byteLength));
  }
  if (Array.isArray(value)) return value.map(serialisable);
  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value).map(([key, inner]) => [key, serialisable(inner)]),
    );
  }
  return value;
}

const TEXT_INPUT = {
  kind: "text" as const,
  title: "Private title",
  note: "Private note",
  text: "Sensitive text body that must never be stored as plaintext.",
};
const PHOTO_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);
const AUDIO_BYTES = encoder.encode("ID3\u0004secret-audio-payload");
const DOCUMENT_BYTES = encoder.encode("%PDF-1.7 secret medical report");

function file(bytes: Uint8Array<ArrayBuffer>, name: string, type: string) {
  return new File([bytes], name, { type, lastModified: 1234 });
}

async function readyVault(options: { limits?: Partial<VaultLimits> } = {}) {
  const crypto = new TestCrypto();
  await crypto.unlock();
  let tick = 1000;
  const vault = createEvidenceVault({
    crypto,
    now: () => (tick += 1),
    ...(options.limits ? { limits: options.limits } : {}),
  });
  return { crypto, vault };
}

describe("evidence vault storage", () => {
  beforeEach(resetDatabase);
  afterEach(resetDatabase);

  it("encrypts metadata and content at rest and round-trips every evidence type", async () => {
    const { vault } = await readyVault();
    const inputs: NewEvidenceInput[] = [
      TEXT_INPUT,
      { kind: "photo", title: "Photo title", file: file(PHOTO_BYTES, "private-photo-name.png", "text/plain") },
      { kind: "audio", title: "Audio title", note: "Audio note", file: file(AUDIO_BYTES, "private-audio-name.mp3", "application/octet-stream") },
      { kind: "document", title: "Document title", file: file(DOCUMENT_BYTES, "private-report.pdf", "image/png") },
    ];
    const plaintextFragments = [
      "Private title",
      "Private note",
      "Sensitive text body",
      "Photo title",
      "private-photo-name.png",
      "Audio title",
      "private-audio-name.mp3",
      "secret-audio-payload",
      "Document title",
      "private-report.pdf",
      "secret medical report",
    ];

    const created = [];
    for (const input of inputs) {
      const summary = await vault.add(input);
      expect(summary.metadata).not.toBeNull();
      created.push(summary);

      const raw = await rawGet(summary.id);
      expect(raw).toBeDefined();
      expect(Object.keys(raw as object).sort()).toEqual(["content", "format", "id", "metadata"]);
      const serialized = JSON.stringify(serialisable(raw));
      for (const fragment of plaintextFragments) expect(serialized).not.toContain(fragment);
      expect((raw as StoredEvidence).format).toBe(1);
      expect((raw as StoredEvidence).metadata.v).toBe(1);
      expect((raw as StoredEvidence).content.v).toBe(1);
      expect((raw as StoredEvidence).metadata.data.byteLength).toBeGreaterThan(0);
      expect((raw as StoredEvidence).content.data.byteLength).toBeGreaterThan(0);
    }

    expect(created[1]!.metadata?.source?.mime).toBe("image/png");
    expect(created[2]!.metadata?.source?.mime).toBe("audio/mpeg");
    expect(created[3]!.metadata?.source?.mime).toBe("application/octet-stream");

    const listed = await vault.list();
    expect(listed.map((entry) => entry.metadata?.title)).toEqual([
      "Document title",
      "Audio title",
      "Photo title",
      "Private title",
    ]);
    const byTitle = new Map(listed.map((entry) => [entry.metadata?.title ?? "", entry]));

    const textEntry = await vault.read(byTitle.get("Private title")!.id);
    expect(decoder.decode(textEntry.content)).toBe(TEXT_INPUT.text);
    expect(textEntry.metadata.note).toBe("Private note");

    const photoEntry = await vault.read(byTitle.get("Photo title")!.id);
    expect(Array.from(photoEntry.content)).toEqual(Array.from(PHOTO_BYTES));

    const audioEntry = await vault.read(byTitle.get("Audio title")!.id);
    expect(Array.from(audioEntry.content)).toEqual(Array.from(AUDIO_BYTES));

    const documentEntry = await vault.read(byTitle.get("Document title")!.id);
    expect(Array.from(documentEntry.content)).toEqual(Array.from(DOCUMENT_BYTES));

    await vault.remove(photoEntry.id);
    expect((await vault.list()).map((entry) => entry.id)).not.toContain(photoEntry.id);
    await expect(vault.read(photoEntry.id)).rejects.toMatchObject({ code: "not_found" });
  });

  it("enforces title, note, text, per-file and content-sniffing limits without writing", async () => {
    const limits = {
      maxFileBytes: 64,
      maxTextBytes: 8,
      maxTitleChars: 5,
      maxNoteChars: 5,
      maxTotalBytes: 100,
    };
    const { vault } = await readyVault({ limits });
    const badPhoto = file(encoder.encode("not an image"), "fake.jpg", "image/jpeg");
    const badAudio = file(encoder.encode("not audio"), "fake.mp3", "audio/mpeg");
    const goodBytes = new Uint8Array([0xff, 0xd8, 0xff, 1, 2]);
    const tooBig = file(new Uint8Array([0xff, 0xd8, 0xff, ...new Array(64).fill(1)]), "big.jpg", "image/jpeg");

    const cases: Array<[NewEvidenceInput, string]> = [
      [{ kind: "text", title: "toolong", text: "ok" }, "invalid_title"],
      [{ kind: "text", title: "ok", note: "toolong", text: "ok" }, "invalid_note"],
      [{ kind: "text", title: "ok", text: "          " }, "empty_text"],
      [{ kind: "text", title: "ok", text: "123456789" }, "text_too_large"],
      [{ kind: "text", title: "ok", text: "" }, "empty_text"],
      [{ kind: "photo", title: "ok", file: file(new Uint8Array(), "empty.png", "image/png") }, "empty_file"],
      [{ kind: "photo", title: "ok", file: tooBig }, "file_too_large"],
      [{ kind: "photo", title: "ok", file: badPhoto }, "unsupported_photo"],
      [{ kind: "audio", title: "ok", file: badAudio }, "unsupported_audio"],
    ];

    for (const [input, code] of cases) {
      await expect(vault.add(input), code).rejects.toMatchObject({ code });
    }
    expect(await rawAll()).toHaveLength(0);

    const good = await vault.add({ kind: "photo", title: "ok", file: file(goodBytes, "actually-jpeg.txt", "text/plain") });
    expect(good.metadata?.source).toMatchObject({ mime: "image/jpeg", bytes: 5 });
  });

  it("treats corrupted records and swapped encryption contexts as unreadable without breaking the list", async () => {
    const { crypto, vault } = await readyVault();
    const first = await vault.add({ ...TEXT_INPUT, title: "First", text: "First body" });
    const second = await vault.add({ ...TEXT_INPUT, title: "Second", text: "Second body" });
    const third = await vault.add({ ...TEXT_INPUT, title: "Third", text: "Third body" });

    const firstRaw = (await rawGet(first.id)) as StoredEvidence;
    const secondRaw = (await rawGet(second.id)) as StoredEvidence;

    await expect(crypto.decryptJson(firstRaw.metadata, `evidence:v1:${first.id}:content`)).rejects.toThrow();
    await expect(crypto.decryptBytes(firstRaw.content, `evidence:v1:${first.id}:metadata`)).rejects.toThrow();

    await rawPut({ ...firstRaw, content: secondRaw.content });
    await expect(vault.read(first.id)).rejects.toMatchObject({ code: "corrupt" });
    const listedAfterSwap = await vault.list();
    expect(listedAfterSwap.find((entry) => entry.id === first.id)?.metadata?.title).toBe("First");

    const thirdRaw = (await rawGet(third.id)) as StoredEvidence;
    const corruptedBytes = new Uint8Array(thirdRaw.metadata.data.slice(0));
    corruptedBytes[0] = corruptedBytes[0]! ^ 0xff;
    await rawPut({ ...thirdRaw, metadata: { ...thirdRaw.metadata, data: corruptedBytes.buffer } });

    await expect(vault.read(third.id)).rejects.toMatchObject({ code: "corrupt" });
    const listedAfterCorruption = await vault.list();
    const unreadable = listedAfterCorruption.find((entry) => entry.id === third.id);
    expect(unreadable?.metadata).toBeNull();
    await expect(vault.remove(third.id)).resolves.toBeUndefined();
    expect((await vault.list()).map((entry) => entry.id)).not.toContain(third.id);
    expect((await vault.list()).some((entry) => entry.id === second.id)).toBe(true);
  });

  it("refuses every operation while locked and writes nothing when a lock happens mid-encryption", async () => {
    const { crypto, vault } = await readyVault();
    const saved = await vault.add({ ...TEXT_INPUT, title: "Saved", text: "Existing encrypted body" });
    crypto.lock();

    await expect(vault.list()).rejects.toMatchObject({ code: "locked" });
    await expect(vault.read(saved.id)).rejects.toMatchObject({ code: "locked" });
    await expect(vault.add({ ...TEXT_INPUT, title: "New", text: "Must not write" })).rejects.toMatchObject({ code: "locked" });
    await expect(vault.remove(saved.id)).rejects.toMatchObject({ code: "locked" });
    expect(await rawAll()).toHaveLength(1);

    await crypto.unlock();
    let signalStarted: (() => void) | null = null;
    const started = new Promise<void>((resolve) => {
      signalStarted = resolve;
    });
    let releaseGate: () => void = () => undefined;
    const gate = new Promise<void>((resolve) => {
      releaseGate = resolve;
    });
    crypto.pauseNextEncryptBytes(gate, () => signalStarted?.());
    const pending = vault.add({ ...TEXT_INPUT, title: "Pending", text: "Never saved" });
    await started;
    expect((await rawAll()).length).toBe(1);
    crypto.lock();
    releaseGate();
    await expect(pending).rejects.toMatchObject({ code: "locked" });
    expect(await rawAll()).toHaveLength(1);
  });

  it("serialises concurrent writes and enforces the vault budget under the write lock", async () => {
    const { vault } = await readyVault({
      limits: {
        maxFileBytes: 100,
        maxTextBytes: 100,
        maxTitleChars: 20,
        maxNoteChars: 20,
        maxTotalBytes: 100,
      },
    });
    const results = await Promise.allSettled(
      Array.from({ length: 6 }, (_, index) =>
        vault.add({ kind: "text", title: `Item ${index}`, text: "x".repeat(30) }),
      ),
    );
    const fulfilled = results.filter((result) => result.status === "fulfilled");
    const rejected = results.filter(
      (result): result is PromiseRejectedResult => result.status === "rejected",
    );
    expect(fulfilled).toHaveLength(3);
    expect(rejected).toHaveLength(3);
    for (const result of rejected) {
      expect(result.reason).toBeInstanceOf(VaultError);
      expect((result.reason as VaultError).code).toBe("total_limit");
    }
    expect(await rawAll()).toHaveLength(3);
  });

  it("maps browser quota failures and leaves no partial entry", async () => {
    const { vault } = await readyVault();
    const spy = vi.spyOn(IDBObjectStore.prototype, "put").mockImplementation(() => {
      throw new DOMException("Storage is full", "QuotaExceededError");
    });
    try {
      await expect(vault.add(TEXT_INPUT)).rejects.toMatchObject({ code: "quota" });
    } finally {
      spy.mockRestore();
    }
    expect(await rawAll()).toHaveLength(0);
    const saved = await vault.add(TEXT_INPUT);
    expect(saved.metadata?.title).toBe(TEXT_INPUT.title);
  });

  it("uses no network or plaintext browser storage", async () => {
    const fetchSpy = vi.fn(() => Promise.reject(new Error("network unavailable")));
    vi.stubGlobal("fetch", fetchSpy);
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    try {
      const { vault } = await readyVault();
      const saved = await vault.add(TEXT_INPUT);
      expect(await vault.list()).toHaveLength(1);
      await vault.read(saved.id);
      await vault.remove(saved.id);
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(setItem).not.toHaveBeenCalled();
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("closes the open connection so the database can be deleted immediately", async () => {
    const { vault } = await readyVault();
    await vault.add(TEXT_INPUT);
    expect(await rawAll()).toHaveLength(1);
    vault.close();
    await expect(deleteEvidenceDb()).resolves.toBeUndefined();
    closeEvidenceDatabase();
  });

  it("uses the approved default limits", () => {
    expect(VAULT_LIMITS).toEqual({
      maxFileBytes: 20 * 1024 * 1024,
      maxTextBytes: 100 * 1024,
      maxTitleChars: 120,
      maxNoteChars: 2000,
      maxTotalBytes: 100 * 1024 * 1024,
    });
  });
});
