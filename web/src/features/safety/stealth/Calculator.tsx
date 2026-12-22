"use client";

import { useEffect, useState } from "react";
import { calculate } from "./calculate";
import { trySecret } from "./secret";

const KEYS = ["C", "⌫", "%", "÷", "7", "8", "9", "×", "4", "5", "6", "-", "1", "2", "3", "+", "0", ".", "="];
const NAMES: Record<string, string> = { C: "Clear", "⌫": "Delete", "%": "Percent", "÷": "Divide", "×": "Multiply", "-": "Minus", "+": "Plus", ".": "Point", "=": "Equals" };

export function Calculator() {
  const [sum, setSum] = useState("");
  const [answer, setAnswer] = useState(false);

  async function press(key: string) {
    if (key === "C") return setSum("");
    if (key === "⌫") return setSum((s) => s.slice(0, -1));
    if (key === "=") {
      if (/^\d+$/.test(sum) && (await trySecret(sum))) return;
      setSum((s) => (s ? calculate(s) : ""));
      setAnswer(true);
      return;
    }
    const digit = /[\d.]/.test(key);
    setSum((s) => (((answer && digit) || s === "Error" ? "" : s) + key).slice(0, 40));
    setAnswer(false);
  }

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const key = { "*": "×", "/": "÷", Enter: "=", Backspace: "⌫", Delete: "C" }[e.key] ?? e.key;
      if (!KEYS.includes(key) || e.ctrlKey || e.metaKey || e.altKey) return;
      e.preventDefault();
      void press(key);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  return (
    <main className="mx-auto flex min-h-dvh max-w-sm flex-col justify-end bg-gray-900 p-4 text-white">
      <h1 className="sr-only">Calculator</h1>
      <output aria-live="polite" className="mb-4 block min-h-16 break-all text-right text-5xl font-light">
        {sum || "0"}
      </output>
      <div className="grid grid-cols-4 gap-3">
        {KEYS.map((k) => (
          <button
            key={k}
            type="button"
            aria-label={NAMES[k]}
            onClick={() => void press(k)}
            className={`min-h-16 rounded-2xl text-2xl ${k === "0" ? "col-span-2" : ""} ${/[\d.]/.test(k) ? "bg-gray-700" : k === "=" ? "bg-orange-700" : "bg-gray-600"}`}
          >
            {k}
          </button>
        ))}
      </div>
    </main>
  );
}
