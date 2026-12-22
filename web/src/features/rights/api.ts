import dv from "./cached/dv_hindi.json";
import emergency from "./cached/emergency.json";
import posh from "./cached/posh_marathi.json";
import type { RagQuery, RagResponse, Scenario } from "./types";

const BASE = process.env.NEXT_PUBLIC_RAG_API_URL ?? "http://localhost:8002";
const SAVED = { dv_hindi: dv, posh_marathi: posh, emergency } as unknown as Record<Scenario, Omit<RagResponse, "source">>;

export type RightsResult =
  | { kind: "answer"; response: RagResponse }
  /** The service could not be reached. `response` is a checked general answer, or null when none fits. */
  | { kind: "offline"; response: RagResponse | null };

/** Masks contact details and ID numbers on the phone, before anything is sent. */
export function maskDetails(text: string): string {
  return text
    .replace(/[\w.+-]+@[\w-]+\.[\w.-]+/g, "[EMAIL]")
    .replace(/https?:\/\/\S+/g, "[LINK]")
    .replace(/\b[A-Z]{5}\d{4}[A-Z]\b/g, "[ID]")
    .replace(/(?<!\w)\+?\d(?:[\s-]?\d){8,}(?!\w)/g, "[NUMBER]");
}

export function savedAnswer(name: Scenario): RagResponse {
  return { ...SAVED[name], source: "cached" };
}

export function savedAnswerFor(text: string): RagResponse | null {
  if (/right now|knife|gun|in danger|bleeding|kill me/i.test(text)) return savedAnswer("emergency");
  if (/\b(husband|in-?laws|dowry|domestic|marriage|married)\b/i.test(text)) return savedAnswer("dv_hindi");
  if (/\b(office|boss|manager|colleague|work|workplace|POSH)\b/i.test(text) && /harass|touch|sexual|comment|POSH/i.test(text))
    return savedAnswer("posh_marathi");
  return null;
}

export async function askRights(query: RagQuery, signal?: AbortSignal): Promise<RightsResult> {
  const timeout = AbortSignal.timeout(45_000);
  try {
    const res = await fetch(`${BASE}/rag/query`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ ...query, query_en: maskDetails(query.query_en) }),
      cache: "no-store",
      credentials: "omit",
      referrerPolicy: "no-referrer",
      signal: signal ? AbortSignal.any([signal, timeout]) : timeout,
    });
    if (!res.ok) throw new Error(`status ${res.status}`);
    return { kind: "answer", response: (await res.json()) as RagResponse };
  } catch (error) {
    if (signal?.aborted) throw error;
    return {
      kind: "offline",
      response: query.demo_scenario ? savedAnswer(query.demo_scenario) : savedAnswerFor(query.query_en),
    };
  }
}
