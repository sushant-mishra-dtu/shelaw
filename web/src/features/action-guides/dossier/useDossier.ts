"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { hasPasscode, isUnlocked, onLock, onPanic } from "@/features/safety/crypto";
import { dirForm } from "../content";
import type { DirFormContent, Lang } from "../content/types";
import { dirDraft, type DirDraftApi } from "../dir/draft";
import {
  DirError,
  parseDirDraftDocument,
  type DirDraftDocument,
} from "../dir/model";
import { subscribeDirConnectionLost } from "../dir/storage";
import { VaultError, type EvidenceSummary } from "../vault/model";
import { subscribeEvidenceConnectionLost } from "../vault/storage";
import { evidenceVault, type EvidenceVaultApi } from "../vault/vault";
import {
  DOSSIER_LIMITS,
  DossierError,
  buildDirChoices,
  collectDossierSources,
  countSelectedPhotos,
  selectedDirChoices,
  selectedEvidence,
  type DossierDirChoice,
  type DossierErrorCode,
} from "./model";
import {
  startDossierGeneration,
  type DossierGenerateInput,
  type DossierGenerationRun,
} from "./generate";

export type DossierPhase =
  | "checking"
  | "no_passcode"
  | "locked"
  | "ready"
  | "storage_error";

export type DossierDraftProblem = "corrupt" | "incompatible";

export interface DossierErrorState {
  code: DossierErrorCode;
  evidenceId?: string;
}

export interface DossierGenerated {
  blob: Blob;
  filename: string;
  byteLength: number;
}

export interface DossierEnvironment {
  dirDraft: Pick<DirDraftApi, "load" | "close">;
  vault: Pick<EvidenceVaultApi, "list" | "read" | "close">;
  hasPasscode(): boolean;
  isUnlocked(): boolean;
  onLock(listener: () => void): () => void;
  onPanic(listener: () => void | Promise<void>): () => void;
  subscribeDirConnectionLost?(listener: () => void): () => void;
  subscribeEvidenceConnectionLost?(listener: () => void): () => void;
  startGeneration(input: DossierGenerateInput): DossierGenerationRun;
  now(): number;
  download(blob: Blob, filename: string): void;
}

export function downloadDossierBlob(blob: Blob, filename: string): void {
  if (
    typeof URL === "undefined" ||
    typeof URL.createObjectURL !== "function" ||
    typeof document === "undefined"
  ) {
    throw new DossierError("unsupported_browser");
  }
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.rel = "noopener";
  anchor.style.display = "none";
  document.body.appendChild(anchor);
  try {
    anchor.click();
  } finally {
    anchor.remove();
    // Give the browser a turn to consume the Blob URL before revoking it.
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }
}

export const defaultDossierEnvironment: DossierEnvironment = {
  dirDraft,
  vault: evidenceVault,
  hasPasscode,
  isUnlocked,
  onLock,
  onPanic,
  subscribeDirConnectionLost,
  subscribeEvidenceConnectionLost,
  startGeneration: (input) => startDossierGeneration(input),
  now: () => Date.now(),
  download: downloadDossierBlob,
};

export interface DossierState {
  phase: DossierPhase;
  /** Changes whenever saved material is reloaded or dropped (lock, panic, retry). */
  sessionId: number;
  loading: boolean;
  draft: DirDraftDocument | null;
  draftProblem: DossierDraftProblem | null;
  summaries: EvidenceSummary[];
  dirChoices: DossierDirChoice[];
  selectedDirKeys: ReadonlySet<string>;
  selectedEvidenceIds: ReadonlySet<string>;
  generating: boolean;
  generated: DossierGenerated | null;
  downloaded: boolean;
  downloadFailed: boolean;
  error: DossierErrorState | null;
  cancelled: boolean;
}

const EMPTY_SET: ReadonlySet<string> = new Set();

const INITIAL_STATE: DossierState = {
  phase: "checking",
  sessionId: 0,
  loading: false,
  draft: null,
  draftProblem: null,
  summaries: [],
  dirChoices: [],
  selectedDirKeys: EMPTY_SET,
  selectedEvidenceIds: EMPTY_SET,
  generating: false,
  generated: null,
  downloaded: false,
  downloadFailed: false,
  error: null,
  cancelled: false,
};

export interface DossierController extends DossierState {
  toggleDir(key: string): void;
  toggleEvidence(id: string): void;
  clearSelection(): void;
  generate(lang: Lang): Promise<void>;
  cancelGeneration(): void;
  download(): void;
  discardGenerated(): void;
  retry(): Promise<void>;
}

function errorCode(error: unknown): DossierErrorCode {
  if (error instanceof DirError) {
    if (error.code === "locked") return "locked";
    if (error.code === "corrupt") return "corrupt";
    if (error.code === "storage_changed") return "storage_changed";
    if (error.code === "storage_unavailable" || error.code === "storage_blocked") {
      return "storage_unavailable";
    }
    return "unknown";
  }
  if (error instanceof VaultError) {
    if (error.code === "locked") return "locked";
    if (error.code === "corrupt") return "corrupt";
    if (error.code === "not_found") return "not_found";
    if (error.code === "storage_changed") return "storage_changed";
    if (error.code === "storage_unavailable" || error.code === "storage_blocked") {
      return "storage_unavailable";
    }
    return "unknown";
  }
  if (error instanceof Error && error.name === "LockedError") return "locked";
  return "unknown";
}

export function useDossier(
  environment: DossierEnvironment = defaultDossierEnvironment,
  content: DirFormContent = dirForm,
): DossierController {
  const [state, setState] = useState<DossierState>(INITIAL_STATE);
  const stateRef = useRef<DossierState>(INITIAL_STATE);
  const sessionRef = useRef(0);
  const generationRef = useRef(0);
  const runTokenRef = useRef(0);
  const activeRunRef = useRef<{ token: number; run: DossierGenerationRun } | null>(
    null,
  );

  const commit = useCallback(
    (updater: DossierState | ((current: DossierState) => DossierState)) => {
      const next =
        typeof updater === "function" ? updater(stateRef.current) : updater;
      if (next === stateRef.current) return;
      stateRef.current = next;
      setState(next);
    },
    [],
  );

  const cancelActiveRun = useCallback(() => {
    const active = activeRunRef.current;
    activeRunRef.current = null;
    runTokenRef.current += 1;
    active?.run.cancel();
  }, []);

  const enterLocked = useCallback(() => {
    generationRef.current += 1;
    sessionRef.current += 1;
    cancelActiveRun();
    environment.dirDraft.close();
    environment.vault.close();
    commit({ ...INITIAL_STATE, sessionId: sessionRef.current, phase: "locked" });
  }, [cancelActiveRun, commit, environment]);

  const loadDossier = useCallback(async () => {
    const token = generationRef.current + 1;
    generationRef.current = token;
    sessionRef.current += 1;
    const sessionId = sessionRef.current;
    cancelActiveRun();
    environment.dirDraft.close();
    environment.vault.close();

    if (!environment.hasPasscode()) {
      commit({ ...INITIAL_STATE, sessionId, phase: "no_passcode" });
      return;
    }
    if (!environment.isUnlocked()) {
      commit({ ...INITIAL_STATE, sessionId, phase: "locked" });
      return;
    }

    commit({ ...INITIAL_STATE, sessionId, phase: "ready", loading: true });

    let draft: DirDraftDocument | null = null;
    let draftProblem: DossierDraftProblem | null = null;
    try {
      const loaded = await environment.dirDraft.load();
      if (token !== generationRef.current) return;
      if (!environment.isUnlocked()) {
        enterLocked();
        return;
      }
      if (loaded !== null) {
        try {
          draft = parseDirDraftDocument(loaded, content);
        } catch (error) {
          if (
            error instanceof DirError &&
            (error.code === "corrupt" || error.code === "incompatible")
          ) {
            draftProblem = error.code;
          } else {
            throw error;
          }
        }
      }
    } catch (error) {
      if (token !== generationRef.current) return;
      if (error instanceof DirError && error.code === "locked") {
        enterLocked();
        return;
      }
      if (!environment.isUnlocked()) {
        enterLocked();
        return;
      }
      if (
        error instanceof DirError &&
        (error.code === "corrupt" || error.code === "incompatible")
      ) {
        draftProblem = error.code === "incompatible" ? "incompatible" : "corrupt";
      } else {
        const code = errorCode(error);
        environment.dirDraft.close();
        environment.vault.close();
        commit({
          ...INITIAL_STATE,
          sessionId,
          phase: "storage_error",
          error: { code },
        });
        return;
      }
    }

    let summaries: EvidenceSummary[];
    try {
      summaries = await environment.vault.list();
    } catch (error) {
      if (token !== generationRef.current) return;
      const code = errorCode(error);
      if (code === "locked" || !environment.isUnlocked()) {
        enterLocked();
        return;
      }
      environment.dirDraft.close();
      environment.vault.close();
      commit({
        ...INITIAL_STATE,
        sessionId,
        phase: "storage_error",
        error: { code },
      });
      return;
    }

    if (token !== generationRef.current) return;
    if (!environment.isUnlocked()) {
      enterLocked();
      return;
    }

    let dirChoices: DossierDirChoice[] = [];
    if (draft) {
      try {
        dirChoices = buildDirChoices(content, draft);
      } catch {
        draft = null;
        draftProblem = "corrupt";
        dirChoices = [];
      }
    }

    commit({
      ...INITIAL_STATE,
      sessionId,
      phase: "ready",
      draft,
      draftProblem,
      summaries,
      dirChoices,
    });
  }, [cancelActiveRun, commit, content, enterLocked, environment]);

  useEffect(() => {
    let disposed = false;

    const clearForLock = () => {
      if (disposed) return;
      generationRef.current += 1;
      sessionRef.current += 1;
      cancelActiveRun();
      environment.dirDraft.close();
      environment.vault.close();
      commit({ ...INITIAL_STATE, sessionId: sessionRef.current, phase: "locked" });
    };

    const clearForStorageChange = () => {
      if (disposed) return;
      generationRef.current += 1;
      sessionRef.current += 1;
      cancelActiveRun();
      environment.dirDraft.close();
      environment.vault.close();
      commit({
        ...INITIAL_STATE,
        sessionId: sessionRef.current,
        phase: "storage_error",
        error: { code: "storage_changed" },
      });
    };

    const unregisterLock = environment.onLock(clearForLock);
    const unregisterPanic = environment.onPanic(clearForLock);
    const unregisterDirLost =
      environment.subscribeDirConnectionLost?.(clearForStorageChange);
    const unregisterEvidenceLost =
      environment.subscribeEvidenceConnectionLost?.(clearForStorageChange);

    void Promise.resolve().then(() => {
      if (!disposed) void loadDossier();
    });

    return () => {
      disposed = true;
      generationRef.current += 1;
      cancelActiveRun();
      unregisterLock();
      unregisterPanic();
      unregisterDirLost?.();
      unregisterEvidenceLost?.();
      environment.dirDraft.close();
      environment.vault.close();
    };
  }, [cancelActiveRun, commit, environment, loadDossier]);

  const toggleDir = useCallback(
    (key: string) => {
      const current = stateRef.current;
      if (current.phase !== "ready" || current.generating) return;
      if (!current.dirChoices.some((choice) => choice.key === key)) return;
      const next = new Set(current.selectedDirKeys);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      commit({
        ...current,
        selectedDirKeys: next,
        generated: null,
        downloaded: false,
        downloadFailed: false,
        error: null,
        cancelled: false,
      });
    },
    [commit],
  );

  const toggleEvidence = useCallback(
    (id: string) => {
      const current = stateRef.current;
      if (current.phase !== "ready" || current.generating) return;
      const summary = current.summaries.find((item) => item.id === id);
      if (!summary?.metadata) return;
      const next = new Set(current.selectedEvidenceIds);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      commit({
        ...current,
        selectedEvidenceIds: next,
        generated: null,
        downloaded: false,
        downloadFailed: false,
        error: null,
        cancelled: false,
      });
    },
    [commit],
  );

  const clearSelection = useCallback(() => {
    const current = stateRef.current;
    if (current.phase !== "ready" || current.generating) return;
    if (
      current.selectedDirKeys.size === 0 &&
      current.selectedEvidenceIds.size === 0
    ) {
      return;
    }
    commit({
      ...current,
      selectedDirKeys: EMPTY_SET,
      selectedEvidenceIds: EMPTY_SET,
      generated: null,
      downloaded: false,
      downloadFailed: false,
      error: null,
      cancelled: false,
    });
  }, [commit]);

  const generate = useCallback(
    async (lang: Lang) => {
      const current = stateRef.current;
      if (current.phase !== "ready" || current.loading || current.generating) {
        return;
      }
      if (!environment.isUnlocked()) {
        enterLocked();
        return;
      }

      const chosenDir = selectedDirChoices(
        current.dirChoices,
        current.selectedDirKeys,
      );
      const chosenEvidence = selectedEvidence(
        current.summaries,
        current.selectedEvidenceIds,
      );
      if (chosenDir.length === 0 && chosenEvidence.length === 0) {
        commit({
          ...current,
          error: { code: "generation_failed" },
          cancelled: false,
          generated: null,
          downloadFailed: false,
        });
        return;
      }
      if (countSelectedPhotos(chosenEvidence) > DOSSIER_LIMITS.maxPhotos) {
        commit({
          ...current,
          error: { code: "too_many_photos" },
          cancelled: false,
          generated: null,
          downloadFailed: false,
        });
        return;
      }

      const input: DossierGenerateInput = {
        lang,
        dirChoices: chosenDir,
        evidence: chosenEvidence,
        sources: collectDossierSources(content, chosenDir),
        disclaimer: content.disclaimer,
        now: environment.now(),
      };

      cancelActiveRun();
      const token = runTokenRef.current + 1;
      runTokenRef.current = token;
      commit({
        ...current,
        generating: true,
        generated: null,
        downloaded: false,
        downloadFailed: false,
        error: null,
        cancelled: false,
      });

      let run: DossierGenerationRun;
      try {
        run = environment.startGeneration(input);
      } catch {
        commit({
          ...stateRef.current,
          generating: false,
          error: { code: "generation_failed" },
        });
        return;
      }
      activeRunRef.current = { token, run };

      run.promise.then(
        (result) => {
          if (runTokenRef.current !== token) return;
          activeRunRef.current = null;
          if (!environment.isUnlocked()) {
            enterLocked();
            return;
          }
          const latest = stateRef.current;
          if (latest.phase === "ready" && latest.generating) {
            commit({
              ...latest,
              generating: false,
              generated: result,
              error: null,
            });
          }
        },
        (error: unknown) => {
          if (runTokenRef.current !== token) return;
          activeRunRef.current = null;
          const code =
            error instanceof DossierError ? error.code : "generation_failed";
          if (code === "cancelled") {
            const latest = stateRef.current;
            if (latest.phase === "ready") {
              commit({ ...latest, generating: false, cancelled: true });
            }
            return;
          }
          if (code === "locked" || !environment.isUnlocked()) {
            enterLocked();
            return;
          }
          const evidenceId =
            error instanceof DossierError ? error.evidenceId : undefined;
          const latest = stateRef.current;
          if (latest.phase === "ready") {
            commit({
              ...latest,
              generating: false,
              generated: null,
              error: { code, ...(evidenceId ? { evidenceId } : {}) },
            });
          }
        },
      );
    },
    [cancelActiveRun, commit, content, enterLocked, environment],
  );

  const cancelGeneration = useCallback(() => {
    if (!stateRef.current.generating) return;
    cancelActiveRun();
    const current = stateRef.current;
    if (current.phase === "ready") {
      commit({
        ...current,
        generating: false,
        generated: null,
        error: null,
        cancelled: true,
        downloadFailed: false,
      });
    }
  }, [cancelActiveRun, commit]);

  const download = useCallback(() => {
    const current = stateRef.current;
    if (
      current.phase !== "ready" ||
      current.generating ||
      !current.generated
    ) {
      return;
    }
    if (!environment.isUnlocked()) {
      enterLocked();
      return;
    }
    try {
      environment.download(current.generated.blob, current.generated.filename);
    } catch {
      commit({ ...current, downloadFailed: true });
      return;
    }
    commit({
      ...current,
      generated: null,
      downloaded: true,
      downloadFailed: false,
    });
  }, [commit, enterLocked, environment]);

  const discardGenerated = useCallback(() => {
    const current = stateRef.current;
    if (current.generating || current.phase !== "ready") return;
    if (
      !current.generated &&
      !current.downloaded &&
      !current.downloadFailed &&
      !current.cancelled &&
      !current.error
    ) {
      return;
    }
    commit({
      ...current,
      generated: null,
      downloaded: false,
      downloadFailed: false,
      cancelled: false,
      error: null,
    });
  }, [commit]);

  return {
    ...state,
    toggleDir,
    toggleEvidence,
    clearSelection,
    generate,
    cancelGeneration,
    download,
    discardGenerated,
    retry: loadDossier,
  };
}
