"use client";

import { useState } from "react";
import { Listen } from "./Listen";
import { VoiceCapture, type VoiceResult } from "./VoiceCapture";

const TYPES: Record<string, string> = {
  domestic_violence: "Violence at home",
  POSH: "Harassment at work",
  cyberstalking: "Online stalking or harassment",
  dowry: "Dowry demands",
  sexual_harassment: "Sexual harassment",
  stalking: "Being followed or watched",
  voyeurism: "Being watched or filmed in private",
  image_abuse: "Private pictures shared or threatened",
};
const readable = (s: string) => s.replaceAll("_", " ");

/** What we understood, in plain words, so she can see it before anything else uses it. */
export function Understood({ result }: { result: VoiceResult }) {
  const { analysis, translation } = result;
  return (
    <section aria-label="What we understood" className="space-y-4 rounded-2xl border border-stone-300 bg-white p-4">
      {analysis.urgency.level !== "none" ? (
        <div role="alert" className="rounded-xl bg-red-800 p-3 text-white">
          <p className="font-semibold">
            {analysis.urgency.level === "emergency" ? "You may be in danger now. You can call for help." : "This sounds serious. Help is a call away."}
          </p>
          <p className="mt-2 flex flex-wrap gap-2">
            <a href="tel:112" className="inline-flex min-h-12 items-center rounded-full bg-white px-5 font-semibold text-red-900">
              Call 112, emergency
            </a>
            <a href="tel:181" className="inline-flex min-h-12 items-center rounded-full bg-white px-5 font-semibold text-red-900">
              Call 181, women&apos;s helpline
            </a>
          </p>
        </div>
      ) : null}
      <h2 className="text-xl font-bold">What we understood</h2>
      {translation.degraded ? (
        <p className="rounded-xl bg-amber-100 p-3 text-sm text-amber-950">
          Full translation is not available right now. We picked out the main points only, so please check them.
        </p>
      ) : null}
      <dl className="space-y-3">
        <div>
          <dt className="font-semibold">This may be about</dt>
          <dd>{analysis.incident_types.length ? analysis.incident_types.map((x) => TYPES[x] ?? readable(x)).join(", ") : "We are not sure yet"}</dd>
        </div>
        {analysis.people.length ? (
          <div>
            <dt className="font-semibold">People you mentioned</dt>
            <dd>{analysis.people.map((p) => readable(p.relationship)).join(", ")}</dd>
          </div>
        ) : null}
        {analysis.dates.length ? (
          <div>
            <dt className="font-semibold">When</dt>
            <dd>{analysis.dates.map((d) => (d.iso ? `${d.text} (${d.iso})` : d.text)).join(", ")}</dd>
          </div>
        ) : null}
        {translation.engine !== "same" ? (
          <div>
            <dt className="font-semibold">{translation.degraded ? "Main points in English" : "In English"}</dt>
            <dd>{result.text_en}</dd>
          </div>
        ) : null}
      </dl>
      <Listen text={result.transcript} language={result.language} />
    </section>
  );
}

export function VoiceScreen() {
  const [result, setResult] = useState<VoiceResult | null>(null);
  return (
    <div className="space-y-6">
      <VoiceCapture onComplete={setResult} />
      {result ? <Understood result={result} /> : null}
    </div>
  );
}
