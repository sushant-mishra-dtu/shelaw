/** The browser's own speech recognition. Some browsers send the sound to their maker, so it runs only after she agrees. */

interface SpeechResultEvent {
  resultIndex: number;
  results: ArrayLike<ArrayLike<{ transcript: string }> & { isFinal: boolean }>;
}
interface Recognition {
  lang: string;
  continuous: boolean;
  interimResults: boolean;
  processLocally?: boolean;
  onresult: ((e: SpeechResultEvent) => void) | null;
  onerror: ((e: { error: string }) => void) | null;
  onend: (() => void) | null;
  start(): void;
  stop(): void;
  abort(): void;
}
interface RecognitionClass {
  new (): Recognition;
  available?: (options: { langs: string[]; processLocally: boolean }) => Promise<string>;
}

function recognitionClass(): RecognitionClass | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as { SpeechRecognition?: RecognitionClass; webkitSpeechRecognition?: RecognitionClass };
  return w.SpeechRecognition ?? w.webkitSpeechRecognition ?? null;
}

export const hasWebSpeech = () => recognitionClass() !== null;

/** True only when this browser says it can do this language without sending the sound anywhere. */
export async function worksOnDevice(tag: string): Promise<boolean> {
  try {
    return (await recognitionClass()?.available?.({ langs: [tag], processLocally: true })) === "available";
  } catch {
    return false;
  }
}

export interface Dictation {
  stop(): void;
}

export async function dictate(
  tag: string,
  consented: boolean,
  handlers: { onText: (text: string) => void; onEnd: (error: string | null) => void },
): Promise<Dictation> {
  const Class = recognitionClass();
  if (!Class) throw new Error("unsupported");
  const local = await worksOnDevice(tag);
  if (!local && !consented) throw new Error("consent_needed");
  const r = new Class();
  r.lang = tag;
  r.continuous = true;
  r.interimResults = false;
  if (local) r.processLocally = true;
  let problem: string | null = null;
  r.onresult = (e) => {
    for (let i = e.resultIndex; i < e.results.length; i++) {
      const result = e.results[i]!;
      if (result.isFinal) handlers.onText(result[0]!.transcript.trim());
    }
  };
  r.onerror = (e) => {
    problem = e.error;
  };
  r.onend = () => handlers.onEnd(problem);
  r.start();
  return { stop: () => r.stop() };
}
