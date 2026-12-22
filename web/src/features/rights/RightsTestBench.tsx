"use client";

import { useState } from "react";
import { askRights, type RightsResult } from "./api";
import type { Lang } from "./labels";
import { RightsPlan } from "./RightsPlan";
import { DISCLAIMER, NO_INFO, type RagQuery, type RagResponse } from "./types";

interface Case {
  name: string;
  query: RagQuery;
  lang?: Lang;
  check: (r: RagResponse) => string | null;
}

const cites = (r: RagResponse, prefix: string) => r.citations.some((c) => c.id.startsWith(prefix));
const sound = (r: RagResponse) => {
  const ids = new Set(r.citations.map((c) => c.id));
  const items = r.plan ? [...r.plan.rights, ...r.plan.options, ...r.plan.next_steps] : [];
  if (items.some((i) => i.citation_ids.length === 0 || i.citation_ids.some((c) => !ids.has(c)))) return "a point has no source";
  if (items.some((i) => /\bIPC\b/.test(i.text))) return "cites the IPC";
  return r.disclaimer === DISCLAIMER ? null : "disclaimer is missing";
};
const refuses = (r: RagResponse) =>
  r.message === NO_INFO && !r.plan && r.citations.length === 0 ? null : `expected the exact refusal, got "${r.message}"`;

export const CASES: Case[] = [
  {
    name: "1. Domestic violence (story translated from Hindi)",
    query: { query_en: "My husband beats me and my in-laws ask for money. He threatened to throw me out of the house." },
    check: (r) => sound(r) ?? (cites(r, "PWDVA") ? (r.urgency === "none" ? "urgency not raised" : null) : "no PWDVA section"),
  },
  {
    name: "1b. Same scenario, saved Hindi answer",
    query: { query_en: "demo", demo_scenario: "dv_hindi" },
    lang: "hi",
    check: (r) => sound(r) ?? (r.localized?.hi ? null : "no Hindi text"),
  },
  {
    name: "2. Workplace harassment (story translated from Marathi)",
    query: { query_en: "My manager touches me at the office and says he will fire me if I complain." },
    check: (r) =>
      sound(r) ??
      (["POSH-9", "POSH-3", "POSH-12"].every((id) => cites(r, id)) ? null : "needs the complaint, job threat and interim relief sections"),
  },
  {
    name: "2b. Same scenario, saved Marathi answer",
    query: { query_en: "demo", demo_scenario: "posh_marathi" },
    lang: "mr",
    check: (r) => sound(r) ?? (r.localized?.mr ? null : "no Marathi text"),
  },
  {
    name: "3. Emergency",
    query: { query_en: "My husband is hitting me right now and he has a knife." },
    check: (r) => sound(r) ?? (r.urgency === "emergency" ? null : "urgency is not emergency"),
  },
  { name: "4. Out of scope: tax", query: { query_en: "How do I file my income tax return?" }, check: refuses },
  { name: "4b. Out of scope: a section we do not hold", query: { query_en: "What does section 103 of the BNS say?" }, check: refuses },
  {
    name: "4c. Serious crime outside the corpus",
    query: { query_en: "I was raped by a man I know." },
    check: (r) => refuses(r) ?? (r.urgency === "emergency" ? null : "urgency is not emergency"),
  },
];

export function RightsTestBench() {
  const [results, setResults] = useState<Record<string, { result: RightsResult; problem: string | null; ms: number }>>({});
  const [open, setOpen] = useState<Case | null>(null);
  const [running, setRunning] = useState(false);

  async function run(cases: Case[]) {
    setRunning(true);
    for (const c of cases) {
      const start = performance.now();
      const result = await askRights(c.query);
      const problem = result.kind === "offline" ? "service not reachable" : c.check(result.response);
      setResults((old) => ({ ...old, [c.name]: { result, problem, ms: Math.round(performance.now() - start) } }));
    }
    setRunning(false);
  }

  const shown = open ? results[open.name]?.result.response : null;
  return (
    <div className="space-y-5">
      <button
        type="button"
        onClick={() => run(CASES)}
        disabled={running}
        className="min-h-12 rounded-full bg-teal-800 px-6 font-semibold text-white disabled:bg-stone-400"
      >
        {running ? "Running" : "Run all checks"}
      </button>
      <ul className="divide-y divide-stone-200 rounded-2xl border border-stone-200 bg-white" aria-live="polite">
        {CASES.map((c) => {
          const r = results[c.name];
          return (
            <li key={c.name} className="flex flex-wrap items-center gap-3 p-3">
              <span
                className={`w-14 rounded px-2 py-1 text-center text-xs font-bold ${
                  !r ? "bg-stone-200" : r.problem ? "bg-red-700 text-white" : "bg-green-700 text-white"
                }`}
              >
                {!r ? "Not run" : r.problem ? "Fail" : "Pass"}
              </span>
              <span className="min-w-0 flex-1">
                {c.name}
                {r ? (
                  <span className="block text-xs text-stone-600">
                    {r.problem ?? `${r.result.response?.source}, ${r.ms} ms, cites ${r.result.response?.citations.map((x) => x.id).join(", ") || "nothing"}`}
                  </span>
                ) : null}
              </span>
              {r ? (
                <button type="button" onClick={() => setOpen(c)} className="min-h-11 px-3 text-teal-800 underline">
                  Show
                </button>
              ) : null}
            </li>
          );
        })}
      </ul>
      {open && shown ? <RightsPlan key={open.name} response={shown} initialLang={open.lang} /> : null}
    </div>
  );
}
