import type { Lang, Source } from "../content/types";
import { UI_LABELS } from "./labels";

const LEGAL_BADGE =
  "inline-flex min-h-6 items-center rounded bg-teal-100 px-2 py-0.5 font-mono text-xs text-teal-900 underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800";
const GUIDANCE_BADGE =
  "inline-flex min-h-6 items-center rounded bg-stone-200 px-2 py-0.5 text-xs font-semibold text-stone-800";

export function SourceBadge({
  sourceKey,
  sources,
}: {
  sourceKey: string;
  sources: Record<string, Source>;
}) {
  const source = sources[sourceKey];
  if (!source) {
    return <span className={GUIDANCE_BADGE}>{sourceKey}</span>;
  }
  if (source.url === null) {
    return (
      <span lang="en" className={GUIDANCE_BADGE} data-source-badge={sourceKey}>
        {source.title}
      </span>
    );
  }
  return (
    <a
      href={`#source-${sourceKey}`}
      className={LEGAL_BADGE}
      data-source-badge={sourceKey}
    >
      {sourceKey}
    </a>
  );
}

export function SourceList({
  sourceKeys,
  sources,
  lang,
}: {
  sourceKeys: readonly string[];
  sources: Record<string, Source>;
  lang: Lang;
}) {
  const keys = [...new Set(sourceKeys)].filter((key) => Boolean(sources[key]));
  if (keys.length === 0) return null;

  return (
    <section aria-labelledby="sources-heading" className="space-y-3">
      <h2 id="sources-heading" className="text-xl font-bold">
        {UI_LABELS.sources[lang]}
      </h2>
      <ul className="space-y-3">
        {keys.map((key) => {
          const source = sources[key]!;
          return (
            <li
              key={key}
              id={`source-${key}`}
              data-source-card={key}
              className="scroll-mt-4 rounded-2xl border border-stone-300 bg-white p-4"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="rounded bg-stone-200 px-2 py-0.5 font-mono text-xs text-stone-800">
                  {key}
                </span>
                <span lang="en" className="font-semibold text-stone-900">
                  {source.title}
                </span>
              </div>
              <p className="mt-2 text-sm text-stone-700">
                {UI_LABELS.checked[lang]}:{" "}
                <time dateTime={source.checked}>{source.checked}</time>
              </p>
              {source.note ? (
                <p
                  lang="en"
                  className="mt-2 rounded-lg bg-stone-100 p-2 text-sm text-stone-700"
                >
                  {source.note}
                </p>
              ) : null}
              {source.url ? (
                <a
                  href={source.url}
                  target="_blank"
                  rel="noreferrer noopener"
                  referrerPolicy="no-referrer"
                  className="mt-2 inline-flex min-h-11 items-center text-teal-800 underline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800"
                >
                  {UI_LABELS.readOnIndiaCode[lang]}
                </a>
              ) : null}
            </li>
          );
        })}
      </ul>
    </section>
  );
}
