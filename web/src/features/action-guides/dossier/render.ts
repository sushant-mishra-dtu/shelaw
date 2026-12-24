import type { Lang, LocalizedText } from "../content/types";
import { formatBytes, type EvidenceMetadata } from "../vault/model";
import {
  DOSSIER_LIMITS,
  DOSSIER_PAGE_HEIGHT_PX,
  DOSSIER_PAGE_WIDTH_PX,
  DossierError,
  formatDossierDate,
  type DossierDirChoice,
  type DossierSourceEntry,
} from "./model";
import { DOSSIER_LABELS as L, dossierRowLabel, pickText } from "./labels";
import type { RenderedPage } from "./pdf";

export const DOSSIER_FONT_FAMILY = "SheLaw Dossier Devanagari";
export const DOSSIER_FONT_URL = "/fonts/noto-sans-devanagari.ttf";

let fontPromise: Promise<void> | null = null;

async function loadFontOnce(): Promise<void> {
  if (
    typeof FontFace === "undefined" ||
    typeof document === "undefined" ||
    !("fonts" in document) ||
    !document.fonts
  ) {
    throw new DossierError("font_unavailable");
  }
  const face = new FontFace(
    DOSSIER_FONT_FAMILY,
    `url("${DOSSIER_FONT_URL}")`,
    { style: "normal", weight: "100 900", display: "block" },
  );
  await face.load();
  document.fonts.add(face);
  const loaded = await document.fonts.load(
    `400 28px "${DOSSIER_FONT_FAMILY}"`,
    "हिंदी SheLaw",
  );
  if (loaded.length === 0) throw new DossierError("font_unavailable");
}

/** Loads the bundled OFL font and waits for it to be usable by canvas. */
export function loadDossierFont(): Promise<void> {
  if (!fontPromise) {
    fontPromise = loadFontOnce().catch((error: unknown) => {
      fontPromise = null;
      if (error instanceof DossierError) throw error;
      throw new DossierError("font_unavailable");
    });
  }
  return fontPromise;
}

function splitGraphemes(value: string): string[] {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    try {
      const segmenter = new Intl.Segmenter(undefined, { granularity: "grapheme" });
      return [...segmenter.segment(value)].map((part) => part.segment);
    } catch {
      // Fall back to code points if Intl.Segmenter is unavailable.
    }
  }
  return [...value];
}

/**
 * Word-aware canvas wrapping that preserves user-entered text exactly.
 * Newlines are preserved, runs of spaces/tabs are kept verbatim (never
 * trimmed or collapsed), and only an overlong unbroken token is split by
 * grapheme clusters so it cannot overflow the page. Joining the returned
 * lines reproduces the input (after normalizing CRLF/CR to LF).
 */
export function wrapText(
  text: string,
  maxWidth: number,
  measure: (value: string) => number,
): string[] {
  const lines: string[] = [];
  const paragraphs = text.replace(/\r\n?/g, "\n").split("\n");

  for (const paragraph of paragraphs) {
    if (paragraph === "") {
      lines.push("");
      continue;
    }
    const tokens: { whitespace: boolean; value: string }[] = [];
    for (const grapheme of splitGraphemes(paragraph)) {
      const whitespace = /\s/u.test(grapheme);
      const previous = tokens[tokens.length - 1];
      if (previous && previous.whitespace === whitespace) {
        previous.value += grapheme;
      } else {
        tokens.push({ whitespace, value: grapheme });
      }
    }

    let line = "";
    const splitToken = (value: string): string => {
      let chunk = "";
      for (const grapheme of splitGraphemes(value)) {
        const next = chunk + grapheme;
        if (chunk !== "" && measure(next) > maxWidth) {
          lines.push(chunk);
          chunk = grapheme;
        } else {
          chunk = next;
        }
      }
      return chunk;
    };

    for (const token of tokens) {
      const candidate = line + token.value;
      if (measure(candidate) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line !== "") {
        lines.push(line);
        line = "";
      }
      if (measure(token.value) <= maxWidth) {
        line = token.value;
      } else {
        line = splitToken(token.value);
      }
    }
    if (line !== "") lines.push(line);
  }

  return lines.length > 0 ? lines : [""];
}

function isRtlText(value: string): boolean {
  for (const character of value) {
    if (!/\p{L}/u.test(character)) continue;
    return /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/u.test(character);
  }
  return false;
}

export interface PhotoDimensions {
  width: number;
  height: number;
}

function readU16LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset]! | (bytes[offset + 1]! << 8);
}

function readU16BE(bytes: Uint8Array, offset: number): number {
  return (bytes[offset]! << 8) | bytes[offset + 1]!;
}

function readU32LE(bytes: Uint8Array, offset: number): number {
  return (
    (bytes[offset]! |
      (bytes[offset + 1]! << 8) |
      (bytes[offset + 2]! << 16) |
      (bytes[offset + 3]! << 24)) >>>
    0
  );
}

function readU24LE(bytes: Uint8Array, offset: number): number {
  return bytes[offset]! | (bytes[offset + 1]! << 8) | (bytes[offset + 2]! << 16);
}

function readU32BE(bytes: Uint8Array, offset: number): number {
  return (
    ((bytes[offset]! << 24) |
      (bytes[offset + 1]! << 16) |
      (bytes[offset + 2]! << 8) |
      bytes[offset + 3]!) >>>
    0
  );
}

function asciiAt(bytes: Uint8Array, offset: number, text: string): boolean {
  if (bytes.byteLength < offset + text.length) return false;
  for (let index = 0; index < text.length; index += 1) {
    if (bytes[offset + index] !== text.charCodeAt(index)) return false;
  }
  return true;
}

function readJpegDimensions(bytes: Uint8Array): PhotoDimensions | null {
  if (bytes.byteLength < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) {
    return null;
  }
  let offset = 2;
  while (offset < bytes.byteLength) {
    if (bytes[offset] !== 0xff) return null;
    while (offset < bytes.byteLength && bytes[offset] === 0xff) offset += 1;
    if (offset >= bytes.byteLength) return null;
    const marker = bytes[offset]!;
    offset += 1;
    if (marker === 0x01 || marker === 0xd8 || (marker >= 0xd0 && marker <= 0xd7)) {
      continue;
    }
    if (marker === 0xd9 || marker === 0xda) return null;
    if (offset + 2 > bytes.byteLength) return null;
    const segmentLength = readU16BE(bytes, offset);
    if (segmentLength < 2 || offset + segmentLength > bytes.byteLength) {
      return null;
    }
    const isStartOfFrame =
      marker >= 0xc0 &&
      marker <= 0xcf &&
      marker !== 0xc4 &&
      marker !== 0xc8 &&
      marker !== 0xcc;
    if (isStartOfFrame) {
      if (segmentLength < 7) return null;
      const height = readU16BE(bytes, offset + 3);
      const width = readU16BE(bytes, offset + 5);
      return width > 0 && height > 0 ? { width, height } : null;
    }
    offset += segmentLength;
  }
  return null;
}

function readWebpDimensions(bytes: Uint8Array): PhotoDimensions | null {
  if (
    bytes.byteLength < 20 ||
    !asciiAt(bytes, 0, "RIFF") ||
    !asciiAt(bytes, 8, "WEBP")
  ) {
    return null;
  }
  let offset = 12;
  while (offset + 8 <= bytes.byteLength) {
    const chunkSize = readU32LE(bytes, offset + 4);
    const dataStart = offset + 8;
    if (dataStart + chunkSize > bytes.byteLength) return null;
    if (asciiAt(bytes, offset, "VP8X") && chunkSize >= 10) {
      const width = readU24LE(bytes, dataStart + 4) + 1;
      const height = readU24LE(bytes, dataStart + 7) + 1;
      return { width, height };
    }
    if (
      asciiAt(bytes, offset, "VP8 ") &&
      chunkSize >= 10 &&
      bytes[dataStart + 3] === 0x9d &&
      bytes[dataStart + 4] === 0x01 &&
      bytes[dataStart + 5] === 0x2a
    ) {
      const width = readU16LE(bytes, dataStart + 6) & 0x3fff;
      const height = readU16LE(bytes, dataStart + 8) & 0x3fff;
      return width > 0 && height > 0 ? { width, height } : null;
    }
    if (
      asciiAt(bytes, offset, "VP8L") &&
      chunkSize >= 5 &&
      bytes[dataStart] === 0x2f
    ) {
      const bits = readU32LE(bytes, dataStart + 1);
      const width = (bits & 0x3fff) + 1;
      const height = ((bits >>> 14) & 0x3fff) + 1;
      return { width, height };
    }
    offset = dataStart + chunkSize + (chunkSize & 1);
  }
  return null;
}

/**
 * Reads photo dimensions from allowlisted image headers before decoding, so
 * oversized images are rejected without allocating a large bitmap.
 */
export function readPhotoDimensions(
  bytes: Uint8Array,
  mime: string,
): PhotoDimensions | null {
  const type = mime.toLowerCase();
  if (type === "image/png") {
    if (
      bytes.byteLength < 24 ||
      bytes[0] !== 0x89 ||
      !asciiAt(bytes, 1, "PNG\r\n\x1a\n") ||
      !asciiAt(bytes, 12, "IHDR")
    ) {
      return null;
    }
    const width = readU32BE(bytes, 16);
    const height = readU32BE(bytes, 20);
    return width > 0 && height > 0 ? { width, height } : null;
  }
  if (type === "image/gif") {
    if (
      bytes.byteLength < 10 ||
      (!asciiAt(bytes, 0, "GIF87a") && !asciiAt(bytes, 0, "GIF89a"))
    ) {
      return null;
    }
    const width = readU16LE(bytes, 6);
    const height = readU16LE(bytes, 8);
    return width > 0 && height > 0 ? { width, height } : null;
  }
  if (type === "image/jpeg") return readJpegDimensions(bytes);
  if (type === "image/webp") return readWebpDimensions(bytes);
  return null;
}

const INK = "#1c1917";
const MUTED = "#57534e";
const TEAL = "#115e59";
const AMBER_INK = "#451a03";
const AMBER_BG = "#fffbeb";
const AMBER_BORDER = "#d97706";

interface TextStyle {
  fontSize?: number;
  weight?: number;
  lineHeight?: number;
  color?: string;
  x?: number;
  maxWidth?: number;
}

interface PreparedPhoto {
  source: CanvasImageSource;
  width: number;
  height: number;
  dispose(): void;
}

export interface DossierRendererOptions {
  lang: Lang;
  now: number;
  disclaimer: LocalizedText;
}

export interface DossierRenderer {
  addCover(input: { dirAnswerCount: number; evidenceCount: number }): Promise<void>;
  addDirSection(input: {
    sectionId: string;
    sectionNumber: number;
    sectionTitle: LocalizedText;
    choices: readonly DossierDirChoice[];
  }): Promise<void>;
  addEvidenceHeading(): Promise<void>;
  addTextEvidence(input: { metadata: EvidenceMetadata; text: string }): Promise<void>;
  addDetailsEvidence(input: { metadata: EvidenceMetadata }): Promise<void>;
  addPhotoEvidence(input: {
    metadata: EvidenceMetadata;
    bytes: Uint8Array<ArrayBuffer>;
    mime: string;
  }): Promise<void>;
  addSources(sources: readonly DossierSourceEntry[]): Promise<void>;
  finish(): Promise<RenderedPage[]>;
  dispose(): void;
}

export class CanvasDossierRenderer implements DossierRenderer {
  private readonly lang: Lang;
  private readonly now: number;
  private readonly disclaimer: LocalizedText;
  private readonly canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null;
  private readonly pageWidth = DOSSIER_PAGE_WIDTH_PX;
  private readonly pageHeight = DOSSIER_PAGE_HEIGHT_PX;
  private readonly marginX = 84;
  private readonly top = 84;
  private readonly bottom: number;
  private readonly contentWidth: number;
  private y = 0;
  private currentOpen = false;
  private pages: RenderedPage[] = [];
  private totalBytes = 0;
  private disposed = false;
  private readonly cleanups = new Set<() => void>();
  private readonly disposeWaiters = new Set<() => void>();

  constructor(options: DossierRendererOptions) {
    this.lang = options.lang;
    this.now = options.now;
    this.disclaimer = options.disclaimer;
    if (typeof document === "undefined") {
      throw new DossierError("unsupported_browser");
    }
    this.canvas = document.createElement("canvas");
    this.canvas.width = this.pageWidth;
    this.canvas.height = this.pageHeight;
    const ctx = this.canvas.getContext("2d");
    if (!ctx) throw new DossierError("unsupported_browser");
    this.ctx = ctx;
    this.bottom = this.pageHeight - 112;
    this.contentWidth = this.pageWidth - this.marginX * 2;
    const isHi = this.lang === "hi";
    this.bodySize = isHi ? 27 : 27;
  }

  private readonly bodySize: number;

  private assertActive(): CanvasRenderingContext2D {
    if (this.disposed || !this.ctx) throw new DossierError("cancelled");
    return this.ctx;
  }

  /**
   * Registers a best-effort cleanup task that runs on dispose. Returns an
   * unregister function so normal completion can detach it.
   */
  private registerCleanup(task: () => void): () => void {
    if (this.disposed) {
      try {
        task();
      } catch {
        // Best-effort cleanup only.
      }
      return () => {};
    }
    this.cleanups.add(task);
    return () => {
      this.cleanups.delete(task);
    };
  }

  /** Rejects promptly with "cancelled" when the renderer is disposed. */
  private raceDispose<T>(promise: Promise<T>): Promise<T> {
    return new Promise<T>((resolve, reject) => {
      let settled = false;
      const onDispose = () => {
        if (settled) return;
        settled = true;
        this.disposeWaiters.delete(onDispose);
        reject(new DossierError("cancelled"));
      };
      this.disposeWaiters.add(onDispose);
      promise.then(
        (value) => {
          if (settled) return;
          settled = true;
          this.disposeWaiters.delete(onDispose);
          if (this.disposed) reject(new DossierError("cancelled"));
          else resolve(value);
        },
        (error: unknown) => {
          if (settled) return;
          settled = true;
          this.disposeWaiters.delete(onDispose);
          reject(error);
        },
      );
      if (this.disposed) onDispose();
    });
  }

  private fontString(size: number, weight = 400): string {
    return `${weight} ${size}px "${DOSSIER_FONT_FAMILY}", "Noto Sans Devanagari", "Nirmala UI", "Mangal", sans-serif`;
  }

  private drawLine(
    ctx: CanvasRenderingContext2D,
    text: string,
    x: number,
    width: number,
    top: number,
    size: number,
    font: string,
    color: string,
  ) {
    if (!text) return;
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.textBaseline = "alphabetic";
    const rtl = isRtlText(text);
    ctx.direction = rtl ? "rtl" : "ltr";
    ctx.textAlign = rtl ? "right" : "left";
    ctx.fillText(text, rtl ? x + width : x, top + size);
    ctx.direction = "ltr";
    ctx.textAlign = "left";
  }

  private async startPage(): Promise<void> {
    if (this.disposed) throw new DossierError("cancelled");
    if (this.currentOpen) await this.finalizePage();
    if (this.disposed) throw new DossierError("cancelled");
    if (this.pages.length >= DOSSIER_LIMITS.maxPages) {
      throw new DossierError("too_many_pages");
    }
    this.canvas.width = this.pageWidth;
    this.canvas.height = this.pageHeight;
    const ctx = this.assertActive();
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, this.pageWidth, this.pageHeight);
    ctx.textBaseline = "alphabetic";
    ctx.direction = "ltr";
    ctx.textAlign = "left";
    this.y = this.top;
    this.currentOpen = true;
  }

  private async ensureSpace(height: number): Promise<void> {
    if (!this.currentOpen) await this.startPage();
    if (this.y + height > this.bottom) await this.startPage();
  }

  private async space(height: number): Promise<void> {
    if (!this.currentOpen) await this.startPage();
    if (this.y + height > this.bottom) {
      await this.startPage();
    } else {
      this.y += height;
    }
  }

  private async paragraph(text: string, style: TextStyle = {}): Promise<void> {
    const size = style.fontSize ?? this.bodySize;
    const weight = style.weight ?? 400;
    const lineHeight = style.lineHeight ?? Math.round(size * 1.45);
    const color = style.color ?? INK;
    const x = this.marginX + (style.x ?? 0);
    const maxWidth = style.maxWidth ?? this.contentWidth - (style.x ?? 0);
    const font = this.fontString(size, weight);
    assertNonEmptyWidth(maxWidth);
    const ctx = this.assertActive();
    ctx.font = font;
    const lines = wrapText(text, maxWidth, (value) => ctx.measureText(value).width);

    for (const line of lines) {
      await this.ensureSpace(lineHeight);
      if (this.disposed) throw new DossierError("cancelled");
      const active = this.assertActive();
      this.drawLine(active, line, x, maxWidth, this.y, size, font, color);
      this.y += lineHeight;
    }
  }

  private async callout(text: string, style: TextStyle = {}): Promise<void> {
    const size = style.fontSize ?? this.bodySize;
    const weight = style.weight ?? 600;
    const lineHeight = style.lineHeight ?? Math.round(size * 1.45);
    const font = this.fontString(size, weight);
    const context = this.assertActive();
    context.font = font;
    const lines = wrapText(text, this.contentWidth - 48, (value) =>
      context.measureText(value).width,
    );
    const padding = 24;
    const height = lines.length * lineHeight + padding * 2;
    await this.ensureSpace(height + 12);
    if (this.disposed) throw new DossierError("cancelled");
    const active = this.assertActive();
    active.fillStyle = AMBER_BG;
    active.fillRect(this.marginX, this.y, this.contentWidth, height);
    active.strokeStyle = AMBER_BORDER;
    active.lineWidth = 2;
    active.strokeRect(this.marginX, this.y, this.contentWidth, height);
    let lineY = this.y + padding;
    for (const line of lines) {
      this.drawLine(
        active,
        line,
        this.marginX + padding,
        this.contentWidth - padding * 2,
        lineY,
        size,
        font,
        style.color ?? AMBER_INK,
      );
      lineY += lineHeight;
    }
    this.y += height + 18;
  }

  private drawFooter(ctx: CanvasRenderingContext2D, pageNumber: number) {
    const size = 19;
    const font = this.fontString(size, 400);
    const footer = pickText(L.pdfFooter, this.lang);
    const page = `${pickText(L.pdfPage, this.lang)} ${pageNumber}`;
    ctx.font = font;
    const pageWidth = ctx.measureText(page).width;
    ctx.fillStyle = "#e7e5e4";
    ctx.fillRect(this.marginX, this.pageHeight - 80, this.contentWidth, 1.5);
    this.drawLine(
      ctx,
      footer,
      this.marginX,
      this.contentWidth - pageWidth - 18,
      this.pageHeight - 64,
      size,
      font,
      MUTED,
    );
    ctx.font = font;
    ctx.fillStyle = MUTED;
    ctx.textAlign = "right";
    ctx.direction = "ltr";
    ctx.fillText(page, this.pageWidth - this.marginX, this.pageHeight - 64 + size);
    ctx.textAlign = "left";
  }

  private encodeCanvas(): Promise<Blob> {
    if (this.disposed) {
      return Promise.reject(new DossierError("cancelled"));
    }
    const encoding = new Promise<Blob>((resolve, reject) => {
      try {
        this.canvas.toBlob(
          (blob) => {
            if (this.disposed) {
              reject(new DossierError("cancelled"));
            } else if (blob) {
              resolve(blob);
            } else {
              reject(new DossierError("generation_failed"));
            }
          },
          "image/jpeg",
          DOSSIER_LIMITS.jpegQuality,
        );
      } catch {
        reject(new DossierError("unsupported_browser"));
      }
    });
    return this.raceDispose(encoding);
  }

  private async finalizePage(): Promise<void> {
    const ctx = this.assertActive();
    this.drawFooter(ctx, this.pages.length + 1);
    const blob = await this.encodeCanvas();
    if (this.disposed) throw new DossierError("cancelled");
    const bufferPromise = blob.arrayBuffer();
    // If dispose wins the race, zero the late buffer when it eventually lands.
    void bufferPromise.then(
      (late) => {
        if (this.disposed) new Uint8Array(late).fill(0);
      },
      () => {
        // Failure is reported through the raced promise below.
      },
    );
    let buffer: ArrayBuffer;
    try {
      buffer = await this.raceDispose(bufferPromise);
    } catch (error) {
      if (this.disposed) throw new DossierError("cancelled");
      if (error instanceof DossierError) throw error;
      throw new DossierError("generation_failed");
    }
    if (this.disposed) {
      new Uint8Array(buffer).fill(0);
      throw new DossierError("cancelled");
    }
    const bytes = new Uint8Array(buffer);
    if (this.disposed) {
      bytes.fill(0);
      throw new DossierError("cancelled");
    }
    this.totalBytes += bytes.byteLength;
    if (this.totalBytes > DOSSIER_LIMITS.maxPdfBytes) {
      bytes.fill(0);
      throw new DossierError("pdf_too_large");
    }
    this.pages.push({
      bytes,
      width: this.pageWidth,
      height: this.pageHeight,
    });
    this.currentOpen = false;
  }

  async addCover(input: {
    dirAnswerCount: number;
    evidenceCount: number;
  }): Promise<void> {
    await this.startPage();
    await this.paragraph(pickText(L.pdfTitle, this.lang), {
      fontSize: 46,
      weight: 700,
      lineHeight: 60,
      color: TEAL,
    });
    await this.space(14);
    await this.callout(pickText(L.userPreparedNotice, this.lang), {
      fontSize: 27,
      weight: 700,
      lineHeight: 40,
    });
    await this.paragraph(this.disclaimer[this.lang], {
      fontSize: 27,
      weight: 700,
      lineHeight: 40,
      color: AMBER_INK,
    });
    await this.space(12);
    await this.paragraph(
      `${pickText(L.pdfPreparedOn, this.lang)}: ${formatDossierDate(this.now, this.lang)}`,
      { fontSize: 24, color: MUTED },
    );
    await this.space(10);
    await this.paragraph(pickText(L.pdfLimitation, this.lang), {
      fontSize: 22,
      lineHeight: 34,
      color: MUTED,
    });
    await this.space(16);
    await this.paragraph(
      `${pickText(L.pdfDirHeading, this.lang)}: ${input.dirAnswerCount} · ${pickText(L.pdfEvidenceHeading, this.lang)}: ${input.evidenceCount}`,
      { fontSize: 22, lineHeight: 34, color: MUTED },
    );
  }

  async addDirSection(input: {
    sectionId: string;
    sectionNumber: number;
    sectionTitle: LocalizedText;
    choices: readonly DossierDirChoice[];
  }): Promise<void> {
    if (input.choices.length === 0) return;
    await this.ensureSpace(150);
    await this.paragraph(
      `${input.sectionNumber}. ${input.sectionTitle[this.lang]}`,
      { fontSize: 34, weight: 700, lineHeight: 48, color: TEAL },
    );
    const first = input.choices[0];
    if (first) {
      await this.paragraph(`[${first.sectionSource}]`, {
        fontSize: 20,
        lineHeight: 30,
        color: MUTED,
      });
    }
    await this.space(6);

    let previousRow: string | undefined;
    for (const choice of input.choices) {
      if (choice.rowId !== undefined && choice.rowId !== previousRow) {
        previousRow = choice.rowId;
        await this.space(6);
        await this.paragraph(
          dossierRowLabel(
            input.sectionId,
            choice.rowNumber ?? 1,
            this.lang,
          ),
          { fontSize: 27, weight: 700, lineHeight: 40, color: TEAL },
        );
      }
      await this.ensureSpace(88);
      await this.paragraph(choice.field.label[this.lang], {
        fontSize: 25,
        weight: 700,
        lineHeight: 36,
      });
      if (choice.field.type === "checklist") {
        const selected = Array.isArray(choice.value) ? choice.value : [];
        for (const option of choice.field.options ?? []) {
          if (!selected.includes(option.id)) continue;
          const suffix = option.source ? ` [${option.source}]` : "";
          await this.paragraph(`• ${option.label[this.lang]}${suffix}`, {
            fontSize: this.bodySize,
            lineHeight: 40,
            x: 24,
          });
        }
      } else if (typeof choice.value === "string") {
        await this.paragraph(choice.value, {
          fontSize: this.bodySize,
          lineHeight: 40,
        });
      }
      await this.space(14);
    }
  }

  async addEvidenceHeading(): Promise<void> {
    await this.ensureSpace(150);
    await this.space(10);
    await this.paragraph(pickText(L.pdfEvidenceHeading, this.lang), {
      fontSize: 36,
      weight: 700,
      lineHeight: 50,
      color: TEAL,
    });
    await this.paragraph(pickText(L.pdfSelectedEvidenceIntro, this.lang), {
      fontSize: 22,
      lineHeight: 34,
      color: MUTED,
    });
    await this.space(12);
  }

  private kindLabel(metadata: EvidenceMetadata): string {
    if (metadata.kind === "photo") return pickText(L.kindPhoto, this.lang);
    if (metadata.kind === "audio") return pickText(L.kindAudio, this.lang);
    if (metadata.kind === "document") return pickText(L.kindDocument, this.lang);
    return pickText(L.kindText, this.lang);
  }

  private async evidenceHeader(metadata: EvidenceMetadata): Promise<void> {
    await this.ensureSpace(160);
    await this.space(10);
    await this.paragraph(this.kindLabel(metadata), {
      fontSize: 22,
      weight: 700,
      lineHeight: 32,
      color: TEAL,
    });
    await this.paragraph(metadata.title, {
      fontSize: 31,
      weight: 700,
      lineHeight: 43,
    });
    const metaParts = [
      `${pickText(L.pdfAddedLabel, this.lang)}: ${formatDossierDate(metadata.addedAt, this.lang)}`,
      `${pickText(L.pdfSizeLabel, this.lang)}: ${formatBytes(metadata.contentBytes)}`,
    ];
    if (metadata.source?.fileName) {
      metaParts.push(
        `${pickText(L.pdfFileNameLabel, this.lang)}: ${metadata.source.fileName}`,
      );
    }
    await this.paragraph(metaParts.join(" · "), {
      fontSize: 21,
      lineHeight: 32,
      color: MUTED,
    });
    if (metadata.note) {
      await this.paragraph(pickText(L.pdfNoteLabel, this.lang), {
        fontSize: 23,
        weight: 700,
        lineHeight: 34,
      });
      await this.paragraph(metadata.note, {
        fontSize: 24,
        lineHeight: 36,
        color: MUTED,
      });
    }
  }

  async addTextEvidence(input: {
    metadata: EvidenceMetadata;
    text: string;
  }): Promise<void> {
    await this.evidenceHeader(input.metadata);
    await this.space(6);
    await this.paragraph(input.text, {
      fontSize: this.bodySize,
      lineHeight: 40,
    });
    await this.space(18);
  }

  async addDetailsEvidence(input: {
    metadata: EvidenceMetadata;
  }): Promise<void> {
    await this.evidenceHeader(input.metadata);
    await this.callout(pickText(L.pdfDetailsOnlyNotice, this.lang), {
      fontSize: 22,
      weight: 600,
      lineHeight: 33,
    });
    await this.space(8);
  }

  private async createCanvas(
    width: number,
    height: number,
  ): Promise<{ canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }> {
    if (typeof document === "undefined") {
      throw new DossierError("unsupported_browser");
    }
    let canvas: HTMLCanvasElement;
    try {
      canvas = document.createElement("canvas");
    } catch {
      throw new DossierError("unsupported_browser");
    }
    canvas.width = width;
    canvas.height = height;
    let ctx: CanvasRenderingContext2D | null;
    try {
      ctx = canvas.getContext("2d");
    } catch {
      throw new DossierError("unsupported_browser");
    }
    if (!ctx) throw new DossierError("unsupported_browser");
    return { canvas, ctx };
  }

  private async preparePhoto(
    bytes: Uint8Array<ArrayBuffer>,
    mime: string,
  ): Promise<PreparedPhoto> {
    if (this.disposed) throw new DossierError("cancelled");
    if (!mime || typeof Blob === "undefined") {
      throw new DossierError("photo_decode_failed");
    }
    const headerDimensions = readPhotoDimensions(bytes, mime);
    if (!headerDimensions) {
      throw new DossierError("photo_decode_failed");
    }
    if (
      headerDimensions.width > 20_000 ||
      headerDimensions.height > 20_000 ||
      headerDimensions.width * headerDimensions.height > 100_000_000
    ) {
      throw new DossierError("photo_too_large");
    }
    let blob: Blob;
    try {
      blob = new Blob([bytes], { type: mime });
    } catch {
      throw new DossierError("photo_decode_failed");
    }

    let source: CanvasImageSource | null = null;
    let sourceCleanup: (() => void) | null = null;
    let width = 0;
    let height = 0;

    const cleanups = new Set<() => void>();
    const runCleanups = () => {
      for (const task of [...cleanups]) {
        cleanups.delete(task);
        try {
          task();
        } catch {
          // Best-effort cleanup only.
        }
      }
    };
    const unregisterRendererCleanup = this.registerCleanup(runCleanups);

    try {
      if (typeof createImageBitmap === "function") {
        let bitmap: ImageBitmap | null = null;
        let abandoned = false;
        const release = () => {
          abandoned = true;
          const current = bitmap;
          bitmap = null;
          if (current) {
            try {
              current.close();
            } catch {
              // The browser may already have released the bitmap.
            }
          }
        };
        cleanups.add(release);
        const decoded = createImageBitmap(blob).then((value) => {
          bitmap = value;
          if (abandoned || this.disposed) {
            release();
            throw new DossierError("cancelled");
          }
          return value;
        });
        const value = await this.raceDispose(decoded);
        if (this.disposed || abandoned) {
          release();
          throw new DossierError("cancelled");
        }
        width = value.width;
        height = value.height;
        source = value;
        sourceCleanup = release;
      } else if (
        typeof Image !== "undefined" &&
        typeof URL !== "undefined" &&
        typeof URL.createObjectURL === "function"
      ) {
        const url = URL.createObjectURL(blob);
        const image = new Image();
        let abandoned = false;
        let loaded = false;
        const release = () => {
          abandoned = true;
          image.onload = null;
          image.onerror = null;
          if (image.src) image.src = "";
          try {
            URL.revokeObjectURL(url);
          } catch {
            // Revoking an already released URL is harmless.
          }
        };
        cleanups.add(release);
        const loading = new Promise<void>((resolve, reject) => {
          image.onload = () => {
            loaded = true;
            resolve();
          };
          image.onerror = () => reject(new DossierError("photo_decode_failed"));
          image.src = url;
        });
        await this.raceDispose(loading);
        if (this.disposed || abandoned) {
          release();
          throw new DossierError("cancelled");
        }
        if (!loaded) throw new DossierError("photo_decode_failed");
        width = image.naturalWidth;
        height = image.naturalHeight;
        source = image;
        sourceCleanup = release;
      } else {
        throw new DossierError("unsupported_browser");
      }

      if (width < 1 || height < 1) {
        throw new DossierError("photo_decode_failed");
      }
      if (width > 20_000 || height > 20_000 || width * height > 100_000_000) {
        throw new DossierError("photo_too_large");
      }

      const scale = Math.min(
        1,
        DOSSIER_LIMITS.photoMaxEdge / Math.max(width, height),
      );
      if (scale >= 1) {
        const preparedSource = source;
        source = null;
        sourceCleanup = null;
        return {
          source: preparedSource,
          width,
          height,
          dispose: () => {
            try {
              runCleanups();
            } finally {
              unregisterRendererCleanup();
            }
          },
        };
      }

      const targetWidth = Math.max(1, Math.round(width * scale));
      const targetHeight = Math.max(1, Math.round(height * scale));
      const { canvas, ctx } = await this.createCanvas(targetWidth, targetHeight);
      if (this.disposed) {
        canvas.width = 0;
        canvas.height = 0;
        throw new DossierError("cancelled");
      }
      const zeroCanvas = () => {
        canvas.width = 0;
        canvas.height = 0;
      };
      cleanups.add(zeroCanvas);
      try {
        ctx.drawImage(source, 0, 0, targetWidth, targetHeight);
      } catch {
        throw new DossierError("photo_decode_failed");
      }
      if (sourceCleanup) {
        cleanups.delete(sourceCleanup);
        sourceCleanup();
        sourceCleanup = null;
      }
      source = null;
      if (this.disposed) throw new DossierError("cancelled");
      return {
        source: canvas,
        width: targetWidth,
        height: targetHeight,
        dispose: () => {
          try {
            runCleanups();
          } finally {
            unregisterRendererCleanup();
          }
        },
      };
    } catch (error) {
      runCleanups();
      unregisterRendererCleanup();
      if (this.disposed) throw new DossierError("cancelled");
      if (error instanceof DossierError) throw error;
      throw new DossierError("photo_decode_failed");
    }
  }

  async addPhotoEvidence(input: {
    metadata: EvidenceMetadata;
    bytes: Uint8Array<ArrayBuffer>;
    mime: string;
  }): Promise<void> {
    const prepared = await this.preparePhoto(input.bytes, input.mime);
    try {
      if (this.disposed) throw new DossierError("cancelled");
      await this.evidenceHeader(input.metadata);
      await this.space(8);

      const maxWidth = this.contentWidth;
      const maxHeight = 1080;
      const scale = Math.min(
        maxWidth / prepared.width,
        maxHeight / prepared.height,
        1,
      );
      const drawWidth = Math.max(1, Math.round(prepared.width * scale));
      const drawHeight = Math.max(1, Math.round(prepared.height * scale));
      await this.ensureSpace(drawHeight + 24);
      if (this.disposed) throw new DossierError("cancelled");
      const ctx = this.assertActive();
      const x = this.marginX + Math.round((this.contentWidth - drawWidth) / 2);
      ctx.drawImage(prepared.source, x, this.y, drawWidth, drawHeight);
      this.y += drawHeight + 24;
    } finally {
      prepared.dispose();
    }
  }

  async addSources(sources: readonly DossierSourceEntry[]): Promise<void> {
    if (sources.length === 0) return;
    await this.ensureSpace(150);
    await this.space(10);
    await this.paragraph(pickText(L.pdfSourcesHeading, this.lang), {
      fontSize: 34,
      weight: 700,
      lineHeight: 48,
      color: TEAL,
    });
    await this.space(8);
    for (const entry of sources) {
      await this.ensureSpace(120);
      await this.paragraph(
        `[${entry.key}] ${entry.source.title}`,
        { fontSize: 25, weight: 700, lineHeight: 37 },
      );
      await this.paragraph(
        `${pickText(L.pdfCheckedLabel, this.lang)}: ${entry.source.checked}`,
        { fontSize: 21, lineHeight: 32, color: MUTED },
      );
      if (entry.source.url !== null) {
        await this.paragraph(
          `${pickText(L.pdfUrlLabel, this.lang)}: ${entry.source.url}`,
          { fontSize: 21, lineHeight: 32, color: MUTED },
        );
      }
      if (entry.source.note) {
        await this.paragraph(
          `${pickText(L.pdfNoteLabel, this.lang)}: ${entry.source.note}`,
          { fontSize: 21, lineHeight: 32, color: MUTED },
        );
      }
      await this.space(12);
    }
  }

  async finish(): Promise<RenderedPage[]> {
    if (this.disposed) throw new DossierError("cancelled");
    if (this.currentOpen) await this.finalizePage();
    if (this.disposed) throw new DossierError("cancelled");
    if (this.pages.length === 0) throw new DossierError("generation_failed");
    const pages = this.pages;
    this.pages = [];
    return pages;
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    for (const waiter of [...this.disposeWaiters]) {
      try {
        waiter();
      } catch {
        // Best-effort cancellation only.
      }
    }
    this.disposeWaiters.clear();
    for (const task of [...this.cleanups]) {
      this.cleanups.delete(task);
      try {
        task();
      } catch {
        // The browser may already have released the resource.
      }
    }
    this.cleanups.clear();
    for (const page of this.pages) page.bytes.fill(0);
    this.pages = [];
    this.currentOpen = false;
    try {
      this.canvas.width = 0;
      this.canvas.height = 0;
    } catch {
      // The browser may already have released the canvas backing store.
    }
    this.ctx = null;
  }
}

function assertNonEmptyWidth(value: number) {
  if (!Number.isFinite(value) || value <= 0) {
    throw new DossierError("generation_failed");
  }
}

export function createDossierRenderer(
  options: DossierRendererOptions,
): DossierRenderer {
  return new CanvasDossierRenderer(options);
}
