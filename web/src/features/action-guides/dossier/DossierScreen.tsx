"use client";

import { useState } from "react";
import type { Lang, LocalizedText } from "../content/types";
import { dirForm } from "../content";
import type { DirFormContent } from "../content/types";
import { formatBytes, type EvidenceMetadata, type EvidenceSummary } from "../vault/model";
import { LanguageToggle } from "../shared/LanguageToggle";
import {
  DOSSIER_LIMITS,
  collectDossierSources,
  countSelectedPhotos,
  dirChoiceTexts,
  formatDossierDate,
  selectedDirChoices,
  selectedEvidence,
  type DossierDirChoice,
} from "./model";
import {
  DOSSIER_ERROR_MESSAGES,
  DOSSIER_LABELS as L,
  dossierRowLabel,
  pickText,
} from "./labels";
import {
  defaultDossierEnvironment,
  useDossier,
  type DossierController,
  type DossierEnvironment,
} from "./useDossier";

const CARD = "rounded-2xl border border-stone-300 bg-white p-4";
const SUB_CARD = "rounded-xl border border-stone-200 bg-stone-50 p-3";
const PRIMARY =
  "inline-flex min-h-11 items-center justify-center rounded-full bg-teal-800 px-5 py-2 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800 disabled:cursor-not-allowed disabled:opacity-50";
const SECONDARY =
  "inline-flex min-h-11 items-center justify-center rounded-full border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800 disabled:cursor-not-allowed disabled:opacity-50";
const CHECKBOX =
  "mt-0.5 h-5 w-5 shrink-0 accent-teal-800 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800";

function t(value: LocalizedText, lang: Lang): string {
  return pickText(value, lang);
}

function kindLabel(kind: EvidenceMetadata["kind"], lang: Lang): string {
  if (kind === "photo") return t(L.kindPhoto, lang);
  if (kind === "audio") return t(L.kindAudio, lang);
  if (kind === "document") return t(L.kindDocument, lang);
  return t(L.kindText, lang);
}

function evidenceHint(kind: EvidenceMetadata["kind"], lang: Lang): string {
  if (kind === "text") return t(L.evidenceTextHint, lang);
  if (kind === "photo") return t(L.evidencePhotoHint, lang);
  return t(L.evidenceDetailsOnlyHint, lang);
}

interface DirChoiceGroup {
  sectionId: string;
  sectionNumber: number;
  sectionTitle: LocalizedText;
  choices: DossierDirChoice[];
}

function groupChoices(choices: readonly DossierDirChoice[]): DirChoiceGroup[] {
  const groups = new Map<string, DirChoiceGroup>();
  for (const choice of choices) {
    const existing = groups.get(choice.sectionId);
    if (existing) existing.choices.push(choice);
    else {
      groups.set(choice.sectionId, {
        sectionId: choice.sectionId,
        sectionNumber: choice.sectionNumber,
        sectionTitle: choice.sectionTitle,
        choices: [choice],
      });
    }
  }
  return [...groups.values()];
}

function DirValue({
  choice,
  lang,
  compact = false,
}: {
  choice: DossierDirChoice;
  lang: Lang;
  compact?: boolean;
}) {
  const { values } = dirChoiceTexts(choice, lang);
  if (choice.field.type === "checklist") {
    return (
      <span className="text-stone-900">
        {values.map((value, index) => (
          <span key={`${value}-${index}`}>
            {index > 0 ? ", " : ""}
            {value}
          </span>
        ))}
      </span>
    );
  }
  return (
    <span
      className={`block whitespace-pre-wrap break-words text-stone-900 ${
        compact ? "line-clamp-4" : ""
      }`}
    >
      {values[0]}
    </span>
  );
}

function NoticeCard({
  lang,
  disclaimer,
}: {
  lang: Lang;
  disclaimer: LocalizedText;
}) {
  return (
    <section
      className="space-y-2 rounded-2xl border border-amber-300 bg-amber-50 p-4"
      aria-labelledby="dossier-warning-heading"
    >
      <h2 id="dossier-warning-heading" className="text-lg font-bold text-amber-950">
        {t(L.userPreparedNotice, lang)}
      </h2>
      <p
        data-testid="dossier-disclaimer"
        className="text-sm font-semibold leading-relaxed text-amber-950"
      >
        {t(disclaimer, lang)}
      </p>
      <p className="text-sm leading-relaxed text-amber-950">
        {t(L.storageNote, lang)}
      </p>
      <p className="text-sm leading-relaxed text-amber-950">
        {t(L.pdfLimitation, lang)}
      </p>
      <p className="text-sm leading-relaxed text-amber-950">
        {t(L.limitsNote, lang)}
      </p>
    </section>
  );
}

function DraftProblemCard({
  lang,
  problem,
}: {
  lang: Lang;
  problem: "corrupt" | "incompatible";
}) {
  return (
    <section className={CARD} aria-labelledby="dossier-draft-problem-heading">
      <h2 id="dossier-draft-problem-heading" className="text-xl font-bold">
        {t(L.draftUnreadableTitle, lang)}
      </h2>
      <p role="alert" className="mt-2 text-sm leading-relaxed text-red-900">
        {t(L.draftUnreadableBody, lang)}
      </p>
      <p className="mt-1 text-xs font-semibold uppercase tracking-wide text-stone-600">
        {problem}
      </p>
      <a href="/dir" className={`${SECONDARY} mt-4`}>
        {t(L.openDir, lang)}
      </a>
    </section>
  );
}

function SelectionView({
  dossier,
  lang,
  onReview,
}: {
  dossier: DossierController;
  lang: Lang;
  onReview(): void;
}) {
  const selectedDir = selectedDirChoices(
    dossier.dirChoices,
    dossier.selectedDirKeys,
  );
  const chosenEvidence = selectedEvidence(
    dossier.summaries,
    dossier.selectedEvidenceIds,
  );
  const selectedCount = selectedDir.length + chosenEvidence.length;
  const photos = countSelectedPhotos(chosenEvidence);
  const tooManyPhotos = photos > DOSSIER_LIMITS.maxPhotos;
  const dirGroups = groupChoices(dossier.dirChoices);

  return (
    <>
      {dossier.draftProblem ? (
        <DraftProblemCard lang={lang} problem={dossier.draftProblem} />
      ) : dossier.draft === null ? (
        <section className={CARD} aria-labelledby="dossier-no-draft-heading">
          <h2 id="dossier-no-draft-heading" className="text-xl font-bold">
            {t(L.noDraftTitle, lang)}
          </h2>
          <p className="mt-2 text-sm leading-relaxed text-stone-700">
            {t(L.noDraftBody, lang)}
          </p>
          <a href="/dir" className={`${SECONDARY} mt-4`}>
            {t(L.openDir, lang)}
          </a>
        </section>
      ) : null}

      <section className={CARD} aria-labelledby="dossier-dir-heading">
        <h2 id="dossier-dir-heading" className="text-xl font-bold">
          {t(L.dirHeading, lang)}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-stone-700">
          {t(L.dirBody, lang)}
        </p>
        {!dossier.draftProblem && dossier.draft !== null ? (
          dirGroups.length === 0 ? (
            <p className="mt-3 text-sm text-stone-600">{t(L.noDirAnswers, lang)}</p>
          ) : (
            <div className="mt-4 space-y-5">
              {dirGroups.map((group) => (
                <fieldset key={group.sectionId} className="space-y-3">
                  <legend className="text-base font-bold text-teal-900">
                    {group.sectionNumber}. {group.sectionTitle[lang]}
                  </legend>
                  {group.choices.map((choice) => {
                    const label = choice.field.label[lang];
                    const row =
                      choice.rowId !== undefined
                        ? dossierRowLabel(
                            choice.sectionId,
                            choice.rowNumber ?? 1,
                            lang,
                          )
                        : null;
                    return (
                      <label
                        key={choice.key}
                        className={`${SUB_CARD} flex min-h-11 cursor-pointer items-start gap-3`}
                      >
                        <input
                          type="checkbox"
                          checked={dossier.selectedDirKeys.has(choice.key)}
                          onChange={() => dossier.toggleDir(choice.key)}
                          aria-label={
                            row ? `${row}: ${label}` : label
                          }
                          className={CHECKBOX}
                        />
                        <span className="min-w-0 flex-1">
                          {row ? (
                            <span className="block text-xs font-semibold uppercase tracking-wide text-teal-800">
                              {row}
                            </span>
                          ) : null}
                          <span className="block text-sm font-semibold text-stone-900">
                            {label}
                          </span>
                          {choice.field.personal ? (
                            <span className="mt-1 inline-block rounded bg-amber-100 px-2 py-0.5 text-xs font-semibold text-amber-950">
                              {t(L.personalField, lang)}
                            </span>
                          ) : null}
                          <span className="mt-1 block text-sm leading-relaxed">
                            <DirValue choice={choice} lang={lang} compact />
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </fieldset>
              ))}
            </div>
          )
        ) : null}
      </section>

      <section className={CARD} aria-labelledby="dossier-evidence-heading">
        <h2 id="dossier-evidence-heading" className="text-xl font-bold">
          {t(L.evidenceHeading, lang)}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-stone-700">
          {t(L.evidenceBody, lang)}
        </p>
        {dossier.summaries.length === 0 ? (
          <p className="mt-3 text-sm text-stone-600">{t(L.noEvidence, lang)}</p>
        ) : (
          <ul className="mt-4 space-y-3">
            {dossier.summaries.map((summary: EvidenceSummary) => {
              const metadata = summary.metadata;
              if (!metadata) {
                return (
                  <li key={summary.id} className={SUB_CARD}>
                    <p className="text-sm font-semibold text-red-900">
                      {t(L.unreadableEvidence, lang)}
                    </p>
                  </li>
                );
              }
              return (
                <li key={summary.id}>
                  <label
                    className={`${SUB_CARD} flex min-h-11 cursor-pointer items-start gap-3`}
                  >
                    <input
                      type="checkbox"
                      checked={dossier.selectedEvidenceIds.has(summary.id)}
                      onChange={() => dossier.toggleEvidence(summary.id)}
                      aria-label={`${kindLabel(metadata.kind, lang)}: ${metadata.title}`}
                      className={CHECKBOX}
                    />
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-semibold uppercase tracking-wide text-teal-800">
                        {kindLabel(metadata.kind, lang)}
                      </span>
                      <span className="block break-words text-sm font-semibold text-stone-900">
                        {metadata.title}
                      </span>
                      <span className="mt-1 block text-xs text-stone-600">
                        {formatDossierDate(metadata.addedAt, lang)} ·{" "}
                        {formatBytes(metadata.contentBytes)}
                        {metadata.source?.fileName
                          ? ` · ${metadata.source.fileName}`
                          : ""}
                      </span>
                      {metadata.note ? (
                        <span className="mt-1 block whitespace-pre-wrap break-words text-sm text-stone-800">
                          <span className="font-semibold">
                            {t(L.evidenceNoteLabel, lang)}:{" "}
                          </span>
                          {metadata.note}
                        </span>
                      ) : null}
                      <span className="mt-1 block text-xs leading-relaxed text-stone-600">
                        {evidenceHint(metadata.kind, lang)}
                      </span>
                    </span>
                  </label>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      {tooManyPhotos ? (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-900">
          {t(L.tooManyPhotosBeforeReview, lang)}
        </p>
      ) : null}
      {dossier.error ? (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-900">
          {t(DOSSIER_ERROR_MESSAGES[dossier.error.code], lang)}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          className={SECONDARY}
          disabled={selectedCount === 0}
          onClick={dossier.clearSelection}
        >
          {t(L.clearSelection, lang)}
        </button>
        <p className="text-sm font-semibold text-stone-800" role="status">
          {t(L.selectedSummary, lang)}: {selectedCount}
        </p>
        <button
          type="button"
          className={PRIMARY}
          disabled={selectedCount === 0 || tooManyPhotos}
          onClick={onReview}
        >
          {t(L.reviewButton, lang)}
        </button>
      </div>
      {selectedCount === 0 ? (
        <p className="text-sm text-stone-600">{t(L.selectAtLeastOne, lang)}</p>
      ) : null}
    </>
  );
}

function ReviewView({
  dossier,
  content,
  lang,
  onBack,
}: {
  dossier: DossierController;
  content: DirFormContent;
  lang: Lang;
  onBack(): void;
}) {
  const chosenDir = selectedDirChoices(
    dossier.dirChoices,
    dossier.selectedDirKeys,
  );
  const chosenEvidence = selectedEvidence(
    dossier.summaries,
    dossier.selectedEvidenceIds,
  );
  const dirGroups = groupChoices(chosenDir);
  const sources = collectDossierSources(content, chosenDir);
  const failedEvidence = dossier.error?.evidenceId
    ? dossier.summaries.find((item) => item.id === dossier.error?.evidenceId)
    : undefined;

  return (
    <>
      <section className={CARD} aria-labelledby="dossier-review-heading">
        <h2 id="dossier-review-heading" className="text-2xl font-bold">
          {t(L.reviewHeading, lang)}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-stone-700">
          {t(L.reviewNotice, lang)}
        </p>
      </section>

      <section className={CARD} aria-labelledby="dossier-review-dir-heading">
        <h2 id="dossier-review-dir-heading" className="text-xl font-bold">
          {t(L.includedDirHeading, lang)}
        </h2>
        {dirGroups.length === 0 ? (
          <p className="mt-2 text-sm text-stone-600">{t(L.noDirSelected, lang)}</p>
        ) : (
          <div className="mt-3 space-y-4">
            {dirGroups.map((group) => (
              <div key={group.sectionId}>
                <h3 className="text-base font-bold text-teal-900">
                  {group.sectionNumber}. {group.sectionTitle[lang]}
                </h3>
                <dl className="mt-2 space-y-2">
                  {group.choices.map((choice) => (
                    <div key={choice.key} className={SUB_CARD}>
                      {choice.rowId !== undefined ? (
                        <p className="text-xs font-semibold uppercase tracking-wide text-teal-800">
                          {dossierRowLabel(
                            choice.sectionId,
                            choice.rowNumber ?? 1,
                            lang,
                          )}
                        </p>
                      ) : null}
                      <dt className="text-sm font-semibold text-stone-900">
                        {choice.field.label[lang]}
                      </dt>
                      <dd className="mt-1 text-sm leading-relaxed">
                        <DirValue choice={choice} lang={lang} />
                      </dd>
                    </div>
                  ))}
                </dl>
              </div>
            ))}
          </div>
        )}
      </section>

      <section className={CARD} aria-labelledby="dossier-review-evidence-heading">
        <h2 id="dossier-review-evidence-heading" className="text-xl font-bold">
          {t(L.includedEvidenceHeading, lang)}
        </h2>
        {chosenEvidence.length === 0 ? (
          <p className="mt-2 text-sm text-stone-600">
            {t(L.noEvidenceSelected, lang)}
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {chosenEvidence.map((summary) => {
              const metadata = summary.metadata;
              if (!metadata) return null;
              return (
                <li key={summary.id} className={SUB_CARD}>
                  <p className="text-xs font-semibold uppercase tracking-wide text-teal-800">
                    {kindLabel(metadata.kind, lang)}
                  </p>
                  <p className="break-words text-sm font-semibold text-stone-900">
                    {metadata.title}
                  </p>
                  <p className="mt-1 text-xs leading-relaxed text-stone-600">
                    {evidenceHint(metadata.kind, lang)}
                  </p>
                </li>
              );
            })}
          </ul>
        )}
      </section>

      <section className={CARD} aria-labelledby="dossier-review-sources-heading">
        <h2 id="dossier-review-sources-heading" className="text-xl font-bold">
          {t(L.includedSourcesHeading, lang)}
        </h2>
        {sources.length === 0 ? (
          <p className="mt-2 text-sm text-stone-600">
            {t(L.noSourcesSelected, lang)}
          </p>
        ) : (
          <ul className="mt-3 space-y-2">
            {sources.map((entry) => (
              <li key={entry.key} className={SUB_CARD}>
                <p className="text-xs font-semibold uppercase tracking-wide text-teal-800">
                  [{entry.key}]
                </p>
                <p className="break-words text-sm font-semibold text-stone-900">
                  {entry.source.title}
                </p>
                <p className="mt-1 break-words text-xs text-stone-600">
                  {t(L.pdfCheckedLabel, lang)}: {entry.source.checked}
                </p>
                {entry.source.url !== null ? (
                  <p className="mt-1 break-all text-xs text-stone-600">
                    {t(L.pdfUrlLabel, lang)}: {entry.source.url}
                  </p>
                ) : null}
                {entry.source.note ? (
                  <p className="mt-1 break-words text-xs text-stone-600">
                    {t(L.pdfNoteLabel, lang)}: {entry.source.note}
                  </p>
                ) : null}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-2 rounded-2xl border border-red-200 bg-red-50 p-4">
        <p className="text-sm font-semibold leading-relaxed text-red-950">
          {t(L.downloadWarning, lang)}
        </p>
      </section>

      {dossier.generating ? (
        <p role="status" className={`${CARD} text-stone-700`}>
          {t(L.generating, lang)}
        </p>
      ) : null}
      {dossier.generated ? (
        <section className={CARD} aria-labelledby="dossier-ready-heading">
          <h2 id="dossier-ready-heading" className="text-xl font-bold">
            {t(L.generatedTitle, lang)}
          </h2>
          <p className="mt-1 break-all text-xs text-stone-600">
            {dossier.generated.filename} ·{" "}
            {formatBytes(dossier.generated.byteLength)}
          </p>
          <button
            type="button"
            className={`${PRIMARY} mt-3`}
            onClick={dossier.download}
          >
            {t(L.download, lang)}
          </button>
        </section>
      ) : null}
      {dossier.downloaded ? (
        <p role="status" className="rounded-xl bg-teal-50 p-3 text-sm text-teal-950">
          {t(L.downloadStarted, lang)}
        </p>
      ) : null}
      {dossier.cancelled ? (
        <p role="status" className="rounded-xl bg-stone-100 p-3 text-sm text-stone-800">
          {t(L.cancelled, lang)}
        </p>
      ) : null}
      {dossier.downloadFailed ? (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-900">
          {t(L.downloadFailed, lang)}
        </p>
      ) : null}
      {dossier.error ? (
        <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-900">
          {t(DOSSIER_ERROR_MESSAGES[dossier.error.code], lang)}
          {failedEvidence?.metadata ? ` (${failedEvidence.metadata.title})` : ""}
        </p>
      ) : null}

      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={SECONDARY}
          disabled={dossier.generating}
          onClick={onBack}
        >
          {t(L.backToSelection, lang)}
        </button>
        {dossier.generating ? (
          <button
            type="button"
            className={SECONDARY}
            onClick={dossier.cancelGeneration}
          >
            {t(L.cancelGeneration, lang)}
          </button>
        ) : !dossier.generated ? (
          <button
            type="button"
            className={PRIMARY}
            onClick={() => void dossier.generate(lang)}
          >
            {t(L.generate, lang)}
          </button>
        ) : null}
      </div>
    </>
  );
}

export function DossierScreen({
  initialLang = "en",
  environment = defaultDossierEnvironment,
  content = dirForm,
}: {
  initialLang?: Lang;
  /** Test seam only. The route always uses the real Safety integration. */
  environment?: DossierEnvironment;
  content?: DirFormContent;
} = {}) {
  const [lang, setLang] = useState<Lang>(initialLang);
  const [reviewSession, setReviewSession] = useState<number | null>(null);
  const dossier = useDossier(environment, content);
  const showReview =
    reviewSession !== null &&
    reviewSession === dossier.sessionId &&
    dossier.phase === "ready" &&
    !dossier.loading;

  const backToSelection = () => {
    dossier.discardGenerated();
    setReviewSession(null);
  };

  return (
    <main lang={lang} className="mx-auto max-w-3xl space-y-6 px-4 pb-28 pt-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="text-3xl font-bold">{t(L.pageTitle, lang)}</h1>
        <LanguageToggle lang={lang} onChange={setLang} />
      </header>

      {dossier.phase === "checking" ? (
        <p role="status" className={`${CARD} text-stone-700`}>
          {t(L.checking, lang)}
        </p>
      ) : null}

      {dossier.phase === "no_passcode" ? (
        <section className={CARD} aria-labelledby="dossier-no-passcode-heading">
          <h2 id="dossier-no-passcode-heading" className="text-xl font-bold">
            {t(L.noPasscodeTitle, lang)}
          </h2>
          <p className="mt-2 text-base leading-relaxed">
            {t(L.noPasscodeBody, lang)}
          </p>
          <a href="/safety" className={`${PRIMARY} mt-4`}>
            {t(L.setPasscode, lang)}
          </a>
        </section>
      ) : null}

      {dossier.phase === "locked" ? (
        <section className={CARD} aria-labelledby="dossier-locked-heading">
          <h2 id="dossier-locked-heading" className="text-xl font-bold">
            {t(L.lockedTitle, lang)}
          </h2>
          <p className="mt-2 text-base leading-relaxed">
            {t(L.lockedBody, lang)}
          </p>
        </section>
      ) : null}

      {dossier.phase === "storage_error" ? (
        <section className={CARD} aria-labelledby="dossier-storage-error-heading">
          <h2 id="dossier-storage-error-heading" className="text-xl font-bold">
            {t(L.storageErrorTitle, lang)}
          </h2>
          <p role="alert" className="mt-2 text-base leading-relaxed text-red-900">
            {t(
              DOSSIER_ERROR_MESSAGES[dossier.error?.code ?? "storage_unavailable"],
              lang,
            )}
          </p>
          <button
            type="button"
            className={`${PRIMARY} mt-4`}
            onClick={() => void dossier.retry()}
          >
            {t(L.retry, lang)}
          </button>
        </section>
      ) : null}

      {dossier.phase === "ready" ? (
        <>
          <NoticeCard lang={lang} disclaimer={content.disclaimer} />
          {dossier.loading ? (
            <p role="status" className={`${CARD} text-stone-700`}>
              {t(L.loading, lang)}
            </p>
          ) : showReview ? (
            <ReviewView
              dossier={dossier}
              content={content}
              lang={lang}
              onBack={backToSelection}
            />
          ) : (
            <SelectionView
              dossier={dossier}
              lang={lang}
              onReview={() => setReviewSession(dossier.sessionId)}
            />
          )}
        </>
      ) : null}
    </main>
  );
}
