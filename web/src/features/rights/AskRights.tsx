"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import { askRights, type RightsResult } from "./api";
import { HelpNumbers, RightsPlan } from "./RightsPlan";

export function AskRights() {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<RightsResult | null>(null);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!text.trim()) return;
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setBusy(true);
    setResult(null);
    try {
      setResult(await askRights({ query_en: text.trim() }, controller.signal));
    } catch {
      return; // replaced by a newer question, or the page closed
    } finally {
      if (request.current === controller) setBusy(false);
    }
  }

  return (
    <div className="space-y-6">
      <form onSubmit={submit} className="space-y-3">
        <label htmlFor="rights-question" className="block text-lg font-semibold">
          What happened, or what do you want to know?
        </label>
        <textarea
          id="rights-question"
          value={text}
          onChange={(e) => setText(e.target.value)}
          rows={5}
          maxLength={4000}
          autoComplete="off"
          aria-describedby="rights-privacy"
          className="w-full rounded-2xl border border-stone-400 bg-white p-3 text-base"
        />
        <p id="rights-privacy" className="text-sm text-stone-700">
          Please write in English and leave out names and addresses. Your words go to our server and may be read by an AI model in the cloud. We
          do not save them. Phone numbers, emails and ID numbers are hidden before they leave your phone.
        </p>
        <button
          type="submit"
          disabled={busy || !text.trim()}
          className="min-h-12 w-full rounded-full bg-teal-800 px-6 text-base font-semibold text-white disabled:bg-stone-400"
        >
          {busy ? "Checking the law" : "Show my rights"}
        </button>
      </form>
      <div aria-live="polite" aria-busy={busy}>
        {busy ? <p className="text-stone-700">Looking through the Acts. Take your time.</p> : null}
        {result?.kind === "offline" ? (
          <p className="mb-4 rounded-xl bg-stone-200 p-3 text-sm" role="status">
            {result.response
              ? "We could not reach the service. This is a saved, checked answer for a similar situation. It is not based on what you wrote."
              : "We could not reach the service. Please check your connection and try again."}
          </p>
        ) : null}
        {result?.response ? <RightsPlan response={result.response} /> : null}
        {result && !result.response ? <HelpNumbers label="If you are in danger now, call" /> : null}
      </div>
    </div>
  );
}
