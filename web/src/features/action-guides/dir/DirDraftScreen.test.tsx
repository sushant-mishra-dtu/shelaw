import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dirForm } from "../content";
import { DirDraftScreen } from "./DirDraftScreen";
import type { DirDraftApi } from "./draft";
import {
  DIR_LIMITS,
  DirError,
  appendRepeatRow,
  buildDirDraftDocument,
  createBlankDraft,
  setDraftFieldValue,
  type DirDraftContent,
  type DirDraftDocument,
} from "./model";
import type { DirDraftEnvironment } from "./useDirDraft";

function uuid(value: number): string {
  return `00000000-0000-4000-8000-${value.toString(16).padStart(12, "0")}`;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

class FakeDraftApi implements DirDraftApi {
  stored: DirDraftDocument | null;
  readonly savedDrafts: DirDraftDocument[] = [];
  loadCalls = 0;
  saveCalls = 0;
  clearCalls = 0;
  closeCalls = 0;
  loadError: DirError | null = null;
  nextSaveError: DirError | null = null;
  nextClearError: DirError | null = null;
  private tick = 2000;

  constructor(initial: DirDraftDocument | null = null) {
    this.stored = initial ? clone(initial) : null;
  }

  async load(signal?: AbortSignal): Promise<DirDraftDocument | null> {
    this.loadCalls += 1;
    if (signal?.aborted) throw new DirError("locked");
    if (this.loadError) {
      const error = this.loadError;
      this.loadError = null;
      throw error;
    }
    return this.stored ? clone(this.stored) : null;
  }

  async save(draft: DirDraftContent, signal?: AbortSignal): Promise<DirDraftDocument> {
    this.saveCalls += 1;
    if (signal?.aborted) throw new DirError("locked");
    if (this.nextSaveError) {
      const error = this.nextSaveError;
      this.nextSaveError = null;
      throw error;
    }
    const document = buildDirDraftDocument(draft, dirForm, DIR_LIMITS, (this.tick += 1));
    this.stored = clone(document);
    this.savedDrafts.push(clone(document));
    return clone(document);
  }

  async clear(signal?: AbortSignal): Promise<void> {
    this.clearCalls += 1;
    if (signal?.aborted) throw new DirError("locked");
    if (this.nextClearError) {
      const error = this.nextClearError;
      this.nextClearError = null;
      throw error;
    }
    this.stored = null;
  }

  close(): void {
    this.closeCalls += 1;
  }
}

interface EnvHandle {
  env: DirDraftEnvironment;
  vault: FakeDraftApi;
  lock(): void;
  panic(): void;
  unlock(): void;
}

function createEnv(
  options: {
    initial?: DirDraftDocument | null;
    hasPasscode?: boolean;
    unlocked?: boolean;
  } = {},
): EnvHandle {
  const vault = new FakeDraftApi(options.initial ?? null);
  const hasPasscode = options.hasPasscode ?? true;
  let unlocked = options.unlocked ?? true;
  const lockListeners = new Set<() => void>();
  const panicListeners = new Set<() => void | Promise<void>>();

  const env: DirDraftEnvironment = {
    vault,
    hasPasscode: () => hasPasscode,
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

function makeSeedDocument(lastStepId = "review"): DirDraftDocument {
  let nextId = 1;
  let draft = createBlankDraft(dirForm, () => uuid(nextId++));
  const firstRespondent = draft.sections.respondents;
  const firstIncident = draft.sections.incidents;
  if (firstRespondent?.kind !== "repeat" || firstIncident?.kind !== "repeat") {
    throw new Error("expected repeat sections");
  }
  const firstRespondentId = firstRespondent.rows[0]!.id;
  const firstIncidentId = firstIncident.rows[0]!.id;

  draft = setDraftFieldValue(draft, "complainant", "name", "Asha");
  draft = setDraftFieldValue(draft, "complainant", "age", "31");
  draft = setDraftFieldValue(
    draft,
    "complainant",
    "present_address",
    "Safe shelter, Delhi",
  );

  const secondRespondent = uuid(50);
  draft = setDraftFieldValue(
    draft,
    "respondents",
    "name",
    "First person",
    firstRespondentId,
  );
  draft = appendRepeatRow(draft, "respondents", secondRespondent);
  draft = setDraftFieldValue(
    draft,
    "respondents",
    "name",
    "Second person",
    secondRespondent,
  );

  draft = setDraftFieldValue(
    draft,
    "incidents",
    "physical",
    "Bodily hurt",
    firstIncidentId,
  );
  draft = setDraftFieldValue(
    draft,
    "incidents",
    "sexual",
    ["forced_intercourse"],
    firstIncidentId,
  );
  draft = setDraftFieldValue(
    draft,
    "incidents",
    "verbal_emotional",
    ["ridicule"],
    firstIncidentId,
  );
  draft = setDraftFieldValue(
    draft,
    "incidents",
    "economic",
    ["no_maintenance"],
    firstIncidentId,
  );
  draft = setDraftFieldValue(draft, "documents", "list", ["mlc"]);
  draft = setDraftFieldValue(draft, "orders", "wanted", ["protection", "compensation"]);
  draft = { ...draft, lastStepId };

  return buildDirDraftDocument(draft, dirForm, DIR_LIMITS, 1500);
}

async function renderReady(env: DirDraftEnvironment) {
  const result = render(<DirDraftScreen environment={env} />);
  await screen.findByRole("heading", { level: 2, name: "Before you begin" });
  return result;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("DirDraftScreen", () => {
  it("shows setup guidance for missing passcode or locked app without reading drafts", async () => {
    const noPasscode = createEnv({ hasPasscode: false, unlocked: false });
    const first = render(<DirDraftScreen environment={noPasscode.env} />);
    expect(
      await screen.findByRole("heading", { name: "Set a passcode first" }),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: "Go to Safety" }).getAttribute("href")).toBe(
      "/safety",
    );
    expect(noPasscode.vault.loadCalls).toBe(0);
    expect(noPasscode.vault.closeCalls).toBeGreaterThan(0);
    first.unmount();

    const locked = createEnv({ unlocked: false });
    render(<DirDraftScreen environment={locked.env} />);
    expect(
      await screen.findByRole("heading", { name: "The draft is locked" }),
    ).toBeTruthy();
    expect(locked.vault.loadCalls).toBe(0);
    expect(locked.vault.closeCalls).toBeGreaterThan(0);
  });

  it("shows preparation warning, disclaimer, canonical context and sources", async () => {
    const handle = createEnv();
    await renderReady(handle.env);

    expect(
      screen.getByRole("heading", {
        name: "Preparation draft only. This app does not file or submit a Domestic Incident Report.",
      }),
    ).toBeTruthy();
    expect(screen.getByTestId("dir-disclaimer").textContent).toBe(
      "This is legal information, not legal advice.",
    );
    expect(screen.getByText(/Drafts stay in this browser, encrypted/)).toBeTruthy();
    expect(
      screen.getByText(
        /A Protection Officer or a registered service provider makes this report/,
      ),
    ).toBeTruthy();
    expect(screen.getByText(/The Protection Officer prepares it/)).toBeTruthy();
    expect(screen.getByText(/Tell her she can also start a criminal case/)).toBeTruthy();
    expect(screen.getByText(/Sign or put your thumb impression only on the final paper/)).toBeTruthy();
    expect(document.querySelector('[data-source-badge="PWDVA-9"]')).toBeTruthy();
    expect(document.querySelector('[data-source-card="PWDVR-FORM-I"]')).toBeTruthy();
    expect(screen.queryByRole("button", { name: /print|export|submit|upload|PDF/i })).toBeNull();

    await userEvent.setup().click(screen.getByRole("button", { name: "Start draft" }));
    expect(
      await screen.findByRole("heading", { name: "1. About you" }),
    ).toBeTruthy();
    expect(screen.getByLabelText("Age").getAttribute("type")).toBe("number");
    expect(screen.getByLabelText("Phone number, if any").getAttribute("type")).toBe("tel");
    expect(document.querySelector('[data-source-badge="PWDVR-FORM-I"]')).toBeTruthy();
  });

  it("saves explicitly and on step transitions, not while typing, and handles repeat rows", async () => {
    const user = userEvent.setup();
    const handle = createEnv();
    await renderReady(handle.env);

    expect(screen.getByRole("status").textContent).toBe("Not saved yet");
    await user.click(screen.getByRole("button", { name: "Start draft" }));
    await screen.findByRole("heading", { name: "1. About you" });
    expect(handle.vault.saveCalls).toBe(1);
    expect(handle.vault.savedDrafts[0]?.lastStepId).toBe("section:complainant");

    await user.type(screen.getByLabelText("Name"), "Asha");
    expect(handle.vault.saveCalls).toBe(1);
    expect(screen.getByRole("status").textContent).toBe("Unsaved changes");

    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toBe(
        "Saved in this browser (encrypted)",
      ),
    );
    expect(handle.vault.saveCalls).toBe(2);
    expect(handle.vault.stored?.sections.complainant).toEqual({
      kind: "single",
      values: { name: "Asha" },
    });

    await user.type(screen.getByLabelText("Phone number, if any"), "9876543210");
    await user.click(screen.getByRole("button", { name: "Next" }));
    await screen.findByRole("heading", {
      name: "2. The person or people who hurt you",
    });
    expect(handle.vault.saveCalls).toBe(3);
    expect(handle.vault.savedDrafts[2]?.lastStepId).toMatch(/^row:respondents:/);
    expect(screen.getByText("Person 1 of 1")).toBeTruthy();
    await user.type(screen.getByLabelText("Name"), "First person");

    await user.click(screen.getByRole("button", { name: "Add another person" }));
    expect(screen.getByText("Person 2 of 2")).toBeTruthy();
    expect(handle.vault.saveCalls).toBe(4);
    await user.type(screen.getByLabelText("Name"), "Second person");
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(handle.vault.saveCalls).toBe(5));
    expect(handle.vault.stored?.sections.respondents).toEqual({
      kind: "repeat",
      rows: [
        { id: expect.stringMatching(/^[0-9a-f-]{36}$/i), values: { name: "First person" } },
        {
          id: expect.stringMatching(/^[0-9a-f-]{36}$/i),
          values: { name: "Second person" },
        },
      ],
    });

    await user.click(screen.getByRole("button", { name: "Remove this person" }));
    expect(screen.getByText("Person 1 of 1")).toBeTruthy();
    expect(handle.vault.saveCalls).toBe(6);
    const savedRespondents = handle.vault.stored?.sections.respondents;
    expect(savedRespondents?.kind).toBe("repeat");
    if (savedRespondents?.kind === "repeat") {
      expect(savedRespondents.rows).toHaveLength(1);
      expect(savedRespondents.rows[0]?.values).toEqual({ name: "First person" });
    }
    expect(handle.vault.saveCalls).toBeLessThan(10);
  });

  it("keeps answers after a save failure and allows retry", async () => {
    const user = userEvent.setup();
    const handle = createEnv();
    await renderReady(handle.env);
    await user.click(screen.getByRole("button", { name: "Start draft" }));
    await screen.findByRole("heading", { name: "1. About you" });

    await user.type(screen.getByLabelText("Name"), "Keep this answer");
    handle.vault.nextSaveError = new DirError("quota");
    await user.click(screen.getByRole("button", { name: "Save draft" }));

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("did not have enough free storage");
    expect((screen.getByLabelText("Name") as HTMLInputElement).value).toBe(
      "Keep this answer",
    );
    expect(screen.getByRole("status").textContent).toBe("Unsaved changes");

    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() =>
      expect(screen.getByRole("status").textContent).toBe(
        "Saved in this browser (encrypted)",
      ),
    );
    expect(screen.queryByRole("alert")).toBeNull();
    expect(handle.vault.stored?.sections.complainant).toEqual({
      kind: "single",
      values: { name: "Keep this answer" },
    });
  });

  it("reviews saved answers with edit links and checklist controls", async () => {
    const user = userEvent.setup();
    const handle = createEnv({ initial: makeSeedDocument() });
    await renderReady(handle.env);
    expect(screen.getByRole("status").textContent).toBe("Saved in this browser (encrypted)");

    await user.click(screen.getByRole("button", { name: "Continue saved draft" }));
    expect(
      await screen.findByRole("heading", { name: "Review your draft" }),
    ).toBeTruthy();
    expect(screen.getByText(/preparation draft, not an officially filed/)).toBeTruthy();
    expect(screen.getByText("Asha")).toBeTruthy();
    expect(screen.getByText("Safe shelter, Delhi")).toBeTruthy();
    expect(screen.getByText("First person")).toBeTruthy();
    expect(screen.getByText("Second person")).toBeTruthy();
    expect(screen.getByText("Protection order (section 18)")).toBeTruthy();
    expect(screen.getByText("Compensation (section 22)")).toBeTruthy();
    expect(screen.getByText("Forced sexual intercourse")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Edit About you" })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "Edit What happened — Incident 1" }),
    ).toBeTruthy();

    await user.click(
      screen.getByRole("button", { name: "Edit What happened — Incident 1" }),
    );
    expect(
      await screen.findByRole("heading", { name: "4. What happened" }),
    ).toBeTruthy();
    expect(screen.getByText("Incident 1 of 1")).toBeTruthy();
    const forced = screen.getByRole("checkbox", { name: "Forced sexual intercourse" });
    expect((forced as HTMLInputElement).checked).toBe(true);
    const other = screen.getByRole("checkbox", {
      name: "Any other act that degrades or humiliates",
    });
    expect((other as HTMLInputElement).checked).toBe(false);
    await user.click(other);
    expect(screen.getByRole("status").textContent).toBe("Unsaved changes");
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(handle.vault.saveCalls).toBeGreaterThan(1));
    const incidents = handle.vault.stored?.sections.incidents;
    expect(incidents?.kind).toBe("repeat");
    if (incidents?.kind === "repeat") {
      expect(incidents.rows[0]?.values.sexual).toEqual([
        "forced_intercourse",
        "other_degrading",
      ]);
    }
  });

  it("skips questions, goes back, and confirms clearing saved drafts", async () => {
    const user = userEvent.setup();
    const handle = createEnv();
    await renderReady(handle.env);
    await user.click(screen.getByRole("button", { name: "Start draft" }));
    await screen.findByRole("heading", { name: "1. About you" });
    expect(screen.getByText(/only how this preparation draft works/)).toBeTruthy();

    await user.click(screen.getByRole("button", { name: "Skip for now" }));
    await screen.findByRole("heading", {
      name: "2. The person or people who hurt you",
    });
    expect(handle.vault.saveCalls).toBe(2);
    await user.click(screen.getByRole("button", { name: "Back" }));
    await screen.findByRole("heading", { name: "1. About you" });
    expect(handle.vault.saveCalls).toBe(3);

    const clearTrigger = screen.getByRole("button", { name: "Clear draft" });
    await user.click(clearTrigger);
    const dialog = await screen.findByRole("alertdialog");
    expect(within(dialog).getByText(/cannot be undone/)).toBeTruthy();
    await waitFor(() =>
      expect(document.activeElement).toBe(within(dialog).getByRole("button", { name: "Cancel" })),
    );
    await user.click(within(dialog).getByRole("button", { name: "Cancel" }));
    expect(screen.queryByRole("alertdialog")).toBeNull();
    await waitFor(() => expect(document.activeElement).toBe(clearTrigger));

    await user.click(clearTrigger);
    const secondDialog = await screen.findByRole("alertdialog");
    await user.click(within(secondDialog).getByRole("button", { name: "Clear draft" }));
    await screen.findByRole("heading", { name: "Before you begin" });
    expect(handle.vault.clearCalls).toBe(1);
    expect(handle.vault.stored).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("Not saved yet");
    expect(screen.getByRole("button", { name: "Start draft" })).toBeTruthy();
  });

  it("shows recoverable storage and unreadable-draft states", async () => {
    const user = userEvent.setup();
    const handle = createEnv();
    handle.vault.loadError = new DirError("storage_unavailable");
    render(<DirDraftScreen environment={handle.env} />);

    expect(
      await screen.findByRole("heading", { name: "Your saved draft could not be opened" }),
    ).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain(
      "could not open encrypted storage",
    );
    handle.vault.loadError = null;
    await user.click(screen.getByRole("button", { name: "Try again" }));
    await screen.findByRole("heading", { name: "Before you begin" });
    expect(handle.vault.loadCalls).toBe(2);

    cleanup();
    const corrupt = createEnv();
    corrupt.vault.loadError = new DirError("corrupt");
    render(<DirDraftScreen environment={corrupt.env} />);
    expect(
      await screen.findByRole("heading", { name: "Saved draft could not be opened" }),
    ).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toContain("damaged");
    await user.click(screen.getByRole("button", { name: "Clear draft" }));
    const dialog = await screen.findByRole("alertdialog");
    await user.click(within(dialog).getByRole("button", { name: "Clear draft" }));
    await screen.findByRole("heading", { name: "Before you begin" });
    expect(corrupt.vault.clearCalls).toBe(1);
  });

  it("aborts and clears answers on lock, ignores stale saves and resets on unlock", async () => {
    const user = userEvent.setup();
    const handle = createEnv();
    const first = await renderReady(handle.env);
    await user.click(screen.getByRole("button", { name: "Start draft" }));
    await screen.findByRole("heading", { name: "1. About you" });
    await user.type(screen.getByLabelText("Name"), "Secret answer");

    const gate = deferred<DirDraftDocument>();
    let signal: AbortSignal | undefined;
    const saveSpy = vi
      .spyOn(handle.vault, "save")
      .mockImplementation(async (_draft, providedSignal) => {
        signal = providedSignal;
        return gate.promise;
      });
    await user.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(saveSpy).toHaveBeenCalledTimes(1));
    expect(screen.getByRole("status").textContent).toBe(
      "Encrypting and saving…",
    );
    expect(signal?.aborted).toBe(false);
    const closesBefore = handle.vault.closeCalls;

    act(() => {
      handle.lock();
    });
    expect(signal?.aborted).toBe(true);
    expect(handle.vault.closeCalls).toBeGreaterThan(closesBefore);
    await screen.findByRole("heading", { name: "The draft is locked" });
    expect(screen.queryByText("Secret answer")).toBeNull();
    expect(screen.queryByLabelText("Name")).toBeNull();

    await act(async () => {
      gate.resolve(makeSeedDocument());
      await Promise.resolve();
    });
    expect(
      screen.getByRole("heading", { name: "The draft is locked" }),
    ).toBeTruthy();
    expect(screen.queryByText("Secret answer")).toBeNull();
    first.unmount();

    handle.unlock();
    const second = render(<DirDraftScreen environment={handle.env} />);
    await screen.findByRole("heading", { name: "Before you begin" });
    expect(screen.queryByDisplayValue("Secret answer")).toBeNull();
    second.unmount();
  });

  it("ignores a stale load result and closes storage synchronously on panic", async () => {
    const handle = createEnv();
    const gate = deferred<DirDraftDocument>();
    const loadSpy = vi.spyOn(handle.vault, "load").mockReturnValueOnce(gate.promise);
    const first = render(<DirDraftScreen environment={handle.env} />);
    await waitFor(() => expect(loadSpy).toHaveBeenCalledTimes(1));

    act(() => {
      handle.lock();
    });
    await screen.findByRole("heading", { name: "The draft is locked" });
    await act(async () => {
      gate.resolve(makeSeedDocument());
      await Promise.resolve();
    });
    expect(screen.queryByText("Asha")).toBeNull();
    expect(screen.getByRole("heading", { name: "The draft is locked" })).toBeTruthy();
    first.unmount();

    handle.unlock();
    const second = await renderReady(handle.env);
    await userEvent.setup().click(screen.getByRole("button", { name: "Start draft" }));
    await screen.findByRole("heading", { name: "1. About you" });
    await userEvent.setup().type(screen.getByLabelText("Name"), "Panic secret");
    const closesBefore = handle.vault.closeCalls;
    act(() => {
      handle.panic();
    });
    expect(handle.vault.closeCalls).toBeGreaterThan(closesBefore);
    await screen.findByRole("heading", { name: "The draft is locked" });
    expect(screen.queryByDisplayValue("Panic secret")).toBeNull();
    second.unmount();
  });

  it("resets review and step state on lock and updates Hindi interface and canonical text", async () => {
    const user = userEvent.setup();
    const handle = createEnv({ initial: makeSeedDocument("section:complainant") });
    const first = await renderReady(handle.env);
    expect(screen.getByRole("button", { name: "Continue saved draft" })).toBeTruthy();
    await user.click(screen.getByRole("button", { name: "Review saved draft" }));
    await screen.findByRole("heading", { name: "Review your draft" });
    act(() => {
      handle.lock();
    });
    await screen.findByRole("heading", { name: "The draft is locked" });
    first.unmount();

    handle.unlock();
    const second = await renderReady(handle.env);
    expect(screen.queryByText("Review your draft")).toBeNull();
    await user.click(screen.getByRole("button", { name: "हिन्दी" }));
    expect(
      screen.getByRole("heading", { level: 1, name: "घरेलू घटना रिपोर्ट (फ़ॉर्म I)" }),
    ).toBeTruthy();
    expect(screen.getByRole("heading", { name: "शुरू करने से पहले" })).toBeTruthy();
    expect(screen.getByRole("button", { name: "सहेजा हुआ मसौदा जारी रखें" })).toBeTruthy();
    expect(screen.getByTestId("dir-disclaimer").textContent).toBe(
      "यह कानूनी जानकारी है, कानूनी सलाह नहीं।",
    );
    second.unmount();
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

    await user.click(screen.getByRole("button", { name: "Start draft" }));
    await screen.findByRole("heading", { name: "1. About you" });
    await user.type(screen.getByLabelText("Name"), "Offline answer");
    fireEvent.click(screen.getByRole("button", { name: "Save draft" }));
    await waitFor(() => expect(handle.vault.saveCalls).toBeGreaterThanOrEqual(2));

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(setItemSpy).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);
    expect(sessionStorage.length).toBe(0);
    expect(consoleError).not.toHaveBeenCalled();
    expect(consoleWarn).not.toHaveBeenCalled();
  });
});
