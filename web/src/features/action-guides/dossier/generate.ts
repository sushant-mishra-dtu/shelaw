import type { Lang, LocalizedText } from "../content/types";
import { VaultError, type EvidenceSummary } from "../vault/model";
import type { EvidenceVaultApi } from "../vault/vault";
import { evidenceVault } from "../vault/vault";
import {
  DOSSIER_LIMITS,
  DossierError,
  collectDossierSources,
  countSelectedPhotos,
  dossierFileName,
  type DossierDirChoice,
  type DossierSourceEntry,
} from "./model";
import {
  createDossierRenderer,
  loadDossierFont,
  type DossierRenderer,
  type DossierRendererOptions,
} from "./render";
import {
  buildPdfBlob,
  type RenderedPage,
} from "./pdf";

export interface DossierGenerateInput {
  lang: Lang;
  dirChoices: readonly DossierDirChoice[];
  evidence: readonly EvidenceSummary[];
  sources: readonly DossierSourceEntry[];
  disclaimer: LocalizedText;
  now: number;
}

export interface DossierGenerateEnvironment {
  vault: Pick<EvidenceVaultApi, "read">;
  loadFont(): Promise<void>;
  createRenderer(options: DossierRendererOptions): DossierRenderer;
  yieldToMain(): Promise<void>;
}

function yieldToMain(): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, 0));
}

export const defaultDossierGenerateEnvironment: DossierGenerateEnvironment = {
  vault: evidenceVault,
  loadFont: loadDossierFont,
  createRenderer: createDossierRenderer,
  yieldToMain,
};

export interface DossierGenerationRun {
  promise: Promise<{ blob: Blob; filename: string; byteLength: number }>;
  /** Synchronously aborts and performs synchronous best-effort cleanup. */
  cancel(): void;
}

function isLockedLike(error: unknown): boolean {
  return (
    (error instanceof VaultError && error.code === "locked") ||
    (error instanceof Error && error.name === "LockedError")
  );
}

function evidenceReadError(error: unknown, evidenceId: string): DossierError {
  if (error instanceof DossierError) {
    return new DossierError(error.code, evidenceId);
  }
  if (isLockedLike(error)) return new DossierError("locked", evidenceId);
  if (error instanceof VaultError) {
    if (error.code === "not_found") {
      return new DossierError("evidence_missing", evidenceId);
    }
    if (error.code === "corrupt") {
      return new DossierError("evidence_corrupt", evidenceId);
    }
  }
  return new DossierError("evidence_unreadable", evidenceId);
}

function groupDirChoices(choices: readonly DossierDirChoice[]) {
  const groups = new Map<
    string,
    {
      sectionId: string;
      sectionNumber: number;
      sectionTitle: LocalizedText;
      choices: DossierDirChoice[];
    }
  >();
  for (const choice of choices) {
    const current = groups.get(choice.sectionId);
    if (current) {
      current.choices.push(choice);
    } else {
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

/**
 * Starts one client-only generation run. No PDF Blob is returned until every
 * selected item has been read/rendered successfully, and every owned buffer
 * is zeroed on completion, failure or cancellation on a best-effort basis.
 */
export function startDossierGeneration(
  input: DossierGenerateInput,
  environment: DossierGenerateEnvironment = defaultDossierGenerateEnvironment,
): DossierGenerationRun {
  let cancelled = false;
  const buffers = new Set<Uint8Array<ArrayBuffer>>();
  let renderer: DossierRenderer | null = null;

  const zeroBuffers = () => {
    for (const buffer of buffers) buffer.fill(0);
    buffers.clear();
  };

  const cancel = () => {
    if (cancelled) return;
    cancelled = true;
    zeroBuffers();
    renderer?.dispose();
    renderer = null;
  };

  const assertActive = () => {
    if (cancelled) throw new DossierError("cancelled");
  };

  const promise = (async () => {
    let pageBuffers: RenderedPage[] | null = null;
    try {
      assertActive();
      if (input.dirChoices.length === 0 && input.evidence.length === 0) {
        throw new DossierError("generation_failed");
      }
      if (countSelectedPhotos(input.evidence) > DOSSIER_LIMITS.maxPhotos) {
        throw new DossierError("too_many_photos");
      }
      for (const item of input.evidence) {
        if (!item.metadata) {
          throw new DossierError("evidence_corrupt", item.id);
        }
      }

      await environment.loadFont();
      assertActive();

      const instance = environment.createRenderer({
        lang: input.lang,
        now: input.now,
        disclaimer: input.disclaimer,
      });
      renderer = instance;
      assertActive();

      await instance.addCover({
        dirAnswerCount: input.dirChoices.length,
        evidenceCount: input.evidence.length,
      });
      assertActive();

      for (const group of groupDirChoices(input.dirChoices)) {
        await instance.addDirSection(group);
        assertActive();
        await environment.yieldToMain();
        assertActive();
      }

      if (input.evidence.length > 0) {
        await instance.addEvidenceHeading();
        assertActive();
        await environment.yieldToMain();
        assertActive();
      }

      for (const summary of input.evidence) {
        assertActive();
        const metadata = summary.metadata;
        if (!metadata) {
          throw new DossierError("evidence_corrupt", summary.id);
        }

        if (metadata.kind === "document" || metadata.kind === "audio") {
          // Details-only items deliberately do not decrypt their contents.
          await instance.addDetailsEvidence({ metadata });
        } else {
          let entry: Awaited<ReturnType<EvidenceVaultApi["read"]>>;
          try {
            entry = await environment.vault.read(summary.id);
          } catch (error) {
            if (cancelled) throw new DossierError("cancelled");
            throw evidenceReadError(error, summary.id);
          }
          if (cancelled) {
            entry.content.fill(0);
            throw new DossierError("cancelled");
          }
          buffers.add(entry.content);
          try {
            if (entry.metadata.kind === "text") {
              let text: string;
              try {
                text = new TextDecoder("utf-8", { fatal: true }).decode(
                  entry.content,
                );
              } catch {
                throw new DossierError("evidence_corrupt", summary.id);
              }
              await instance.addTextEvidence({
                metadata: entry.metadata,
                text,
              });
              // JavaScript strings cannot be zeroed; drop the reference now.
              text = "";
            } else if (entry.metadata.kind === "photo") {
              const mime = entry.metadata.source?.mime;
              if (!mime) {
                throw new DossierError("evidence_corrupt", summary.id);
              }
              await instance.addPhotoEvidence({
                metadata: entry.metadata,
                bytes: entry.content,
                mime,
              });
            } else {
              throw new DossierError("evidence_corrupt", summary.id);
            }
          } catch (error) {
            if (cancelled) throw new DossierError("cancelled");
            if (error instanceof DossierError) {
              throw new DossierError(error.code, summary.id);
            }
            throw new DossierError("evidence_unreadable", summary.id);
          } finally {
            buffers.delete(entry.content);
            entry.content.fill(0);
          }
        }

        assertActive();
        await environment.yieldToMain();
        assertActive();
      }

      if (input.sources.length > 0) {
        await instance.addSources(input.sources);
        assertActive();
        await environment.yieldToMain();
        assertActive();
      }

      pageBuffers = await instance.finish();
      assertActive();

      const blob = buildPdfBlob(pageBuffers, {
        maxBytes: DOSSIER_LIMITS.maxPdfBytes,
      });
      assertActive();
      return {
        blob,
        filename: dossierFileName(input.now),
        byteLength: blob.size,
      };
    } catch (error) {
      if (cancelled) throw new DossierError("cancelled");
      if (error instanceof DossierError) throw error;
      throw new DossierError("generation_failed");
    } finally {
      if (pageBuffers) {
        for (const page of pageBuffers) page.bytes.fill(0);
        pageBuffers.length = 0;
      }
      renderer?.dispose();
      renderer = null;
      zeroBuffers();
    }
  })();

  return { promise, cancel };
}

export { collectDossierSources };
