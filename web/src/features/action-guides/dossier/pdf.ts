import { DOSSIER_LIMITS, DossierError } from "./model";

export interface RenderedPage {
  /** JPEG bytes produced by the local canvas. Ownership passes to the caller. */
  bytes: Uint8Array<ArrayBuffer>;
  width: number;
  height: number;
}

export interface PdfBuildOptions {
  pageWidthPt?: number;
  pageHeightPt?: number;
  maxBytes?: number;
  title?: string;
  producer?: string;
}

const encoder = new TextEncoder();

function pdfLiteral(value: string): string {
  // Metadata strings are fixed ASCII interface values; escape PDF delimiters.
  return value
    .replace(/[^\x20-\x7e]/g, "?")
    .replace(/([\\()])/g, "\\$1");
}

function isJpeg(bytes: Uint8Array<ArrayBuffer>): boolean {
  return (
    bytes.byteLength > 4 &&
    bytes[0] === 0xff &&
    bytes[1] === 0xd8 &&
    bytes[bytes.byteLength - 2] === 0xff &&
    bytes[bytes.byteLength - 1] === 0xd9
  );
}

function formatNumber(value: number): string {
  return Number.isInteger(value) ? String(value) : value.toFixed(2);
}

/**
 * Builds a minimal PDF 1.4 document whose pages are JPEG image XObjects.
 * No text, font or external resource is embedded, so there is no script
 * execution surface and no text that can expose plaintext in PDF syntax.
 */
export function buildPdfChunks(
  pages: readonly RenderedPage[],
  options: PdfBuildOptions = {},
): Uint8Array<ArrayBuffer>[] {
  if (pages.length < 1) throw new DossierError("generation_failed");
  if (pages.length > DOSSIER_LIMITS.maxPages) {
    throw new DossierError("too_many_pages");
  }

  const pageWidth = options.pageWidthPt ?? DOSSIER_LIMITS.pageWidthPt;
  const pageHeight = options.pageHeightPt ?? DOSSIER_LIMITS.pageHeightPt;
  const maxBytes = options.maxBytes ?? DOSSIER_LIMITS.maxPdfBytes;
  const title = pdfLiteral(options.title ?? "SheLaw preparation dossier");
  const producer = pdfLiteral(options.producer ?? "SheLaw client-side PDF");
  const pageCount = pages.length;
  const infoObject = 3 + pageCount * 3;
  const objectCount = infoObject;
  const chunks: Uint8Array<ArrayBuffer>[] = [];
  const offsets = new Array<number>(objectCount + 1).fill(0);
  let length = 0;

  function checkSize() {
    if (length > maxBytes) throw new DossierError("pdf_too_large");
  }

  function pushText(text: string) {
    const bytes = encoder.encode(text);
    chunks.push(bytes);
    length += bytes.byteLength;
    checkSize();
  }

  function pushBytes(bytes: Uint8Array<ArrayBuffer>) {
    chunks.push(bytes);
    length += bytes.byteLength;
    checkSize();
  }

  function startObject(objectNumber: number) {
    offsets[objectNumber] = length;
    pushText(`${objectNumber} 0 obj\n`);
  }

  function endObject() {
    pushText("endobj\n");
  }

  pushText("%PDF-1.4\n");
  pushBytes(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));

  startObject(1);
  pushText("<< /Type /Catalog /Pages 2 0 R >>\n");
  endObject();

  const kids = pages.map((_, index) => `${3 + index * 3} 0 R`).join(" ");
  startObject(2);
  pushText(`<< /Type /Pages /Kids [${kids}] /Count ${pageCount} >>\n`);
  endObject();

  pages.forEach((page, index) => {
    if (
      !Number.isSafeInteger(page.width) ||
      !Number.isSafeInteger(page.height) ||
      page.width < 1 ||
      page.height < 1 ||
      page.width > 20_000 ||
      page.height > 20_000 ||
      !isJpeg(page.bytes)
    ) {
      throw new DossierError("generation_failed");
    }

    const pageObject = 3 + index * 3;
    const imageObject = pageObject + 1;
    const contentObject = pageObject + 2;
    const content = `q\n${formatNumber(pageWidth)} 0 0 ${formatNumber(pageHeight)} 0 0 cm\n/Im0 Do\nQ\n`;
    const contentBytes = encoder.encode(content);

    startObject(pageObject);
    pushText(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${formatNumber(pageWidth)} ${formatNumber(pageHeight)}] /Resources << /XObject << /Im0 ${imageObject} 0 R >> >> /Contents ${contentObject} 0 R >>\n`,
    );
    endObject();

    startObject(imageObject);
    pushText(
      `<< /Type /XObject /Subtype /Image /Width ${page.width} /Height ${page.height} /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ${page.bytes.byteLength} >>\nstream\n`,
    );
    pushBytes(page.bytes);
    pushText("\nendstream\n");
    endObject();

    startObject(contentObject);
    pushText(
      `<< /Length ${contentBytes.byteLength} >>\nstream\n${content}endstream\n`,
    );
    endObject();
  });

  startObject(infoObject);
  pushText(`<< /Title (${title}) /Producer (${producer}) >>\n`);
  endObject();

  const xrefOffset = length;
  const size = objectCount + 1;
  pushText(`xref\n0 ${size}\n`);
  pushText("0000000000 65535 f \n");
  for (let objectNumber = 1; objectNumber <= objectCount; objectNumber += 1) {
    const offset = offsets[objectNumber] ?? 0;
    pushText(`${String(offset).padStart(10, "0")} 00000 n \n`);
  }
  pushText(
    `trailer\n<< /Size ${size} /Root 1 0 R /Info ${infoObject} 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
  );

  return chunks;
}

export function buildPdfBlob(
  pages: readonly RenderedPage[],
  options: PdfBuildOptions = {},
): Blob {
  const chunks = buildPdfChunks(pages, options);
  return new Blob(chunks, { type: "application/pdf" });
}
