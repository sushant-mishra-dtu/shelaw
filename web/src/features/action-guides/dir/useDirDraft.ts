"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { hasPasscode, isUnlocked, onLock, onPanic } from "@/features/safety/crypto";
import { dirForm } from "../content";
import type { DirFormContent } from "../content/types";
import { dirDraft, type DirDraftApi } from "./draft";
import {
  buildSteps,
  findStepIndex,
  rowStepId,
  type DirStep,
} from "./flow";
import {
  DIR_LIMITS,
  DirError,
  appendRepeatRow,
  createBlankDraft,
  ensureWorkingRows,
  newRowId,
  removeRepeatRow,
  sectionById,
  setDraftFieldValue,
  type DirDraftContent,
  type DirErrorCode,
  type DirFieldValue,
} from "./model";
import { subscribeDirConnectionLost } from "./storage";

export interface DirDraftEnvironment {
  vault: DirDraftApi;
  hasPasscode(): boolean;
  isUnlocked(): boolean;
  onLock(listener: () => void): () => void;
  onPanic(listener: () => void | Promise<void>): () => void;
}

export const defaultDirDraftEnvironment: DirDraftEnvironment = {
  vault: dirDraft,
  hasPasscode,
  isUnlocked,
  onLock,
  onPanic,
};

export type DirPhase = "checking" | "no_passcode" | "locked" | "ready" | "storage_error";

export interface DirDraftState {
  phase: DirPhase;
  loading: boolean;
  draft: DirDraftContent | null;
  stepId: string;
  dirty: boolean;
  saving: boolean;
  clearing: boolean;
  hasSavedDraft: boolean;
  savedStepId: string | null;
  error: DirErrorCode | null;
  storageError: DirErrorCode | null;
  unreadable: DirErrorCode | null;
}

const BASE_STATE: DirDraftState = {
  phase: "checking",
  loading: false,
  draft: null,
  stepId: "intro",
  dirty: false,
  saving: false,
  clearing: false,
  hasSavedDraft: false,
  savedStepId: null,
  error: null,
  storageError: null,
  unreadable: null,
};

export interface DirDraftController extends DirDraftState {
  steps: DirStep[];
  setFieldValue(
    sectionId: string,
    fieldId: string,
    value: DirFieldValue,
    rowId?: string,
  ): void;
  addRow(sectionId: string): void;
  removeRow(sectionId: string, rowId: string): void;
  goToStep(stepId: string): void;
  next(): Promise<DirErrorCode | null>;
  skip(): Promise<DirErrorCode | null>;
  back(): Promise<DirErrorCode | null>;
  saveDraft(): Promise<DirErrorCode | null>;
  clearDraft(): Promise<DirErrorCode | null>;
  retry(): Promise<void>;
}

function errorCode(error: unknown): DirErrorCode {
  return error instanceof DirError ? error.code : "unknown";
}

export function useDirDraft(
  environment: DirDraftEnvironment = defaultDirDraftEnvironment,
  content: DirFormContent = dirForm,
): DirDraftController {
  const [state, setState] = useState<DirDraftState>(BASE_STATE);
  const stateRef = useRef<DirDraftState>(state);
  const generationRef = useRef(0);
  const editVersionRef = useRef(0);
  const saveSeqRef = useRef(0);
  const controllersRef = useRef(new Set<AbortController>());
  const saveQueueRef = useRef<Promise<void>>(Promise.resolve());

  const commit = useCallback(
    (updater: DirDraftState | ((current: DirDraftState) => DirDraftState)) => {
      const next =
        typeof updater === "function"
          ? (updater as (current: DirDraftState) => DirDraftState)(stateRef.current)
          : updater;
      stateRef.current = next;
      setState(next);
    },
    [],
  );

  const abortControllers = useCallback(() => {
    for (const controller of controllersRef.current) controller.abort();
    controllersRef.current.clear();
  }, []);

  const dropSensitiveState = useCallback(
    (
      phase: "locked" | "no_passcode" | "storage_error",
      storageError: DirErrorCode | null = null,
    ) => {
      generationRef.current += 1;
      saveSeqRef.current += 1;
      editVersionRef.current += 1;
      abortControllers();
      saveQueueRef.current = Promise.resolve();
      environment.vault.close();
      commit({ ...BASE_STATE, phase, storageError });
    },
    [abortControllers, commit, environment],
  );

  const enterLocked = useCallback(() => {
    dropSensitiveState("locked");
  }, [dropSensitiveState]);

  const requireUnlocked = useCallback((): DirErrorCode | null => {
    if (!environment.hasPasscode()) {
      dropSensitiveState("no_passcode");
      return "locked";
    }
    if (!environment.isUnlocked()) {
      enterLocked();
      return "locked";
    }
    return null;
  }, [dropSensitiveState, enterLocked, environment]);

  const loadDraft = useCallback(async () => {
    const existing = stateRef.current;
    if (
      existing.phase === "ready" &&
      existing.draft &&
      environment.hasPasscode() &&
      environment.isUnlocked()
    ) {
      // Returning from a hidden Activity without locking keeps unsaved answers.
      if (existing.saving || existing.clearing) {
        commit({ ...existing, saving: false, clearing: false });
      }
      return;
    }

    const token = generationRef.current + 1;
    generationRef.current = token;
    saveSeqRef.current += 1;
    editVersionRef.current = 0;
    abortControllers();
    saveQueueRef.current = Promise.resolve();

    if (!environment.hasPasscode()) {
      environment.vault.close();
      commit({ ...BASE_STATE, phase: "no_passcode" });
      return;
    }
    if (!environment.isUnlocked()) {
      environment.vault.close();
      commit({ ...BASE_STATE, phase: "locked" });
      return;
    }

    commit({ ...BASE_STATE, phase: "ready", loading: true });
    const controller = new AbortController();
    controllersRef.current.add(controller);

    try {
      const loaded = await environment.vault.load(controller.signal);
      if (token !== generationRef.current || controller.signal.aborted) return;
      if (!environment.isUnlocked()) {
        enterLocked();
        return;
      }

      if (loaded === null) {
        commit({
          ...BASE_STATE,
          phase: "ready",
          draft: createBlankDraft(content),
          stepId: "intro",
        });
        return;
      }

      const working = ensureWorkingRows(loaded, content);
      const steps = buildSteps(content, working);
      const savedStepId =
        loaded.lastStepId && steps.some((step) => step.id === loaded.lastStepId)
          ? loaded.lastStepId
          : null;
      commit({
        ...BASE_STATE,
        phase: "ready",
        draft: working,
        stepId: "intro",
        hasSavedDraft: true,
        savedStepId,
      });
    } catch (error) {
      if (token !== generationRef.current || controller.signal.aborted) return;
      const code = errorCode(error);
      if (code === "locked" || !environment.isUnlocked()) {
        enterLocked();
        return;
      }
      if (code === "corrupt" || code === "incompatible") {
        commit({
          ...BASE_STATE,
          phase: "ready",
          hasSavedDraft: true,
          unreadable: code,
        });
        return;
      }
      commit({ ...BASE_STATE, phase: "storage_error", storageError: code });
    } finally {
      controllersRef.current.delete(controller);
    }
  }, [abortControllers, commit, content, enterLocked, environment]);

  useEffect(() => {
    let disposed = false;

    const unregisterLock = environment.onLock(() => {
      dropSensitiveState("locked");
    });

    const unregisterPanic = environment.onPanic(() => {
      dropSensitiveState("locked");
    });

    const unregisterLost = subscribeDirConnectionLost(() => {
      dropSensitiveState("storage_error", "storage_changed");
    });

    void Promise.resolve().then(() => {
      if (!disposed) void loadDraft();
    });

    return () => {
      disposed = true;
      generationRef.current += 1;
      saveSeqRef.current += 1;
      abortControllers();
      saveQueueRef.current = Promise.resolve();
      unregisterLock();
      unregisterPanic();
      unregisterLost();
      environment.vault.close();
    };
  }, [abortControllers, dropSensitiveState, environment, loadDraft]);

  const setFieldValue = useCallback(
    (sectionId: string, fieldId: string, value: DirFieldValue, rowId?: string) => {
      const current = stateRef.current;
      if (
        current.phase !== "ready" ||
        !current.draft ||
        current.unreadable ||
        current.clearing
      ) {
        return;
      }
      const nextDraft = setDraftFieldValue(current.draft, sectionId, fieldId, value, rowId);
      if (nextDraft === current.draft) return;
      editVersionRef.current += 1;
      commit({ ...current, draft: nextDraft, dirty: true, error: null });
    },
    [commit],
  );

  const addRow = useCallback(
    (sectionId: string) => {
      const current = stateRef.current;
      if (
        current.phase !== "ready" ||
        !current.draft ||
        current.unreadable ||
        current.clearing
      ) {
        return;
      }
      const section = sectionById(content, sectionId);
      if (!section?.repeat) return;
      const answer = current.draft.sections[sectionId];
      if (answer?.kind !== "repeat") return;
      if (answer.rows.length >= DIR_LIMITS.maxRepeatRows) {
        commit({ ...current, error: "too_many_rows" });
        return;
      }
      const rowId = newRowId();
      const nextDraft = appendRepeatRow(current.draft, sectionId, rowId);
      editVersionRef.current += 1;
      commit({
        ...current,
        draft: nextDraft,
        stepId: rowStepId(sectionId, rowId),
        dirty: true,
        error: null,
      });
    },
    [commit, content],
  );

  const removeRow = useCallback(
    (sectionId: string, rowId: string) => {
      const current = stateRef.current;
      if (
        current.phase !== "ready" ||
        !current.draft ||
        current.unreadable ||
        current.clearing
      ) {
        return;
      }
      const answer = current.draft.sections[sectionId];
      if (answer?.kind !== "repeat" || answer.rows.length <= 1) return;
      const removedIndex = answer.rows.findIndex((row) => row.id === rowId);
      if (removedIndex < 0) return;
      const nextDraft = removeRepeatRow(current.draft, sectionId, rowId);
      if (nextDraft === current.draft) return;
      const remaining = answer.rows.filter((row) => row.id !== rowId);
      const target = remaining[Math.min(removedIndex, remaining.length - 1)];
      const nextStepId =
        current.stepId === rowStepId(sectionId, rowId) && target
          ? rowStepId(sectionId, target.id)
          : current.stepId;
      editVersionRef.current += 1;
      commit({
        ...current,
        draft: nextDraft,
        stepId: nextStepId,
        dirty: true,
        error: null,
      });
    },
    [commit],
  );

  const goToStep = useCallback(
    (stepId: string) => {
      const current = stateRef.current;
      if (
        current.phase !== "ready" ||
        !current.draft ||
        current.unreadable ||
        current.clearing
      ) {
        return;
      }
      if (stepId === current.stepId) return;
      const steps = buildSteps(content, current.draft);
      if (!steps.some((step) => step.id === stepId)) return;
      commit({ ...current, stepId, error: null });
    },
    [commit, content],
  );

  const saveDraft = useCallback(async (): Promise<DirErrorCode | null> => {
    const unavailable = requireUnlocked();
    if (unavailable) return unavailable;

    const current = stateRef.current;
    if (
      current.phase !== "ready" ||
      !current.draft ||
      current.unreadable ||
      current.clearing
    ) {
      return null;
    }

    const token = generationRef.current;
    saveSeqRef.current += 1;
    const seq = saveSeqRef.current;
    const editVersion = editVersionRef.current;
    const snapshot: DirDraftContent = {
      ...current.draft,
      lastStepId: current.stepId,
    };

    const controller = new AbortController();
    controllersRef.current.add(controller);
    commit({ ...current, saving: true, error: null });

    const run = saveQueueRef.current.then(async (): Promise<DirErrorCode | null> => {
      if (token !== generationRef.current || controller.signal.aborted) {
        return "locked";
      }
      if (!environment.isUnlocked()) return "locked";

      try {
        const saved = await environment.vault.save(snapshot, controller.signal);
        if (token !== generationRef.current || controller.signal.aborted) {
          return "locked";
        }
        if (!environment.isUnlocked()) return "locked";

        const latestEdit = editVersionRef.current === editVersion;
        const latestSeq = seq === saveSeqRef.current;
        const latest = stateRef.current;
        if (latest.phase === "ready" && latest.draft) {
          const steps = buildSteps(content, latest.draft);
          const savedStepId =
            saved.lastStepId && steps.some((step) => step.id === saved.lastStepId)
              ? saved.lastStepId
              : null;
          commit({
            ...latest,
            dirty: latestEdit ? false : latest.dirty,
            hasSavedDraft: true,
            savedStepId,
            error: latestSeq && latestEdit ? null : latest.error,
          });
        }
        return null;
      } catch (error) {
        const code = errorCode(error);
        if (token !== generationRef.current || controller.signal.aborted) {
          return "locked";
        }
        if (code === "locked" || !environment.isUnlocked()) {
          enterLocked();
          return "locked";
        }
        if (seq === saveSeqRef.current) {
          const latest = stateRef.current;
          if (latest.phase === "ready") {
            commit({ ...latest, error: code });
          }
        }
        return code;
      } finally {
        controllersRef.current.delete(controller);
        if (token === generationRef.current && seq === saveSeqRef.current) {
          const latest = stateRef.current;
          if (latest.phase === "ready" && latest.saving) {
            commit({ ...latest, saving: false });
          }
        }
      }
    });

    saveQueueRef.current = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }, [commit, content, enterLocked, environment, requireUnlocked]);

  const move = useCallback(
    async (offset: -1 | 1): Promise<DirErrorCode | null> => {
      const current = stateRef.current;
      if (
        current.phase !== "ready" ||
        !current.draft ||
        current.unreadable ||
        current.clearing
      ) {
        return null;
      }
      const steps = buildSteps(content, current.draft);
      const index = findStepIndex(steps, current.stepId);
      const target = index >= 0 ? steps[index + offset] : undefined;
      if (!target) return null;
      commit({ ...current, stepId: target.id, error: null });
      return saveDraft();
    },
    [commit, content, saveDraft],
  );

  const next = useCallback(() => move(1), [move]);
  const back = useCallback(() => move(-1), [move]);

  const clearDraft = useCallback(async (): Promise<DirErrorCode | null> => {
    const unavailable = requireUnlocked();
    if (unavailable) return unavailable;

    const current = stateRef.current;
    if (current.phase !== "ready" || current.clearing) return null;

    const token = generationRef.current;
    const controller = new AbortController();
    controllersRef.current.add(controller);
    const previousQueue = saveQueueRef.current;
    saveSeqRef.current += 1;
    editVersionRef.current += 1;
    commit({ ...current, clearing: true, saving: false, error: null });

    try {
      await previousQueue;
      if (token !== generationRef.current || controller.signal.aborted) {
        return "locked";
      }
      if (!environment.isUnlocked()) {
        enterLocked();
        return "locked";
      }

      await environment.vault.clear(controller.signal);
      if (token !== generationRef.current || controller.signal.aborted) {
        return "locked";
      }
      if (!environment.isUnlocked()) {
        enterLocked();
        return "locked";
      }

      editVersionRef.current = 0;
      commit({
        ...BASE_STATE,
        phase: "ready",
        draft: createBlankDraft(content),
        stepId: "intro",
      });
      return null;
    } catch (error) {
      const code = errorCode(error);
      if (token !== generationRef.current || controller.signal.aborted) {
        return "locked";
      }
      if (code === "locked" || !environment.isUnlocked()) {
        enterLocked();
        return "locked";
      }
      const latest = stateRef.current;
      if (latest.phase === "ready") {
        commit({ ...latest, clearing: false, error: code });
      }
      return code;
    } finally {
      controllersRef.current.delete(controller);
    }
  }, [commit, content, enterLocked, environment, requireUnlocked]);

  const steps = state.draft ? buildSteps(content, state.draft) : [];

  return {
    ...state,
    steps,
    setFieldValue,
    addRow,
    removeRow,
    goToStep,
    next,
    skip: next,
    back,
    saveDraft,
    clearDraft,
    retry: loadDraft,
  };
}
