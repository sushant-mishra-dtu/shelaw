"use client";

import { useState } from "react";
import { evidenceChecklist } from "../content";
import type { Lang, LocalizedText, Source } from "../content/types";
import { LanguageToggle } from "../shared/LanguageToggle";
import { UI_LABELS } from "../shared/labels";
import { SourceBadge, SourceList } from "../shared/Sources";
import { filterGroups } from "./filterGroups";

const CARD = "rounded-2xl border border-stone-300 bg-white p-4";

function Explainer({
  text,
  why,
  source,
  lang,
  sources,
}: {
  text: LocalizedText;
  why: LocalizedText;
  source: string;
  lang: Lang;
  sources: Record<string, Source>;
}) {
  return (
    <>
      <p className="text-base leading-relaxed">{text[lang]}</p>
      <p className="mt-2 text-sm leading-relaxed text-stone-700">
        <span className="font-semibold">{UI_LABELS.why[lang]}: </span>
        {why[lang]}
      </p>
      <div className="mt-2">
        <SourceBadge sourceKey={source} sources={sources} />
      </div>
    </>
  );
}

export function EvidenceChecklistScreen({
  activeTags,
  initialLang = "en",
}: {
  activeTags?: readonly string[];
  initialLang?: Lang;
} = {}) {
  const [lang, setLang] = useState<Lang>(initialLang);
  const checklist = evidenceChecklist;
  const sources = checklist.sources;
  const groups = filterGroups(checklist.groups, activeTags);
  const usedSources = [
    checklist.note.source,
    ...groups.flatMap((group) => group.items.map((item) => item.source)),
    ...checklist.packaging.map((item) => item.source),
    ...checklist.safety.map((item) => item.source),
  ];

  return (
    <main
      lang={lang}
      className="mx-auto max-w-xl space-y-6 px-4 pb-28 pt-6"
    >
      <header className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="text-3xl font-bold">{checklist.title[lang]}</h1>
          <LanguageToggle lang={lang} onChange={setLang} />
        </div>

        <p
          data-testid="disclaimer"
          className="rounded-xl bg-amber-100 px-3 py-2 text-sm font-semibold text-amber-950"
        >
          {checklist.disclaimer[lang]}
        </p>

        <div className={CARD} data-testid="note">
          <p className="text-base leading-relaxed">{checklist.note.text[lang]}</p>
          <div className="mt-2">
            <SourceBadge sourceKey={checklist.note.source} sources={sources} />
          </div>
        </div>
      </header>

      <section aria-labelledby="checklist-heading" className="space-y-4">
        <h2 id="checklist-heading" className="text-xl font-bold">
          {UI_LABELS.checklist[lang]}
        </h2>
        {groups.length === 0 ? (
          <p
            role="status"
            data-testid="empty-groups"
            className="rounded-2xl border border-stone-300 bg-white p-4 text-stone-700"
          >
            {UI_LABELS.emptyGroups[lang]}
          </p>
        ) : (
          <div className="space-y-5">
            {groups.map((group) => (
              <section
                key={group.id}
                data-group-id={group.id}
                aria-labelledby={`group-${group.id}`}
                className="space-y-2"
              >
                <h3 id={`group-${group.id}`} className="text-lg font-bold">
                  {group.title[lang]}
                </h3>
                <ul className="space-y-3">
                  {group.items.map((item) => (
                    <li
                      key={item.id}
                      data-item-id={item.id}
                      className={CARD}
                    >
                      <Explainer
                        text={item.text}
                        why={item.why}
                        source={item.source}
                        lang={lang}
                        sources={sources}
                      />
                    </li>
                  ))}
                </ul>
              </section>
            ))}
          </div>
        )}
      </section>

      <section aria-labelledby="packaging-heading" className="space-y-3">
        <h2 id="packaging-heading" className="text-xl font-bold">
          {UI_LABELS.packaging[lang]}
        </h2>
        <ol className="space-y-3">
          {checklist.packaging.map((item) => (
            <li
              key={item.id}
              data-packaging-id={item.id}
              className={CARD}
            >
              <Explainer
                text={item.text}
                why={item.why}
                source={item.source}
                lang={lang}
                sources={sources}
              />
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="safety-heading" className="space-y-3">
        <h2 id="safety-heading" className="text-xl font-bold">
          {UI_LABELS.safety[lang]}
        </h2>
        <ul className="space-y-3">
          {checklist.safety.map((item, index) => (
            <li
              key={`${item.source}-${index}`}
              data-safety-index={index}
              className="space-y-2 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950"
            >
              <p className="text-base font-semibold leading-relaxed">
                {item.text[lang]}
              </p>
              <SourceBadge sourceKey={item.source} sources={sources} />
            </li>
          ))}
        </ul>
      </section>

      <SourceList sourceKeys={usedSources} sources={sources} lang={lang} />
    </main>
  );
}
