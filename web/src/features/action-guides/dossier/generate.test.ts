import { describe, expect, it, vi } from "vitest";
import { dirForm } from "../content";
import type { DirField } from "../content/types";
import {
  VaultError,
  type EvidenceEntry,
  type EvidenceMetadata,
  type EvidenceSummary,
} from "../vault/model";
import {
  DOSSIER_LIMITS,
  DossierError,
  type DossierDirChoice,
  type DossierSourceEntry,
} from "./model";
import {
  startDossierGeneration,
  type DossierGenerateEnvironment,
  type DossierGenerateInput,
} from "./generate";
import type { DossierRenderer, DossierRendererOptions } from "./render";
import type { RenderedPage } from "./pdf";

const encoder = new TextEncoder();

function bytes(value: Uint8Array | readonly number[]): Uint8Array<ArrayBuffer> {
  return new Uint8Array(value) as Uint8Array<ArrayBuffer>;
}

function jpegBytes(label: string): Uint8Array<ArrayBuffer> {
  const body = encoder.encode(label);
  const result = new Uint8Array(body.byteLength + 4);
  result[0] = 0xff;
  result[1] = 0xd8;
  result.set(body, 2);
  result[result.byteLength - 2] = 0xff;
  result[result.byteLength - 1] = 0xd9;
  return result;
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
    addedAt: 1000,
    contentBytes: 8,
    ...overrides,
  };
}

function dirField(sectionId: string, fieldId: string): DirField {
  const section = dirForm.form.sections.find((item) => item.id === sectionId);
  const field = section?.fields.find((item) => item.id === fieldId);
  if (!section || !field) throw new Error("missing fixture field");
  return field;
}

function dirChoice(
  sectionId: string,
  fieldId: string,
  value: string | string[],
  optionSources: string[] = [],
): DossierDirChoice {
  const section = dirForm.form.sections.find((item) => item.id === sectionId)!;
  return {
    key: JSON.stringify([sectionId, null, fieldId]),
    sectionId,
    sectionNumber: section.number,
    sectionTitle: section.title,
    field: dirField(sectionId, fieldId),
    value,
    sectionSource: dirForm.form.source,
    optionSources,
  };
}

const textSummary: EvidenceSummary = {
  id: "00000000-0000-4000-8000-000000000010",
  metadata: metadata("text", "Diary", { contentBytes: 15, note: "My note" }),
};
const docSummary: EvidenceSummary = {
  id: "00000000-0000-4000-8000-000000000011",
  metadata: metadata("document", "FIR copy", {
    contentBytes: 300,
    source: { fileName: "fir.pdf", mime: "application/octet-stream", bytes: 300 },
  }),
};
const photoSummary: EvidenceSummary = {
  id: "00000000-0000-4000-8000-000000000012",
  metadata: metadata("photo", "Injury", {
    contentBytes: 6,
    source: { fileName: "injury.jpg", mime: "image/jpeg", bytes: 6 },
  }),
};
const audioSummary: EvidenceSummary = {
  id: "00000000-0000-4000-8000-000000000013",
  metadata: metadata("audio", "Call", {
    contentBytes: 12,
    source: { fileName: "call.mp3", mime: "audio/mpeg", bytes: 12 },
  }),
};

class FakeVault {
  readonly entries = new Map<string, EvidenceEntry>();
  readonly readCalls: string[] = [];
  readonly returnedContents: Uint8Array<ArrayBuffer>[] = [];
  nextError: unknown = null;
  readGate: {
    promise: Promise<EvidenceEntry>;
    onStart?: () => void;
  } | null = null;

  add(entry: EvidenceEntry) {
    this.entries.set(entry.id, entry);
  }

  async read(id: string): Promise<EvidenceEntry> {
    this.readCalls.push(id);
    if (this.readGate) {
      const gate = this.readGate;
      this.readGate = null;
      gate.onStart?.();
      const gated = await gate.promise;
      this.returnedContents.push(gated.content);
      return gated;
    }
    if (this.nextError) {
      const error = this.nextError;
      this.nextError = null;
      throw error;
    }
    const entry = this.entries.get(id);
    if (!entry) throw new VaultError("not_found");
    const copy: EvidenceEntry = {
      id,
      metadata: entry.metadata,
      content: bytes(entry.content),
    };
    this.returnedContents.push(copy.content);
    return copy;
  }
}

interface RendererHandle {
  renderer: DossierRenderer;
  events: string[];
  cover: { dirAnswerCount: number; evidenceCount: number }[];
  dirSections: Parameters<DossierRenderer["addDirSection"]>[0][];
  texts: Parameters<DossierRenderer["addTextEvidence"]>[0][];
  details: Parameters<DossierRenderer["addDetailsEvidence"]>[0][];
  photos: {
    metadata: EvidenceMetadata;
    mime: string;
    beforeZero: Uint8Array;
  }[];
  sources: (readonly DossierSourceEntry[])[];
  returnedPages: RenderedPage[];
  disposeCalls: number;
  options: DossierRendererOptions[];
  finishGate: Promise<RenderedPage[]> | null;
}

function makeRenderer(pages?: RenderedPage[]): RendererHandle {
  const handle: RendererHandle = {
    renderer: null as unknown as DossierRenderer,
    events: [],
    cover: [],
    dirSections: [],
    texts: [],
    details: [],
    photos: [],
    sources: [],
    returnedPages:
      pages ?? [
        {
          bytes: jpegBytes("page-one"),
          width: 1191,
          height: 1684,
        },
      ],
    disposeCalls: 0,
    options: [],
    finishGate: null,
  };
  const renderer: DossierRenderer = {
    async addCover(input) {
      handle.events.push("cover");
      handle.cover.push(input);
    },
    async addDirSection(input) {
      handle.events.push(`dir:${input.sectionId}`);
      handle.dirSections.push(input);
    },
    async addEvidenceHeading() {
      handle.events.push("evidence-heading");
    },
    async addTextEvidence(input) {
      handle.events.push(`text:${input.metadata.title}`);
      handle.texts.push(input);
    },
    async addDetailsEvidence(input) {
      handle.events.push(`details:${input.metadata.title}`);
      handle.details.push(input);
    },
    async addPhotoEvidence(input) {
      handle.events.push(`photo:${input.metadata.title}`);
      handle.photos.push({
        metadata: input.metadata,
        mime: input.mime,
        beforeZero: bytes(input.bytes),
      });
    },
    async addSources(sources) {
      handle.events.push("sources");
      handle.sources.push(sources);
    },
    async finish() {
      handle.events.push("finish");
      if (handle.finishGate) return handle.finishGate;
      return handle.returnedPages;
    },
    dispose() {
      handle.events.push("dispose");
      handle.disposeCalls += 1;
    },
  };
  handle.renderer = renderer;
  return handle;
}

function makeEnvironment(
  vault: FakeVault,
  renderer: RendererHandle,
  overrides: Partial<DossierGenerateEnvironment> = {},
) {
  const events = renderer.events;
  const env: DossierGenerateEnvironment = {
    vault,
    async loadFont() {
      events.push("load-font");
    },
    createRenderer(options) {
      events.push("create-renderer");
      renderer.options.push(options);
      return renderer.renderer;
    },
    async yieldToMain() {
      events.push("yield");
    },
    ...overrides,
  };
  return env;
}

function makeInput(overrides: Partial<DossierGenerateInput> = {}): DossierGenerateInput {
  return {
    lang: "en",
    dirChoices: [dirChoice("complainant", "name", "Asha")],
    evidence: [],
    sources: [{ key: "PWDVR-FORM-I", source: dirForm.sources["PWDVR-FORM-I"]! }],
    disclaimer: dirForm.disclaimer,
    now: new Date(2026, 11, 24, 12).getTime(),
    ...overrides,
  };
}

function seedTextAndPhoto(vault: FakeVault) {
  vault.add({
    id: textSummary.id,
    metadata: textSummary.metadata!,
    content: encoder.encode("नमस्ते\nSecond line"),
  });
  vault.add({
    id: photoSummary.id,
    metadata: photoSummary.metadata!,
    content: jpegBytes("photo"),
  });
}

describe("dossier generation orchestration", () => {
  it("renders selected answers, reads only text/photo content and builds an image-only PDF", async () => {
    const vault = new FakeVault();
    seedTextAndPhoto(vault);
    const renderer = makeRenderer([
      { bytes: jpegBytes("page-one"), width: 1191, height: 1684 },
      { bytes: jpegBytes("page-two"), width: 1191, height: 1684 },
    ]);
    const env = makeEnvironment(vault, renderer);
    const ordersChoice = dirChoice("orders", "wanted", ["protection", "compensation"], [
      "PWDVA-18",
      "PWDVA-22",
    ]);
    const sources: DossierSourceEntry[] = [
      { key: "PWDVA-18", source: dirForm.sources["PWDVA-18"]! },
      { key: "PWDVA-22", source: dirForm.sources["PWDVA-22"]! },
    ];
    const input = makeInput({
      dirChoices: [dirChoice("complainant", "name", "Asha"), ordersChoice],
      evidence: [textSummary, docSummary, photoSummary, audioSummary],
      sources,
    });

    const run = startDossierGeneration(input, env);
    const result = await run.promise;

    expect(renderer.options).toEqual([
      { lang: "en", now: input.now, disclaimer: dirForm.disclaimer },
    ]);
    expect(renderer.cover).toEqual([{ dirAnswerCount: 2, evidenceCount: 4 }]);
    expect(renderer.dirSections.map((section) => section.sectionId)).toEqual([
      "complainant",
      "orders",
    ]);
    expect(renderer.dirSections[1]?.choices).toEqual([ordersChoice]);
    expect(renderer.texts).toHaveLength(1);
    expect(renderer.texts[0]).toMatchObject({
      metadata: textSummary.metadata,
      text: "नमस्ते\nSecond line",
    });
    expect(renderer.details.map((item) => item.metadata)).toEqual([
      docSummary.metadata,
      audioSummary.metadata,
    ]);
    expect(renderer.photos).toHaveLength(1);
    expect(renderer.photos[0]).toMatchObject({
      metadata: photoSummary.metadata,
      mime: "image/jpeg",
    });
    expect([...renderer.photos[0]!.beforeZero]).toEqual([...jpegBytes("photo")]);
    expect(renderer.sources).toEqual([[sources[0], sources[1]]]);
    expect(vault.readCalls).toEqual([textSummary.id, photoSummary.id]);

    expect(renderer.events.indexOf("load-font")).toBeLessThan(
      renderer.events.indexOf("create-renderer"),
    );
    expect(renderer.events.indexOf("evidence-heading")).toBeLessThan(
      renderer.events.indexOf(`text:${textSummary.metadata!.title}`),
    );
    expect(renderer.events.indexOf("sources")).toBeLessThan(
      renderer.events.indexOf("finish"),
    );
    expect(renderer.events.filter((event) => event === "yield").length).toBe(8);
    expect(renderer.disposeCalls).toBeGreaterThanOrEqual(1);

    expect(result.filename).toBe("shelaw-preparation-dossier-2026-12-24.pdf");
    expect(result.byteLength).toBe(result.blob.size);
    expect(result.blob.type).toBe("application/pdf");
    const blobText = new TextDecoder("latin1").decode(await result.blob.arrayBuffer());
    expect(blobText.startsWith("%PDF-1.14") || blobText.startsWith("%PDF-1.4")).toBe(true);
    expect(blobText).toContain("/Count 2");
    expect(blobText).toContain("page-one");
    expect(blobText).toContain("page-two");
    expect(blobText).not.toContain("नमस्ते");

    expect(vault.returnedContents).toHaveLength(2);
    for (const content of vault.returnedContents) {
      expect(content.every((value) => value === 0)).toBe(true);
    }
    for (const page of renderer.returnedPages) {
      expect(page.bytes.every((value) => value === 0)).toBe(true);
    }
  });

  it("supports DIR-only and evidence-only dossiers without unnecessary calls", async () => {
    const vault = new FakeVault();
    const renderer = makeRenderer();
    const env = makeEnvironment(vault, renderer);
    const dirOnly = makeInput();
    await startDossierGeneration(dirOnly, env).promise;
    expect(renderer.events).toContain("dir:complainant");
    expect(renderer.events).not.toContain("evidence-heading");
    expect(renderer.sources).toEqual([[dirOnly.sources[0]]]);
    expect(vault.readCalls).toEqual([]);

    vault.add({
      id: docSummary.id,
      metadata: docSummary.metadata!,
      content: bytes([1, 2, 3]),
    });
    const detailsOnlyRenderer = makeRenderer();
    const detailsEnv = makeEnvironment(vault, detailsOnlyRenderer);
    await startDossierGeneration(
      makeInput({
        dirChoices: [],
        sources: [],
        evidence: [docSummary],
      }),
      detailsEnv,
    ).promise;
    expect(detailsOnlyRenderer.events).toContain("evidence-heading");
    expect(detailsOnlyRenderer.details).toHaveLength(1);
    expect(detailsOnlyRenderer.events).not.toContain("sources");
    expect(vault.readCalls).toEqual([]);
  });

  it("rejects empty selections, too many photos and corrupt summaries before rendering", async () => {
    const vault = new FakeVault();
    const renderer = makeRenderer();
    const loadFont = vi.fn(async () => undefined);
    const env = makeEnvironment(vault, renderer, { loadFont });

    await expect(
      startDossierGeneration(makeInput({ dirChoices: [], evidence: [] }), env).promise,
    ).rejects.toMatchObject({ code: "generation_failed" });

    const photos: EvidenceSummary[] = Array.from(
      { length: DOSSIER_LIMITS.maxPhotos + 1 },
      (_, index) => ({
        id: `photo-${index}`,
        metadata: metadata("photo", `Photo ${index}`),
      }),
    );
    await expect(
      startDossierGeneration(makeInput({ evidence: photos }), env).promise,
    ).rejects.toMatchObject({ code: "too_many_photos" });

    await expect(
      startDossierGeneration(
        makeInput({ evidence: [{ id: "unreadable", metadata: null }] }),
        env,
      ).promise,
    ).rejects.toMatchObject({ code: "evidence_corrupt", evidenceId: "unreadable" });

    expect(loadFont).not.toHaveBeenCalled();
    expect(renderer.events).toEqual([]);
  });

  it.each([
    [new VaultError("not_found"), "evidence_missing"],
    [new VaultError("corrupt"), "evidence_corrupt"],
    [new VaultError("locked"), "locked"],
    [new Error("decryption service failed"), "evidence_unreadable"],
    [new DossierError("locked"), "locked"],
  ] as const)(
    "fails closed when reading selected evidence fails (%s)",
    async (error, code) => {
      const vault = new FakeVault();
      seedTextAndPhoto(vault);
      vault.add({
        id: audioSummary.id,
        metadata: audioSummary.metadata!,
        content: bytes([4, 5, 6]),
      });
      const renderer = makeRenderer();
      const env = makeEnvironment(vault, renderer);
      const firstText = {
        ...textSummary,
        id: "00000000-0000-4000-8000-000000000099",
      };
      vault.add({
        id: firstText.id,
        metadata: textSummary.metadata!,
        content: encoder.encode("first"),
      });
      const failingPhoto: EvidenceSummary = {
        id: "00000000-0000-4000-8000-000000000098",
        metadata: photoSummary.metadata,
      };

      const originalRead = vault.read.bind(vault);
      vault.read = async (id: string) => {
        vault.readCalls.push(id);
        if (id === failingPhoto.id) throw error;
        return originalRead(id);
      };
      const run = startDossierGeneration(
        makeInput({ evidence: [firstText, failingPhoto] }),
        env,
      );
      await expect(run.promise).rejects.toSatisfy(
        (reason: unknown) =>
          reason instanceof DossierError &&
          reason.code === code &&
          (code === "locked" ? reason.evidenceId === failingPhoto.id : reason.evidenceId === failingPhoto.id),
      );
      expect(renderer.events.some((event) => event === "photo:Injury")).toBe(false);
      expect(renderer.events.at(-1)).toBe("dispose");
      expect(renderer.disposeCalls).toBeGreaterThanOrEqual(1);
      expect(
        vault.returnedContents.every((content) =>
          content.every((value) => value === 0),
        ),
      ).toBe(true);
    },
  );

  it("rejects invalid UTF-8 text, missing photo MIME and photo decode errors without a PDF", async () => {
    const invalidVault = new FakeVault();
    invalidVault.add({
      id: textSummary.id,
      metadata: textSummary.metadata!,
      content: bytes([0xff, 0xfe, 0xfd]),
    });
    const invalidRenderer = makeRenderer();
    await expect(
      startDossierGeneration(
        makeInput({ evidence: [textSummary] }),
        makeEnvironment(invalidVault, invalidRenderer),
      ).promise,
    ).rejects.toMatchObject({ code: "evidence_corrupt", evidenceId: textSummary.id });
    expect(invalidRenderer.texts).toEqual([]);
    expect(invalidVault.returnedContents[0]?.every((value) => value === 0)).toBe(true);

    const missingMimeVault = new FakeVault();
    missingMimeVault.add({
      id: photoSummary.id,
      metadata: metadata("photo", "No mime"),
      content: jpegBytes("photo"),
    });
    const missingMimeRenderer = makeRenderer();
    await expect(
      startDossierGeneration(
        makeInput({ evidence: [{ id: photoSummary.id, metadata: metadata("photo", "No mime") }] }),
        makeEnvironment(missingMimeVault, missingMimeRenderer),
      ).promise,
    ).rejects.toMatchObject({ code: "evidence_corrupt", evidenceId: photoSummary.id });
    expect(missingMimeRenderer.photos).toEqual([]);

    const decodeVault = new FakeVault();
    seedTextAndPhoto(decodeVault);
    const decodeRenderer = makeRenderer();
    const base = decodeRenderer.renderer;
    decodeRenderer.renderer = {
      ...base,
      async addCover() {},
      async addDirSection() {},
      async addEvidenceHeading() {},
      async addTextEvidence() {},
      async addDetailsEvidence() {},
      async addPhotoEvidence() {
        throw new DossierError("photo_too_large");
      },
      async addSources() {},
      async finish() {
        return decodeRenderer.returnedPages;
      },
      dispose() {
        decodeRenderer.disposeCalls += 1;
      },
    };
    await expect(
      startDossierGeneration(
        makeInput({ dirChoices: [], evidence: [photoSummary] }),
        makeEnvironment(decodeVault, decodeRenderer),
      ).promise,
    ).rejects.toMatchObject({ code: "photo_too_large", evidenceId: photoSummary.id });
    expect(decodeRenderer.disposeCalls).toBeGreaterThanOrEqual(1);
    expect(decodeVault.returnedContents[0]?.every((value) => value === 0)).toBe(true);
  });

  it("propagates font, renderer and page-limit failures and disposes resources", async () => {
    const vault = new FakeVault();
    const renderer = makeRenderer();
    const createRenderer = vi.fn(() => renderer.renderer);
    await expect(
      startDossierGeneration(
        makeInput(),
        makeEnvironment(vault, renderer, {
          loadFont: async () => {
            throw new DossierError("font_unavailable");
          },
          createRenderer,
        }),
      ).promise,
    ).rejects.toMatchObject({ code: "font_unavailable" });
    expect(createRenderer).not.toHaveBeenCalled();

    await expect(
      startDossierGeneration(
        makeInput(),
        makeEnvironment(vault, renderer, {
          loadFont: async () => {
            throw new Error("network failed");
          },
        }),
      ).promise,
    ).rejects.toMatchObject({ code: "generation_failed" });

    const unsupported = makeRenderer();
    await expect(
      startDossierGeneration(
        makeInput(),
        makeEnvironment(vault, unsupported, {
          createRenderer: () => {
            throw new DossierError("unsupported_browser");
          },
        }),
      ).promise,
    ).rejects.toMatchObject({ code: "unsupported_browser" });

    const tooMany = makeRenderer();
    tooMany.renderer.finish = async () => {
      throw new DossierError("too_many_pages");
    };
    await expect(
      startDossierGeneration(makeInput(), makeEnvironment(vault, tooMany)).promise,
    ).rejects.toMatchObject({ code: "too_many_pages" });
    expect(tooMany.disposeCalls).toBeGreaterThanOrEqual(1);
  });
});

describe("dossier generation cancellation", () => {
  it("cancels synchronously while reading evidence and zeroes the late returned buffer", async () => {
    const vault = new FakeVault();
    seedTextAndPhoto(vault);
    const renderer = makeRenderer();
    const env = makeEnvironment(vault, renderer);
    const gate = Promise.withResolvers<EvidenceEntry>();
    let started: (() => void) | null = null;
    const readStarted = new Promise<void>((resolve) => {
      started = resolve;
    });
    vault.readGate = { promise: gate.promise, onStart: () => started?.() };

    const run = startDossierGeneration(
      makeInput({ dirChoices: [], evidence: [textSummary] }),
      env,
    );
    await readStarted;
    run.cancel();

    expect(renderer.disposeCalls).toBe(1);
    expect(renderer.events).not.toContain(`text:${textSummary.metadata!.title}`);
    const lateContent = encoder.encode("late secret");
    gate.resolve({
      id: textSummary.id,
      metadata: textSummary.metadata!,
      content: lateContent,
    });
    await expect(run.promise).rejects.toMatchObject({ code: "cancelled" });
    expect(lateContent.every((value) => value === 0)).toBe(true);
    expect(renderer.events).not.toContain("finish");
    expect(renderer.disposeCalls).toBe(1);
  });

  it("cancels while yielding to the main thread and does not finish", async () => {
    const vault = new FakeVault();
    const renderer = makeRenderer();
    const gate = Promise.withResolvers<void>();
    let yieldStarted: (() => void) | null = null;
    const started = new Promise<void>((resolve) => {
      yieldStarted = resolve;
    });
    const env = makeEnvironment(vault, renderer, {
      yieldToMain: () => {
        yieldStarted?.();
        return gate.promise;
      },
    });

    const run = startDossierGeneration(makeInput(), env);
    await started;
    run.cancel();
    expect(renderer.disposeCalls).toBe(1);
    gate.resolve();
    await expect(run.promise).rejects.toMatchObject({ code: "cancelled" });
    expect(renderer.events).not.toContain("finish");
    expect(renderer.events).not.toContain("sources");
  });

  it("cancels while finishing pages and zeroes late page buffers", async () => {
    const vault = new FakeVault();
    const pageGate = Promise.withResolvers<RenderedPage[]>();
    const renderer = makeRenderer();
    renderer.finishGate = pageGate.promise;
    let finishDone: (() => void) | null = null;
    const finishObserved = new Promise<void>((resolve) => {
      finishDone = resolve;
    });
    const finish = renderer.renderer.finish;
    renderer.renderer.finish = async () => {
      const promise = finish.call(renderer.renderer);
      finishDone?.();
      return promise;
    };
    const env = makeEnvironment(vault, renderer);

    const run = startDossierGeneration(makeInput(), env);
    await finishObserved;
    run.cancel();
    expect(renderer.disposeCalls).toBe(1);
    const latePage = {
      bytes: jpegBytes("late-page"),
      width: 1191,
      height: 1684,
    };
    const latePages = [latePage];
    pageGate.resolve(latePages);
    await expect(run.promise).rejects.toMatchObject({ code: "cancelled" });
    expect(latePage.bytes.every((value) => value === 0)).toBe(true);
    expect(latePages).toHaveLength(0);
    expect(renderer.disposeCalls).toBe(1);

    run.cancel();
    expect(renderer.disposeCalls).toBe(1);
  });
});
