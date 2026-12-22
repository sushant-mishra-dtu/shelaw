"use client";

import { useState } from "react";
import { analyze, transcribe, translate } from "./api";
import { LANGUAGES } from "./languages";
import { Listen } from "./Listen";
import { sanitizeAudio } from "./sanitizeAudio";
import { sanitizeText } from "./sanitizeText";
import { VoiceScreen } from "./VoiceScreen";

/** Made-up stories. Each one checks a different part of the slice. */
export const SAMPLES: { name: string; language: string; text: string }[] = [
  { name: "Hindi: violence at home", language: "hi", text: "मेरा नाम सीमा है। मेरे पति मुझे रोज़ मारते हैं और दहेज मांगते हैं। मेरा नंबर 98765 43210 है।" },
  { name: "Hindi in English letters", language: "hi", text: "mera pati mujhe maarta hai aur dahej maangta hai" },
  { name: "Marathi: harassment at work", language: "mr", text: "ऑफिसमध्ये माझा बॉस मला अश्लील मेसेज पाठवतो आणि नोकरीवरून काढण्याची धमकी देतो." },
  { name: "Tamil: violence at home", language: "ta", text: "என் கணவர் என்னை அடிக்கிறார். எனக்கு பயமாக இருக்கிறது." },
  { name: "English: emergency", language: "en", text: "He is outside my door right now with a knife. Please help." },
];

const BUTTON = "min-h-11 rounded-full border border-stone-500 bg-white px-4 font-semibold";

/** Looks for tag names that recorders and editors leave in audio files. */
function findTags(bytes: Uint8Array): string[] {
  const raw = Array.from(bytes, (b) => String.fromCharCode(b)).join("");
  return ["TITLE", "ARTIST", "ENCODER", "Lavf", "Lavc", "Chrome", "GPS", "LOCATION", "DATE", "©"].filter((t) => raw.toLowerCase().includes(t.toLowerCase()));
}

export function VoiceTestBench() {
  const [output, setOutput] = useState<{ title: string; body: unknown } | null>(null);
  const [language, setLanguage] = useState("hi");
  const [busy, setBusy] = useState(false);

  async function run(title: string, work: () => Promise<unknown>) {
    setBusy(true);
    try {
      setOutput({ title, body: await work() });
    } catch (error) {
      setOutput({ title, body: { failed: error instanceof Error ? error.message : "unknown", hint: "Start the voice service with: make dev-voice" } });
    } finally {
      setBusy(false);
    }
  }

  const text = (s: (typeof SAMPLES)[number]) => async () => {
    const hidden = sanitizeText(s.text);
    const translation = await translate(hidden.text, s.language, "en");
    return { sent: hidden.text, hidden: hidden.hidden, translation, analysis: await analyze(translation.text, hidden.text, s.language) };
  };

  async function file(f: File) {
    const audio = await sanitizeAudio(f);
    const result = {
      before: { bytes: f.size, tags: findTags(new Uint8Array(await f.arrayBuffer())) },
      after: { bytes: audio.blob.size, name: audio.fileName, seconds: audio.seconds, tags: findTags(new Uint8Array(await audio.blob.arrayBuffer())) },
    };
    const speech = await transcribe(audio, language).catch((e: Error) => ({ failed: e.message }));
    return { ...result, speech };
  }

  return (
    <div className="space-y-8">
      <section className="space-y-3">
        <h2 className="text-xl font-bold">1. Written stories</h2>
        <p className="text-sm text-stone-700">Hides details, translates, then finds the kind of problem and how urgent it is.</p>
        <ul className="space-y-3">
          {SAMPLES.map((s) => (
            <li key={s.name} className="space-y-2 rounded-xl border border-stone-300 bg-white p-3">
              <p className="font-semibold">{s.name}</p>
              <p lang={s.language}>{s.text}</p>
              <div className="flex flex-wrap gap-2">
                <button type="button" disabled={busy} onClick={() => void run(s.name, text(s))} className={BUTTON}>
                  Run
                </button>
                <Listen text={s.text} language={s.language} />
              </div>
            </li>
          ))}
        </ul>
      </section>

      <section className="space-y-3">
        <h2 className="text-xl font-bold">2. A sound file</h2>
        <p className="text-sm text-stone-700">Cleans the file on this device, shows what was in it before and after, then asks for the words.</p>
        <div className="flex flex-wrap items-end gap-3">
          <label className="block text-sm font-semibold">
            Language spoken
            <select value={language} onChange={(e) => setLanguage(e.target.value)} className="mt-1 block min-h-11 rounded-xl border border-stone-500 bg-white px-3 text-base">
              {LANGUAGES.map((l) => (
                <option key={l.code} value={l.code}>
                  {l.name}
                </option>
              ))}
            </select>
          </label>
          <label className="block text-sm font-semibold">
            Sound file
            <input
              type="file"
              accept="audio/*"
              className="mt-1 block text-base"
              onChange={(e) => {
                const f = e.target.files?.[0];
                if (f) void run("Sound file", () => file(f));
              }}
            />
          </label>
        </div>
      </section>

      <div aria-live="polite">
        {busy ? <p>Working</p> : null}
        {output ? (
          <section className="space-y-2">
            <h2 className="font-bold">Result: {output.title}</h2>
            <pre data-testid="voice-output" className="overflow-x-auto rounded-xl bg-stone-900 p-3 text-sm text-stone-50">
              {JSON.stringify(output.body, null, 2)}
            </pre>
          </section>
        ) : null}
      </div>

      <section className="space-y-3">
        <h2 className="text-xl font-bold">3. The real screen</h2>
        <div className="max-w-xl rounded-2xl border border-stone-300 p-4">
          <VoiceScreen />
        </div>
      </section>
    </div>
  );
}
