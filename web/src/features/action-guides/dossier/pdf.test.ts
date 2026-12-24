import { describe, expect, it } from "vitest";
import { DOSSIER_LIMITS, DossierError } from "./model";
import { buildPdfBlob, buildPdfChunks, type RenderedPage } from "./pdf";

const encoder = new TextEncoder();

function concat(chunks: readonly Uint8Array[]): Uint8Array {
  const length = chunks.reduce((total, chunk) => total + chunk.byteLength, 0);
  const result = new Uint8Array(length);
  let offset = 0;
  for (const chunk of chunks) {
    result.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return result;
}

function decode(bytes: Uint8Array): string {
  return new TextDecoder("latin1").decode(bytes);
}

function jpeg(payload: string): Uint8Array<ArrayBuffer> {
  const body = encoder.encode(payload);
  const bytes = new Uint8Array(body.byteLength + 4);
  bytes[0] = 0xff;
  bytes[1] = 0xd8;
  bytes.set(body, 2);
  bytes[bytes.byteLength - 2] = 0xff;
  bytes[bytes.byteLength - 1] = 0xd9;
  return bytes;
}

function page(payload: string, width = 1191, height = 1684): RenderedPage {
  return { bytes: jpeg(payload), width, height };
}

describe("minimal raster PDF writer", () => {
  it("builds a valid image-only PDF with matching xref offsets and stream lengths", async () => {
    const pages = [page("first page bytes"), page("second page bytes")];
    const chunks = buildPdfChunks(pages, {
      title: "Test (dossier)",
      producer: "Unit test \\ writer",
    });
    const bytes = concat(chunks);
    const text = decode(bytes);

    expect(text.startsWith("%PDF-1.4\n")).toBe(true);
    expect(text).toContain("/Type /Catalog");
    expect(text).toContain("/Count 2");
    expect(text).toContain("/Filter /DCTDecode");
    expect(text).toContain("/MediaBox [0 0 595.28 841.89]");
    expect(text).toContain("/Title (Test \\(dossier\\))");
    expect(text).toContain("/Producer (Unit test \\\\ writer)");
    expect(text).not.toContain("/Font");
    expect(text).not.toContain("/JavaScript");
    expect(text).not.toContain("/URI");
    expect(text.trimEnd().endsWith("%%EOF")).toBe(true);

    const startXrefMatch = text.match(/startxref\n(\d+)\n%%EOF/);
    expect(startXrefMatch).not.toBeNull();
    const xrefOffset = Number(startXrefMatch![1]);
    expect(text.slice(xrefOffset, xrefOffset + 5)).toBe("xref\n");
    const xrefSection = text.slice(xrefOffset);
    const lines = xrefSection.split("\n");
    expect(lines[1]).toBe(`0 ${3 + pages.length * 3 + 1}`);
    expect(lines[2]).toBe("0000000000 65535 f ");
    for (let objectNumber = 1; objectNumber <= 3 + pages.length * 3; objectNumber += 1) {
      const offset = Number(lines[2 + objectNumber]!.slice(0, 10));
      expect(text.slice(offset, offset + `${objectNumber} 0 obj`.length)).toBe(
        `${objectNumber} 0 obj`,
      );
      expect(lines[2 + objectNumber]!.slice(10)).toBe(" 00000 n ");
    }

    for (const jpegBytes of [jpeg("first page bytes"), jpeg("second page bytes")]) {
      let found = false;
      for (let index = 0; index <= bytes.byteLength - jpegBytes.byteLength; index += 1) {
        if (
          bytes.subarray(index, index + jpegBytes.byteLength).every(
            (value, offset) => value === jpegBytes[offset],
          )
        ) {
          found = true;
          break;
        }
      }
      expect(found).toBe(true);
    }

    const imageObjects = [
      ...text.matchAll(/\/Filter \/DCTDecode \/Length (\d+) >>\nstream\n/g),
    ];
    expect(imageObjects).toHaveLength(2);
    expect(Number(imageObjects[0]![1])).toBe(pages[0]!.bytes.byteLength);
    expect(text).toContain(
      `/Width 1191 /Height 1684 /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode`,
    );

    const blob = buildPdfBlob(pages, {
      title: "Test (dossier)",
      producer: "Unit test \\ writer",
    });
    expect(blob.type).toBe("application/pdf");
    expect(blob.size).toBe(bytes.byteLength);
    const blobText = new TextDecoder("latin1").decode(await blob.arrayBuffer());
    expect(blobText.startsWith("%PDF-1.4\n")).toBe(true);
    expect(blobText).toContain("first page bytes");
  });

  it("rejects empty, non-JPEG, oversized and exceeding-page inputs", () => {
    expect(() => buildPdfChunks([])).toThrowError(DossierError);
    try {
      buildPdfChunks([]);
    } catch (error) {
      expect((error as DossierError).code).toBe("generation_failed");
    }

    const notJpeg = new Uint8Array([1, 2, 3, 4, 5, 6]);
    expect(() =>
      buildPdfChunks([{ bytes: notJpeg, width: 100, height: 100 }]),
    ).toThrowError(expect.objectContaining({ code: "generation_failed" }));

    expect(() =>
      buildPdfChunks([page("tiny", 0, 100)]),
    ).toThrowError(expect.objectContaining({ code: "generation_failed" }));

    let maxPagesError: unknown;
    try {
      buildPdfChunks(Array.from({ length: DOSSIER_LIMITS.maxPages + 1 }, () => page("x")));
    } catch (error) {
      maxPagesError = error;
    }
    expect((maxPagesError as DossierError).code).toBe("too_many_pages");

    expect(() =>
      buildPdfChunks([page("too big")], { maxBytes: 50 }),
    ).toThrowError(expect.objectContaining({ code: "pdf_too_large" }));
  });

  it("sanitizes metadata so user-facing strings cannot break PDF syntax", () => {
    const text = decode(
      concat(
        buildPdfChunks([page("ok")], {
          title: "line\nbreak ) /Title (injected",
          producer: "SheLaw",
        }),
      ),
    );
    expect(text).toContain(
      "/Title (line?break \\) /Title \\(injected) /Producer (SheLaw)",
    );
    expect(text).not.toContain("line\nbreak");
  });
});
