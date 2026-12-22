"use client";

import { useId, useState } from "react";
import { LABELS, LANG_NAMES, type Lang } from "./labels";
import { DISCLAIMER, type Citation, type PlanItem, type RagResponse } from "./types";

const HELP = [
  { number: "112", name: "Emergency" },
  { number: "181", name: "Women helpline" },
  { number: "15100", name: "Free legal aid" },
];

export function HelpNumbers({ label }: { label: string }) {
  return (
    <section aria-label="Help numbers" className="rounded-2xl border border-red-200 bg-red-50 p-4">
      <p className="font-semibold text-red-900">{label}</p>
      <ul className="mt-3 grid grid-cols-3 gap-2">
        {HELP.map((h) => (
          <li key={h.number}>
            <a
              href={`tel:${h.number}`}
              className="flex min-h-16 flex-col items-center justify-center rounded-xl bg-red-700 px-2 py-2 text-center text-white focus-visible:outline-3 focus-visible:outline-offset-2 focus-visible:outline-red-900"
            >
              <span className="text-xl font-bold">{h.number}</span>
              <span className="text-xs">{h.name}</span>
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

function Source({ citation, label }: { citation: Citation; label: string }) {
  return (
    <details className="mt-2 rounded-lg border border-stone-200 bg-stone-50 text-sm open:bg-white">
      <summary className="flex min-h-11 cursor-pointer items-center gap-2 px-3 py-2 font-medium text-teal-800">
        <span className="rounded bg-teal-100 px-2 py-0.5 font-mono text-xs">{citation.id}</span>
        <span className="min-w-0 truncate">{citation.heading}</span>
      </summary>
      <div className="space-y-2 px-3 pb-3 text-stone-700">
        <p>
          {label} {citation.act}, section {citation.section}:
        </p>
        {[citation.quote, ...(citation.more_quotes ?? [])].map((q) => (
          <blockquote key={q} lang="en" className="border-l-4 border-teal-600 pl-3">
            {q}
          </blockquote>
        ))}
        {citation.note ? <p className="rounded bg-amber-50 p-2 text-amber-900">{citation.note}</p> : null}
        <a href={citation.source_url} target="_blank" rel="noreferrer noopener" className="inline-block py-1 text-teal-800 underline">
          Read the Act on India Code
        </a>
      </div>
    </details>
  );
}

function Group({ title, items, byId, sourceLabel }: { title: string; items: PlanItem[]; byId: Map<string, Citation>; sourceLabel: string }) {
  const id = useId();
  if (items.length === 0) return null;
  return (
    <section aria-labelledby={id}>
      <h3 id={id} className="text-lg font-semibold">
        {title}
      </h3>
      <ul className="mt-2 space-y-3">
        {items.map((item) => (
          <li key={item.text} className="rounded-2xl border border-stone-200 bg-white p-4">
            <p className="text-base leading-relaxed">{item.text}</p>
            {item.citation_ids.map((cid) => {
              const citation = byId.get(cid);
              return citation ? <Source key={cid} citation={citation} label={sourceLabel} /> : null;
            })}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function RightsPlan({ response, initialLang = "en" }: { response: RagResponse; initialLang?: Lang }) {
  const available: Lang[] = ["en", ...(["hi", "mr"] as const).filter((l) => response.localized?.[l])];
  const [picked, setPicked] = useState<Lang>(initialLang);
  const lang = available.includes(picked) ? picked : "en";
  const t = LABELS[lang];
  const local = lang === "en" ? null : response.localized?.[lang];
  const plan = local?.plan ?? response.plan;

  if (response.status === "no_verified_information" || !plan) {
    return (
      <div className="space-y-4">
        <p className="rounded-2xl border border-stone-300 bg-white p-4 text-lg font-medium" data-testid="refusal">
          {response.message}
        </p>
        <p className="text-stone-700">A free legal aid lawyer can help with this question. Call 15100.</p>
        <HelpNumbers label={LABELS.en.danger} />
        <p className="text-sm font-medium text-stone-700">{DISCLAIMER}</p>
      </div>
    );
  }

  const byId = new Map(response.citations.map((c) => [c.id, c]));
  return (
    <article lang={lang} className="space-y-5">
      {response.urgency === "emergency" ? <HelpNumbers label={t.danger} /> : null}
      <header className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-2xl font-bold">{t.title}</h2>
          {available.length > 1 ? (
            <div role="group" aria-label={t.language} className="flex gap-1">
              {available.map((l) => (
                <button
                  key={l}
                  type="button"
                  aria-pressed={l === lang}
                  onClick={() => setPicked(l)}
                  className="min-h-11 rounded-full border border-stone-300 px-4 text-sm aria-pressed:border-teal-800 aria-pressed:bg-teal-800 aria-pressed:text-white"
                >
                  {LANG_NAMES[l]}
                </button>
              ))}
            </div>
          ) : null}
        </div>
        <p className="rounded-xl bg-amber-100 px-3 py-2 text-sm font-semibold text-amber-950" data-testid="disclaimer">
          {lang === "en" ? DISCLAIMER : `${local?.disclaimer} ${DISCLAIMER}`}
        </p>
        <p className="text-base leading-relaxed">{plan.summary}</p>
      </header>
      <Group title={t.rights} items={plan.rights} byId={byId} sourceLabel={t.source} />
      <Group title={t.options} items={plan.options} byId={byId} sourceLabel={t.source} />
      <Group title={t.next} items={plan.next_steps} byId={byId} sourceLabel={t.source} />
      {response.urgency === "emergency" ? null : <HelpNumbers label={t.danger} />}
    </article>
  );
}
