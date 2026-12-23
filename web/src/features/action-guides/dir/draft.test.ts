import "fake-indexeddb/auto";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { LockedError, type Sealed } from "@/features/safety/crypto";
import { dirForm } from "../content";
import { createDirDraftApi, type DirDraftCrypto } from "./draft";
import { buildSteps, findStep, firstQuestionStepId } from "./flow";
import {
  DIR_LIMITS,
  DIR_RECORD_ID,
  DirError,
  appendRepeatRow,
  buildDirDraftDocument,
  createBlankDraft,
  getFieldValue,
  isStoredDirDraft,
  newRowId,
  parseDirDraftDocument,
  sanitizeDirDraft,
  setDraftFieldValue,
  type DirDraftContent,
} from "./model";
import {
  DIR_DB_NAME,
  DIR_STORE_NAME,
  closeDirDatabase,
  dirStorage,
} from "./storage";

const encoder = new TextEncoder();
const decoder = new TextDecoder();

class TestCrypto implements DirDraftCrypto {
  private key: CryptoKey | null = null;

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

  async encryptJson(value: unknown, context = ""): Promise<Sealed> {
    if (!this.key) throw new LockedError();
    const iv = crypto.getRandomValues(new Uint8Array(12));
    const data = await crypto.subtle.encrypt(
      { name: "AES-GCM", iv, additionalData: encoder.encode(context) },
      this.key,
      encoder.encode(JSON.stringify(value)),
    );
    return { v: 1, iv, data };
  }

  async decryptJson<T>(sealed: Sealed, context = ""): Promise<T> {
    if (!this.key) throw new LockedError();
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: sealed.iv, additionalData: encoder.encode(context) },
      this.key,
      sealed.data,
    );
    return JSON.parse(decoder.decode(plain)) as T;
  }
}

async function deleteDatabase(): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(DIR_DB_NAME);
    request.onsuccess = () => resolve();
    request.onerror = () => reject(request.error);
    request.onblocked = () => reject(new Error("database deletion was blocked"));
  });
}

async function resetDatabase(): Promise<void> {
  closeDirDatabase();
  await deleteDatabase();
}

async function rawGet(id: string): Promise<unknown> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DIR_DB_NAME, 1);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<unknown>((resolve, reject) => {
      const transaction = db.transaction(DIR_STORE_NAME, "readonly");
      const request = transaction.objectStore(DIR_STORE_NAME).get(id);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

async function rawCount(): Promise<number> {
  const db = await new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open(DIR_DB_NAME, 1);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  try {
    return await new Promise<number>((resolve, reject) => {
      const transaction = db.transaction(DIR_STORE_NAME, "readonly");
      const request = transaction.objectStore(DIR_STORE_NAME).count();
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
  } finally {
    db.close();
  }
}

function blankWithSensitiveAnswers(): DirDraftContent {
  let draft = createBlankDraft(dirForm);
  draft = setDraftFieldValue(
    draft,
    "complainant",
    "name",
    "Private complainant name",
  );
  draft = setDraftFieldValue(
    draft,
    "complainant",
    "phone",
    "+91 99999 00000",
  );
  return draft;
}

describe("DIR draft model and flow", () => {
  it("builds the approved overview, content-driven sections and review steps", () => {
    const draft = createBlankDraft(dirForm);
    const steps = buildSteps(dirForm, draft);
    const respondents = draft.sections.respondents;
    const children = draft.sections.children;
    const incidents = draft.sections.incidents;
    if (
      respondents?.kind !== "repeat" ||
      children?.kind !== "repeat" ||
      incidents?.kind !== "repeat"
    ) {
      throw new Error("expected repeat sections");
    }

    expect(steps.map((step) => step.id)).toEqual([
      "intro",
      "section:complainant",
      `row:respondents:${respondents.rows[0]!.id}`,
      `row:children:${children.rows[0]!.id}`,
      `row:incidents:${incidents.rows[0]!.id}`,
      "section:documents",
      "section:orders",
      "section:assistance",
      "review",
    ]);

    const first = firstQuestionStepId(steps);
    expect(first).toBe("section:complainant");
    expect(findStep(steps, "section:orders")?.kind).toBe("section");
    expect(findStep(steps, "missing")).toBeNull();
  });

  it("adds a focused step per repeat row and omits blank rows when saved", () => {
    let draft = createBlankDraft(dirForm, () => "00000000-0000-4000-8000-000000000001");
    const rowId = "00000000-0000-4000-8000-000000000002";
    draft = appendRepeatRow(draft, "respondents", rowId);
    draft = setDraftFieldValue(draft, "respondents", "name", "Second person", rowId);

    const steps = buildSteps(dirForm, draft);
    expect(steps.filter((step) => step.kind === "row")).toHaveLength(4);
    expect(steps.some((step) => step.id === `row:respondents:${rowId}`)).toBe(true);

    const clean = sanitizeDirDraft(draft, dirForm);
    expect(clean.sections.respondents).toEqual({
      kind: "repeat",
      rows: [{ id: rowId, values: { name: "Second person" } }],
    });
  });

  it("normalizes checklist order and drops blank values without inventing fields", () => {
    let draft = createBlankDraft(dirForm);
    draft = setDraftFieldValue(draft, "orders", "wanted", ["other", "protection"]);
    draft = setDraftFieldValue(draft, "complainant", "name", "   ");

    const clean = sanitizeDirDraft(draft, dirForm);
    expect(clean.sections.orders).toEqual({
      kind: "single",
      values: { wanted: ["protection", "other"] },
    });
    expect(clean.sections.complainant).toEqual({ kind: "single", values: {} });
  });

  it("rejects unknown fields, invalid checklist values, wrong content versions and technical limits", () => {
    let draft = createBlankDraft(dirForm);
    draft = setDraftFieldValue(draft, "orders", "wanted", ["not-an-option"]);
    expect(() => sanitizeDirDraft(draft, dirForm)).toThrowError(DirError);

    draft = createBlankDraft(dirForm);
    draft = setDraftFieldValue(draft, "orders", "extra", "not a canonical field");
    expect(() => sanitizeDirDraft(draft, dirForm)).toThrowError(DirError);

    draft = createBlankDraft(dirForm);
    draft = setDraftFieldValue(draft, "complainant", "name", "x".repeat(11));
    expect(() =>
      sanitizeDirDraft(draft, dirForm, { ...DIR_LIMITS, maxFieldChars: 10 }),
    ).toThrowError(DirError);

    const tooMany = createBlankDraft(
      dirForm,
      () => "00000000-0000-4000-8000-000000000001",
    );
    const rows = tooMany.sections.respondents;
    if (rows?.kind !== "repeat") throw new Error("expected repeat section");
    const manyRows: DirDraftContent = {
      ...tooMany,
      sections: {
        ...tooMany.sections,
        respondents: {
          kind: "repeat",
          rows: Array.from({ length: 3 }, (_, index) => ({
            id: `00000000-0000-4000-8000-00000000000${index + 1}`,
            values: { name: `Person ${index + 1}` },
          })),
        },
      },
    };
    expect(() =>
      sanitizeDirDraft(manyRows, dirForm, { ...DIR_LIMITS, maxRepeatRows: 2 }),
    ).toThrowError(DirError);

    expect(() =>
      sanitizeDirDraft({ ...draft, contentVersion: 99 }, dirForm),
    ).toThrowError(DirError);

    expect(() =>
      buildDirDraftDocument(draft, dirForm, { ...DIR_LIMITS, maxDraftBytes: 10 }, 1000),
    ).toThrowError(DirError);
  });

  it("validates persisted documents and rejects corrupt shapes", () => {
    const draft = blankWithSensitiveAnswers();
    const document = buildDirDraftDocument(draft, dirForm, DIR_LIMITS, 1234);
    expect(parseDirDraftDocument(document, dirForm)).toEqual(document);

    expect(() => parseDirDraftDocument({ ...document, updatedAt: 0 }, dirForm)).toThrowError(
      DirError,
    );
    expect(() => parseDirDraftDocument({ ...document, schema: 2 }, dirForm)).toThrowError(
      DirError,
    );
    expect(isStoredDirDraft({ id: DIR_RECORD_ID, format: 1, sealed: { v: 1 } })).toBe(false);
    expect(() => getFieldValue({}, dirForm.form.sections[0]!.fields[0]!)).not.toThrow();
    expect(newRowId()).toMatch(/^[0-9a-f-]{36}$/i);
  });
});

describe("encrypted DIR draft storage", () => {
  beforeEach(resetDatabase);
  afterEach(resetDatabase);

  async function readyApi() {
    const crypto = new TestCrypto();
    await crypto.unlock();
    let tick = 5000;
    const api = createDirDraftApi({
      crypto,
      now: () => (tick += 1),
    });
    return { api, crypto };
  }

  it("stores one encrypted fixed record, loads it back and clears it", async () => {
    const { api } = await readyApi();
    const draft = blankWithSensitiveAnswers();

    expect(await api.load()).toBeNull();
    const saved = await api.save(draft);
    expect(saved.updatedAt).toBeGreaterThan(0);

    const raw = await rawGet(DIR_RECORD_ID);
    expect(isStoredDirDraft(raw)).toBe(true);
    expect(await rawCount()).toBe(1);
    const rawText = JSON.stringify(raw, (_key, value) =>
      ArrayBuffer.isView(value)
        ? Array.from(new Uint8Array(value.buffer, value.byteOffset, value.byteLength))
        : value,
    );
    expect(rawText).not.toContain("Private complainant name");
    expect(rawText).not.toContain("99999");

    const loaded = await api.load();
    expect(loaded).not.toBeNull();
    expect(loaded?.sections.complainant).toEqual({
      kind: "single",
      values: {
        name: "Private complainant name",
        phone: "+91 99999 00000",
      },
    });

    const updated = await api.save({
      ...draft,
      lastStepId: "section:documents",
    });
    expect(await rawCount()).toBe(1);
    expect((await api.load())?.lastStepId).toBe("section:documents");
    expect((await api.load())?.updatedAt).toBe(updated.updatedAt);

    await api.clear();
    expect(await rawCount()).toBe(0);
    expect(await api.load()).toBeNull();
    api.close();
  });

  it("refuses reads and writes while locked or aborted", async () => {
    const { api, crypto } = await readyApi();
    const draft = blankWithSensitiveAnswers();
    await api.save(draft);

    crypto.lock();
    await expect(api.load()).rejects.toMatchObject({ code: "locked" });
    await expect(api.save(draft)).rejects.toMatchObject({ code: "locked" });
    await expect(api.clear()).rejects.toMatchObject({ code: "locked" });

    await crypto.unlock();
    const controller = new AbortController();
    controller.abort();
    await expect(api.save(draft, controller.signal)).rejects.toMatchObject({
      code: "locked",
    });
    api.close();
  });

  it("maps unsupported storage operations to clear technical errors", async () => {
    const failing = createDirDraftApi({
      crypto: {
        isUnlocked: () => true,
        encryptJson: async () => ({ v: 1, iv: new Uint8Array(12), data: new ArrayBuffer(1) }),
        decryptJson: async () => {
          throw new Error("bad decrypt");
        },
      },
      storage: {
        getRaw: async () => ({
          id: DIR_RECORD_ID,
          format: 1,
          sealed: { v: 1, iv: new Uint8Array(12), data: new ArrayBuffer(1) },
        }),
        putRaw: async () => {
          throw new DOMException("quota", "QuotaExceededError");
        },
        deleteRaw: async () => undefined,
        close: () => undefined,
      },
    });

    await expect(failing.load()).rejects.toMatchObject({ code: "corrupt" });
    await expect(failing.save(blankWithSensitiveAnswers())).rejects.toMatchObject({
      code: "quota",
    });
  });

  it("uses the shared storage object exported for the dir draft store", () => {
    expect(dirStorage).toBeDefined();
  });
});
