"use client";

import { useState } from "react";
import { CENTRES, nearestCentres, searchCentres } from "./civic/osc";
import { biometricSupported } from "./crypto/biometric";
import { Keyring } from "./crypto/keyring";
import helplines from "./data/helplines.json";
import nalsa from "./data/nalsa.json";
import resources from "./data/resources.json";
import { DANGER, PRIMARY } from "./lang";
import { inventory, wipe, type WipeReport } from "./panic/panic";
import { listenForEscape } from "./quick-exit/quickExit";
import { calculate } from "./stealth/calculate";

type Outcome = { ok: boolean | null; note: string };
interface Check {
  feature: number;
  name: string;
  run: () => Outcome | Promise<Outcome>;
}
const pass = (ok: boolean, note: string): Outcome => ({ ok, note });

/** A throwaway store, so these checks never touch her real lock. */
function memory(): Storage {
  const m = new Map<string, string>();
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k),
  } as Storage;
}

export const CHECKS: Check[] = [
  { feature: 28, name: "Emergency numbers", run: () => pass(["112", "181", "14490"].every((n) => helplines.helplines.some((h) => h.primary && h.number === n)), "112, 181 and 14490 are one tap away") },
  {
    feature: 29,
    name: "One Stop Centre finder",
    run: () => pass(CENTRES.length === 11 && searchCentres("rohini")[0]?.id === "north-west" && nearestCentres([28.73, 77.17])[0]?.id === "north" && nearestCentres([19.07, 72.87]).length === 0, `${CENTRES.length} Delhi centres. Elsewhere it points to 181`),
  },
  { feature: 30, name: "Free legal aid", run: () => pass(nalsa.source.section === "12(c)" && nalsa.apply_url.startsWith("https://"), `Section ${nalsa.source.section}, helpline ${nalsa.helpline}`) },
  { feature: 31, name: "Shelter, treatment, counselling", run: () => pass(["shelter", "medical", "counselling"].every((k) => resources.resources.some((r) => r.kind === k && r.source_url)), `${resources.resources.length} entries, each with a source`) },
  {
    feature: 32,
    name: "Disguise",
    run: async () => {
      const names = await Promise.all(["calculator", "notes"].map(async (f) => ((await (await fetch(`/manifests/${f}.webmanifest`)).json()) as { name: string }).name));
      return pass(names.join() === "Calculator,Notes" && calculate("12+3×4") === "24", `App names: ${names.join(" and ")}. The calculator works`);
    },
  },
  {
    feature: 33,
    name: "Quick exit",
    run: () => {
      let left = false;
      const stop = listenForEscape(() => (left = true));
      for (let i = 0; i < 3; i++) window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape", cancelable: true }));
      stop();
      return pass(left, "Pressing Escape three times is noticed. This check may also trigger the real exit");
    },
  },
  {
    feature: 34,
    name: "Passcode lock",
    run: async () => {
      const k = new Keyring(memory);
      const store = memory();
      const ring = new Keyring(() => store);
      await ring.setPasscode("135790");
      ring.lock();
      const wrong = await ring.unlock("000000");
      const right = await ring.unlock("135790");
      return pass(!k.hasPasscode() && !wrong.ok && right.ok, `Wrong code refused, right code opens. Fingerprint or face on this device: ${(await biometricSupported()) ? "available" : "not available, so it is hidden"}`);
    },
  },
  {
    feature: 35,
    name: "Encryption helper",
    run: async () => {
      const store = memory();
      const ring = new Keyring(() => store);
      await ring.setPasscode("135790");
      const started = performance.now();
      const sealed = await ring.encryptJson({ hello: "world" }, "record-1");
      const same = (await ring.decryptJson<{ hello: string }>(sealed, "record-1")).hello === "world";
      const swapped = await ring.decryptJson(sealed, "record-2").then(
        () => true,
        () => false,
      );
      ring.lock();
      const locked = await ring.decryptJson(sealed, "record-1").then(
        () => true,
        () => false,
      );
      return pass(same && !swapped && !locked, `AES-256-GCM round trip in ${Math.round(performance.now() - started)} ms. Refuses when locked`);
    },
  },
  {
    feature: 37,
    name: "What is stored",
    run: async () => {
      const found = await inventory();
      const odd = found.settings.filter((k) => !k.startsWith("app."));
      return pass(odd.length === 0, `Settings: ${found.settings.join(", ") || "none"}. Databases: ${found.databases.join(", ") || "none"}${odd.length ? `. Not ours: ${odd.join(", ")}` : ""}`);
    },
  },
  {
    feature: 38,
    name: "Offline app",
    run: async () => {
      if (process.env.NODE_ENV !== "production") return { ok: null, note: "Needs the production build: npm run build && npm start" };
      const worker = await navigator.serviceWorker.getRegistration();
      const stored = await Promise.all(["/emergency", "/offline", "/guides/home.json"].map((p) => caches.match(p)));
      return pass(Boolean(worker?.active) && stored.every(Boolean), "The worker is on, and help numbers and guides are stored. Now try flight mode");
    },
  },
];

export function SafetyTestBench() {
  const [results, setResults] = useState<Record<number, Outcome>>({});
  const [busy, setBusy] = useState(false);
  const [report, setReport] = useState<WipeReport | null>(null);

  async function runAll() {
    setBusy(true);
    for (const c of CHECKS.filter((x) => x.feature !== 33)) {
      let outcome: Outcome;
      try {
        outcome = await c.run();
      } catch (error) {
        outcome = pass(false, error instanceof Error ? error.message : "failed");
      }
      setResults((r) => ({ ...r, [c.feature]: outcome }));
    }
    setBusy(false);
  }

  return (
    <div className="space-y-6">
      <button type="button" onClick={() => void runAll()} disabled={busy} className={PRIMARY}>
        {busy ? "Running" : "Run the checks"}
      </button>
      <ul aria-live="polite" className="divide-y divide-stone-300 rounded-2xl border border-stone-300 bg-white">
        {CHECKS.map((c) => {
          const r = results[c.feature];
          return (
            <li key={c.feature} className="flex gap-4 p-3">
              <span className={`w-20 shrink-0 font-bold ${r?.ok === false ? "text-red-800" : r?.ok ? "text-teal-800" : "text-stone-600"}`}>
                {c.feature === 33 ? "By hand" : !r ? "Not run" : r.ok === null ? "Skipped" : r.ok ? "Pass" : "Fail"}
              </span>
              <span>
                <span className="block font-semibold">
                  {c.feature}. {c.name}
                </span>
                <span className="text-sm text-stone-700">{c.feature === 33 ? "Press Leave now, or Escape three times. A neutral site should replace this page." : r?.note}</span>
              </span>
            </li>
          );
        })}
      </ul>
      <section className="space-y-3 rounded-2xl border border-red-800 bg-white p-4">
        <h2 className="text-xl font-bold">36. Erase everything</h2>
        <p>This really erases this site&apos;s data in this browser, your passcode included. It stays on the page so you can read the result.</p>
        <button
          type="button"
          className={DANGER}
          onClick={() => {
            localStorage.setItem("app.probe", "1");
            sessionStorage.setItem("app.probe", "1");
            void new Promise<void>((resolve) => {
              const q = indexedDB.open("app-probe", 1);
              q.onsuccess = () => (q.result.close(), resolve());
              q.onerror = () => resolve();
            })
              .then(wipe)
              .then(setReport);
          }}
        >
          Erase and show the result
        </button>
        {report ? (
          <p role="status" className="font-semibold">
            {report.clean ? "Pass. Nothing is left: settings, databases, offline pages and the worker are gone." : `Fail. Still there: ${report.left.join(", ")}`}
          </p>
        ) : null}
      </section>
    </div>
  );
}
