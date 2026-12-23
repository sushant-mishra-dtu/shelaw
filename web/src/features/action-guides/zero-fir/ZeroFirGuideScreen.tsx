"use client";

import { useState } from "react";
import { zeroFirGuide } from "../content";
import type { Lang, LocalizedText, Source } from "../content/types";
import { LanguageToggle } from "../shared/LanguageToggle";
import { UI_LABELS } from "../shared/labels";
import { SourceBadge, SourceList } from "../shared/Sources";

function SourcedText({
  text,
  source,
  lang,
  sources,
}: {
  text: LocalizedText;
  source: string;
  lang: Lang;
  sources: Record<string, Source>;
}) {
  return (
    <>
      <p className="text-base leading-relaxed">{text[lang]}</p>
      <div className="mt-2">
        <SourceBadge sourceKey={source} sources={sources} />
      </div>
    </>
  );
}

const CARD = "rounded-2xl border border-stone-300 bg-white p-4";

export function ZeroFirGuideScreen() {
  const [lang, setLang] = useState<Lang>("en");
  const guide = zeroFirGuide;
  const sources = guide.sources;
  const usedSources = [
    guide.summary.source,
    guide.danger.source,
    ...guide.steps.map((step) => step.source),
    ...guide.rights.map((item) => item.source),
    ...guide.if_refused.map((item) => item.source),
    ...guide.bring.map((item) => item.source),
  ];

  return (
    <main
      lang={lang}
      className="mx-auto max-w-xl space-y-6 px-4 pb-28 pt-6"
    >
      <header className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="text-3xl font-bold">{guide.title[lang]}</h1>
          <LanguageToggle lang={lang} onChange={setLang} />
        </div>

        <div
          role="note"
          data-testid="danger-warning"
          className="space-y-2 rounded-2xl border border-red-200 bg-red-50 p-4 text-red-900"
        >
          <p className="text-base font-semibold leading-relaxed">
            {guide.danger.text[lang]}
          </p>
          <SourceBadge sourceKey={guide.danger.source} sources={sources} />
        </div>

        <p
          data-testid="disclaimer"
          className="rounded-xl bg-amber-100 px-3 py-2 text-sm font-semibold text-amber-950"
        >
          {guide.disclaimer[lang]}
        </p>

        <div className={CARD} data-testid="summary">
          <SourcedText
            text={guide.summary.text}
            source={guide.summary.source}
            lang={lang}
            sources={sources}
          />
        </div>
      </header>

      <section aria-labelledby="steps-heading" className="space-y-3">
        <h2 id="steps-heading" className="text-xl font-bold">
          {UI_LABELS.steps[lang]}
        </h2>
        <ol className="space-y-3">
          {guide.steps.map((step) => (
            <li
              key={step.id}
              data-step-id={step.id}
              className={CARD}
            >
              <SourcedText
                text={step.text}
                source={step.source}
                lang={lang}
                sources={sources}
              />
            </li>
          ))}
        </ol>
      </section>

      <section aria-labelledby="rights-heading" className="space-y-3">
        <h2 id="rights-heading" className="text-xl font-bold">
          {UI_LABELS.rights[lang]}
        </h2>
        <ul className="space-y-3">
          {guide.rights.map((item, index) => (
            <li
              key={`${item.source}-${index}`}
              data-item={`rights-${index}`}
              className={CARD}
            >
              <SourcedText
                text={item.text}
                source={item.source}
                lang={lang}
                sources={sources}
              />
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="refused-heading" className="space-y-3">
        <h2 id="refused-heading" className="text-xl font-bold">
          {UI_LABELS.ifRefused[lang]}
        </h2>
        <ul className="space-y-3">
          {guide.if_refused.map((item, index) => (
            <li
              key={`${item.source}-${index}`}
              data-item={`if-refused-${index}`}
              className={CARD}
            >
              <SourcedText
                text={item.text}
                source={item.source}
                lang={lang}
                sources={sources}
              />
            </li>
          ))}
        </ul>
      </section>

      <section aria-labelledby="bring-heading" className="space-y-3">
        <h2 id="bring-heading" className="text-xl font-bold">
          {UI_LABELS.bring[lang]}
        </h2>
        <ul className="space-y-3">
          {guide.bring.map((item, index) => (
            <li
              key={`${item.source}-${index}`}
              data-item={`bring-${index}`}
              className={CARD}
            >
              <SourcedText
                text={item.text}
                source={item.source}
                lang={lang}
                sources={sources}
              />
            </li>
          ))}
        </ul>
      </section>

      <SourceList sourceKeys={usedSources} sources={sources} lang={lang} />
    </main>
  );
}
