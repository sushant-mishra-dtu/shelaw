"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { hasPasscode, isUnlocked, onLock, onPanic } from "@/features/safety/crypto";
import {
  VaultError,
  sortSummaries,
  type EvidenceMetadata,
  type EvidenceSummary,
  type NewEvidenceInput,
  type VaultErrorCode,
} from "./model";
import { subscribeEvidenceConnectionLost } from "./storage";
import { evidenceVault, type EvidenceVaultApi } from "./vault";

export interface VaultEnvironment {
  vault: EvidenceVaultApi;
  hasPasscode(): boolean;
  isUnlocked(): boolean;
  onLock(listener: () => void): () => void;
  onPanic(listener: () => void | Promise<void>): () => void;
}

export const defaultVaultEnvironment: VaultEnvironment = {
  vault: evidenceVault,
  hasPasscode,
  isUnlocked,
  onLock,
  onPanic,
};

export type VaultPhase = "checking" | "no_passcode" | "locked" | "ready" | "storage_error";

export interface VaultViewerBase {
  id: string;
  metadata: EvidenceMetadata;
}

export type VaultViewer =
  | (VaultViewerBase & { type: "text"; text: string })
  | (VaultViewerBase & { type: "photo"; url: string })
  | (VaultViewerBase & { type: "audio"; url: string })
  | (VaultViewerBase & { type: "file"; bytes: Uint8Array<ArrayBuffer> });

interface VaultState {
  phase: VaultPhase;
  entries: EvidenceSummary[];
  loading: boolean;
  viewer: VaultViewer | null;
  viewerLoadingId: string | null;
  deletingId: string | null;
  error: VaultErrorCode | null;
  acknowledged: boolean;
}

const INITIAL_STATE: VaultState = {
  phase: "checking",
  entries: [],
  loading: false,
  viewer: null,
  viewerLoadingId: null,
  deletingId: null,
  error: null,
  acknowledged: false,
};

function errorCode(error: unknown): VaultErrorCode {
  return error instanceof VaultError ? error.code : "unknown";
}

export interface EvidenceVaultController extends VaultState {
  setAcknowledged(value: boolean): void;
  addEvidence(input: NewEvidenceInput): Promise<VaultErrorCode | null>;
  openEvidence(id: string): Promise<void>;
  closeViewer(): void;
  deleteEvidence(id: string): Promise<VaultErrorCode | null>;
  retry(): Promise<void>;
}

export function useEvidenceVault(environment: VaultEnvironment = defaultVaultEnvironment): EvidenceVaultController {
  const [state, setState] = useState<VaultState>(INITIAL_STATE);
  const generationRef = useRef(0);
  const viewTokenRef = useRef(0);
  const previewUrlRef = useRef<string | null>(null);
  const viewerBytesRef = useRef<Uint8Array<ArrayBuffer> | null>(null);
  const viewerIdRef = useRef<string | null>(null);
  const addControllersRef = useRef(new Set<AbortController>());

  const disposeViewerResources = useCallback(() => {
    if (previewUrlRef.current) {
      try {
        URL.revokeObjectURL(previewUrlRef.current);
      } catch {
        // The browser may already have released the URL.
      }
      previewUrlRef.current = null;
    }
    const bytes = viewerBytesRef.current;
    viewerBytesRef.current = null;
    bytes?.fill(0);
    viewerIdRef.current = null;
  }, []);

  const abortPendingAdds = useCallback(() => {
    for (const controller of addControllersRef.current) controller.abort();
    addControllersRef.current.clear();
  }, []);

  const enterLocked = useCallback(() => {
    generationRef.current += 1;
    viewTokenRef.current += 1;
    abortPendingAdds();
    disposeViewerResources();
    environment.vault.close();
    setState({ ...INITIAL_STATE, phase: "locked" });
  }, [abortPendingAdds, disposeViewerResources, environment]);

  const loadVault = useCallback(async () => {
    const token = generationRef.current + 1;
    generationRef.current = token;
    viewTokenRef.current += 1;
    abortPendingAdds();
    disposeViewerResources();

    if (!environment.hasPasscode()) {
      environment.vault.close();
      setState({ ...INITIAL_STATE, phase: "no_passcode" });
      return;
    }
    if (!environment.isUnlocked()) {
      environment.vault.close();
      setState({ ...INITIAL_STATE, phase: "locked" });
      return;
    }

    setState({ ...INITIAL_STATE, phase: "ready", loading: true });
    try {
      const entries = await environment.vault.list();
      if (token !== generationRef.current) return;
      if (!environment.isUnlocked()) {
        enterLocked();
        return;
      }
      setState((current) => (current.phase === "ready" ? { ...current, entries, loading: false } : current));
    } catch (error) {
      if (token !== generationRef.current) return;
      const code = errorCode(error);
      if (code === "locked" || !environment.isUnlocked()) {
        enterLocked();
        return;
      }
      setState({ ...INITIAL_STATE, phase: "storage_error", error: code });
    }
  }, [abortPendingAdds, disposeViewerResources, enterLocked, environment]);

  useEffect(() => {
    let disposed = false;

    const unregisterLock = environment.onLock(() => {
      generationRef.current += 1;
      viewTokenRef.current += 1;
      abortPendingAdds();
      disposeViewerResources();
      environment.vault.close();
      setState({ ...INITIAL_STATE, phase: "locked" });
    });

    const unregisterPanic = environment.onPanic(() => {
      generationRef.current += 1;
      viewTokenRef.current += 1;
      abortPendingAdds();
      disposeViewerResources();
      environment.vault.close();
      setState({ ...INITIAL_STATE, phase: "locked" });
    });

    const unregisterLost = subscribeEvidenceConnectionLost(() => {
      generationRef.current += 1;
      viewTokenRef.current += 1;
      abortPendingAdds();
      disposeViewerResources();
      environment.vault.close();
      setState({ ...INITIAL_STATE, phase: "storage_error", error: "storage_changed" });
    });

    void Promise.resolve().then(() => {
      if (!disposed) void loadVault();
    });

    return () => {
      disposed = true;
      generationRef.current += 1;
      viewTokenRef.current += 1;
      abortPendingAdds();
      disposeViewerResources();
      unregisterLock();
      unregisterPanic();
      unregisterLost();
      environment.vault.close();
    };
  }, [abortPendingAdds, disposeViewerResources, environment, loadVault]);

  const requireUnlocked = useCallback((): VaultErrorCode | null => {
    if (!environment.hasPasscode()) {
      generationRef.current += 1;
      abortPendingAdds();
      disposeViewerResources();
      environment.vault.close();
      setState({ ...INITIAL_STATE, phase: "no_passcode" });
      return "locked";
    }
    if (!environment.isUnlocked()) {
      enterLocked();
      return "locked";
    }
    return null;
  }, [abortPendingAdds, disposeViewerResources, enterLocked, environment]);

  const setAcknowledged = useCallback((value: boolean) => {
    setState((current) => (current.phase === "ready" ? { ...current, acknowledged: value } : current));
  }, []);

  const addEvidence = useCallback(
    async (input: NewEvidenceInput): Promise<VaultErrorCode | null> => {
      const unavailable = requireUnlocked();
      if (unavailable) return unavailable;

      const token = generationRef.current;
      const controller = new AbortController();
      addControllersRef.current.add(controller);

      try {
        const added = await environment.vault.add(input, controller.signal);
        if (token !== generationRef.current || controller.signal.aborted) {
          return "locked";
        }
        if (!environment.isUnlocked()) {
          enterLocked();
          return "locked";
        }
        if (!added.metadata) return "corrupt";
        setState((current) =>
          current.phase === "ready"
            ? {
                ...current,
                entries: sortSummaries([added, ...current.entries]),
                error: null,
              }
            : current,
        );
        return null;
      } catch (error) {
        const code = errorCode(error);
        if (token === generationRef.current) {
          if (code === "locked" || !environment.isUnlocked()) {
            enterLocked();
            return "locked";
          }
        }
        return code;
      } finally {
        addControllersRef.current.delete(controller);
      }
    },
    [enterLocked, environment, requireUnlocked],
  );

  const openEvidence = useCallback(
    async (id: string): Promise<void> => {
      const unavailable = requireUnlocked();
      if (unavailable) return;

      const token = generationRef.current;
      const viewToken = viewTokenRef.current + 1;
      viewTokenRef.current = viewToken;
      disposeViewerResources();
      viewerIdRef.current = id;
      setState((current) => ({
        ...current,
        viewer: null,
        viewerLoadingId: id,
        error: null,
      }));

      try {
        const entry = await environment.vault.read(id);
        if (
          token !== generationRef.current ||
          viewToken !== viewTokenRef.current ||
          !environment.isUnlocked()
        ) {
          entry.content.fill(0);
          if (token === generationRef.current && !environment.isUnlocked()) {
            enterLocked();
          }
          return;
        }

        let viewer: VaultViewer;
        if (entry.metadata.kind === "text") {
          let text: string;
          try {
            text = new TextDecoder("utf-8", { fatal: true }).decode(entry.content);
          } catch {
            entry.content.fill(0);
            throw new VaultError("corrupt");
          }
          entry.content.fill(0);
          viewer = { id, metadata: entry.metadata, type: "text", text };
        } else if (entry.metadata.kind === "photo" || entry.metadata.kind === "audio") {
          const mime = entry.metadata.source?.mime;
          if (!mime || typeof URL.createObjectURL !== "function") {
            entry.content.fill(0);
            throw new VaultError("storage_unavailable");
          }
          let url: string;
          try {
            url = URL.createObjectURL(new Blob([entry.content], { type: mime }));
          } catch {
            entry.content.fill(0);
            throw new VaultError("corrupt");
          }
          entry.content.fill(0);
          previewUrlRef.current = url;
          viewer =
            entry.metadata.kind === "photo"
              ? { id, metadata: entry.metadata, type: "photo", url }
              : { id, metadata: entry.metadata, type: "audio", url };
        } else {
          viewerBytesRef.current = entry.content;
          viewer = { id, metadata: entry.metadata, type: "file", bytes: entry.content };
        }

        viewerIdRef.current = id;
        setState((current) => ({
          ...current,
          viewer,
          viewerLoadingId: null,
          error: null,
        }));
      } catch (error) {
        if (token !== generationRef.current || viewToken !== viewTokenRef.current) return;
        const code = errorCode(error);
        if (code === "locked" || !environment.isUnlocked()) {
          enterLocked();
          return;
        }
        setState((current) => ({
          ...current,
          viewer: null,
          viewerLoadingId: null,
          error: code,
        }));
        if (viewerIdRef.current === id) viewerIdRef.current = null;
      }
    },
    [disposeViewerResources, enterLocked, environment, requireUnlocked],
  );

  const closeViewer = useCallback(() => {
    viewTokenRef.current += 1;
    disposeViewerResources();
    setState((current) => ({ ...current, viewer: null, viewerLoadingId: null }));
  }, [disposeViewerResources]);

  const deleteEvidence = useCallback(
    async (id: string): Promise<VaultErrorCode | null> => {
      const unavailable = requireUnlocked();
      if (unavailable) return unavailable;

      const token = generationRef.current;
      const viewingDeleted = viewerIdRef.current === id;
      if (viewingDeleted) {
        viewTokenRef.current += 1;
        disposeViewerResources();
      }

      setState((current) => ({
        ...current,
        deletingId: id,
        viewer: current.viewer?.id === id ? null : current.viewer,
        viewerLoadingId: current.viewerLoadingId === id ? null : current.viewerLoadingId,
        error: null,
      }));

      try {
        await environment.vault.remove(id);
        if (token !== generationRef.current) return "locked";
        if (!environment.isUnlocked()) {
          enterLocked();
          return "locked";
        }
        setState((current) => ({
          ...current,
          deletingId: current.deletingId === id ? null : current.deletingId,
          entries: current.entries.filter((entry) => entry.id !== id),
          error: null,
        }));
        return null;
      } catch (error) {
        const code = errorCode(error);
        if (token === generationRef.current) {
          if (code === "locked" || !environment.isUnlocked()) {
            enterLocked();
            return "locked";
          }
          setState((current) => ({
            ...current,
            deletingId: current.deletingId === id ? null : current.deletingId,
            error: code,
          }));
        }
        return code;
      }
    },
    [disposeViewerResources, enterLocked, environment, requireUnlocked],
  );

  return {
    ...state,
    setAcknowledged,
    addEvidence,
    openEvidence,
    closeViewer,
    deleteEvidence,
    retry: loadVault,
  };
}
