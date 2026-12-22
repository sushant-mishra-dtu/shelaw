import { writeOggOpus, writeWav, type OpusPacket } from "./oggOpus";

const RATE = 16_000;

export interface CleanAudio {
  blob: Blob;
  /** Random, so the name says nothing about her, the phone or the time. */
  fileName: string;
  seconds: number;
}

/** Sound only: mono, 16 kHz. Whatever tags the original file carried are left behind here. */
async function decode(blob: Blob): Promise<Float32Array> {
  const probe = new OfflineAudioContext(1, 1, RATE);
  const buffer = await probe.decodeAudioData(await blob.arrayBuffer());
  const context = new OfflineAudioContext(1, Math.max(1, Math.ceil(buffer.duration * RATE)), RATE);
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.connect(context.destination);
  source.start();
  return (await context.startRendering()).getChannelData(0);
}

async function encodeOpus(samples: Float32Array, bitrate: number): Promise<Uint8Array<ArrayBuffer> | null> {
  if (typeof AudioEncoder === "undefined" || typeof AudioData === "undefined") return null;
  const config: AudioEncoderConfig = { codec: "opus", sampleRate: RATE, numberOfChannels: 1, bitrate };
  try {
    if (!(await AudioEncoder.isConfigSupported(config)).supported) return null;
    const packets: OpusPacket[] = [];
    let failed = false;
    const encoder = new AudioEncoder({
      output: (chunk) => {
        const data = new Uint8Array(chunk.byteLength);
        chunk.copyTo(data);
        packets.push({ data, samples: Math.round(((chunk.duration ?? 20_000) * 48_000) / 1_000_000) });
      },
      error: () => (failed = true),
    });
    encoder.configure(config);
    for (let at = 0; at < samples.length; at += RATE) {
      const part = samples.slice(at, at + RATE);
      const data = new AudioData({
        format: "f32-planar",
        sampleRate: RATE,
        numberOfFrames: part.length,
        numberOfChannels: 1,
        timestamp: Math.round((at / RATE) * 1_000_000),
        data: part,
      });
      encoder.encode(data);
      data.close();
    }
    await encoder.flush();
    encoder.close();
    return failed || packets.length === 0 ? null : writeOggOpus(packets, RATE);
  } catch {
    return null;
  }
}

export async function sanitizeAudio(raw: Blob, bitrate = 16_000): Promise<CleanAudio> {
  const samples = await decode(raw);
  const opus = await encodeOpus(samples, bitrate);
  const id = crypto.randomUUID();
  return {
    blob: opus ? new Blob([opus], { type: "audio/ogg" }) : new Blob([writeWav(samples, RATE)], { type: "audio/wav" }),
    fileName: `${id}.${opus ? "ogg" : "wav"}`,
    seconds: samples.length / RATE,
  };
}
