"use client";

import { useEffect, useState } from "react";
import { CARD, LangSwitch, SECONDARY, useText } from "../lang";
import { useOnline } from "./online";

interface Point {
  text: string;
  citation_ids: string[];
}
type Section = "rights" | "options" | "next_steps";
type Plan = { summary: string } & Record<Section, Point[]>;
interface Guide {
  id: string;
  title: Record<string, string>;
  disclaimer: Record<string, string>;
  plans: Record<string, Plan>;
  sources: Record<string, { act: string; section: string; heading: string; source_url: string }>;
}
const LANGUAGES: Record<string, string> = { en: "English", hi: "हिन्दी", mr: "मराठी" };
const HEADINGS: Record<Section, Record<string, string>> = {
  rights: { en: "Your rights", hi: "आपके अधिकार", mr: "तुमचे हक्क" },
  options: { en: "What you can ask for", hi: "आप क्या माँग सकती हैं", mr: "तुम्ही काय मागू शकता" },
  next_steps: { en: "Next steps", hi: "आगे क्या करें", mr: "पुढची पावले" },
};

function GuideText({ guide, start }: { guide: Guide; start: string }) {
  const [picked, setPicked] = useState<string | null>(null);
  const lang = picked ?? (guide.plans[start] ? start : "en");
  const plan = guide.plans[lang]!;
  return (
    <article lang={lang} className={CARD}>
      <div lang="en" className="flex flex-wrap gap-2">
        {Object.keys(guide.plans).map((l) => (
          <button key={l} type="button" lang={l} aria-pressed={l === lang} onClick={() => setPicked(l)} className={`min-h-11 rounded-full border border-stone-500 px-4 font-semibold ${l === lang ? "bg-teal-800 text-white" : "bg-white"}`}>
            {LANGUAGES[l] ?? l}
          </button>
        ))}
      </div>
      <h2 className="text-xl font-bold">{guide.title[lang] ?? guide.title.en}</h2>
      <p>{plan.summary}</p>
      {(Object.keys(HEADINGS) as Section[]).map((s) => (
        <section key={s}>
          <h3 className="mb-1 font-bold">{HEADINGS[s][lang]}</h3>
          <ul className="list-disc space-y-2 pl-5">
            {plan[s].map((p) => (
              <li key={p.text}>
                {p.text}{" "}
                <span lang="en" className="text-sm text-stone-700">
                  ({p.citation_ids.map((c) => `${guide.sources[c]!.act}, section ${guide.sources[c]!.section}`).join("; ")})
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      <p className="rounded-xl bg-stone-200 p-3 text-sm">{guide.disclaimer[lang] ?? guide.disclaimer.en}</p>
    </article>
  );
}

/** Rights guides stored on the phone, so they open without a connection. */
export function Guides() {
  const { lang, t } = useText();
  const [list, setList] = useState<{ id: string; title: Record<string, string> }[]>([]);
  const [guide, setGuide] = useState<Guide | null>(null);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let live = true;
    fetch("/guides/index.json")
      .then((r) => r.json() as Promise<{ guides: typeof list }>)
      .then((r) => live && setList(r.guides))
      .catch(() => live && setFailed(true));
    return () => {
      live = false;
    };
  }, []);

  async function open(id: string) {
    try {
      setGuide((await (await fetch(`/guides/${id}.json`)).json()) as Guide);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }

  return (
    <section className="space-y-4" aria-label={t("Rights guides", "अधिकारों की जानकारी")}>
      <h2 className="text-xl font-bold">{t("Rights guides that work offline", "बिना इंटरनेट भी खुलने वाली जानकारी")}</h2>
      <div className="flex flex-col gap-2">
        {list.map((g) => (
          <button key={g.id} type="button" onClick={() => void open(g.id)} aria-pressed={guide?.id === g.id} className={`${SECONDARY} text-left`}>
            {g.title[lang] ?? g.title.en}
          </button>
        ))}
      </div>
      <div aria-live="polite">
        {failed ? (
          <p className="rounded-xl bg-amber-100 p-3">{t("This guide is not on your phone yet. Open it once while you are online.", "यह जानकारी अभी आपके फ़ोन पर नहीं है। इंटरनेट होने पर इसे एक बार खोलें।")}</p>
        ) : null}
        {guide ? <GuideText key={guide.id + lang} guide={guide} start={lang} /> : null}
      </div>
    </section>
  );
}

export function OfflineScreen() {
  const { lang, t } = useText();
  const online = useOnline();
  return (
    <main lang={lang} className="mx-auto max-w-xl space-y-6 px-4 pb-28 pt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold">{t("What works without internet", "बिना इंटरनेट क्या चलता है")}</h1>
        <LangSwitch />
      </div>
      <p role="status">{online ? t("You are online.", "इंटरनेट चल रहा है।") : t("There is no connection right now.", "अभी इंटरनेट नहीं है।")}</p>
      <a href="/emergency" className="flex min-h-14 items-center justify-center rounded-2xl bg-red-800 px-5 text-lg font-bold text-white">
        {t("Help numbers and centres", "मदद के नंबर और सेंटर")}
      </a>
      <Guides />
    </main>
  );
}
