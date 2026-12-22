/**
 * A small Ogg Opus writer. The browser's own recorder writes its container for us, tags included.
 * Writing it here means the file holds sound and nothing else: no title, app, device, date or place.
 */

const CRC = (() => {
  const table = new Uint32Array(256);
  for (let i = 0; i < 256; i++) {
    let r = i << 24;
    for (let j = 0; j < 8; j++) r = r & 0x80000000 ? (r << 1) ^ 0x04c11db7 : r << 1;
    table[i] = r >>> 0;
  }
  return table;
})();

function crc(data: Uint8Array): number {
  let c = 0;
  for (const byte of data) c = ((c << 8) ^ CRC[((c >>> 24) ^ byte) & 0xff]!) >>> 0;
  return c;
}

const ascii = (s: string) => new TextEncoder().encode(s);

function page(packets: Uint8Array[], granule: bigint, serial: number, sequence: number, flags: number): Uint8Array {
  const lacing: number[] = [];
  for (const p of packets) {
    let left = p.length;
    for (; left >= 255; left -= 255) lacing.push(255);
    lacing.push(left);
  }
  const body = packets.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(27 + lacing.length + body);
  const view = new DataView(out.buffer);
  out.set(ascii("OggS"));
  view.setUint8(5, flags);
  view.setBigUint64(6, granule, true);
  view.setUint32(14, serial, true);
  view.setUint32(18, sequence, true);
  view.setUint8(26, lacing.length);
  out.set(lacing, 27);
  let at = 27 + lacing.length;
  for (const p of packets) {
    out.set(p, at);
    at += p.length;
  }
  view.setUint32(22, crc(out), true);
  return out;
}

export interface OpusPacket {
  data: Uint8Array;
  /** Length in samples at 48 kHz, which is how Ogg counts Opus time. */
  samples: number;
}

export function writeOggOpus(packets: OpusPacket[], inputRate: number, preSkip = 312): Uint8Array<ArrayBuffer> {
  const serial = crypto.getRandomValues(new Uint32Array(1))[0]!;
  const head = new Uint8Array(19);
  const view = new DataView(head.buffer);
  head.set(ascii("OpusHead"));
  view.setUint8(8, 1); // version
  view.setUint8(9, 1); // mono
  view.setUint16(10, preSkip, true);
  view.setUint32(12, inputRate, true);
  const tags = new Uint8Array(16); // "OpusTags", an empty vendor name and no comments
  tags.set(ascii("OpusTags"));

  const pages = [page([head], 0n, serial, 0, 2), page([tags], 0n, serial, 1, 0)];
  let granule = 0;
  let batch: Uint8Array[] = [];
  let segments = 0;
  const flush = (last: boolean) => {
    if (batch.length === 0) return;
    pages.push(page(batch, BigInt(granule), serial, pages.length, last ? 4 : 0));
    batch = [];
    segments = 0;
  };
  for (const p of packets) {
    const need = Math.floor(p.data.length / 255) + 1;
    if (segments + need > 255 || batch.length >= 50) flush(false);
    batch.push(p.data);
    segments += need;
    granule += p.samples;
  }
  flush(true);
  const out = new Uint8Array(pages.reduce((n, p) => n + p.length, 0));
  let at = 0;
  for (const p of pages) {
    out.set(p, at);
    at += p.length;
  }
  return out;
}

/** Fallback when the browser cannot encode Opus itself. Bigger, but just as clean. */
export function writeWav(samples: Float32Array, rate: number): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(44 + samples.length * 2);
  const view = new DataView(out.buffer);
  out.set(ascii("RIFF"));
  view.setUint32(4, 36 + samples.length * 2, true);
  out.set(ascii("WAVEfmt "), 8);
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, rate, true);
  view.setUint32(28, rate * 2, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  out.set(ascii("data"), 36);
  view.setUint32(40, samples.length * 2, true);
  samples.forEach((s, i) => view.setInt16(44 + i * 2, Math.max(-1, Math.min(1, s)) * 0x7fff, true));
  return out;
}
