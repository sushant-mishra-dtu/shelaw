import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { dirForm } from "../content";
import type { EvidenceMetadata } from "../vault/model";
import { DOSSIER_LABELS } from "./labels";
import {
  DOSSIER_LIMITS,
  DOSSIER_PAGE_HEIGHT_PX,
  DOSSIER_PAGE_WIDTH_PX,
  type DossierDirChoice,
  type DossierSourceEntry,
} from "./model";
import {
  DOSSIER_FONT_URL,
  createDossierRenderer,
  readPhotoDimensions,
  wrapText,
} from "./render";

const encoder = new TextEncoder();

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

function jpegWithDimensions(
  width: number,
  height: number,
  label = "image",
): Uint8Array<ArrayBuffer> {
  const body = encoder.encode(label);
  const result = new Uint8Array(15 + body.byteLength + 2);
  result.set(
    [
      0xff,
      0xd8,
      0xff,
      0xc0,
      0x00,
      0x0b,
      0x08,
      (height >> 8) & 0xff,
      height & 0xff,
      (width >> 8) & 0xff,
      width & 0xff,
      0,
      0,
      0,
      0,
    ],
    0,
  );
  result.set(body, 15);
  result[result.byteLength - 2] = 0xff;
  result[result.byteLength - 1] = 0xd9;
  return result;
}

function pngWithDimensions(width: number, height: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(24);
  bytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  bytes.set([0x49, 0x48, 0x44, 0x52], 12);
  bytes.set(
    [
      (width >>> 24) & 0xff,
      (width >>> 16) & 0xff,
      (width >>> 8) & 0xff,
      width & 0xff,
      (height >>> 24) & 0xff,
      (height >>> 16) & 0xff,
      (height >>> 8) & 0xff,
      height & 0xff,
    ],
    16,
  );
  return bytes;
}

function webpVp8xWithDimensions(width: number, height: number): Uint8Array<ArrayBuffer> {
  const bytes = new Uint8Array(30);
  bytes.set(encoder.encode("RIFF"), 0);
  bytes.set(encoder.encode("WEBP"), 8);
  bytes.set(encoder.encode("VP8X"), 12);
  bytes.set([10, 0, 0, 0], 16);
  const widthM1 = width - 1;
  const heightM1 = height - 1;
  bytes[24] = widthM1 & 0xff;
  bytes[25] = (widthM1 >>> 8) & 0xff;
  bytes[26] = (widthM1 >>> 16) & 0xff;
  bytes[27] = heightM1 & 0xff;
  bytes[28] = (heightM1 >>> 8) & 0xff;
  bytes[29] = (heightM1 >>> 16) & 0xff;
  return bytes;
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
    addedAt: new Date(2026, 11, 24, 12).getTime(),
    contentBytes: 8,
    ...overrides,
  };
}

function dirField(sectionId: string, fieldId: string) {
  const section = dirForm.form.sections.find((item) => item.id === sectionId);
  const field = section?.fields.find((item) => item.id === fieldId);
  if (!section || !field) throw new Error("missing fixture field");
  return field;
}

function dirChoice(
  sectionId: string,
  fieldId: string,
  value: string | string[],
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
    optionSources: [],
  };
}

interface FakeContextLog {
  texts: { text: string; x: number; y: number }[];
  drawImages: { source: unknown; args: number[] }[];
}

function installCanvasHarness() {
  const proto = HTMLCanvasElement.prototype;
  const originalGetContext = Object.getOwnPropertyDescriptor(proto, "getContext");
  const originalToBlob = Object.getOwnPropertyDescriptor(proto, "toBlob");
  const logs: FakeContextLog = { texts: [], drawImages: [] };
  const canvases: HTMLCanvasElement[] = [];
  let encodeCount = 0;

  Object.defineProperty(proto, "getContext", {
    configurable: true,
    writable: true,
    value: function (this: HTMLCanvasElement, kind: string) {
      if (kind !== "2d") return null;
      if (!canvases.includes(this)) canvases.push(this);
      const context = {
        font: "",
        fillStyle: "",
        strokeStyle: "",
        lineWidth: 1,
        textBaseline: "alphabetic",
        direction: "ltr",
        textAlign: "left",
        fillRect: () => {},
        strokeRect: () => {},
        measureText: (value: string) => ({ width: [...value].length * 12 }),
        fillText: (text: string, x: number, y: number) => {
          logs.texts.push({ text, x, y });
        },
        drawImage: (source: unknown, ...args: number[]) => {
          logs.drawImages.push({ source, args });
        },
      };
      return context as unknown as CanvasRenderingContext2D;
    },
  });

  Object.defineProperty(proto, "toBlob", {
    configurable: true,
    writable: true,
    value: function (
      this: HTMLCanvasElement,
      callback: BlobCallback,
      type?: string,
    ) {
      encodeCount += 1;
      const bytes = jpegBytes(`encoded-page-${encodeCount}`);
      callback(new Blob([bytes], { type: type ?? "image/jpeg" }));
    },
  });

  return {
    logs,
    canvases,
    restore() {
      if (originalGetContext) {
        Object.defineProperty(proto, "getContext", originalGetContext);
      } else {
        delete (proto as unknown as Record<string, unknown>).getContext;
      }
      if (originalToBlob) {
        Object.defineProperty(proto, "toBlob", originalToBlob);
      } else {
        delete (proto as unknown as Record<string, unknown>).toBlob;
      }
    },
  };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("dossier text wrapping", () => {
  const measure = (value: string) => [...value].length;

  it("preserves spaces, blank lines, trailing newlines and tabs exactly", () => {
    expect(wrapText("  Asha   Rao  ", 200, measure)).toEqual(["  Asha   Rao  "]);
    expect(wrapText("line one\n\nline two\n", 200, measure)).toEqual([
      "line one",
      "",
      "line two",
      "",
    ]);
    expect(wrapText("a\t\tb  c", 200, measure)).toEqual(["a\t\tb  c"]);
    expect(wrapText("a\r\nb\rc", 200, measure)).toEqual(["a", "b", "c"]);
    expect(wrapText("", 200, measure)).toEqual([""]);
  });

  it("wraps without dropping a single space and splits overlong tokens by grapheme", () => {
    const wrapped = wrapText("alpha  beta", 6, measure);
    expect(wrapped).toEqual(["alpha", "  beta"]);
    expect(wrapped.join("")).toBe("alpha  beta");

    const narrow = wrapText("alpha  beta gamma", 7, measure);
    expect(narrow.join("")).toBe("alpha  beta gamma");
    expect(narrow.every((line) => measure(line) <= 7)).toBe(true);

    const long = wrapText("abcdefgh", 3, measure);
    expect(long).toEqual(["abc", "def", "gh"]);
    expect(long.join("")).toBe("abcdefgh");

    const hindi = wrapText("नमस्ते दुनिया", 4, (value) => [...value].length);
    expect(hindi.join("")).toBe("नमस्ते दुनिया");
    expect(hindi.every((line) => [...line].length <= 4)).toBe(true);
  });
});

describe("photo header dimensions", () => {
  it("reads dimensions for PNG, JPEG, WebP and GIF headers", () => {
    expect(readPhotoDimensions(pngWithDimensions(1024, 512), "image/png")).toEqual({
      width: 1024,
      height: 512,
    });
    const jpeg = jpegWithDimensions(3200, 1600);
    expect(readPhotoDimensions(jpeg, "image/jpeg")).toEqual({ width: 3200, height: 1600 });
    expect(
      readPhotoDimensions(webpVp8xWithDimensions(1920, 1080), "image/webp"),
    ).toEqual({ width: 1920, height: 1080 });

    const gif = new Uint8Array(10);
    gif.set(encoder.encode("GIF89a"), 0);
    gif[6] = 0x40;
    gif[7] = 0x01;
    gif[8] = 0xf0;
    gif[9] = 0x00;
    expect(readPhotoDimensions(gif, "image/gif")).toEqual({ width: 320, height: 240 });
  });

  it("returns null for unsupported MIME types and malformed headers", () => {
    expect(readPhotoDimensions(pngWithDimensions(10, 10), "image/bmp")).toBeNull();
    expect(readPhotoDimensions(pngWithDimensions(10, 10), "image/jpeg")).toBeNull();
    expect(readPhotoDimensions(new Uint8Array([1, 2, 3]), "image/png")).toBeNull();
    expect(readPhotoDimensions(new Uint8Array(24), "image/webp")).toBeNull();
  });
});

describe("canvas dossier renderer", () => {
  it("renders exact text, disclaimers, details-only entries, sources and page numbers", async () => {
    const harness = installCanvasHarness();
    try {
      const renderer = createDossierRenderer({
        lang: "en",
        now: new Date(2026, 11, 24, 12).getTime(),
        disclaimer: dirForm.disclaimer,
      });
      const longText = [
        "  Keep   spaces",
        "",
        "and lines  ",
        ...Array.from({ length: 45 }, (_, index) => `Body line ${index + 1}`),
      ].join("\n");
      const source: DossierSourceEntry = {
        key: "PWDVR-FORM-I",
        source: dirForm.sources["PWDVR-FORM-I"]!,
      };

      await renderer.addCover({ dirAnswerCount: 1, evidenceCount: 2 });
      await renderer.addDirSection({
        sectionId: "complainant",
        sectionNumber: 1,
        sectionTitle: { en: "About you", hi: "आपके बारे में" },
        choices: [dirChoice("complainant", "name", "Asha  Rao\n\nSecond  line  ")],
      });
      await renderer.addEvidenceHeading();
      await renderer.addTextEvidence({
        metadata: metadata("text", "Diary", { contentBytes: 20 }),
        text: longText,
      });
      await renderer.addDetailsEvidence({
        metadata: metadata("document", "FIR copy", {
          contentBytes: 300,
          source: {
            fileName: "fir.pdf",
            mime: "application/octet-stream",
            bytes: 300,
          },
        }),
      });
      await renderer.addSources([source]);

      const pages = await renderer.finish();
      expect(pages.length).toBeGreaterThanOrEqual(2);
      for (const page of pages) {
        expect(page.width).toBe(DOSSIER_PAGE_WIDTH_PX);
        expect(page.height).toBe(DOSSIER_PAGE_HEIGHT_PX);
        expect(page.bytes[0]).toBe(0xff);
        expect(page.bytes[1]).toBe(0xd8);
        expect(page.bytes[page.bytes.byteLength - 2]).toBe(0xff);
        expect(page.bytes[page.bytes.byteLength - 1]).toBe(0xd9);
      }

      const texts = harness.logs.texts.map((entry) => entry.text);
      expect(texts).toContain("Asha  Rao");
      expect(texts).toContain("Second  line  ");
      expect(texts).toContain("  Keep   spaces");
      expect(texts).toContain("and lines  ");
      const joined = texts.join("\n");
      expect(joined).toContain("user-prepared dossier");
      expect(joined).toContain(dirForm.disclaimer.en);
      expect(joined).toContain("Details only");
      expect(joined).toContain("Protection of Women from Domestic Violence Rules");
      expect(joined).toContain("2026-12-22");

      const pageLabels = texts.filter((value) => /^Page \d+$/.test(value));
      expect(pageLabels).toEqual(pages.map((_, index) => `Page ${index + 1}`));

      const beforeDispose = [...pages[0]!.bytes];
      renderer.dispose();
      expect([...pages[0]!.bytes]).toEqual(beforeDispose);
      for (const page of pages) page.bytes.fill(0);
    } finally {
      harness.restore();
    }
  });

  it("uses Hindi fixed labels and the canonical Hindi disclaimer when lang is hi", async () => {
    const harness = installCanvasHarness();
    try {
      const renderer = createDossierRenderer({
        lang: "hi",
        now: new Date(2026, 11, 24, 12).getTime(),
        disclaimer: dirForm.disclaimer,
      });
      await renderer.addCover({ dirAnswerCount: 1, evidenceCount: 0 });
      const pages = await renderer.finish();
      const joined = harness.logs.texts.map((entry) => entry.text).join("\n");
      expect(joined).toContain(DOSSIER_LABELS.pdfTitle.hi);
      expect(joined).toContain(dirForm.disclaimer.hi);
      expect(joined).toContain(`${DOSSIER_LABELS.pdfPage.hi} 1`);
      expect(joined).toContain("उपयोगकर्ता द्वारा तैयार");
      renderer.dispose();
      for (const page of pages) page.bytes.fill(0);
    } finally {
      harness.restore();
    }
  });

  it("fails with too_many_pages instead of silently truncating", async () => {
    const harness = installCanvasHarness();
    try {
      const renderer = createDossierRenderer({
        lang: "en",
        now: new Date(2026, 11, 24, 12).getTime(),
        disclaimer: dirForm.disclaimer,
      });
      const lines = Array.from(
        { length: DOSSIER_LIMITS.maxPages * 40 },
        (_, index) => `Line ${index + 1}`,
      ).join("\n");
      await expect(
        renderer.addTextEvidence({
          metadata: metadata("text", "Very long note"),
          text: lines,
        }),
      ).rejects.toMatchObject({ code: "too_many_pages" });
      renderer.dispose();
    } finally {
      harness.restore();
    }
  });

  it("downscales photos to the configured edge, releases them, and cancels pending decodes on dispose", async () => {
    const harness = installCanvasHarness();
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(async () => ({ width: 3200, height: 1600, close: closeBitmap })),
    );
    const closeBitmap = vi.fn();
    try {
      const renderer = createDossierRenderer({
        lang: "en",
        now: new Date(2026, 11, 24, 12).getTime(),
        disclaimer: dirForm.disclaimer,
      });
      const photo: EvidenceMetadata = metadata("photo", "Injury", {
        contentBytes: 20,
        source: { fileName: "injury.jpg", mime: "image/jpeg", bytes: 20 },
      });
      await renderer.addPhotoEvidence({
        metadata: photo,
        bytes: jpegWithDimensions(3200, 1600),
        mime: "image/jpeg",
      });
      expect(closeBitmap).toHaveBeenCalledTimes(1);
      const tempCanvas = harness.canvases[1]!;
      expect(tempCanvas.width).toBe(0);
      expect(tempCanvas.height).toBe(0);
      expect(
        harness.logs.drawImages.some(
          (call) =>
            call.args.length === 4 &&
            call.args[0] === 0 &&
            call.args[1] === 0 &&
            call.args[2] === DOSSIER_LIMITS.photoMaxEdge &&
            call.args[3] === DOSSIER_LIMITS.photoMaxEdge / 2,
        ),
      ).toBe(true);
      const pages = await renderer.finish();
      expect(pages.length).toBeGreaterThanOrEqual(1);
      renderer.dispose();
      for (const page of pages) page.bytes.fill(0);
    } finally {
      harness.restore();
      vi.unstubAllGlobals();
    }

    const pendingHarness = installCanvasHarness();
    const deferred = Promise.withResolvers<ImageBitmap>();
    const lateClose = vi.fn();
    const lateBitmap = { width: 100, height: 100, close: lateClose } as unknown as ImageBitmap;
    vi.stubGlobal(
      "createImageBitmap",
      vi.fn(() => deferred.promise),
    );
    try {
      const renderer = createDossierRenderer({
        lang: "en",
        now: new Date(2026, 11, 24, 12).getTime(),
        disclaimer: dirForm.disclaimer,
      });
      const pending = renderer.addPhotoEvidence({
        metadata: metadata("photo", "Pending", {
          contentBytes: 20,
          source: { fileName: "pending.jpg", mime: "image/jpeg", bytes: 20 },
        }),
        bytes: jpegWithDimensions(100, 100),
        mime: "image/jpeg",
      });
      renderer.dispose();
      await expect(pending).rejects.toMatchObject({ code: "cancelled" });
      deferred.resolve(lateBitmap);
      await new Promise((resolve) => setTimeout(resolve, 0));
      expect(lateClose).toHaveBeenCalledTimes(1);
    } finally {
      pendingHarness.restore();
      vi.unstubAllGlobals();
    }
  });
});

describe("dossier font bundle", () => {
  it("ships the OFL Devanagari font and its licence", () => {
    const font = readFileSync(
      resolve(process.cwd(), "public/fonts/noto-sans-devanagari.ttf"),
    );
    expect(font.byteLength).toBeGreaterThan(100_000);
    const licence = readFileSync(
      resolve(process.cwd(), "public/fonts/OFL-NotoSansDevanagari.txt"),
      "utf8",
    );
    expect(licence).toContain("SIL OPEN FONT LICENSE Version 1.1");
    expect(licence).toContain("Copyright 2022 The Noto Project Authors");
  });

  it("fails closed when FontFace is missing and otherwise loads the bundled face", async () => {
    vi.resetModules();
    const descriptor = Object.getOwnPropertyDescriptor(document, "fonts");
    vi.stubGlobal("FontFace", undefined);
    try {
      const failing = await import("./render");
      await expect(failing.loadDossierFont()).rejects.toMatchObject({
        code: "font_unavailable",
      });

      const added: unknown[] = [];
      const fonts = {
        add: vi.fn((face: unknown) => {
          added.push(face);
        }),
        load: vi.fn(async () => [{}]),
      };
      Object.defineProperty(document, "fonts", {
        configurable: true,
        value: fonts,
      });
      class FakeFontFace {
        constructor(
          public family: string,
          public source: string,
          public descriptors?: unknown,
        ) {}
        async load() {
          return this;
        }
      }
      vi.stubGlobal("FontFace", FakeFontFace);
      await expect(failing.loadDossierFont()).resolves.toBeUndefined();
      expect(added).toHaveLength(1);
      expect(fonts.load).toHaveBeenCalledWith(
        `400 28px "${failing.DOSSIER_FONT_FAMILY}"`,
        "हिंदी SheLaw",
      );
      expect(failing.DOSSIER_FONT_URL).toBe(DOSSIER_FONT_URL);
      expect(DOSSIER_FONT_URL).toBe("/fonts/noto-sans-devanagari.ttf");
    } finally {
      if (descriptor) Object.defineProperty(document, "fonts", descriptor);
      else delete (document as unknown as Record<string, unknown>).fonts;
      vi.unstubAllGlobals();
    }
  });
});
