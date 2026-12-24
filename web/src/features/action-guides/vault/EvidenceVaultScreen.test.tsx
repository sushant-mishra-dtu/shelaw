import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
  VaultError,
  sortSummaries,
  type EvidenceEntry,
  type EvidenceMetadata,
  type EvidenceSource,
  type EvidenceSummary,
  type NewEvidenceInput,
} from "./model";
import { EvidenceVaultScreen } from "./EvidenceVaultScreen";
import type { VaultEnvironment } from "./useEvidenceVault";
import type { EvidenceVaultApi } from "./vault";

const encoder = new TextEncoder();
const PNG_BYTES = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const AUDIO_BYTES = new Uint8Array([0x49, 0x44, 0x33, 4, 5, 6]);
const PDF_BYTES = encoder.encode("%PDF-1.7 private document");

function uuid(value: number): string {
  return `00000000-0000-4000-8000-${value.toString(16).padStart(12, "0")}`;
}

let timestamp = 1000;

function makeMetadata(
  kind: EvidenceMetadata["kind"],
  title: string,
  contentBytes: number,
  extra: Partial<EvidenceMetadata> = {},
): EvidenceMetadata {
  return {
    schema: 1,
    kind,
    title,
    addedAt: (timestamp += 1),
    contentBytes,
    ...extra,
  };
}

function makeSource(fileName: string, mime: string, bytes: number): EvidenceSource {
  return { fileName, mime, bytes };
}

interface SeedEntry {
  id: string;
  metadata: EvidenceMetadata | null;
  content?: Uint8Array;
}

class FakeVault implements EvidenceVaultApi {
  readonly entries: EvidenceSummary[];
  readonly contents = new Map<string, Uint8Array>();
  readonly addCalls: NewEvidenceInput[] = [];
  readonly removeCalls: string[] = [];
  readonly readCalls: string[] = [];
  listCalls = 0;
  closeCalls = 0;
  lastReadContent: Uint8Array | null = null;
  private nextId = 200;

  constructor(initial: SeedEntry[] = []) {
    this.entries = initial.map((entry) => ({ id: entry.id, metadata: entry.metadata }));
    for (const entry of initial) {
      if (entry.content) this.contents.set(entry.id, new Uint8Array(entry.content));
    }
  }

  async list(): Promise<EvidenceSummary[]> {
    this.listCalls += 1;
    return sortSummaries(this.entries.map((entry) => ({ ...entry })));
  }

  async read(id: string): Promise<EvidenceEntry> {
    this.readCalls.push(id);
    const summary = this.entries.find((entry) => entry.id === id);
    const bytes = this.contents.get(id);
    if (!summary || !bytes) {
      throw new VaultError(summary ? "corrupt" : "not_found");
    }
    if (!summary.metadata) throw new VaultError("corrupt");
    const content = new Uint8Array(bytes);
    this.lastReadContent = content;
    return { id, metadata: summary.metadata, content };
  }

  async add(input: NewEvidenceInput, signal?: AbortSignal): Promise<EvidenceSummary> {
    this.addCalls.push(input);
    if (signal?.aborted) throw new VaultError("locked");
    const id = uuid(this.nextId);
    this.nextId += 1;

    let bytes: Uint8Array;
    let source: EvidenceSource | undefined;
    if (input.kind === "text") {
      bytes = encoder.encode(input.text);
    } else {
      const buffer = await input.file.arrayBuffer();
      bytes = new Uint8Array(buffer);
      if (bytes.byteLength === 0) throw new VaultError("empty_file");
      if (input.kind === "document") {
        source = makeSource(input.file.name, "application/octet-stream", bytes.byteLength);
      } else {
        source = makeSource(
          input.file.name,
          input.file.type || (input.kind === "photo" ? "image/png" : "audio/mpeg"),
          bytes.byteLength,
        );
      }
    }

    const note = input.note?.trim();
    const metadata = makeMetadata(input.kind, input.title.trim(), bytes.byteLength, {
      ...(note ? { note } : {}),
      ...(source ? { source } : {}),
    });
    const summary: EvidenceSummary = { id, metadata };
    this.entries.push(summary);
    this.contents.set(id, bytes);
    return summary;
  }

  async remove(id: string): Promise<void> {
    this.removeCalls.push(id);
    const index = this.entries.findIndex((entry) => entry.id === id);
    if (index >= 0) this.entries.splice(index, 1);
    this.contents.delete(id);
  }

  close(): void {
    this.closeCalls += 1;
  }
}

interface EnvHandle {
  env: VaultEnvironment;
  vault: FakeVault;
  lock(): void;
  panic(): void;
  unlock(): void;
}

function createEnv(
  options: { initial?: SeedEntry[]; hasPasscode?: boolean; unlocked?: boolean } = {},
): EnvHandle {
  const vault = new FakeVault(options.initial ?? []);
  const passcode = options.hasPasscode ?? true;
  let unlocked = options.unlocked ?? true;
  const lockListeners = new Set<() => void>();
  const panicListeners = new Set<() => void | Promise<void>>();

  const env: VaultEnvironment = {
    vault,
    hasPasscode: () => passcode,
    isUnlocked: () => unlocked,
    onLock: (listener) => {
      lockListeners.add(listener);
      return () => lockListeners.delete(listener);
    },
    onPanic: (listener) => {
      panicListeners.add(listener);
      return () => panicListeners.delete(listener);
    },
  };

  return {
    env,
    vault,
    lock() {
      unlocked = false;
      for (const listener of [...lockListeners]) listener();
    },
    unlock() {
      unlocked = true;
    },
    panic() {
      unlocked = false;
      for (const listener of [...panicListeners]) void listener();
    },
  };
}

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

let urlCounter = 0;
const createdBlobTypes: string[] = [];
const createObjectURL = vi.fn((blob: Blob) => {
  createdBlobTypes.push(blob.type);
  urlCounter += 1;
  return `blob:mock-${urlCounter}`;
});
const revokeObjectURL = vi.fn((url: string) => {
  void url;
  return undefined;
});
const originalCreateObjectURL = URL.createObjectURL;
const originalRevokeObjectURL = URL.revokeObjectURL;

function restoreUrlMethod(name: "createObjectURL" | "revokeObjectURL", original: unknown) {
  if (typeof original === "function") {
    Object.defineProperty(URL, name, { configurable: true, writable: true, value: original });
  } else {
    delete (URL as unknown as Record<string, unknown>)[name];
  }
}

beforeEach(() => {
  timestamp = 1000;
  urlCounter = 0;
  createdBlobTypes.length = 0;
  createObjectURL.mockClear();
  revokeObjectURL.mockClear();
  Object.defineProperty(URL, "createObjectURL", {
    configurable: true,
    writable: true,
    value: createObjectURL,
  });
  Object.defineProperty(URL, "revokeObjectURL", {
    configurable: true,
    writable: true,
    value: revokeObjectURL,
  });
});

afterEach(() => {
  cleanup();
  restoreUrlMethod("createObjectURL", originalCreateObjectURL);
  restoreUrlMethod("revokeObjectURL", originalRevokeObjectURL);
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

async function renderReady(env: VaultEnvironment) {
  const result = render(<EvidenceVaultScreen environment={env} />);
  await screen.findByRole("heading", { level: 2, name: "Add evidence" });
  return result;
}

describe("EvidenceVaultScreen", () => {
  it("shows passcode and locked guidance without reading or decrypting vault contents", async () => {
    const noPasscode = createEnv({ hasPasscode: false, unlocked: false });
    const first = render(<EvidenceVaultScreen environment={noPasscode.env} />);

    expect(
      await screen.findByRole("heading", { name: "Set a passcode first" }),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Go to Safety" }).getAttribute("href")).toBe(
      "/safety",
    );
    expect(noPasscode.vault.listCalls).toBe(0);
    expect(noPasscode.vault.closeCalls).toBeGreaterThan(0);
    first.unmount();

    const locked = createEnv({ unlocked: false });
    render(<EvidenceVaultScreen environment={locked.env} />);
    expect(
      await screen.findByRole("heading", { name: "The vault is locked" }),
    ).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Save to vault" })).toBeNull();
    expect(locked.vault.listCalls).toBe(0);
  });

  it("shows the three acknowledgements, requires the checkbox, adds a text note and views it", async () => {
    const user = userEvent.setup();
    const handle = createEnv();
    await renderReady(handle.env);

    expect(screen.getByText(/Nobody can recover a forgotten passcode/)).toBeTruthy();
    expect(screen.getByText(/Clearing this browser's site data/)).toBeTruthy();
    expect(screen.getByText(/The vault is not a backup/)).toBeTruthy();
    expect(screen.getByText(/Locking applies to this tab/)).toBeTruthy();

    const save = screen.getByRole("button", { name: "Save to vault" });
    expect((save as HTMLButtonElement).disabled).toBe(true);
    fireEvent.submit(save.closest("form")!);
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain(
      "Tick the box above before saving anything.",
    );
    expect(handle.vault.addCalls).toHaveLength(0);

    await user.click(screen.getByRole("checkbox"));
    expect((save as HTMLButtonElement).disabled).toBe(false);
    await user.type(screen.getByLabelText("Title"), "  My note  ");
    await user.type(screen.getByLabelText("Optional note"), "private context");
    await user.type(screen.getByLabelText("Your note"), "Sensitive body text");
    await user.click(save);

    expect(await screen.findByText("Saved to the vault.")).toBeTruthy();
    expect(
      await screen.findByRole("heading", { level: 3, name: "My note" }),
    ).toBeTruthy();
    expect(handle.vault.addCalls).toHaveLength(1);
    expect(handle.vault.addCalls[0]).toMatchObject({
      kind: "text",
      title: "  My note  ",
      note: "private context",
      text: "Sensitive body text",
    });
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Your note") as HTMLTextAreaElement).value).toBe("");

    await user.click(screen.getByRole("button", { name: "View: My note" }));
    expect(
      await screen.findByRole("heading", { level: 2, name: "My note" }),
    ).toBeTruthy();
    expect(screen.getByText("Sensitive body text")).toBeTruthy();
    expect(screen.getAllByText("private context").length).toBeGreaterThanOrEqual(2);

    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByText("Sensitive body text")).toBeNull();

    await user.click(screen.getByRole("button", { name: "हिन्दी" }));
    expect(
      screen.getByRole("heading", { level: 1, name: "सबूतों की तिजोरी" }),
    ).toBeTruthy();
  });

  it("previews only allowlisted photo/audio Blob URLs and keeps documents download-only", async () => {
    const user = userEvent.setup();
    const photo = makeMetadata("photo", "Photo item", PNG_BYTES.byteLength, {
      source: makeSource("photo.png", "image/png", PNG_BYTES.byteLength),
    });
    const audio = makeMetadata("audio", "Audio item", AUDIO_BYTES.byteLength, {
      source: makeSource("clip.mp3", "audio/mpeg", AUDIO_BYTES.byteLength),
    });
    const document = makeMetadata("document", "Document item", PDF_BYTES.byteLength, {
      source: makeSource("report.pdf", "application/octet-stream", PDF_BYTES.byteLength),
    });
    const handle = createEnv({
      initial: [
        { id: uuid(1), metadata: photo, content: PNG_BYTES },
        { id: uuid(2), metadata: audio, content: AUDIO_BYTES },
        { id: uuid(3), metadata: document, content: PDF_BYTES },
      ],
    });
    const openSpy = vi.spyOn(window, "open").mockImplementation(() => null);
    let downloadedName: string | null = null;
    const anchorClick = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(function (this: HTMLAnchorElement) {
        downloadedName = this.download;
      });

    const { container } = await renderReady(handle.env);

    await user.click(screen.getByRole("button", { name: "View: Document item" }));
    expect(
      await screen.findByRole("heading", { level: 2, name: "Document item" }),
    ).toBeTruthy();
    expect(screen.getByText(/Documents are not previewed inside the app/)).toBeTruthy();
    expect(screen.getByText(/A downloaded copy leaves the vault/)).toBeTruthy();
    expect(container.querySelector("iframe, embed, object, img, audio")).toBeNull();
    expect(createObjectURL).not.toHaveBeenCalled();
    expect(openSpy).not.toHaveBeenCalled();

    await user.click(screen.getByRole("button", { name: "Download a copy" }));
    expect(createObjectURL).toHaveBeenCalledTimes(1);
    expect(createdBlobTypes).toEqual(["application/octet-stream"]);
    expect(createdBlobTypes[0]).toBe("application/octet-stream");
    expect(downloadedName).toBe("report.pdf");
    expect(anchorClick).toHaveBeenCalledTimes(1);
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:mock-1");
    expect(openSpy).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Close" }));

    await user.click(screen.getByRole("button", { name: "View: Photo item" }));
    const image = await screen.findByRole("img", { name: "Photo item" });
    expect(image.getAttribute("src")).toBe("blob:mock-2");
    expect(createdBlobTypes[1]).toBe("image/png");
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:mock-2");

    await user.click(screen.getByRole("button", { name: "View: Audio item" }));
    expect(
      await screen.findByRole("heading", { level: 2, name: "Audio item" }),
    ).toBeTruthy();
    const audioElement = container.querySelector("audio");
    expect(audioElement?.getAttribute("src")).toBe("blob:mock-3");
    expect(audioElement?.getAttribute("controls")).not.toBeNull();
    expect(createdBlobTypes[2]).toBe("audio/mpeg");
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:mock-3");
  });

  it("confirms deletion, reports deletion errors, deletes unreadable records and manages focus", async () => {
    const user = userEvent.setup();
    const metadata = makeMetadata("text", "Delete me", 5, { note: "remove this" });
    const handle = createEnv({
      initial: [
        { id: uuid(10), metadata, content: encoder.encode("hello") },
        { id: uuid(11), metadata: null },
      ],
    });
    await renderReady(handle.env);

    expect(
      screen.getByRole("heading", { level: 3, name: "Could not open this item" }),
    ).toBeTruthy();
    expect(
      screen.queryByRole("button", { name: "View: Could not open this item" }),
    ).toBeNull();

    const removeSpy = vi.spyOn(handle.vault, "remove");
    removeSpy.mockRejectedValueOnce(new VaultError("quota"));

    const deleteButton = screen.getByRole("button", { name: "Delete: Delete me" });
    await user.click(deleteButton);
    const dialog = screen.getByRole("alertdialog");
    expect(within(dialog).getByText("Delete this evidence?")).toBeTruthy();
    expect(
      within(dialog).getByText(/does not guarantee secure physical erasure/),
    ).toBeTruthy();
    const cancel = within(dialog).getByRole("button", { name: "Cancel" });
    await waitFor(() => expect(document.activeElement).toBe(cancel));

    await user.click(cancel);
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(deleteButton));

    await user.click(deleteButton);
    const secondDialog = screen.getByRole("alertdialog");
    await user.click(within(secondDialog).getByRole("button", { name: "Delete" }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain(
      "The browser did not have enough free storage",
    );
    expect(
      screen.getByRole("heading", { level: 3, name: "Delete me" }),
    ).toBeTruthy();

    await user.click(within(secondDialog).getByRole("button", { name: "Delete" }));
    await waitFor(() =>
      expect(
        screen.queryByRole("heading", { level: 3, name: "Delete me" }),
      ).toBeNull(),
    );
    expect(handle.vault.removeCalls).toEqual([uuid(10)]);

    await user.click(
      screen.getByRole("button", { name: "Delete: Could not open this item" }),
    );
    const corruptDialog = screen.getByRole("alertdialog");
    await user.click(within(corruptDialog).getByRole("button", { name: "Delete" }));
    expect(
      await screen.findByText("Nothing is saved in the vault yet."),
    ).toBeTruthy();
    expect(handle.vault.removeCalls).toEqual([uuid(10), uuid(11)]);
    expect(handle.vault.entries).toHaveLength(0);
  });

  it("keeps drafts after a quota failure and shows a recoverable storage error", async () => {
    const user = userEvent.setup();
    const handle = createEnv();
    const listSpy = vi
      .spyOn(handle.vault, "list")
      .mockRejectedValueOnce(new VaultError("storage_unavailable"));
    render(<EvidenceVaultScreen environment={handle.env} />);

    expect(
      await screen.findByRole("heading", { name: "The vault could not be opened" }),
    ).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain(
      "This browser could not open encrypted storage",
    );
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByRole("heading", { level: 2, name: "Add evidence" });
    expect(handle.vault.listCalls).toBeGreaterThan(0);
    listSpy.mockRestore();

    const addSpy = vi
      .spyOn(handle.vault, "add")
      .mockRejectedValueOnce(new VaultError("quota"));
    await user.click(screen.getByRole("checkbox"));
    await user.type(screen.getByLabelText("Title"), "Keep my draft");
    await user.type(screen.getByLabelText("Your note"), "Draft body");
    await user.click(screen.getByRole("button", { name: "Save to vault" }));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain(
      "did not have enough free storage",
    );
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe(
      "Keep my draft",
    );
    expect((screen.getByLabelText("Your note") as HTMLTextAreaElement).value).toBe(
      "Draft body",
    );

    await user.click(screen.getByRole("button", { name: "Save to vault" }));
    expect(
      await screen.findByRole("heading", { level: 3, name: "Keep my draft" }),
    ).toBeTruthy();
    expect(addSpy).toHaveBeenCalledTimes(2);
  });

  it("clears drafts, selected files, acknowledgement and decrypted data when locked", async () => {
    const user = userEvent.setup();
    const handle = createEnv();
    const first = await renderReady(handle.env);

    await user.click(screen.getByRole("checkbox"));
    await user.type(screen.getByLabelText("Title"), "Private draft title");
    await user.type(screen.getByLabelText("Your note"), "Private draft body");
    await user.click(screen.getByRole("radio", { name: "Photo" }));
    await user.upload(
      screen.getByLabelText("Choose a photo"),
      new File([PNG_BYTES], "draft.png", { type: "image/png" }),
    );
    expect(screen.getByText(/Selected file: draft\.png/)).toBeTruthy();

    act(() => {
      handle.lock();
    });
    await screen.findByRole("heading", { name: "The vault is locked" });
    expect(screen.queryByLabelText("Title")).toBeNull();
    expect(screen.queryByText(/Private draft body/)).toBeNull();
    expect(screen.queryByText(/Selected file: draft\.png/)).toBeNull();
    expect(handle.vault.closeCalls).toBeGreaterThan(0);
    first.unmount();

    handle.unlock();
    const second = render(<EvidenceVaultScreen environment={handle.env} />);
    await screen.findByRole("heading", { level: 2, name: "Add evidence" });
    expect((screen.getByLabelText("Title") as HTMLInputElement).value).toBe("");
    expect((screen.getByLabelText("Your note") as HTMLTextAreaElement).value).toBe("");
    expect((screen.getByRole("checkbox") as HTMLInputElement).checked).toBe(false);
    await user.click(screen.getByRole("radio", { name: "Photo" }));
    expect(screen.getByText("No file chosen")).toBeTruthy();
    second.unmount();
  });

  it("revokes preview Blob URLs, clears metadata and zeroes retained document bytes on lock", async () => {
    const user = userEvent.setup();
    const photo = makeMetadata("photo", "Private photo", PNG_BYTES.byteLength, {
      source: makeSource("private.png", "image/png", PNG_BYTES.byteLength),
    });
    const photoHandle = createEnv({
      initial: [{ id: uuid(20), metadata: photo, content: PNG_BYTES }],
    });
    const first = await renderReady(photoHandle.env);
    await user.click(screen.getByRole("button", { name: "View: Private photo" }));
    expect(await screen.findByRole("img", { name: "Private photo" })).toBeTruthy();
    const photoContent = photoHandle.vault.lastReadContent!;
    expect(photoContent.every((byte) => byte === 0)).toBe(true);
    expect((await screen.findByRole("img")).getAttribute("src")).toBe("blob:mock-1");
    const photoCloses = photoHandle.vault.closeCalls;

    act(() => {
      photoHandle.lock();
    });
    await screen.findByRole("heading", { name: "The vault is locked" });
    expect(revokeObjectURL).toHaveBeenCalledWith("blob:mock-1");
    expect(screen.queryByRole("img")).toBeNull();
    expect(screen.queryByText("Private photo")).toBeNull();
    expect(photoHandle.vault.closeCalls).toBeGreaterThan(photoCloses);
    first.unmount();

    const documentMeta = makeMetadata("document", "Private document", PDF_BYTES.byteLength, {
      source: makeSource(
        "private.pdf",
        "application/octet-stream",
        PDF_BYTES.byteLength,
      ),
    });
    const documentHandle = createEnv({
      initial: [{ id: uuid(21), metadata: documentMeta, content: PDF_BYTES }],
    });
    const second = await renderReady(documentHandle.env);
    await user.click(screen.getByRole("button", { name: "View: Private document" }));
    expect(
      await screen.findByRole("heading", { level: 2, name: "Private document" }),
    ).toBeTruthy();
    const documentBytes = documentHandle.vault.lastReadContent!;
    expect(Array.from(documentBytes)).toEqual(Array.from(PDF_BYTES));

    act(() => {
      documentHandle.lock();
    });
    await screen.findByRole("heading", { name: "The vault is locked" });
    expect(documentBytes.every((byte) => byte === 0)).toBe(true);
    expect(screen.queryByText("Private document")).toBeNull();
    expect(screen.queryByRole("button", { name: "Download a copy" })).toBeNull();
    second.unmount();
  });

  it("closes storage synchronously on panic and clears open decrypted document bytes", async () => {
    const documentMeta = makeMetadata("document", "Panic document", PDF_BYTES.byteLength, {
      source: makeSource("panic.pdf", "application/octet-stream", PDF_BYTES.byteLength),
    });
    const handle = createEnv({
      initial: [{ id: uuid(30), metadata: documentMeta, content: PDF_BYTES }],
    });
    await renderReady(handle.env);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "View: Panic document" }));
    expect(
      await screen.findByRole("heading", { level: 2, name: "Panic document" }),
    ).toBeTruthy();
    const bytes = handle.vault.lastReadContent!;
    expect(bytes.some((byte) => byte !== 0)).toBe(true);
    const closesBefore = handle.vault.closeCalls;

    act(() => {
      handle.panic();
    });
    expect(handle.vault.closeCalls).toBeGreaterThan(closesBefore);
    expect(bytes.every((byte) => byte === 0)).toBe(true);
    await screen.findByRole("heading", { name: "The vault is locked" });
  });

  it("ignores a stale read result that resolves after lock and zeroes its bytes", async () => {
    const user = userEvent.setup();
    const metadata = makeMetadata("text", "Secret note", 10);
    const handle = createEnv({
      initial: [{ id: uuid(40), metadata, content: encoder.encode("old secret") }],
    });
    await renderReady(handle.env);
    const gate = deferred<EvidenceEntry>();
    const readSpy = vi.spyOn(handle.vault, "read").mockReturnValue(gate.promise);

    await user.click(screen.getByRole("button", { name: "View: Secret note" }));
    expect(screen.getByText("Opening evidence…")).toBeTruthy();
    act(() => {
      handle.lock();
    });
    await screen.findByRole("heading", { name: "The vault is locked" });

    const staleBytes = encoder.encode("stale decrypted body");
    await act(async () => {
      gate.resolve({
        id: uuid(40),
        metadata: makeMetadata("text", "Secret note", staleBytes.byteLength),
        content: staleBytes,
      });
      await Promise.resolve();
    });
    await waitFor(() => expect(staleBytes.every((byte) => byte === 0)).toBe(true));
    expect(screen.queryByText("Secret note")).toBeNull();
    expect(screen.queryByText("stale decrypted body")).toBeNull();
    expect(
      screen.getByRole("heading", { name: "The vault is locked" }),
    ).toBeTruthy();
    expect(readSpy).toHaveBeenCalledTimes(1);
  });

  it("ignores a stale list result that resolves after lock", async () => {
    const handle = createEnv();
    const gate = deferred<EvidenceSummary[]>();
    const listSpy = vi.spyOn(handle.vault, "list").mockReturnValueOnce(gate.promise);
    render(<EvidenceVaultScreen environment={handle.env} />);
    await waitFor(() => expect(listSpy).toHaveBeenCalledTimes(1));

    act(() => {
      handle.lock();
    });
    await screen.findByRole("heading", { name: "The vault is locked" });

    await act(async () => {
      gate.resolve([
        {
          id: uuid(50),
          metadata: makeMetadata("text", "Stale listed title", 5),
        },
      ]);
      await Promise.resolve();
    });
    expect(screen.queryByText("Stale listed title")).toBeNull();
    expect(
      screen.getByRole("heading", { name: "The vault is locked" }),
    ).toBeTruthy();
  });

  it("aborts and ignores a pending save when the vault locks", async () => {
    const user = userEvent.setup();
    const handle = createEnv();
    await renderReady(handle.env);
    const gate = deferred<EvidenceSummary>();
    const addSpy = vi.spyOn(handle.vault, "add").mockReturnValue(gate.promise);

    await user.click(screen.getByRole("checkbox"));
    await user.type(screen.getByLabelText("Title"), "Pending title");
    await user.type(screen.getByLabelText("Your note"), "Pending body");
    await user.click(screen.getByRole("button", { name: "Save to vault" }));
    await waitFor(() => expect(addSpy).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("button", { name: "Encrypting and saving…" })).toBeTruthy();
    const signal = addSpy.mock.calls[0]![1];
    expect(signal?.aborted).toBe(false);

    act(() => {
      handle.lock();
    });
    expect(signal?.aborted).toBe(true);
    await screen.findByRole("heading", { name: "The vault is locked" });

    await act(async () => {
      gate.resolve({
        id: uuid(60),
        metadata: makeMetadata("text", "Pending title", 12),
      });
      await Promise.resolve();
    });
    expect(screen.queryByText("Pending title")).toBeNull();
    expect(screen.queryByText("Pending body")).toBeNull();
    expect(
      screen.getByRole("heading", { name: "The vault is locked" }),
    ).toBeTruthy();
  });

  it("does not use network calls, Web Storage or console logging", async () => {
    const user = userEvent.setup();
    const fetchSpy = vi.fn(() => Promise.reject(new Error("network unavailable")));
    vi.stubGlobal("fetch", fetchSpy);
    const setItemSpy = vi.spyOn(Storage.prototype, "setItem");
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const consoleWarn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const handle = createEnv();
    await renderReady(handle.env);

    await user.click(screen.getByRole("checkbox"));
    await user.type(screen.getByLabelText("Title"), "Offline note");
    await user.type(screen.getByLabelText("Your note"), "No network needed");
    await user.click(screen.getByRole("button", { name: "Save to vault" }));
    await screen.findByRole("heading", { level: 3, name: "Offline note" });
    await user.click(screen.getByRole("button", { name: "View: Offline note" }));
    await screen.findByRole("heading", { level: 2, name: "Offline note" });
    await user.click(screen.getByRole("button", { name: "Close" }));

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(setItemSpy).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    expect(consoleError).not.toHaveBeenCalled();
    expect(consoleWarn).not.toHaveBeenCalled();
  });

  it("updates labels and the document language when switching to Hindi", async () => {
    const user = userEvent.setup();
    const handle = createEnv();
    await renderReady(handle.env);
    const toggle = screen.getByRole("button", { name: "हिन्दी" });
    await user.click(toggle);
    expect(screen.getByRole("button", { name: "हिन्दी" }).getAttribute("aria-pressed")).toBe(
      "true",
    );
    expect(
      screen.getByRole("heading", { level: 2, name: "सबूत जोड़ें" }),
    ).toBeTruthy();
  });
});
