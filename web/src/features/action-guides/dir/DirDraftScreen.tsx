"use client";

import { useEffect, useRef, useState } from "react";
import { dirForm } from "../content";
import type { DirFormContent, Lang, Source } from "../content/types";
import { LanguageToggle } from "../shared/LanguageToggle";
import { SourceBadge, SourceList } from "../shared/Sources";
import { DirFieldControl } from "./DirField";
import {
  INTRO_STEP_ID,
  REVIEW_STEP_ID,
  rowStepId,
  sectionStepId,
  type DirSectionStep,
  type DirRowStep,
  type DirStep,
} from "./flow";
import {
  DIR_LABELS as L,
  DIR_ERROR_MESSAGES,
  formatEditLabel,
  formatRowCounter,
  formatRowNumber,
  formatStepCounter,
  pickText,
  repeatCopyFor,
} from "./labels";
import {
  DIR_LIMITS,
  getFieldValue,
  isRepeatRowBlank,
  sectionById,
  usedDirSources,
  type DirDraftContent,
  type DirFieldValue,
} from "./model";
import {
  defaultDirDraftEnvironment,
  useDirDraft,
  type DirDraftController,
  type DirDraftEnvironment,
  type DirPhase,
} from "./useDirDraft";

const CARD = "rounded-2xl border border-stone-300 bg-white p-4";
const PRIMARY =
  "inline-flex min-h-11 items-center justify-center rounded-full bg-teal-800 px-5 py-2 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800 disabled:cursor-not-allowed disabled:opacity-50";
const SECONDARY =
  "inline-flex min-h-11 items-center justify-center rounded-full border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800 disabled:cursor-not-allowed disabled:opacity-50";
const DANGER =
  "inline-flex min-h-11 items-center justify-center rounded-full bg-red-800 px-4 py-2 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-900 disabled:cursor-not-allowed disabled:opacity-50";

function SourcedLine({
  text,
  source,
  lang,
  sources,
}: {
  text: { en: string; hi: string };
  source: string;
  lang: Lang;
  sources: Record<string, Source>;
}) {
  return (
    <div>
      <p className="text-base leading-relaxed">{text[lang]}</p>
      <div className="mt-2">
        <SourceBadge sourceKey={source} sources={sources} />
      </div>
    </div>
  );
}

function ClearConfirm({
  lang,
  clearing,
  onCancel,
  onConfirm,
}: {
  lang: Lang;
  clearing: boolean;
  onCancel(): void;
  onConfirm(): void;
}) {
  const cancelRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    cancelRef.current?.focus();
  }, []);

  return (
    <div
      role="alertdialog"
      aria-labelledby="dir-clear-heading"
      aria-describedby="dir-clear-body"
      className="rounded-xl border border-red-200 bg-red-50 p-3"
      onKeyDown={(event) => {
        if (event.key === "Escape") {
          event.preventDefault();
          onCancel();
        }
      }}
    >
      <h2 id="dir-clear-heading" className="font-bold text-red-950">
        {pickText(L.confirmClearTitle, lang)}
      </h2>
      <div id="dir-clear-body" className="mt-1 space-y-1 text-sm text-red-950">
        <p>{pickText(L.confirmClearBody, lang)}</p>
        <p>{pickText(L.confirmClearPhysical, lang)}</p>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <button ref={cancelRef} type="button" className={SECONDARY} onClick={onCancel}>
          {pickText(L.cancel, lang)}
        </button>
        <button
          type="button"
          className={DANGER}
          disabled={clearing}
          onClick={onConfirm}
        >
          {clearing ? pickText(L.clearing, lang) : pickText(L.clearDraft, lang)}
        </button>
      </div>
    </div>
  );
}

function ReviewValue({
  field,
  values,
  lang,
}: {
  field: DirFormContent["form"]["sections"][number]["fields"][number];
  values: Record<string, DirFieldValue>;
  lang: Lang;
}) {
  const value = values[field.id];
  if (field.type === "checklist") {
    const selected = Array.isArray(value) ? value : [];
    const chosen = (field.options ?? [])
      .filter((option) => selected.includes(option.id))
      .map((option) => ({ id: option.id, label: option.label[lang] }));
    if (chosen.length === 0) {
      return <span className="text-stone-600">{pickText(L.noneSelected, lang)}</span>;
    }
    return (
      <ul className="list-disc space-y-1 pl-5">
        {chosen.map((option) => (
          <li key={option.id}>{option.label}</li>
        ))}
      </ul>
    );
  }

  const text = typeof value === "string" ? value : "";
  if (text.trim() === "") {
    return <span className="text-stone-600">{pickText(L.notAnswered, lang)}</span>;
  }
  return <span className="whitespace-pre-wrap break-words">{text}</span>;
}

function ReviewFieldList({
  fields,
  values,
  lang,
}: {
  fields: DirFormContent["form"]["sections"][number]["fields"];
  values: Record<string, DirFieldValue>;
  lang: Lang;
}) {
  return (
    <dl className="mt-3 space-y-3">
      {fields.map((field) => (
        <div key={field.id}>
          <dt className="text-sm font-semibold text-stone-800">{field.label[lang]}</dt>
          <dd className="mt-1 text-base leading-relaxed text-stone-900">
            <ReviewValue field={field} values={values} lang={lang} />
          </dd>
        </div>
      ))}
    </dl>
  );
}

function ReviewScreen({
  content,
  draft,
  lang,
  onEdit,
  onBack,
}: {
  content: DirFormContent;
  draft: DirDraftContent;
  lang: Lang;
  onEdit(stepId: string): void;
  onBack(): void;
}) {
  const sources = content.sources;

  return (
    <div className="space-y-4">
      <section className={CARD} aria-labelledby="dir-review-heading">
        <h2 id="dir-review-heading" className="text-2xl font-bold">
          {pickText(L.reviewHeading, lang)}
        </h2>
        <p role="note" className="mt-2 rounded-xl bg-amber-100 p-3 text-sm font-semibold text-amber-950">
          {pickText(L.reviewNotice, lang)}
        </p>
      </section>

      {content.form.sections.map((section) => {
        const answer = draft.sections[section.id];
        const sectionTitle = section.title[lang];
        const titleId = `review-section-${section.id}`;
        const editButton = (stepId: string, label: string) => (
          <button
            type="button"
            className={SECONDARY}
            aria-label={formatEditLabel(label, lang)}
            onClick={() => onEdit(stepId)}
          >
            {pickText(L.edit, lang)}
          </button>
        );

        return (
          <section key={section.id} className={CARD} aria-labelledby={titleId}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h3 id={titleId} className="text-xl font-bold">
                  {section.number}. {sectionTitle}
                </h3>
                <div className="mt-2">
                  <SourceBadge sourceKey={content.form.source} sources={sources} />
                </div>
              </div>
              {!section.repeat ? editButton(sectionStepId(section.id), sectionTitle) : null}
            </div>

            {!section.repeat ? (
              answer?.kind === "single" ? (
                <ReviewFieldList fields={section.fields} values={answer.values} lang={lang} />
              ) : null
            ) : (
              <div className="mt-3 space-y-4">
                {answer?.kind === "repeat" ? (
                  answer.rows.filter((row) => !isRepeatRowBlank(row, section)).length > 0 ? (
                    answer.rows
                      .map((row, index) => ({ row, rowNumber: index + 1 }))
                      .filter(({ row }) => !isRepeatRowBlank(row, section))
                      .map(({ row, rowNumber }) => {
                        const rowLabel = formatRowNumber(section.id, rowNumber, lang);
                        return (
                          <div
                            key={row.id}
                            className="rounded-xl border border-stone-200 bg-stone-50 p-3"
                          >
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <h4 className="text-base font-bold">{rowLabel}</h4>
                              {editButton(
                                rowStepId(section.id, row.id),
                                `${sectionTitle} — ${rowLabel}`,
                              )}
                            </div>
                            <ReviewFieldList
                              fields={section.fields}
                              values={row.values}
                              lang={lang}
                            />
                          </div>
                        );
                      })
                  ) : (
                    <p className="text-sm text-stone-600">
                      {pickText(L.noRowsAnswered, lang)}
                    </p>
                  )
                ) : null}
              </div>
            )}
          </section>
        );
      })}

      <div className="flex flex-wrap gap-2">
        <button type="button" className={SECONDARY} onClick={onBack}>
          {pickText(L.back, lang)}
        </button>
      </div>
    </div>
  );
}

function IntroStep({
  draft,
  content,
  lang,
  onStart,
  onReviewSaved,
}: {
  draft: DirDraftController;
  content: DirFormContent;
  lang: Lang;
  onStart(): void;
  onReviewSaved(): void;
}) {
  const sources = content.sources;
  const showReviewSaved =
    draft.hasSavedDraft && draft.savedStepId !== REVIEW_STEP_ID;

  return (
    <div className="space-y-4">
      <section className={CARD} aria-labelledby="dir-intro-heading">
        <h2 id="dir-intro-heading" className="text-2xl font-bold">
          {pickText(L.introHeading, lang)}
        </h2>
        <div className="mt-3 space-y-4">
          <SourcedLine
            text={content.intro.text}
            source={content.intro.source}
            lang={lang}
            sources={sources}
          />
          <div>
            <h3 className="text-lg font-bold">{pickText(L.whoFillsIt, lang)}</h3>
            <ul className="mt-2 space-y-3">
              {content.who_fills_it.map((item, index) => (
                <li key={`${item.source}-${index}`}>
                  <SourcedLine
                    text={item.text}
                    source={item.source}
                    lang={lang}
                    sources={sources}
                  />
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="text-lg font-bold">{pickText(L.officerMust, lang)}</h3>
            <ul className="mt-2 space-y-3">
              {content.officer_must.map((item, index) => (
                <li key={`${item.source}-${index}`}>
                  <SourcedLine
                    text={item.text}
                    source={item.source}
                    lang={lang}
                    sources={sources}
                  />
                </li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="text-lg font-bold">{pickText(L.signatureHeading, lang)}</h3>
            <div className="mt-2">
              <SourcedLine
                text={content.signature.text}
                source={content.signature.source}
                lang={lang}
                sources={sources}
              />
            </div>
          </div>
          <div>
            <h3 className="text-lg font-bold">{pickText(L.formSections, lang)}</h3>
            <ol className="mt-2 list-decimal space-y-1 pl-5 text-base">
              {content.form.sections.map((section) => (
                <li key={section.id}>{section.title[lang]}</li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <div className="flex flex-wrap gap-2">
        <button type="button" className={PRIMARY} onClick={onStart}>
          {pickText(draft.hasSavedDraft ? L.continueDraft : L.startDraft, lang)}
        </button>
        {showReviewSaved ? (
          <button type="button" className={SECONDARY} onClick={onReviewSaved}>
            {pickText(L.reviewSavedDraft, lang)}
          </button>
        ) : null}
      </div>
    </div>
  );
}

function SectionStep({
  step,
  content,
  draft,
  lang,
}: {
  step: DirSectionStep;
  content: DirFormContent;
  draft: DirDraftController;
  lang: Lang;
}) {
  const section = sectionById(content, step.sectionId);
  const answer = draft.draft?.sections[step.sectionId];
  if (!section || answer?.kind !== "single") return null;
  const titleId = `dir-section-${section.id}`;

  return (
    <section className={CARD} aria-labelledby={titleId}>
      <h2 id={titleId} className="text-2xl font-bold">
        {section.number}. {section.title[lang]}
      </h2>
      <div className="mt-2">
        <SourceBadge sourceKey={content.form.source} sources={content.sources} />
      </div>
      <div className="mt-5 space-y-6">
        {section.fields.map((field) => (
          <DirFieldControl
            key={field.id}
            field={field}
            value={getFieldValue(answer.values, field)}
            lang={lang}
            sources={content.sources}
            onChange={(value) =>
              draft.setFieldValue(section.id, field.id, value)
            }
          />
        ))}
      </div>
    </section>
  );
}

function RowStep({
  step,
  content,
  draft,
  lang,
}: {
  step: DirRowStep;
  content: DirFormContent;
  draft: DirDraftController;
  lang: Lang;
}) {
  const section = sectionById(content, step.sectionId);
  const answer = draft.draft?.sections[step.sectionId];
  const row =
    answer?.kind === "repeat"
      ? answer.rows.find((candidate) => candidate.id === step.rowId)
      : undefined;
  if (!section || !row || answer?.kind !== "repeat") return null;

  const copy = repeatCopyFor(section.id);
  const titleId = `dir-row-${section.id}-${row.id}`;
  const canAdd = answer.rows.length < DIR_LIMITS.maxRepeatRows;
  const canRemove = answer.rows.length > 1;

  return (
    <section className={CARD} aria-labelledby={titleId}>
      <h2 id={titleId} className="text-2xl font-bold">
        {section.number}. {section.title[lang]}
      </h2>
      <p className="mt-1 text-sm font-semibold text-teal-900">
        {formatRowCounter(section.id, step.rowNumber, step.rowCount, lang)}
      </p>
      <div className="mt-2">
        <SourceBadge sourceKey={content.form.source} sources={content.sources} />
      </div>
      <div className="mt-5 space-y-6">
        {section.fields.map((field) => (
          <DirFieldControl
            key={field.id}
            field={field}
            value={getFieldValue(row.values, field)}
            lang={lang}
            sources={content.sources}
            onChange={(value) =>
              draft.setFieldValue(section.id, field.id, value, row.id)
            }
          />
        ))}
      </div>
      {answer.rows.length >= DIR_LIMITS.maxRepeatRows ? (
        <p className="mt-3 text-sm leading-relaxed text-stone-700">
          {pickText(L.repeatLimit, lang)}
        </p>
      ) : null}
      <div className="mt-5 flex flex-wrap gap-2">
        <button
          type="button"
          className={SECONDARY}
          disabled={!canAdd || draft.clearing}
          onClick={() => {
            draft.addRow(section.id);
            void draft.saveDraft();
          }}
        >
          {copy.add[lang]}
        </button>
        {canRemove ? (
          <button
            type="button"
            className={SECONDARY}
            disabled={draft.clearing}
            onClick={() => {
              draft.removeRow(section.id, row.id);
              void draft.saveDraft();
            }}
          >
            {copy.remove[lang]}
          </button>
        ) : null}
      </div>
    </section>
  );
}

function StatusLine({
  draft,
  lang,
}: {
  draft: DirDraftController;
  lang: Lang;
}) {
  let text = pickText(L.statusNotSaved, lang);
  if (draft.saving) text = pickText(L.statusSaving, lang);
  else if (draft.clearing) text = pickText(L.clearing, lang);
  else if (draft.dirty) text = pickText(L.statusUnsaved, lang);
  else if (draft.hasSavedDraft) text = pickText(L.statusSaved, lang);

  return (
    <p role="status" aria-live="polite" className="text-sm font-semibold text-stone-800">
      {text}
    </p>
  );
}

function StepNav({
  draft,
  step,
  lang,
}: {
  draft: DirDraftController;
  step: DirStep;
  lang: Lang;
}) {
  const index = draft.steps.findIndex((candidate) => candidate.id === step.id);
  const nextStep = index >= 0 ? draft.steps[index + 1] : undefined;
  const nextLabel =
    nextStep?.kind === "review" ? pickText(L.reviewDraft, lang) : pickText(L.next, lang);

  return (
    <div className="space-y-2">
      <p className="text-sm leading-relaxed text-stone-700">
        {pickText(L.skipNote, lang)}
      </p>
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          className={SECONDARY}
          disabled={draft.clearing}
          onClick={() => void draft.back()}
        >
          {pickText(L.back, lang)}
        </button>
        {step.kind === "section" || step.kind === "row" ? (
          <button
            type="button"
            className={SECONDARY}
            disabled={draft.clearing}
            onClick={() => void draft.skip()}
          >
            {pickText(L.skipForNow, lang)}
          </button>
        ) : null}
        <button
          type="button"
          className={PRIMARY}
          disabled={draft.clearing}
          onClick={() => void draft.next()}
        >
          {nextLabel}
        </button>
      </div>
    </div>
  );
}

export function DirDraftScreen({
  initialLang = "en",
  environment = defaultDirDraftEnvironment,
}: {
  initialLang?: Lang;
  /** Test seam only. The route always uses the real Safety integration. */
  environment?: DirDraftEnvironment;
} = {}) {
  const [lang, setLang] = useState<Lang>(initialLang);
  const [confirmingClear, setConfirmingClear] = useState(false);
  const [lastPhase, setLastPhase] = useState<DirPhase>("checking");
  const clearButtonRef = useRef<HTMLButtonElement>(null);
  const draft = useDirDraft(environment, dirForm);
  const content = dirForm;
  const sources = content.sources;

  if (lastPhase !== draft.phase) {
    setLastPhase(draft.phase);
    if (confirmingClear) setConfirmingClear(false);
  }

  const cancelClear = () => {
    setConfirmingClear(false);
    clearButtonRef.current?.focus();
  };

  const confirmClear = async () => {
    const code = await draft.clearDraft();
    if (code === null) setConfirmingClear(false);
  };

  const navigateAndSave = (stepId: string) => {
    draft.goToStep(stepId);
    void draft.saveDraft();
  };

  const currentStep =
    draft.steps.find((step) => step.id === draft.stepId) ?? draft.steps[0];

  return (
    <main lang={lang} className="mx-auto max-w-3xl space-y-6 px-4 pb-28 pt-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="text-3xl font-bold">{content.title[lang]}</h1>
        <LanguageToggle lang={lang} onChange={setLang} />
      </header>

      {draft.phase === "checking" ? (
        <p role="status" className={`${CARD} text-stone-700`}>
          {pickText(L.checking, lang)}
        </p>
      ) : null}

      {draft.phase === "no_passcode" ? (
        <section className={CARD} aria-labelledby="dir-no-passcode-heading">
          <h2 id="dir-no-passcode-heading" className="text-xl font-bold">
            {pickText(L.noPasscodeTitle, lang)}
          </h2>
          <p className="mt-2 text-base leading-relaxed">
            {pickText(L.noPasscodeBody, lang)}
          </p>
          <a href="/safety" className={`${PRIMARY} mt-4`}>
            {pickText(L.setPasscode, lang)}
          </a>
        </section>
      ) : null}

      {draft.phase === "locked" ? (
        <section className={CARD} aria-labelledby="dir-locked-heading">
          <h2 id="dir-locked-heading" className="text-xl font-bold">
            {pickText(L.lockedTitle, lang)}
          </h2>
          <p className="mt-2 text-base leading-relaxed">
            {pickText(L.lockedBody, lang)}
          </p>
        </section>
      ) : null}

      {draft.phase === "storage_error" ? (
        <section className={CARD} aria-labelledby="dir-storage-error-heading">
          <h2 id="dir-storage-error-heading" className="text-xl font-bold">
            {pickText(L.storageErrorTitle, lang)}
          </h2>
          <p role="alert" className="mt-2 text-base leading-relaxed text-red-900">
            {pickText(
              DIR_ERROR_MESSAGES[draft.storageError ?? "unknown"],
              lang,
            )}
          </p>
          <button
            type="button"
            className={`${PRIMARY} mt-4`}
            onClick={() => void draft.retry()}
          >
            {pickText(L.retry, lang)}
          </button>
        </section>
      ) : null}

      {draft.phase === "ready" ? (
        <>
          <section
            className="space-y-2 rounded-2xl border border-amber-300 bg-amber-50 p-4"
            aria-labelledby="dir-warning-heading"
          >
            <h2 id="dir-warning-heading" className="text-lg font-bold text-amber-950">
              {pickText(L.preparationWarning, lang)}
            </h2>
            <p data-testid="dir-disclaimer" className="text-sm font-semibold text-amber-950">
              {content.disclaimer[lang]}
            </p>
            <p className="text-sm leading-relaxed text-amber-950">
              {pickText(L.storageNote, lang)}
            </p>
          </section>

          {draft.error ? (
            <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-900">
              {pickText(DIR_ERROR_MESSAGES[draft.error], lang)}
            </p>
          ) : null}

          {draft.loading ? (
            <p role="status" className={`${CARD} text-stone-700`}>
              {pickText(L.loading, lang)}
            </p>
          ) : draft.unreadable ? (
            <section className={CARD} aria-labelledby="dir-unreadable-heading">
              <h2 id="dir-unreadable-heading" className="text-xl font-bold">
                {pickText(L.unreadableTitle, lang)}
              </h2>
              <p role="alert" className="mt-2 text-base leading-relaxed text-red-900">
                {pickText(DIR_ERROR_MESSAGES[draft.unreadable], lang)}
              </p>
              <p className="mt-2 text-sm leading-relaxed text-stone-700">
                {pickText(L.unreadableBody, lang)}
              </p>
              <button
                ref={clearButtonRef}
                type="button"
                className={`${DANGER} mt-4`}
                aria-expanded={confirmingClear}
                onClick={() => setConfirmingClear((value) => !value)}
              >
                {pickText(L.clearDraft, lang)}
              </button>
              {confirmingClear ? (
                <div className="mt-3">
                  <ClearConfirm
                    lang={lang}
                    clearing={draft.clearing}
                    onCancel={cancelClear}
                    onConfirm={() => void confirmClear()}
                  />
                </div>
              ) : null}
            </section>
          ) : draft.draft && currentStep ? (
            <>
              <section className={`${CARD} space-y-3`} aria-label={pickText(L.stepWord, lang)}>
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-sm font-semibold text-stone-700">
                      {formatStepCounter(
                        draft.steps.findIndex((step) => step.id === currentStep.id) + 1,
                        draft.steps.length,
                        lang,
                      )}
                    </p>
                    <StatusLine draft={draft} lang={lang} />
                  </div>
                  {draft.hasSavedDraft ? (
                    <button
                      ref={clearButtonRef}
                      type="button"
                      className={SECONDARY}
                      aria-expanded={confirmingClear}
                      disabled={draft.clearing}
                      onClick={() => setConfirmingClear((value) => !value)}
                    >
                      {pickText(L.clearDraft, lang)}
                    </button>
                  ) : null}
                  <button
                    type="button"
                    className={PRIMARY}
                    disabled={draft.saving || draft.clearing}
                    onClick={() => void draft.saveDraft()}
                  >
                    {pickText(L.saveDraft, lang)}
                  </button>
                </div>
                {confirmingClear ? (
                  <ClearConfirm
                    lang={lang}
                    clearing={draft.clearing}
                    onCancel={cancelClear}
                    onConfirm={() => void confirmClear()}
                  />
                ) : null}
              </section>

              {currentStep.kind === "intro" ? (
                <IntroStep
                  draft={draft}
                  content={content}
                  lang={lang}
                  onStart={() => {
                    if (
                      draft.hasSavedDraft &&
                      draft.savedStepId &&
                      draft.savedStepId !== INTRO_STEP_ID
                    ) {
                      navigateAndSave(draft.savedStepId);
                    } else {
                      void draft.next();
                    }
                  }}
                  onReviewSaved={() => navigateAndSave(REVIEW_STEP_ID)}
                />
              ) : null}

              {currentStep.kind === "section" ? (
                <SectionStep
                  step={currentStep}
                  content={content}
                  draft={draft}
                  lang={lang}
                />
              ) : null}

              {currentStep.kind === "row" ? (
                <RowStep step={currentStep} content={content} draft={draft} lang={lang} />
              ) : null}

              {currentStep.kind === "review" ? (
                <ReviewScreen
                  content={content}
                  draft={draft.draft}
                  lang={lang}
                  onEdit={navigateAndSave}
                  onBack={() => void draft.back()}
                />
              ) : null}

              {currentStep.kind === "section" || currentStep.kind === "row" ? (
                <div className={CARD}>
                  <StepNav draft={draft} step={currentStep} lang={lang} />
                </div>
              ) : null}

              <SourceList
                sourceKeys={usedDirSources(content)}
                sources={sources}
                lang={lang}
              />
            </>
          ) : null}
        </>
      ) : null}
    </main>
  );
}
