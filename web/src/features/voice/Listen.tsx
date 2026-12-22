"use client";

import { useEffect, useRef, useState } from "react";
import { speak } from "./speech";
import { stringsFor } from "./strings";

/** A button that reads text aloud, slowly. Nothing plays by itself: someone may be nearby. */
export function Listen({ text, language }: { text: string; language: string }) {
  const [state, setState] = useState<"idle" | "playing" | "unavailable">("idle");
  const playing = useRef<AbortController | null>(null);
  useEffect(() => () => playing.current?.abort(), []);
  const { t, lang } = stringsFor(language);

  async function toggle() {
    if (playing.current) {
      playing.current.abort();
      playing.current = null;
      setState("idle");
      return;
    }
    const controller = new AbortController();
    playing.current = controller;
    setState("playing");
    const by = await speak(text, language, controller.signal);
    if (controller.signal.aborted) return;
    playing.current = null;
    setState(by === "none" ? "unavailable" : "idle");
  }

  return (
    <div lang={lang}>
      <button type="button" onClick={() => void toggle()} className="min-h-12 rounded-full border border-teal-800 bg-white px-6 font-semibold text-teal-900">
        {state === "playing" ? t.stop : t.listen}
      </button>
      {state === "unavailable" ? (
        <p role="status" lang="en" className="mt-2 text-sm text-stone-700">
          This phone has no voice for this language yet.
        </p>
      ) : null}
    </div>
  );
}
