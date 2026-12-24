"use client";

import { useId, useState } from "react";
import { LanguageToggle } from "../shared/LanguageToggle";
import { UI_LABELS } from "../shared/labels";
import type { Lang } from "../content/types";
import {
  MAX_LOCALITY_LENGTH,
  defaultPoliceEnvironment,
  usePoliceFinder,
  type PoliceEnvironment,
} from "./usePoliceFinder";
import { POLICE_LABELS } from "./labels";
import {
  NATIONAL_AND_DEDICATED_SOURCES,
  STATE_UT_OPTIONS,
  getSourceById,
  getStateUt,
  type OfficialSource,
} from "./sources";

const CARD = "rounded-2xl border border-stone-300 bg-white p-4";
const FIELD =
  "mt-2 min-h-12 w-full rounded-xl border border-stone-400 bg-white px-3 py-2 text-base text-stone-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800";
const LINK =
  "font-semibold text-teal-900 underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800";
const SECONDARY =
  "inline-flex min-h-11 items-center rounded-full border border-stone-400 bg-white px-4 text-sm font-semibold text-stone-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800";
const OUTSIDE_LINK = {
  target: "_blank",
  rel: "noopener noreferrer",
  referrerPolicy: "no-referrer",
} as const;

function SourceCard({ source, lang }: { source: OfficialSource; lang: Lang }) {
  return (
    <li
      data-testid={`official-source-${source.id}`}
      data-source-id={source.id}
      className="space-y-2 rounded-2xl border border-stone-300 bg-white p-4"
    >
      <p lang="en" className="font-semibold text-stone-900">
        {source.name}
      </p>
      <p className="text-sm leading-relaxed text-stone-700">
        {source.coverageNote[lang]}
      </p>
      <p className="text-sm text-stone-700">
        {UI_LABELS.checked[lang]}:{" "}
        <time dateTime={source.checked}>{source.checked}</time>
      </p>
      <p lang="en" className="break-all text-xs text-stone-600">
        {source.url}
      </p>
      <a
        href={source.url}
        {...OUTSIDE_LINK}
        aria-label={`${POLICE_LABELS.openOfficial[lang]}: ${source.name} (${POLICE_LABELS.opensNewTab[lang]})`}
        className={`${LINK} inline-flex min-h-11 items-center`}
      >
        {POLICE_LABELS.openOfficial[lang]}
      </a>
    </li>
  );
}

const STATES = STATE_UT_OPTIONS.filter((option) => option.kind === "state");
const UNION_TERRITORIES = STATE_UT_OPTIONS.filter(
  (option) => option.kind === "union_territory",
);

export function PoliceFinderScreen({
  environment = defaultPoliceEnvironment,
}: {
  environment?: PoliceEnvironment;
} = {}) {
  const [lang, setLang] = useState<Lang>("en");
  const stateFieldId = useId();
  const localityFieldId = useId();
  const localityHintId = useId();
  const memoryNoteId = useId();

  const {
    stateUtId,
    locality,
    setStateUtId,
    setLocality,
    clearLocation,
  } = usePoliceFinder(environment);

  const selectedState = getStateUt(stateUtId);
  const selectedSource = selectedState
    ? getSourceById(selectedState.sourceId)
    : undefined;
  const hasLocality = locality.trim().length > 0;
  const hasLocationContext = Boolean(selectedState || locality.length > 0);

  return (
    <main lang={lang} className="mx-auto max-w-xl space-y-6 px-4 pb-28 pt-6">
      <header className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <h1 className="text-3xl font-bold">{POLICE_LABELS.title[lang]}</h1>
          <LanguageToggle lang={lang} onChange={setLang} />
        </div>

        <section
          aria-labelledby="emergency-heading"
          data-testid="emergency-card"
          className="space-y-3 rounded-2xl bg-red-800 p-4 text-white"
        >
          <h2 id="emergency-heading" className="text-lg font-bold">
            {POLICE_LABELS.emergencyHeading[lang]}
          </h2>
          <p className="text-base leading-relaxed">
            {POLICE_LABELS.emergencyText[lang]}
          </p>
          <a
            href="tel:112"
            className="inline-flex min-h-12 items-center rounded-full bg-white px-5 font-bold text-red-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
          >
            {POLICE_LABELS.call112[lang]}
          </a>
          <p className="text-sm leading-relaxed">
            {POLICE_LABELS.zeroFirText[lang]}{" "}
            <a
              href="/zero-fir"
              className="font-semibold text-white underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white"
            >
              {POLICE_LABELS.zeroFirLink[lang]}
            </a>
          </p>
        </section>

        <section
          role="note"
          aria-labelledby="jurisdiction-heading"
          data-testid="jurisdiction-warning"
          className="space-y-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950"
        >
          <h2 id="jurisdiction-heading" className="text-xl font-bold">
            {POLICE_LABELS.jurisdictionHeading[lang]}
          </h2>
          <p className="text-sm font-semibold leading-relaxed">
            {POLICE_LABELS.jurisdictionIntro[lang]}
          </p>
          <dl className="space-y-3">
            <div>
              <dt className="font-semibold">{POLICE_LABELS.nearestTerm[lang]}</dt>
              <dd className="text-sm leading-relaxed">
                {POLICE_LABELS.nearestExplanation[lang]}
              </dd>
            </div>
            <div>
              <dt className="font-semibold">
                {POLICE_LABELS.jurisdictionTerm[lang]}
              </dt>
              <dd className="text-sm leading-relaxed">
                {POLICE_LABELS.jurisdictionExplanation[lang]}
              </dd>
            </div>
          </dl>
          <p className="text-sm font-semibold leading-relaxed">
            {POLICE_LABELS.confirmJurisdiction[lang]}
          </p>
        </section>
      </header>

      <section aria-labelledby="location-heading" className={CARD}>
        <h2 id="location-heading" className="text-xl font-bold">
          {POLICE_LABELS.locationHeading[lang]}
        </h2>

        <label htmlFor={stateFieldId} className="mt-4 block font-semibold">
          {POLICE_LABELS.stateLabel[lang]}
        </label>
        <select
          id={stateFieldId}
          value={stateUtId}
          autoComplete="off"
          aria-describedby={memoryNoteId}
          onChange={(event) => setStateUtId(event.target.value)}
          className={FIELD}
        >
          <option value="">{POLICE_LABELS.statePlaceholder[lang]}</option>
          <optgroup label={POLICE_LABELS.statesGroup[lang]}>
            {STATES.map((option) => (
              <option key={option.id} value={option.id} lang="en">
                {option.name}
              </option>
            ))}
          </optgroup>
          <optgroup label={POLICE_LABELS.unionTerritoriesGroup[lang]}>
            {UNION_TERRITORIES.map((option) => (
              <option key={option.id} value={option.id} lang="en">
                {option.name}
              </option>
            ))}
          </optgroup>
        </select>

        <label htmlFor={localityFieldId} className="mt-4 block font-semibold">
          {POLICE_LABELS.localityLabel[lang]}
        </label>
        <input
          id={localityFieldId}
          type="text"
          value={locality}
          maxLength={MAX_LOCALITY_LENGTH}
          autoComplete="off"
          aria-describedby={`${localityHintId} ${memoryNoteId}`}
          onChange={(event) => setLocality(event.target.value)}
          className={FIELD}
        />
        <p id={localityHintId} className="mt-2 text-sm text-stone-700">
          {POLICE_LABELS.localityHint[lang]}
        </p>

        <p
          id={memoryNoteId}
          data-testid="memory-note"
          className="mt-3 rounded-xl bg-stone-100 p-3 text-sm leading-relaxed text-stone-700"
        >
          {POLICE_LABELS.memoryNote[lang]}
        </p>

        {hasLocationContext ? (
          <div
            data-testid="location-context"
            className="mt-3 rounded-xl border border-stone-300 bg-stone-50 p-3"
          >
            <p className="text-sm font-semibold">
              {POLICE_LABELS.contextPrefix[lang]}
            </p>
            <p className="mt-1 text-sm">
              {selectedState ? (
                <span lang="en">{selectedState.name}</span>
              ) : null}
              {selectedState && hasLocality ? " · " : null}
              {hasLocality ? locality.trim() : null}
            </p>
          </div>
        ) : null}

        {hasLocationContext ? (
          <button type="button" onClick={clearLocation} className={`${SECONDARY} mt-3`}>
            {POLICE_LABELS.clearLocation[lang]}
          </button>
        ) : null}
      </section>

      <section aria-labelledby="sources-heading" className="space-y-3">
        <h2 id="sources-heading" className="text-xl font-bold">
          {POLICE_LABELS.sourcesHeading[lang]}
        </h2>
        <p
          data-testid="no-station-directory-note"
          className="rounded-xl bg-stone-100 p-3 text-sm leading-relaxed text-stone-700"
        >
          {POLICE_LABELS.sourcesNote[lang]}
        </p>

        <div aria-live="polite" data-testid="selected-state-region">
          {selectedSource ? (
            <section aria-labelledby="selected-state-heading" className="space-y-3">
              <h3 id="selected-state-heading" className="text-lg font-bold">
                {POLICE_LABELS.selectedStatePortal[lang]}
              </h3>
              <ul className="space-y-3" data-testid="selected-state-source">
                <SourceCard source={selectedSource} lang={lang} />
              </ul>
            </section>
          ) : (
            <p
              data-testid="no-state-selected"
              className="rounded-2xl border border-stone-300 bg-white p-4 text-stone-700"
            >
              {POLICE_LABELS.noStateSelected[lang]}
            </p>
          )}
        </div>

        <section aria-labelledby="locators-heading" className="space-y-3">
          <h3 id="locators-heading" className="text-lg font-bold">
            {POLICE_LABELS.locatorsHeading[lang]}
          </h3>
          <ul className="space-y-3">
            {NATIONAL_AND_DEDICATED_SOURCES.map((source) => (
              <SourceCard key={source.id} source={source} lang={lang} />
            ))}
          </ul>
        </section>

        <p className="text-sm leading-relaxed text-stone-700">
          {POLICE_LABELS.offlineNote[lang]}
        </p>
      </section>
    </main>
  );
}
