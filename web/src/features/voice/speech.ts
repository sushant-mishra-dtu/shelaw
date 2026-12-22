import { tts } from "./api";
import { languageOf } from "./languages";

/** Slow and even. A short silence after each sentence leaves room to breathe. */
export const PACE = { rate: 0.88, pauseMs: 550 };

export function sentences(text: string): string[] {
  return text
    .replace(/\s*\[?\b(?:PWDVA|POSH|BNS|DPA|ITA)-\d+[A-Z]{0,2}\b\]?/g, "")
    .replace(/\[(?:PERSON_\d+|NUMBER|EMAIL|ID|LINK)\]/g, "")
    .split(/(?<=[.!?।॥۔])\s+|\n+/)
    .map((s) => s.replace(/\s+/g, " ").trim())
    .filter((s) => /[\p{L}\p{N}]/u.test(s));
}

const wait = (ms: number, signal: AbortSignal) =>
  new Promise<void>((resolve) => {
    const id = setTimeout(resolve, ms);
    signal.addEventListener("abort", () => (clearTimeout(id), resolve()), { once: true });
  });

function voiceFor(tag: string): SpeechSynthesisVoice | null {
  const base = tag.split("-")[0]!;
  const fitting = speechSynthesis.getVoices().filter((v) => v.lang.toLowerCase().replace("_", "-").startsWith(base));
  return fitting.find((v) => v.localService) ?? fitting[0] ?? null;
}

function sayOne(text: string, tag: string, voice: SpeechSynthesisVoice | null, signal: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    const u = new SpeechSynthesisUtterance(text);
    u.lang = tag;
    u.voice = voice;
    u.rate = PACE.rate;
    u.onend = () => resolve(true);
    u.onerror = () => resolve(signal.aborted);
    signal.addEventListener("abort", () => (speechSynthesis.cancel(), resolve(true)), { once: true });
    speechSynthesis.speak(u);
  });
}

function playAudio(base64: string, mime: string, signal: AbortSignal): Promise<boolean> {
  return new Promise((resolve) => {
    const audio = new Audio(`data:${mime};base64,${base64}`);
    audio.onended = () => resolve(true);
    audio.onerror = () => resolve(false);
    signal.addEventListener("abort", () => (audio.pause(), resolve(true)), { once: true });
    audio.play().catch(() => resolve(false));
  });
}

export type SpokenBy = "server" | "phone" | "none";

/**
 * Reads text aloud. The phone's own voice is used first, because then the words stay on the phone.
 * The server is asked only when the phone has no voice for the language.
 */
export async function speak(text: string, language: string, signal: AbortSignal): Promise<SpokenBy> {
  const lines = sentences(text);
  if (lines.length === 0) return "none";
  const { tag } = languageOf(language);
  const synth = typeof speechSynthesis !== "undefined" && typeof SpeechSynthesisUtterance !== "undefined";
  const voice = synth ? voiceFor(tag) : null;
  if (!voice) {
    for (let at = 0, first = true; at < lines.length; first = false) {
      let chunk = "";
      while (at < lines.length && (chunk === "" || chunk.length + lines[at]!.length < 900)) chunk += `${lines[at++]!}\n`;
      const reply = await tts(chunk.slice(0, 2000), language).catch(() => null);
      if (signal.aborted) return "server";
      if (!reply?.audio_base64 || !(await playAudio(reply.audio_base64, reply.mime, signal))) return first ? "none" : "server";
    }
    return "server";
  }
  for (const line of lines) {
    if (signal.aborted) break;
    if (!(await sayOne(line, tag, voice, signal))) return "none";
    await wait(PACE.pauseMs, signal);
  }
  return "phone";
}
