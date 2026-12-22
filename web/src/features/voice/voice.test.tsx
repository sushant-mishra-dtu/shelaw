import "fake-indexeddb/auto";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { analyze, isRomanHindi, translate } from "./api";
import { LANGUAGES } from "./languages";
import { quality } from "./network";
import { writeOggOpus, writeWav } from "./oggOpus";
import { clearQueue, enqueue, read, waiting } from "./queue";
import { hideName, sanitizeText } from "./sanitizeText";
import { sentences, speak } from "./speech";
import { VoiceCapture, type VoiceResult } from "./VoiceCapture";
import { VoiceScreen } from "./VoiceScreen";
import * as recorder from "./recorder";
import * as audio from "./sanitizeAudio";

const json = (body: unknown) => new Response(JSON.stringify(body), { status: 200, headers: { "content-type": "application/json" } });
const TRANSLATED = { text: "My husband hits me.", source: "hi", target: "en", engine: "lexicon", degraded: true };
const ANALYSED = {
  incident_types: ["domestic_violence"],
  people: [{ relationship: "husband", label: "[PERSON_1]" }],
  dates: [],
  urgency: { level: "emergency", triggers: ["knife"] },
};

function server(extra: Record<string, () => Response | Promise<Response>> = {}) {
  const calls: { path: string; body: unknown }[] = [];
  const routes: Record<string, () => Response | Promise<Response>> = {
    "/translate": () => json(TRANSLATED),
    "/analyze": () => json(ANALYSED),
    ...extra,
  };
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    const path = new URL(url).pathname;
    calls.push({ path, body: typeof init.body === "string" ? JSON.parse(init.body) : init.body });
    return routes[path]!();
  });
  return calls;
}

function fakeMicrophone() {
  const cancel = vi.fn();
  vi.spyOn(recorder, "startRecording").mockResolvedValue({
    analyser: { fftSize: 32, getByteTimeDomainData: () => undefined } as unknown as AnalyserNode,
    pause: vi.fn(),
    resume: vi.fn(),
    stop: async () => new Blob(["raw"], { type: "audio/webm" }),
    cancel,
  });
  vi.spyOn(audio, "sanitizeAudio").mockResolvedValue({ blob: new Blob(["clean"], { type: "audio/ogg" }), fileName: "a.ogg", seconds: 2 });
  return cancel;
}

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({ matches: true }));
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
});
afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  await clearQueue();
});

describe("languages", () => {
  it("offers English and all 22 scheduled languages, with right-to-left scripts marked", () => {
    expect(LANGUAGES).toHaveLength(23);
    expect(new Set(LANGUAGES.map((l) => l.code)).size).toBe(23);
    expect(LANGUAGES.filter((l) => l.dir === "rtl").map((l) => l.code)).toEqual(["ks", "sd", "ur"]);
  });
});

describe("hiding details in text", () => {
  it.each([
    ["Call me on 98765 43210 or +91-9876543210", "Call me on [NUMBER] or [NUMBER]"],
    ["mail asha.k@example.com", "mail [EMAIL]"],
    ["Aadhaar 1234 5678 9012", "Aadhaar [NUMBER]"],
    ["PAN ABCDE1234F", "PAN [ID]"],
    ["नंबर ९८७६५४३२१० है", "नंबर [NUMBER] है"],
    ["see https://example.com/me", "see [LINK]"],
  ])("%s", (input, expected) => expect(sanitizeText(input).text).toBe(expected));

  it.each([
    ["My name is Asha Verma. Asha is scared.", "Asha"],
    ["my husband Rakesh hits me and Rakesh drinks", "Rakesh"],
    ["मेरा नाम सीमा है। सीमा को डर है", "सीमा"],
    ["माझं नाव स्वाती आहे", "स्वाती"],
    ["என் பெயர் கவிதா", "கவிதா"],
    ["mera naam seema hai", "seema"],
  ])("hides names: %s", (input, name) => {
    const { text, hidden } = sanitizeText(input);
    expect(text).not.toContain(name);
    expect(text).toContain("[PERSON_1]");
    expect(hidden.names).toBeGreaterThan(0);
  });

  it("keeps relationships, dates and section numbers", () => {
    for (const s of ["My husband hits me every day since 12 March 2024", "मेरे पति मुझे मारते हैं", "My boss Is rude", "section 498"]) {
      expect(sanitizeText(s).text).toBe(s);
    }
  });

  it("can run twice without changing the text again", () => {
    const once = sanitizeText("My name is Asha. My husband Rakesh hits me.").text;
    expect(sanitizeText(once).text).toBe(once);
  });

  it("hides a name she picks, with its Indian-language endings, and reuses one number", () => {
    expect(hideName("राकेश ने मारा। राकेशने मारा", "राकेश")).toBe("[PERSON_1] ने मारा। [PERSON_1] मारा");
    expect(hideName("Ravi hit me. Ravi's friend saw [PERSON_1]. Ravikant did not.", "ravi")).toBe(
      "[PERSON_2] hit me. [PERSON_2] friend saw [PERSON_1]. Ravikant did not.",
    );
  });
});

describe("clean sound files", () => {
  it("writes an Ogg Opus file whose tag block is empty", () => {
    const file = writeOggOpus([{ data: new Uint8Array(300).fill(7), samples: 960 }], 16000);
    const raw = String.fromCharCode(...file);
    expect(raw.startsWith("OggS")).toBe(true);
    const tags = raw.indexOf("OpusTags");
    expect([...file.slice(tags + 8, tags + 16)]).toEqual([0, 0, 0, 0, 0, 0, 0, 0]);
    expect(raw).not.toMatch(/encoder|lavf|chrome|title/i);
  });
  it("writes a plain WAV file", () => {
    const file = writeWav(new Float32Array(16), 16000);
    expect(file.length).toBe(44 + 32);
    expect(String.fromCharCode(...file.slice(36, 40))).toBe("data");
  });
});

describe("low data", () => {
  it("lowers the recording size on slow or data-saving connections", () => {
    vi.stubGlobal("navigator", { connection: { effectiveType: "4g" } });
    expect(quality()).toEqual({ lowData: false, bitrate: 16000 });
    vi.stubGlobal("navigator", { connection: { effectiveType: "slow-2g" } });
    expect(quality()).toEqual({ lowData: true, bitrate: 12000 });
    vi.stubGlobal("navigator", { connection: { effectiveType: "4g", saveData: true } });
    expect(quality().lowData).toBe(true);
  });
});

describe("recordings waiting for a connection", () => {
  it("are stored encrypted, come back whole and expire after a day", async () => {
    const id = await enqueue(new Blob(["my secret story"], { type: "audio/ogg" }), "hi");
    const db = await new Promise<IDBDatabase>((r) => {
      const q = indexedDB.open("shelaw-voice-queue");
      q.onsuccess = () => r(q.result);
    });
    const row = await new Promise<{ data: ArrayBuffer }>((r) => {
      const q = db.transaction("clips").objectStore("clips").get(id);
      q.onsuccess = () => r(q.result);
    });
    const key = await new Promise<CryptoKey>((r) => {
      const q = db.transaction("keys").objectStore("keys").get("main");
      q.onsuccess = () => r(q.result);
    });
    db.close();
    expect(new TextDecoder().decode(row.data)).not.toContain("secret");
    expect(key.extractable).toBe(false);
    const back = await read(id);
    expect(await back!.blob.text()).toBe("my secret story");
    expect(back!.language).toBe("hi");
    expect(await waiting()).toHaveLength(1);
    expect(await waiting(Date.now() + 25 * 3600 * 1000)).toHaveLength(0);
    expect(await read(id)).toBeNull();
  });
});

describe("requests", () => {
  it("masks text again just before sending and marks Hindi in English letters", async () => {
    const calls = server();
    await translate("mera naam seema hai 9876543210", "hi", "en");
    await analyze("My husband Rakesh hits me", "x", "hi");
    expect(JSON.stringify(calls)).not.toMatch(/seema|9876543210|Rakesh/);
    expect(calls[0]!.body).toMatchObject({ transliterate: true });
    expect(isRomanHindi("मेरे पति", "hi")).toBe(false);
    expect(isRomanHindi("my husband", "en")).toBe(false);
  });
});

describe("reading aloud", () => {
  it("splits on Indian full stops and leaves out section codes and placeholders", () => {
    expect(sentences("आप शिकायत कर सकती हैं। [PWDVA-12] यह मुफ़्त है। [PERSON_1]")).toEqual(["आप शिकायत कर सकती हैं।", "यह मुफ़्त है।"]);
  });
  it("uses the phone's voice slowly and sends nothing", async () => {
    const calls = server();
    const said: { text: string; rate: number }[] = [];
    vi.stubGlobal(
      "SpeechSynthesisUtterance",
      class {
        onend?: () => void;
        rate = 1;
        constructor(readonly text: string) {}
      },
    );
    vi.stubGlobal("speechSynthesis", {
      getVoices: () => [{ lang: "hi_IN", localService: true }],
      speak: (u: { text: string; rate: number; onend: () => void }) => (said.push({ text: u.text, rate: u.rate }), u.onend()),
      cancel: () => undefined,
    });
    expect(await speak("एक। दो।", "hi", new AbortController().signal)).toBe("phone");
    expect(said.map((s) => s.text)).toEqual(["एक।", "दो।"]);
    expect(said[0]!.rate).toBeLessThan(1);
    expect(calls).toHaveLength(0);
  });
  it("says so when neither the phone nor the server has a voice", async () => {
    server({ "/tts": () => json({ audio_base64: null, mime: "audio/wav", engine: "none", fallback: "web_speech" }) });
    expect(await speak("வணக்கம்.", "ta", new AbortController().signal)).toBe("none");
  });
});

describe("the capture screen", () => {
  it("takes a typed story through to a result with the name hidden", async () => {
    const calls = server();
    const done = vi.fn<(r: VoiceResult) => void>();
    render(<VoiceCapture onComplete={done} />);
    await userEvent.click(screen.getByRole("button", { name: "लिखकर बताइए" }));
    await userEvent.type(screen.getByRole("textbox", { name: /अपने शब्द/ }), "मेरे पति राकेश मुझे मारते हैं");
    await userEvent.type(screen.getByLabelText("कोई नाम छिपाएँ"), "राकेश");
    await userEvent.click(screen.getByRole("button", { name: "छिपाएँ" }));
    expect(calls).toHaveLength(0);
    await userEvent.click(screen.getByRole("button", { name: "आगे बढ़ें" }));
    await waitFor(() => expect(done).toHaveBeenCalledOnce());
    expect(done.mock.calls[0]![0]).toMatchObject({ transcript: "मेरे पति [PERSON_1] मुझे मारते हैं", language: "hi", text_en: TRANSLATED.text, analysis: ANALYSED });
    expect(JSON.stringify(calls)).not.toContain("राकेश");
  });

  it("shows emergency numbers and says when only main points were translated", async () => {
    server();
    render(<VoiceScreen />);
    await userEvent.click(screen.getByRole("button", { name: "लिखकर बताइए" }));
    await userEvent.type(screen.getByRole("textbox", { name: /अपने शब्द/ }), "चाकू");
    await userEvent.click(screen.getByRole("button", { name: "आगे बढ़ें" }));
    const alert = await screen.findByRole("alert");
    for (const n of ["112", "181"]) expect(alert.querySelector(`a[href="tel:${n}"]`)).toBeTruthy();
    expect(screen.getByText(/picked out the main points only/)).toBeTruthy();
  });

  it("records, cleans, and shows the words for checking before anything more is sent", async () => {
    fakeMicrophone();
    const calls = server({ "/asr": () => json({ transcript: "My husband Rakesh hits me", language: "en", confidence: 0.9, duration_s: 2, engine: "whisper", fallback: null }) });
    render(<VoiceCapture initialLanguage="en" onComplete={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Speak" }));
    await userEvent.click(await screen.findByRole("button", { name: "Pause" }));
    expect(screen.getByText("Paused. There is no hurry.")).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "I am done" }));
    const box = (await screen.findByRole("textbox", { name: /Check your words/ })) as HTMLTextAreaElement;
    expect(box.value).toBe("My husband [PERSON_1] hits me");
    expect(calls.map((c) => c.path)).toEqual(["/asr"]);
    expect(((calls[0]!.body as FormData).get("audio") as File).name).toBe("a.ogg");
  });

  it("offers typing, and asks before using the browser's own speech service", async () => {
    fakeMicrophone();
    server({ "/asr": () => json({ transcript: "", language: "en", confidence: 0, duration_s: 2, engine: "none", fallback: "web_speech" }) });
    const started = vi.fn();
    class FakeRecognition {
      onresult?: (e: unknown) => void;
      onend?: () => void;
      start() {
        started();
        this.onresult?.({ resultIndex: 0, results: [Object.assign([{ transcript: "He follows me" }], { isFinal: true })] });
      }
      stop() {
        this.onend?.();
      }
    }
    vi.stubGlobal("webkitSpeechRecognition", FakeRecognition);
    render(<VoiceCapture initialLanguage="en" onComplete={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Speak" }));
    await userEvent.click(await screen.findByRole("button", { name: "I am done" }));
    expect(await screen.findByText(/could not turn this into words/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: "Speak" }));
    expect(await screen.findByText(/send your voice to the company/)).toBeTruthy();
    expect(started).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Use my browser" }));
    await waitFor(() => expect((screen.getByRole("textbox", { name: /Check your words/ }) as HTMLTextAreaElement).value).toBe("He follows me"));
  });

  it("keeps the recording locked on the phone when offline, then sends it when back online", async () => {
    fakeMicrophone();
    let up = false;
    server({
      "/asr": () => {
        if (!up) throw new TypeError("offline");
        return json({ transcript: "He hits me", language: "en", confidence: 0.9, duration_s: 2, engine: "whisper", fallback: null });
      },
    });
    render(<VoiceCapture initialLanguage="en" onComplete={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Speak" }));
    await userEvent.click(await screen.findByRole("button", { name: "I am done" }));
    expect(await screen.findByText(/locked on this phone and we will try again/)).toBeTruthy();
    expect(await waiting()).toHaveLength(1);
    up = true;
    window.dispatchEvent(new Event("online"));
    await waitFor(() => expect((screen.getByRole("textbox", { name: /Check your words/ }) as HTMLTextAreaElement).value).toBe("He hits me"));
    await waitFor(async () => expect(await waiting()).toHaveLength(0));
  });

  it("keeps her words on screen when the service cannot be reached", async () => {
    server({
      "/translate": () => {
        throw new TypeError("offline");
      },
    });
    render(<VoiceCapture initialLanguage="en" onComplete={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Type instead" }));
    await userEvent.type(screen.getByRole("textbox", { name: /Check your words/ }), "He hits me");
    await userEvent.click(screen.getByRole("button", { name: "Continue" }));
    expect(await screen.findByText(/Your words are still here/)).toBeTruthy();
    expect((screen.getByRole("textbox", { name: /Check your words/ }) as HTMLTextAreaElement).value).toBe("He hits me");
  });

  it("explains a blocked microphone and still lets her type", async () => {
    vi.spyOn(recorder, "startRecording").mockRejectedValue(new recorder.RecorderError("denied"));
    render(<VoiceCapture initialLanguage="en" onComplete={vi.fn()} />);
    await userEvent.click(screen.getByRole("button", { name: "Speak" }));
    expect(await screen.findByText(/microphone is blocked/)).toBeTruthy();
    expect(screen.getByRole("button", { name: "Type instead" })).toBeTruthy();
  });
});
