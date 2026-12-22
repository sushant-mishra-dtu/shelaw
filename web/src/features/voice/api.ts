import type { CleanAudio } from "./sanitizeAudio";
import { sanitizeText } from "./sanitizeText";

const BASE = process.env.NEXT_PUBLIC_VOICE_API_URL ?? "http://localhost:8001";

export interface AsrResponse {
  transcript: string;
  language: string | null;
  confidence: number;
  duration_s: number;
  engine: "whisper" | "bhashini" | "none";
  fallback: "web_speech" | "typed" | null;
}
export interface TranslateResponse {
  text: string;
  source: string;
  target: string;
  engine: "same" | "indictrans2" | "bhashini" | "lexicon" | "none";
  degraded: boolean;
  transliterated?: string | null;
}
export interface AnalyzeResponse {
  incident_types: string[];
  people: { relationship: string; label: string | null }[];
  dates: { text: string; iso: string | null }[];
  urgency: { level: "none" | "elevated" | "emergency"; triggers: string[] };
}
export interface TtsResponse {
  audio_base64: string | null;
  mime: string;
  engine: "bhashini" | "none";
  fallback: "web_speech" | null;
}

/** `network` means nothing reached the server, so it is worth trying again later. */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    readonly network: boolean,
  ) {
    super(code);
  }
}

async function post<T>(path: string, body: BodyInit, seconds: number, json: boolean): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${BASE}${path}`, {
      method: "POST",
      body,
      headers: json ? { "content-type": "application/json" } : undefined,
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: AbortSignal.timeout(seconds * 1000),
    });
  } catch {
    throw new ApiError("network", true);
  }
  if (!res.ok) {
    const code = await res
      .json()
      .then((b: { error?: { code?: string } }) => b.error?.code)
      .catch(() => undefined);
    throw new ApiError(code ?? `http_${res.status}`, res.status >= 502 && res.status <= 504);
  }
  return (await res.json()) as T;
}

export function transcribe(audio: Pick<CleanAudio, "blob" | "fileName">, language: string): Promise<AsrResponse> {
  const form = new FormData();
  form.append("audio", audio.blob, audio.fileName);
  form.append("language_hint", language);
  return post("/asr", form, 120, false);
}

// Text is masked again here, so no caller can forget it.
const clean = (text: string) => sanitizeText(text).text;

/** Hindi typed in English letters, such as "pati maarta hai". */
export const isRomanHindi = (text: string, language: string) =>
  language === "hi" && (text.match(/[a-z]/gi)?.length ?? 0) > (text.match(/\p{Script=Devanagari}/gu)?.length ?? 0);

export const translate = (text: string, source: string, target: string): Promise<TranslateResponse> =>
  post("/translate", JSON.stringify({ text: clean(text), source, target, transliterate: isRomanHindi(text, source) }), 60, true);

export const analyze = (textEn: string, original: string, language: string): Promise<AnalyzeResponse> =>
  post("/analyze", JSON.stringify({ text_en: clean(textEn), text_original: clean(original), language }), 30, true);

export const tts = (text: string, language: string): Promise<TtsResponse> =>
  post("/tts", JSON.stringify({ text: clean(text), language }), 30, true);
