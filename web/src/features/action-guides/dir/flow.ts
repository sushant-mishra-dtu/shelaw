import type { DirFormContent } from "../content/types";
import type { DirDraftContent } from "./model";

export const INTRO_STEP_ID = "intro";
export const REVIEW_STEP_ID = "review";

export interface DirIntroStep {
  id: typeof INTRO_STEP_ID;
  kind: "intro";
}

export interface DirSectionStep {
  id: string;
  kind: "section";
  sectionId: string;
}

export interface DirRowStep {
  id: string;
  kind: "row";
  sectionId: string;
  rowId: string;
  rowNumber: number;
  rowCount: number;
}

export interface DirReviewStep {
  id: typeof REVIEW_STEP_ID;
  kind: "review";
}

export type DirStep = DirIntroStep | DirSectionStep | DirRowStep | DirReviewStep;

export function sectionStepId(sectionId: string): string {
  return `section:${sectionId}`;
}

export function rowStepId(sectionId: string, rowId: string): string {
  return `row:${sectionId}:${rowId}`;
}

/**
 * Steps are derived from Member 2's section order. A repeatable section gives
 * one focused step per row, so adding a person, child or incident adds a step.
 */
export function buildSteps(content: DirFormContent, draft: DirDraftContent): DirStep[] {
  const steps: DirStep[] = [{ id: INTRO_STEP_ID, kind: "intro" }];

  for (const section of content.form.sections) {
    if (section.repeat) {
      const answer = draft.sections[section.id];
      const rows = answer?.kind === "repeat" ? answer.rows : [];
      rows.forEach((row, index) => {
        steps.push({
          id: rowStepId(section.id, row.id),
          kind: "row",
          sectionId: section.id,
          rowId: row.id,
          rowNumber: index + 1,
          rowCount: rows.length,
        });
      });
    } else {
      steps.push({
        id: sectionStepId(section.id),
        kind: "section",
        sectionId: section.id,
      });
    }
  }

  steps.push({ id: REVIEW_STEP_ID, kind: "review" });
  return steps;
}

export function findStepIndex(steps: readonly DirStep[], stepId: string): number {
  return steps.findIndex((step) => step.id === stepId);
}

export function findStep(steps: readonly DirStep[], stepId: string): DirStep | null {
  return steps.find((step) => step.id === stepId) ?? null;
}

export function firstQuestionStepId(steps: readonly DirStep[]): string | null {
  const first = steps.find((step) => step.kind === "section" || step.kind === "row");
  return first?.id ?? null;
}
