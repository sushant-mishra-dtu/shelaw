import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dirForm } from "../content";
import type { DirFormContent, Lang } from "../content/types";
import {
  DIR_LIMITS,
  DirError,
  appendRepeatRow,
  buildDirDraftDocument,
  createBlankDraft,
  setDraftFieldValue,
  type DirDraftContent,
  type DirDraftDocument,
} from "../dir/model";
import { VaultError, type EvidenceEntry, type EvidenceMetadata, type EvidenceSummary } from "../vault/model";
import { DossierScreen } from "./DossierScreen";
import type { DossierGenerateInput, DossierGenerationRun } from "./generate";
import { DOSSIER_ERROR_MESSAGES, DOSSIER_LABELS as L } from "./labels";
import { DossierError, collectDossierSources } from "./model";
import { downloadDossierBlob, type DossierEnvironment } from "./useDossier";

const encoder = new TextEncoder();
const NOW = new Date(2026, 11, 24, 12, 0, 0).getTime();
const ADDED_AT = new Date(2026, 11, 20, 10, 0, 0).getTime();

const TEXT_ID = uuid(101);
const PHOTO_ID = uuid(102);
const DOCUMENT_ID = uuid(103);
const AUDIO_ID = uuid(104);
const BROKEN_ID = uuid(105);

const FULL_ADDRESS = "  Safe shelter\n\nDelhi  ";

function uuid(value: number): string {
  return `00000000-0000-4000-8000-${value.toString(16).padStart(12, "0")}`;
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value)) as T;
}

interface Deferred<T> {
  promise: Promise<T>;
  resolve(value: T | PromiseLike<T>): void;
  reject(reason?: unknown): void;
}

function createDeferred<T>(): Deferred<T> {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

interface DossierResult {
  blob: Blob;
  filename: string;
  byteLength: number;
}

function successResult(label: string): DossierResult {
  const bytes = encoder.encode(`%PDF-1.4 ${label}`);
  const blob = new Blob([bytes], { type: "application/pdf" });
  return {
    blob,
    filename: "shelaw-preparation-dossier-2026-12-24.pdf",
    byteLength: blob.size,
  };
}

interface PendingRun {
  run: DossierGenerationRun;
  cancel: ReturnType<typeof vi.fn>;
  resolve(result: DossierResult): void;
  reject(reason?: unknown): void;
}

function createPendingRun(): PendingRun {
  const deferred = createDeferred<DossierResult>();
  const cancel = vi.fn();
  return {
    run: { promise: deferred.promise, cancel },
    cancel,
    resolve: deferred.resolve,
    reject: deferred.reject,
  };
}

class FakeDraftApi {
  stored: DirDraftDocument | null;
  loadError: unknown = null;
  nextLoad: Promise<DirDraftDocument | null> | null = null;
  loadCalls = 0;
  closeCalls = 0;

  constructor(initial: DirDraftDocument | null = null) {
    this.stored = initial ? clone(initial) : null;
  }

  async load(): Promise<DirDraftDocument | null> {
    this.loadCalls += 1;
    if (this.nextLoad) {
      const pending = this.nextLoad;
      this.nextLoad = null;
      return pending;
    }
    if (this.loadError) {
      const error = this.loadError;
      this.loadError = null;
      throw error;
    }
    return this.stored ? clone(this.stored) : null;
  }

  close(): void {
    this.closeCalls += 1;
  }
}

class FakeVault {
  summaries: EvidenceSummary[];
  listError: unknown = null;
  readError: unknown = null;
  listCalls = 0;
  readCalls = 0;
  closeCalls = 0;

  constructor(summaries: EvidenceSummary[] = []) {
    this.summaries = summaries;
  }

  async list(): Promise<EvidenceSummary[]> {
    this.listCalls += 1;
    if (this.listError) {
      const error = this.listError;
      this.listError = null;
      throw error;
    }
    return this.summaries;
  }

  async read(): Promise<EvidenceEntry> {
    this.readCalls += 1;
    if (this.readError) throw this.readError;
    throw new VaultError("not_found");
  }

  close(): void {
    this.closeCalls += 1;
  }
}

interface CreateEnvOptions {
  draft?: DirDraftDocument | null;
  draftLoadError?: unknown;
  summaries?: EvidenceSummary[];
  vaultListError?: unknown;
  hasPasscode?: boolean;
  unlocked?: boolean;
  now?: number;
  startGeneration?: (input: DossierGenerateInput) => DossierGenerationRun;
  download?: (blob: Blob, filename: string) => void;
}

interface EnvHandle {
  env: DossierEnvironment;
  draft: FakeDraftApi;
  vault: FakeVault;
  inputs: DossierGenerateInput[];
  runs: DossierGenerationRun[];
  downloadAttempts: { blob: Blob; filename: string }[];
  lockListeners: Set<() => void>;
  panicListeners: Set<() => void | Promise<void>>;
  dirLostListeners: Set<() => void>;
  evidenceLostListeners: Set<() => void>;
  setStartGeneration(fn: (input: DossierGenerateInput) => DossierGenerationRun): void;
  setDownload(fn: (blob: Blob, filename: string) => void): void;
  lock(): void;
  unlock(): void;
  panic(): void;
  loseDirStorage(): void;
  loseEvidenceStorage(): void;
}

function createEnv(options: CreateEnvOptions = {}): EnvHandle {
  const draft = new FakeDraftApi(options.draft === undefined ? makeSeedDocument() : options.draft);
  if (options.draftLoadError !== undefined) draft.loadError = options.draftLoadError;
  const vault = new FakeVault(options.summaries ?? makeSummaries());
  if (options.vaultListError !== undefined) vault.listError = options.vaultListError;

  const hasPasscode = options.hasPasscode ?? true;
  let unlocked = options.unlocked ?? true;
  const lockListeners = new Set<() => void>();
  const panicListeners = new Set<() => void | Promise<void>>();
  const dirLostListeners = new Set<() => void>();
  const evidenceLostListeners = new Set<() => void>();
  const inputs: DossierGenerateInput[] = [];
  const runs: DossierGenerationRun[] = [];
  const downloadAttempts: { blob: Blob; filename: string }[] = [];

  let startGenerationImpl: (input: DossierGenerateInput) => DossierGenerationRun =
    options.startGeneration ??
    (() => ({
      promise: Promise.resolve(successResult("default")),
      cancel: vi.fn(),
    }));
  let downloadImpl: (blob: Blob, filename: string) => void =
    options.download ??
    ((blob, filename) => {
      downloadAttempts.push({ blob, filename });
    });

  const env: DossierEnvironment = {
    dirDraft: draft,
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
    subscribeDirConnectionLost: (listener) => {
      dirLostListeners.add(listener);
      return () => dirLostListeners.delete(listener);
    },
    subscribeEvidenceConnectionLost: (listener) => {
      evidenceLostListeners.add(listener);
      return () => evidenceLostListeners.delete(listener);
    },
    startGeneration: (input) => {
      inputs.push(input);
      const run = startGenerationImpl(input);
      runs.push(run);
      return run;
    },
    now: () => options.now ?? NOW,
    download: (blob, filename) => {
      downloadImpl(blob, filename);
    },
  };

  return {
    env,
    draft,
    vault,
    inputs,
    runs,
    downloadAttempts,
    lockListeners,
    panicListeners,
    dirLostListeners,
    evidenceLostListeners,
    setStartGeneration(fn) {
      startGenerationImpl = fn;
    },
    setDownload(fn) {
      downloadImpl = fn;
    },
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
    loseDirStorage() {
      for (const listener of [...dirLostListeners]) listener();
    },
    loseEvidenceStorage() {
      for (const listener of [...evidenceLostListeners]) listener();
    },
  };
}

function makeSeedDocument(): DirDraftDocument {
  let nextId = 1;
  let draft: DirDraftContent = createBlankDraft(dirForm, () => uuid(nextId++));
  const respondents = draft.sections.respondents;
  const incidents = draft.sections.incidents;
  if (respondents?.kind !== "repeat" || incidents?.kind !== "repeat") {
    throw new Error("expected repeat sections");
  }
  const firstRespondentId = respondents.rows[0]!.id;
  const firstIncidentId = incidents.rows[0]!.id;
  const secondRespondentId = uuid(50);

  draft = setDraftFieldValue(draft, "complainant", "name", "Asha");
  draft = setDraftFieldValue(draft, "complainant", "present_address", FULL_ADDRESS);
  draft = setDraftFieldValue(draft, "complainant", "phone", "   ");
  draft = setDraftFieldValue(
    draft,
    "respondents",
    "name",
    "First person",
    firstRespondentId,
  );
  draft = appendRepeatRow(draft, "respondents", secondRespondentId);
  draft = setDraftFieldValue(
    draft,
    "respondents",
    "name",
    "Later person",
    secondRespondentId,
  );
  draft = setDraftFieldValue(
    draft,
    "respondents",
    "relationship",
    "Brother",
    secondRespondentId,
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
  draft = setDraftFieldValue(draft, "orders", "wanted", [
    "compensation",
    "protection",
  ]);
  return buildDirDraftDocument(draft, dirForm, DIR_LIMITS, 1500);
}

function metadata(
  kind: EvidenceMetadata["kind"],
  title: string,
  overrides: Partial<EvidenceMetadata> = {},
): EvidenceMetadata {
  return {
    schema: 1,
    kind,
    title,
    addedAt: ADDED_AT,
    contentBytes: 12,
    ...overrides,
  };
}

function makeSummaries(): EvidenceSummary[] {
  return [
    {
      id: TEXT_ID,
      metadata: metadata("text", "Diary", {
        contentBytes: 128,
        note: "Written on 24 Dec",
      }),
    },
    {
      id: PHOTO_ID,
      metadata: metadata("photo", "Injury photo", {
        contentBytes: 2048,
        source: { fileName: "injury.jpg", mime: "image/jpeg", bytes: 2048 },
      }),
    },
    {
      id: DOCUMENT_ID,
      metadata: metadata("document", "FIR copy", {
        contentBytes: 4096,
        note: "Keep original",
        source: {
          fileName: "fir.pdf",
          mime: "application/octet-stream",
          bytes: 4096,
        },
      }),
    },
    {
      id: AUDIO_ID,
      metadata: metadata("audio", "Call recording", {
        contentBytes: 8192,
        source: { fileName: "call.m4a", mime: "audio/mp4", bytes: 8192 },
      }),
    },
    { id: BROKEN_ID, metadata: null },
  ];
}

function makePhotoSummaries(count: number): EvidenceSummary[] {
  return Array.from({ length: count }, (_, index) => ({
    id: uuid(200 + index),
    metadata: metadata("photo", `Photo ${index + 1}`, {
      contentBytes: 1024,
      source: {
        fileName: `photo-${index + 1}.jpg`,
        mime: "image/jpeg",
        bytes: 1024,
      },
    }),
  }));
}

async function renderReady(
  options: CreateEnvOptions = {},
  renderOptions: { initialLang?: Lang; content?: DirFormContent } = {},
) {
  const handle = createEnv(options);
  const result = render(
    <DossierScreen
      environment={handle.env}
      initialLang={renderOptions.initialLang}
      content={renderOptions.content}
    />,
  );
  const lang = renderOptions.initialLang ?? "en";
  await screen.findByRole("heading", { name: L.dirHeading[lang] });
  return { handle, ...result };
}

function sectionForHeading(name: string): HTMLElement {
  const heading = screen.getByRole("heading", { name });
  const section = heading.closest("section");
  if (!section) throw new Error(`missing section for heading ${name}`);
  return section;
}

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("DossierScreen setup and loading", () => {
  it("shows setup guidance for missing passcode or locked app without reading saved data", async () => {
    const noPasscode = createEnv({ hasPasscode: false, unlocked: false });
    const first = render(<DossierScreen environment={noPasscode.env} />);
    expect(
      await screen.findByRole("heading", { name: L.noPasscodeTitle.en }),
    ).toBeTruthy();
    expect(screen.getByRole("link", { name: L.setPasscode.en }).getAttribute("href")).toBe(
      "/safety",
    );
    expect(noPasscode.draft.loadCalls).toBe(0);
    expect(noPasscode.vault.listCalls).toBe(0);
    first.unmount();

    const locked = createEnv({ unlocked: false });
    render(<DossierScreen environment={locked.env} />);
    expect(
      await screen.findByRole("heading", { name: L.lockedTitle.en }),
    ).toBeTruthy();
    expect(locked.draft.loadCalls).toBe(0);
    expect(locked.vault.listCalls).toBe(0);
  });

  it("shows a loading state while saved draft and evidence are opened", async () => {
    const handle = createEnv();
    const pendingLoad = createDeferred<DirDraftDocument | null>();
    handle.draft.nextLoad = pendingLoad.promise;

    render(<DossierScreen environment={handle.env} />);
    expect(await screen.findByText(L.loading.en)).toBeTruthy();
    expect(screen.getByTestId("dossier-disclaimer").textContent).toBe(
      dirForm.disclaimer.en,
    );
    expect(screen.queryByRole("heading", { name: L.dirHeading.en })).toBeNull();

    await act(async () => {
      pendingLoad.resolve(makeSeedDocument());
    });
    expect(
      await screen.findByRole("heading", { name: L.dirHeading.en }),
    ).toBeTruthy();
    expect(screen.queryByText(L.loading.en)).toBeNull();
  });

  it("shows recovery when storage cannot be opened and retries on request", async () => {
    const handle = createEnv({ draftLoadError: new DirError("storage_unavailable") });
    render(<DossierScreen environment={handle.env} />);
    expect(
      await screen.findByRole("heading", { name: L.storageErrorTitle.en }),
    ).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toBe(
      DOSSIER_ERROR_MESSAGES.storage_unavailable.en,
    );
    expect(handle.draft.loadCalls).toBe(1);
    expect(handle.vault.listCalls).toBe(0);

    await userEvent.setup().click(screen.getByRole("button", { name: L.retry.en }));
    expect(
      await screen.findByRole("heading", { name: L.dirHeading.en }),
    ).toBeTruthy();
    expect(handle.draft.loadCalls).toBe(2);
    expect(handle.vault.listCalls).toBe(1);
  });

  it("shows recovery when evidence list cannot be opened", async () => {
    const handle = createEnv({ vaultListError: new VaultError("storage_unavailable") });
    render(<DossierScreen environment={handle.env} />);
    expect(
      await screen.findByRole("heading", { name: L.storageErrorTitle.en }),
    ).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toBe(
      DOSSIER_ERROR_MESSAGES.storage_unavailable.en,
    );
    expect(handle.draft.loadCalls).toBe(1);
    expect(handle.vault.listCalls).toBe(1);
  });

  it.each(["corrupt", "incompatible"] as const)(
    "shows a draft problem for a %s draft and still allows evidence-only preparation",
    async (problem) => {
      const handle = createEnv({ draftLoadError: new DirError(problem) });
      const user = userEvent.setup();
      render(<DossierScreen environment={handle.env} />);

      expect(
        await screen.findByRole("heading", { name: L.draftUnreadableTitle.en }),
      ).toBeTruthy();
      expect(screen.getByText(L.draftUnreadableBody.en)).toBeTruthy();
      expect(screen.getByText(problem)).toBeTruthy();
      expect(screen.getByRole("link", { name: L.openDir.en }).getAttribute("href")).toBe(
        "/dir",
      );
      expect(screen.queryByText("Asha")).toBeNull();
      expect(
        screen.queryByRole("checkbox", { name: "Name" }),
      ).toBeNull();

      const textCheckbox = screen.getByRole("checkbox", {
        name: "Text note: Diary",
      });
      await user.click(textCheckbox);
      expect(screen.getByRole("status").textContent).toBe(`${L.selectedSummary.en}: 1`);
      await user.click(screen.getByRole("button", { name: L.reviewButton.en }));
      expect(
        await screen.findByRole("heading", { name: L.reviewHeading.en }),
      ).toBeTruthy();
      expect(screen.getByText(L.noDirSelected.en)).toBeTruthy();
      expect(screen.getByText(L.noSourcesSelected.en)).toBeTruthy();
    },
  );
});

describe("DossierScreen selection and review", () => {
  it("lists only non-blank saved answers and evidence, selects nothing by default, and shows canonical notices", async () => {
    await renderReady();

    expect(screen.getByRole("heading", { name: L.pageTitle.en })).toBeTruthy();
    expect(screen.getByRole("heading", { name: L.userPreparedNotice.en })).toBeTruthy();
    expect(screen.getByTestId("dossier-disclaimer").textContent).toBe(
      dirForm.disclaimer.en,
    );
    expect(screen.getByText(dirForm.disclaimer.en)).toBeTruthy();
    expect(screen.getByText(L.storageNote.en)).toBeTruthy();
    expect(screen.getByText(L.pdfLimitation.en)).toBeTruthy();
    expect(screen.getByText(L.limitsNote.en)).toBeTruthy();

    expect(screen.getByText("Asha")).toBeTruthy();
    expect(
      Array.from(document.querySelectorAll("span")).some(
        (element) => element.textContent === FULL_ADDRESS,
      ),
    ).toBe(true);
    expect(screen.getByText("Bodily hurt")).toBeTruthy();
    expect(screen.getByText("First person")).toBeTruthy();
    expect(screen.getByText("Later person")).toBeTruthy();
    expect(screen.getByText("Brother")).toBeTruthy();
    expect(screen.getByText("Forced sexual intercourse")).toBeTruthy();
    expect(screen.getByText("Protection order (section 18)")).toBeTruthy();
    expect(screen.getByText(/Compensation \(section 22\)/)).toBeTruthy();
    expect(screen.queryByText("Phone number, if any")).toBeNull();

    expect(screen.getByRole("checkbox", { name: "Name" })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "Where you are staying now" })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "Person 1: Name" })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "Person 2: Name" })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "Person 2: Relationship to you" })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "Orders" })).toBeTruthy();
    expect(
      screen.getByRole("checkbox", {
        name: "Incident 1: Physical violence: any hurt, and what kind",
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole("checkbox", { name: "Incident 1: Sexual violence" }),
    ).toBeTruthy();
    expect(screen.getAllByText(L.personalField.en).length).toBeGreaterThan(0);

    expect(screen.getByRole("checkbox", { name: "Text note: Diary" })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "Photo: Injury photo" })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "Document: FIR copy" })).toBeTruthy();
    expect(screen.getByRole("checkbox", { name: "Audio: Call recording" })).toBeTruthy();
    expect(screen.getByText("Written on 24 Dec")).toBeTruthy();
    expect(screen.getByText(/injury\.jpg/)).toBeTruthy();
    expect(screen.getByText(/fir\.pdf/)).toBeTruthy();
    expect(screen.getByText(/call\.m4a/)).toBeTruthy();
    expect(screen.getAllByText(L.evidenceDetailsOnlyHint.en)).toHaveLength(2);
    expect(screen.getByText(L.evidenceTextHint.en)).toBeTruthy();
    expect(screen.getByText(L.evidencePhotoHint.en)).toBeTruthy();
    expect(screen.getByText(L.unreadableEvidence.en)).toBeTruthy();

    const checkboxes = screen.getAllByRole("checkbox") as HTMLInputElement[];
    expect(checkboxes.length).toBe(12);
    expect(checkboxes.some((checkbox) => checkbox.checked)).toBe(false);
    expect(screen.getByRole("status").textContent).toBe(`${L.selectedSummary.en}: 0`);
    expect(
      (screen.getByRole("button", { name: L.clearSelection.en }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(
      (screen.getByRole("button", { name: L.reviewButton.en }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    expect(screen.getByText(L.selectAtLeastOne.en)).toBeTruthy();
  });

  it("lets the user select and clear items, then reviews exact included content, sources and warning", async () => {
    const user = userEvent.setup();
    await renderReady();

    await user.click(screen.getByRole("checkbox", { name: "Name" }));
    await user.click(screen.getByRole("checkbox", { name: "Where you are staying now" }));
    await user.click(screen.getByRole("checkbox", { name: "Person 2: Relationship to you" }));
    await user.click(screen.getByRole("checkbox", { name: "Orders" }));
    await user.click(screen.getByRole("checkbox", { name: "Text note: Diary" }));
    await user.click(screen.getByRole("checkbox", { name: "Photo: Injury photo" }));
    await user.click(screen.getByRole("checkbox", { name: "Document: FIR copy" }));
    await user.click(screen.getByRole("checkbox", { name: "Audio: Call recording" }));
    expect(screen.getByRole("status").textContent).toBe(`${L.selectedSummary.en}: 8`);

    await user.click(screen.getByRole("button", { name: L.reviewButton.en }));
    expect(
      await screen.findByRole("heading", { name: L.reviewHeading.en }),
    ).toBeTruthy();

    const includedDir = sectionForHeading(L.includedDirHeading.en);
    expect(within(includedDir).getByText("Asha")).toBeTruthy();
    expect(within(includedDir).getByText("Brother")).toBeTruthy();
    expect(
      Array.from(includedDir.querySelectorAll("span")).some(
        (element) => element.textContent === FULL_ADDRESS,
      ),
    ).toBe(true);
    expect(within(includedDir).queryByText("Bodily hurt")).toBeNull();
    expect(within(includedDir).queryByText("First person")).toBeNull();

    const includedEvidence = sectionForHeading(L.includedEvidenceHeading.en);
    expect(within(includedEvidence).getByText("Diary")).toBeTruthy();
    expect(within(includedEvidence).getByText("Injury photo")).toBeTruthy();
    expect(within(includedEvidence).getByText("FIR copy")).toBeTruthy();
    expect(within(includedEvidence).getByText("Call recording")).toBeTruthy();
    expect(within(includedEvidence).getAllByText(L.evidenceDetailsOnlyHint.en)).toHaveLength(2);
    expect(within(includedEvidence).getByText(L.evidenceTextHint.en)).toBeTruthy();
    expect(within(includedEvidence).getByText(L.evidencePhotoHint.en)).toBeTruthy();

    const sources = sectionForHeading(L.includedSourcesHeading.en);
    expect(within(sources).getByText("[PWDVR-FORM-I]")).toBeTruthy();
    expect(within(sources).getByText("[PWDVA-18]")).toBeTruthy();
    expect(within(sources).getByText("[PWDVA-22]")).toBeTruthy();
    expect(
      within(sources).getByText("Protection of Women from Domestic Violence Rules, 2006, Form I"),
    ).toBeTruthy();
    expect(
      within(sources).getAllByText(new RegExp(L.pdfCheckedLabel.en)).length,
    ).toBe(3);
    expect(
      within(sources).getAllByText(/2026-12-22/).length,
    ).toBeGreaterThanOrEqual(3);
    expect(within(sources).getAllByText(/https:\/\/|http:\/\//).length).toBeGreaterThan(0);
    expect(
      within(sources).getAllByText(new RegExp(L.pdfNoteLabel.en)).length,
    ).toBeGreaterThan(0);

    expect(screen.getByText(L.downloadWarning.en)).toBeTruthy();

    await user.click(screen.getByRole("button", { name: L.backToSelection.en }));
    expect(
      await screen.findByRole("heading", { name: L.dirHeading.en }),
    ).toBeTruthy();
    expect(
      (screen.getByRole("checkbox", { name: "Name" }) as HTMLInputElement).checked,
    ).toBe(true);
    expect(
      (screen.getByRole("checkbox", { name: "Document: FIR copy" }) as HTMLInputElement)
        .checked,
    ).toBe(true);

    await user.click(screen.getByRole("checkbox", { name: "Document: FIR copy" }));
    await user.click(screen.getByRole("checkbox", { name: "Orders" }));
    await user.click(screen.getByRole("button", { name: L.reviewButton.en }));
    expect(
      await screen.findByRole("heading", { name: L.reviewHeading.en }),
    ).toBeTruthy();
    const updatedEvidence = sectionForHeading(L.includedEvidenceHeading.en);
    expect(within(updatedEvidence).queryByText("FIR copy")).toBeNull();
    const updatedSources = sectionForHeading(L.includedSourcesHeading.en);
    expect(within(updatedSources).queryByText("[PWDVA-18]")).toBeNull();
    expect(within(updatedSources).getByText("[PWDVR-FORM-I]")).toBeTruthy();
  });

  it("shows the no-sources message for an evidence-only selection and handles clear selection", async () => {
    const user = userEvent.setup();
    await renderReady();

    await user.click(screen.getByRole("checkbox", { name: "Text note: Diary" }));
    await user.click(screen.getByRole("button", { name: L.reviewButton.en }));
    expect(
      await screen.findByRole("heading", { name: L.reviewHeading.en }),
    ).toBeTruthy();
    expect(
      within(sectionForHeading(L.includedDirHeading.en)).getByText(L.noDirSelected.en),
    ).toBeTruthy();
    expect(
      within(sectionForHeading(L.includedSourcesHeading.en)).getByText(
        L.noSourcesSelected.en,
      ),
    ).toBeTruthy();

    await user.click(screen.getByRole("button", { name: L.backToSelection.en }));
    await screen.findByRole("heading", { name: L.dirHeading.en });
    await user.click(screen.getByRole("button", { name: L.clearSelection.en }));
    expect(screen.getByRole("status").textContent).toBe(`${L.selectedSummary.en}: 0`);
    expect(
      (screen.getByRole("button", { name: L.reviewButton.en }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
  });

  it("blocks review when more than the photo limit is selected and recovers when one is removed", async () => {
    const photos = makePhotoSummaries(21);
    await renderReady({ summaries: photos });

    for (const summary of photos) {
      fireEvent.click(
        screen.getByRole("checkbox", { name: `Photo: ${summary.metadata!.title}` }),
      );
    }
    expect(screen.getByRole("status").textContent).toBe(`${L.selectedSummary.en}: 21`);
    expect(screen.getByRole("alert").textContent).toBe(L.tooManyPhotosBeforeReview.en);
    expect(
      (screen.getByRole("button", { name: L.reviewButton.en }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);

    fireEvent.click(screen.getByRole("checkbox", { name: "Photo: Photo 21" }));
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe(`${L.selectedSummary.en}: 20`);
    expect(
      (screen.getByRole("button", { name: L.reviewButton.en }) as HTMLButtonElement)
        .disabled,
    ).toBe(false);
  });
});

describe("DossierScreen generation and download", () => {
  it("passes selected content in the interface language, includes canonical sources and disclaimer, and never reads the vault", async () => {
    const user = userEvent.setup();
    const { handle } = await renderReady();

    await user.click(screen.getByRole("button", { name: "हिन्दी" }));
    expect(screen.getByRole("heading", { name: L.pageTitle.hi })).toBeTruthy();
    expect(screen.getByTestId("dossier-disclaimer").textContent).toBe(
      dirForm.disclaimer.hi,
    );

    await user.click(screen.getByRole("checkbox", { name: "नाम" }));
    await user.click(screen.getByRole("checkbox", { name: "आदेश" }));
    await user.click(screen.getByRole("checkbox", { name: "पाठ नोट: Diary" }));
    await user.click(screen.getByRole("checkbox", { name: "तस्वीर: Injury photo" }));
    await user.click(screen.getByRole("checkbox", { name: "दस्तावेज़: FIR copy" }));
    await user.click(screen.getByRole("checkbox", { name: "ऑडियो: Call recording" }));
    await user.click(screen.getByRole("button", { name: L.reviewButton.hi }));
    expect(
      await screen.findByRole("heading", { name: L.reviewHeading.hi }),
    ).toBeTruthy();

    await user.click(screen.getByRole("button", { name: L.generate.hi }));
    expect(
      await screen.findByRole("heading", { name: L.generatedTitle.hi }),
    ).toBeTruthy();

    expect(handle.inputs).toHaveLength(1);
    const input = handle.inputs[0]!;
    expect(input.lang).toBe("hi");
    expect(input.now).toBe(NOW);
    expect(input.disclaimer).toBe(dirForm.disclaimer);
    expect(input.dirChoices.map((choice) => choice.field.id)).toEqual(["name", "wanted"]);
    expect(input.dirChoices[0]!.value).toBe("Asha");
    expect(input.evidence.map((summary) => summary.id)).toEqual([
      TEXT_ID,
      PHOTO_ID,
      DOCUMENT_ID,
      AUDIO_ID,
    ]);
    expect(input.sources).toEqual(collectDossierSources(dirForm, input.dirChoices));
    expect(input.sources.map((entry) => entry.key)).toEqual([
      "PWDVR-FORM-I",
      "PWDVA-18",
      "PWDVA-22",
    ]);
    expect(handle.vault.readCalls).toBe(0);

    expect(screen.getByText(/shelaw-preparation-dossier-2026-12-24\.pdf/)).toBeTruthy();
    await user.click(screen.getByRole("button", { name: L.download.hi }));
    expect(handle.downloadAttempts).toHaveLength(1);
    expect(handle.downloadAttempts[0]!.filename).toBe(
      "shelaw-preparation-dossier-2026-12-24.pdf",
    );
    expect(handle.downloadAttempts[0]!.blob.type).toBe("application/pdf");
    expect(screen.getByText(L.downloadStarted.hi)).toBeTruthy();
    expect(screen.queryByRole("heading", { name: L.generatedTitle.hi })).toBeNull();
    expect(screen.queryByRole("button", { name: L.download.hi })).toBeNull();
    expect(handle.vault.readCalls).toBe(0);

    await user.click(screen.getByRole("button", { name: L.backToSelection.hi }));
    expect(
      await screen.findByRole("heading", { name: L.dirHeading.hi }),
    ).toBeTruthy();
    expect(
      (screen.getByRole("checkbox", { name: "नाम" }) as HTMLInputElement).checked,
    ).toBe(true);
    expect(screen.queryByText(L.downloadStarted.hi)).toBeNull();
  });

  it("uses a supplied canonical content disclaimer and source projection", async () => {
    const customContent: DirFormContent = {
      ...dirForm,
      disclaimer: { en: "Custom preparation disclaimer", hi: "कस्टम अस्वीकरण" },
    };
    const user = userEvent.setup();
    const handle = createEnv();
    render(<DossierScreen environment={handle.env} content={customContent} />);
    await screen.findByRole("heading", { name: L.dirHeading.en });
    expect(screen.getByTestId("dossier-disclaimer").textContent).toBe(
      "Custom preparation disclaimer",
    );

    await user.click(screen.getByRole("checkbox", { name: "Name" }));
    await user.click(screen.getByRole("button", { name: L.reviewButton.en }));
    await screen.findByRole("heading", { name: L.reviewHeading.en });
    expect(
      within(sectionForHeading(L.includedSourcesHeading.en)).getByText("[PWDVR-FORM-I]"),
    ).toBeTruthy();

    await user.click(screen.getByRole("button", { name: L.generate.en }));
    await screen.findByRole("heading", { name: L.generatedTitle.en });
    expect(handle.inputs[0]!.disclaimer).toBe(customContent.disclaimer);
  });

  it("keeps generated PDF available and reports a download failure until retried", async () => {
    const user = userEvent.setup();
    const { handle } = await renderReady();

    await user.click(screen.getByRole("checkbox", { name: "Text note: Diary" }));
    await user.click(screen.getByRole("button", { name: L.reviewButton.en }));
    await user.click(screen.getByRole("button", { name: L.generate.en }));
    await screen.findByRole("heading", { name: L.generatedTitle.en });

    handle.setDownload(() => {
      throw new DossierError("unsupported_browser");
    });
    await user.click(screen.getByRole("button", { name: L.download.en }));
    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toBe(L.downloadFailed.en);
    expect(screen.getByRole("heading", { name: L.generatedTitle.en })).toBeTruthy();
    expect(screen.getByRole("button", { name: L.download.en })).toBeTruthy();
    expect(handle.downloadAttempts).toHaveLength(0);

    handle.setDownload((blob, filename) => {
      handle.downloadAttempts.push({ blob, filename });
    });
    await user.click(screen.getByRole("button", { name: L.download.en }));
    expect(screen.getByText(L.downloadStarted.en)).toBeTruthy();
    expect(screen.queryByRole("heading", { name: L.generatedTitle.en })).toBeNull();
    expect(handle.downloadAttempts).toHaveLength(1);
  });

  it("discards a generated PDF when returning to selection but keeps the selection", async () => {
    const user = userEvent.setup();
    await renderReady();

    await user.click(screen.getByRole("checkbox", { name: "Text note: Diary" }));
    await user.click(screen.getByRole("button", { name: L.reviewButton.en }));
    await user.click(screen.getByRole("button", { name: L.generate.en }));
    await screen.findByRole("heading", { name: L.generatedTitle.en });

    await user.click(screen.getByRole("button", { name: L.backToSelection.en }));
    await screen.findByRole("heading", { name: L.dirHeading.en });
    expect(screen.getByRole("status").textContent).toBe(`${L.selectedSummary.en}: 1`);
    expect(
      (screen.getByRole("checkbox", { name: "Text note: Diary" }) as HTMLInputElement)
        .checked,
    ).toBe(true);

    await user.click(screen.getByRole("button", { name: L.reviewButton.en }));
    expect(screen.queryByRole("heading", { name: L.generatedTitle.en })).toBeNull();
    expect(screen.getByRole("button", { name: L.generate.en })).toBeTruthy();
  });

  it.each([
    "evidence_missing",
    "evidence_corrupt",
    "evidence_unreadable",
  ] as const)(
    "fails visibly without a download when generation reports %s",
    async (code) => {
      const user = userEvent.setup();
      const { handle } = await renderReady({
        startGeneration: () => ({
          promise: Promise.reject(new DossierError(code, TEXT_ID)),
          cancel: vi.fn(),
        }),
      });

      await user.click(screen.getByRole("checkbox", { name: "Text note: Diary" }));
      await user.click(screen.getByRole("button", { name: L.reviewButton.en }));
      await user.click(screen.getByRole("button", { name: L.generate.en }));

      const alert = await screen.findByRole("alert");
      expect(alert.textContent).toBe(
        `${DOSSIER_ERROR_MESSAGES[code].en} (Diary)`,
      );
      expect(screen.queryByRole("heading", { name: L.generatedTitle.en })).toBeNull();
      expect(handle.downloadAttempts).toHaveLength(0);

      await user.click(screen.getByRole("button", { name: L.backToSelection.en }));
      await screen.findByRole("heading", { name: L.dirHeading.en });
      expect(screen.queryByRole("alert")).toBeNull();
    },
  );

  it("shows generation_failed when starting a run throws", async () => {
    const user = userEvent.setup();
    const { handle } = await renderReady({
      startGeneration: () => {
        throw new Error("unexpected start failure");
      },
    });
    await user.click(screen.getByRole("checkbox", { name: "Text note: Diary" }));
    await user.click(screen.getByRole("button", { name: L.reviewButton.en }));
    await user.click(screen.getByRole("button", { name: L.generate.en }));

    expect(await screen.findByRole("alert")).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toBe(
      DOSSIER_ERROR_MESSAGES.generation_failed.en,
    );
    expect(handle.inputs).toHaveLength(1);
    expect(handle.runs).toHaveLength(0);
    expect(handle.downloadAttempts).toHaveLength(0);
  });
});

describe("DossierScreen cancellation, lock, panic, unmount and storage loss", () => {
  it("cancels generation, ignores stale results, and allows generating again", async () => {
    const user = userEvent.setup();
    const pending = [createPendingRun(), createPendingRun()];
    let runIndex = 0;
    const { handle } = await renderReady({
      startGeneration: () => pending[runIndex++]!.run,
    });

    await user.click(screen.getByRole("checkbox", { name: "Text note: Diary" }));
    await user.click(screen.getByRole("button", { name: L.reviewButton.en }));
    await user.click(screen.getByRole("button", { name: L.generate.en }));
    expect(screen.getByText(L.generating.en)).toBeTruthy();
    expect(screen.getByRole("button", { name: L.cancelGeneration.en })).toBeTruthy();

    await user.click(screen.getByRole("button", { name: L.cancelGeneration.en }));
    expect(pending[0]!.cancel).toHaveBeenCalledTimes(1);
    expect(screen.getByText(L.cancelled.en)).toBeTruthy();
    expect(screen.getByRole("button", { name: L.generate.en })).toBeTruthy();
    expect(screen.queryByRole("heading", { name: L.generatedTitle.en })).toBeNull();

    await act(async () => {
      pending[0]!.resolve(successResult("stale"));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByText(L.cancelled.en)).toBeTruthy();
    expect(screen.queryByRole("heading", { name: L.generatedTitle.en })).toBeNull();
    expect(handle.downloadAttempts).toHaveLength(0);

    await user.click(screen.getByRole("button", { name: L.generate.en }));
    expect(handle.inputs).toHaveLength(2);
    expect(screen.getByText(L.generating.en)).toBeTruthy();
    await act(async () => {
      pending[1]!.resolve(successResult("fresh"));
    });
    expect(
      await screen.findByRole("heading", { name: L.generatedTitle.en }),
    ).toBeTruthy();
    expect(screen.queryByText(L.cancelled.en)).toBeNull();
  });

  it.each(["lock", "panic"] as const)(
    "cancels an active run and drops review on %s",
    async (trigger) => {
      const user = userEvent.setup();
      const pending = createPendingRun();
      const { handle } = await renderReady({
        startGeneration: () => pending.run,
      });

      await user.click(screen.getByRole("checkbox", { name: "Text note: Diary" }));
      await user.click(screen.getByRole("button", { name: L.reviewButton.en }));
      await user.click(screen.getByRole("button", { name: L.generate.en }));
      expect(screen.getByText(L.generating.en)).toBeTruthy();

      const draftClosesBefore = handle.draft.closeCalls;
      const vaultClosesBefore = handle.vault.closeCalls;
      act(() => {
        handle[trigger]();
      });

      expect(pending.cancel).toHaveBeenCalledTimes(1);
      expect(
        await screen.findByRole("heading", { name: L.lockedTitle.en }),
      ).toBeTruthy();
      expect(screen.queryByRole("heading", { name: L.reviewHeading.en })).toBeNull();
      expect(screen.queryByText(L.generating.en)).toBeNull();
      expect(handle.draft.closeCalls).toBeGreaterThan(draftClosesBefore);
      expect(handle.vault.closeCalls).toBeGreaterThan(vaultClosesBefore);

      await act(async () => {
        pending.resolve(successResult("late"));
        await Promise.resolve();
        await Promise.resolve();
      });
      expect(screen.getByRole("heading", { name: L.lockedTitle.en })).toBeTruthy();
      expect(screen.queryByRole("heading", { name: L.generatedTitle.en })).toBeNull();
      expect(handle.downloadAttempts).toHaveLength(0);
    },
  );

  it("cancels on unmount, closes storage and unregisters listeners", async () => {
    const user = userEvent.setup();
    const pending = createPendingRun();
    const handle = createEnv({ startGeneration: () => pending.run });
    const view = render(<DossierScreen environment={handle.env} />);
    await screen.findByRole("heading", { name: L.dirHeading.en });
    expect(handle.lockListeners.size).toBe(1);
    expect(handle.panicListeners.size).toBe(1);
    expect(handle.dirLostListeners.size).toBe(1);
    expect(handle.evidenceLostListeners.size).toBe(1);

    await user.click(screen.getByRole("checkbox", { name: "Text note: Diary" }));
    await user.click(screen.getByRole("button", { name: L.reviewButton.en }));
    await user.click(screen.getByRole("button", { name: L.generate.en }));
    expect(screen.getByText(L.generating.en)).toBeTruthy();

    const draftClosesBefore = handle.draft.closeCalls;
    const vaultClosesBefore = handle.vault.closeCalls;
    view.unmount();

    expect(pending.cancel).toHaveBeenCalledTimes(1);
    expect(handle.draft.closeCalls).toBeGreaterThan(draftClosesBefore);
    expect(handle.vault.closeCalls).toBeGreaterThan(vaultClosesBefore);
    expect(handle.lockListeners.size).toBe(0);
    expect(handle.panicListeners.size).toBe(0);
    expect(handle.dirLostListeners.size).toBe(0);
    expect(handle.evidenceLostListeners.size).toBe(0);

    await act(async () => {
      pending.resolve(successResult("after-unmount"));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(handle.downloadAttempts).toHaveLength(0);
  });

  it.each(["dir", "evidence"] as const)(
    "drops stale review into recoverable storage error when %s storage connection is lost",
    async (source) => {
      const user = userEvent.setup();
      const { handle } = await renderReady();

      await user.click(screen.getByRole("checkbox", { name: "Name" }));
      await user.click(screen.getByRole("button", { name: L.reviewButton.en }));
      await screen.findByRole("heading", { name: L.reviewHeading.en });

      act(() => {
        if (source === "dir") handle.loseDirStorage();
        else handle.loseEvidenceStorage();
      });

      expect(
        await screen.findByRole("heading", { name: L.storageErrorTitle.en }),
      ).toBeTruthy();
      expect(screen.getByRole("alert").textContent).toBe(
        DOSSIER_ERROR_MESSAGES.storage_changed.en,
      );
      expect(screen.queryByRole("heading", { name: L.reviewHeading.en })).toBeNull();

      await user.click(screen.getByRole("button", { name: L.retry.en }));
      expect(
        await screen.findByRole("heading", { name: L.dirHeading.en }),
      ).toBeTruthy();
      expect(screen.queryByRole("heading", { name: L.reviewHeading.en })).toBeNull();
      expect(screen.getByRole("status").textContent).toBe(`${L.selectedSummary.en}: 0`);
      expect(handle.draft.loadCalls).toBe(2);
      expect(handle.vault.listCalls).toBe(2);
    },
  );

  it("cancels an active run when storage connection is lost", async () => {
    const user = userEvent.setup();
    const pending = createPendingRun();
    const { handle } = await renderReady({
      startGeneration: () => pending.run,
    });

    await user.click(screen.getByRole("checkbox", { name: "Text note: Diary" }));
    await user.click(screen.getByRole("button", { name: L.reviewButton.en }));
    await user.click(screen.getByRole("button", { name: L.generate.en }));
    expect(screen.getByText(L.generating.en)).toBeTruthy();

    act(() => {
      handle.loseDirStorage();
    });
    expect(pending.cancel).toHaveBeenCalledTimes(1);
    expect(
      await screen.findByRole("heading", { name: L.storageErrorTitle.en }),
    ).toBeTruthy();
    expect(screen.getByRole("alert").textContent).toBe(
      DOSSIER_ERROR_MESSAGES.storage_changed.en,
    );

    await act(async () => {
      pending.resolve(successResult("stale-storage-loss"));
      await Promise.resolve();
      await Promise.resolve();
    });
    expect(screen.getByRole("heading", { name: L.storageErrorTitle.en })).toBeTruthy();
    expect(handle.downloadAttempts).toHaveLength(0);
  });
});

describe("DossierScreen privacy and download helper", () => {
  it("does not persist plaintext or make network requests during the whole flow", async () => {
    localStorage.clear();
    sessionStorage.clear();
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const xhrOpen = vi.spyOn(XMLHttpRequest.prototype, "open");
    const xhrSend = vi.spyOn(XMLHttpRequest.prototype, "send");
    const beaconDescriptor = Object.getOwnPropertyDescriptor(navigator, "sendBeacon");
    const beacon = vi.fn(() => true);
    Object.defineProperty(navigator, "sendBeacon", {
      configurable: true,
      value: beacon,
    });

    try {
      const user = userEvent.setup();
      const { handle } = await renderReady();
      await user.click(screen.getByRole("button", { name: "हिन्दी" }));
      await user.click(screen.getByRole("checkbox", { name: "नाम" }));
      await user.click(screen.getByRole("checkbox", { name: "पाठ नोट: Diary" }));
      await user.click(screen.getByRole("checkbox", { name: "तस्वीर: Injury photo" }));
      await user.click(screen.getByRole("checkbox", { name: "दस्तावेज़: FIR copy" }));
      await user.click(screen.getByRole("checkbox", { name: "ऑडियो: Call recording" }));
      await user.click(screen.getByRole("button", { name: L.reviewButton.hi }));
      await user.click(screen.getByRole("button", { name: L.generate.hi }));
      await screen.findByRole("heading", { name: L.generatedTitle.hi });
      await user.click(screen.getByRole("button", { name: L.download.hi }));
      expect(screen.getByText(L.downloadStarted.hi)).toBeTruthy();
      await user.click(screen.getByRole("button", { name: L.backToSelection.hi }));
      await screen.findByRole("heading", { name: L.dirHeading.hi });

      expect(handle.downloadAttempts).toHaveLength(1);
      expect(setItem).not.toHaveBeenCalled();
      expect(fetchSpy).not.toHaveBeenCalled();
      expect(xhrOpen).not.toHaveBeenCalled();
      expect(xhrSend).not.toHaveBeenCalled();
      expect(beacon).not.toHaveBeenCalled();
      expect(localStorage.length).toBe(0);
      expect(sessionStorage.length).toBe(0);
    } finally {
      if (beaconDescriptor) {
        Object.defineProperty(navigator, "sendBeacon", beaconDescriptor);
      } else {
        delete (navigator as unknown as Record<string, unknown>).sendBeacon;
      }
    }
  });

  it("downloads via a temporary Blob URL, removes the anchor and revokes after 1 second", () => {
    vi.useFakeTimers();
    const originalCreate = Object.getOwnPropertyDescriptor(URL, "createObjectURL");
    const originalRevoke = Object.getOwnPropertyDescriptor(URL, "revokeObjectURL");
    const blob = new Blob([encoder.encode("%PDF-1.4")], { type: "application/pdf" });
    const createObjectURL = vi.fn(() => "blob:dossier-url");
    const revokeObjectURL = vi.fn();
    const clicked: HTMLAnchorElement[] = [];
    const presentDuringClick: boolean[] = [];
    const clickSpy = vi
      .spyOn(HTMLAnchorElement.prototype, "click")
      .mockImplementation(function (this: HTMLAnchorElement) {
        clicked.push(this);
        presentDuringClick.push(document.body.contains(this));
      });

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

    try {
      downloadDossierBlob(blob, "shelaw-preparation-dossier-2026-12-24.pdf");

      expect(createObjectURL).toHaveBeenCalledWith(blob);
      expect(clicked).toHaveLength(1);
      expect(clickSpy).toHaveBeenCalledTimes(1);
      expect(presentDuringClick).toEqual([true]);
      const anchor = clicked[0]!;
      expect(anchor.getAttribute("href")).toBe("blob:dossier-url");
      expect(anchor.getAttribute("download")).toBe(
        "shelaw-preparation-dossier-2026-12-24.pdf",
      );
      expect(anchor.getAttribute("rel")).toBe("noopener");
      expect(anchor.style.display).toBe("none");
      expect(document.body.contains(anchor)).toBe(false);
      expect(revokeObjectURL).not.toHaveBeenCalled();

      vi.advanceTimersByTime(999);
      expect(revokeObjectURL).not.toHaveBeenCalled();
      vi.advanceTimersByTime(1);
      expect(revokeObjectURL).toHaveBeenCalledWith("blob:dossier-url");

      Object.defineProperty(URL, "createObjectURL", {
        configurable: true,
        writable: true,
        value: undefined,
      });
      expect(() => downloadDossierBlob(blob, "x.pdf")).toThrowError(DossierError);
      try {
        downloadDossierBlob(blob, "x.pdf");
      } catch (error) {
        expect(error).toMatchObject({ code: "unsupported_browser" });
      }
      expect(createObjectURL).toHaveBeenCalledTimes(1);
    } finally {
      if (originalCreate) {
        Object.defineProperty(URL, "createObjectURL", originalCreate);
      } else {
        delete (URL as unknown as Record<string, unknown>).createObjectURL;
      }
      if (originalRevoke) {
        Object.defineProperty(URL, "revokeObjectURL", originalRevoke);
      } else {
        delete (URL as unknown as Record<string, unknown>).revokeObjectURL;
      }
      vi.useRealTimers();
    }
  });
});
