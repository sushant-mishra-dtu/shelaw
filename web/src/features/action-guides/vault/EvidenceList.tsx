"use client";

import { useEffect, useRef, useState } from "react";
import type { Lang } from "../content/types";
import { VAULT_LABELS as L, kindLabel, pickText } from "./labels";
import { formatBytes, type EvidenceSummary, type VaultErrorCode } from "./model";

const SECONDARY =
  "inline-flex min-h-11 items-center justify-center rounded-full border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800 disabled:cursor-not-allowed disabled:opacity-50";
const DANGER =
  "inline-flex min-h-11 items-center justify-center rounded-full bg-red-800 px-4 py-2 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-red-900 disabled:cursor-not-allowed disabled:opacity-50";

function formatDate(value: number, lang: Lang): string {
  try {
    return new Intl.DateTimeFormat(lang === "hi" ? "hi-IN" : "en-IN", {
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(value);
  } catch {
    return new Date(value).toISOString().slice(0, 10);
  }
}

function deleteButtonId(id: string): string {
  return `evidence-delete-${id}`;
}

export function EvidenceList({
  lang,
  entries,
  viewerLoadingId,
  deletingId,
  onView,
  onDelete,
}: {
  lang: Lang;
  entries: EvidenceSummary[];
  viewerLoadingId: string | null;
  deletingId: string | null;
  onView(id: string): void;
  onDelete(id: string): Promise<VaultErrorCode | null>;
}) {
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const lastCancelledId = useRef<string | null>(null);

  useEffect(() => {
    if (confirmId) {
      cancelRef.current?.focus();
      return;
    }
    const previous = lastCancelledId.current;
    if (previous) {
      lastCancelledId.current = null;
      document.getElementById(deleteButtonId(previous))?.focus();
    }
  }, [confirmId]);

  function cancelDelete() {
    lastCancelledId.current = confirmId;
    setConfirmId(null);
  }

  async function confirmDelete(id: string) {
    const code = await onDelete(id);
    if (code === null) setConfirmId(null);
  }

  const t = (value: (typeof L)[keyof typeof L]) => pickText(value, lang);

  return (
    <section className="rounded-2xl border border-stone-300 bg-white p-4" aria-labelledby="evidence-list-heading">
      <h2 id="evidence-list-heading" className="text-xl font-bold">
        {t(L.listHeading)}
      </h2>

      {entries.length === 0 ? (
        <p className="mt-3 text-sm text-stone-700">{t(L.empty)}</p>
      ) : (
        <ul className="mt-3 divide-y divide-stone-200">
          {entries.map((entry) => {
            const metadata = entry.metadata;
            const title = metadata?.title ?? t(L.unreadableTitle);
            const confirming = confirmId === entry.id;
            const isDeleting = deletingId === entry.id;
            const headingId = `evidence-confirm-heading-${entry.id}`;
            const bodyId = `evidence-confirm-body-${entry.id}`;
            return (
              <li key={entry.id} className="py-3">
                <div className="flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
                  <div className="min-w-0">
                    <h3 className="break-words text-base font-bold text-stone-900">{title}</h3>
                    {metadata ? (
                      <p className="mt-1 text-sm text-stone-700">
                        {kindLabel(metadata.kind, lang)} · {formatBytes(metadata.contentBytes)} ·{" "}
                        {t(L.added)} {formatDate(metadata.addedAt, lang)}
                      </p>
                    ) : (
                      <p className="mt-1 text-sm text-stone-700">{t(L.unreadableBody)}</p>
                    )}
                    {metadata?.note ? (
                      <p className="mt-1 whitespace-pre-wrap break-words text-sm text-stone-700" dir="auto">
                        {metadata.note}
                      </p>
                    ) : null}
                  </div>

                  <div className="flex shrink-0 flex-wrap gap-2">
                    {metadata ? (
                      <button
                        type="button"
                        className={SECONDARY}
                        disabled={viewerLoadingId === entry.id || isDeleting}
                        aria-label={`${t(L.view)}: ${title}`}
                        onClick={() => onView(entry.id)}
                      >
                        {viewerLoadingId === entry.id ? t(L.opening) : t(L.view)}
                      </button>
                    ) : null}
                    <button
                      id={deleteButtonId(entry.id)}
                      type="button"
                      className={SECONDARY}
                      disabled={isDeleting}
                      aria-label={`${t(L.delete)}: ${title}`}
                      aria-expanded={confirming}
                      onClick={() => setConfirmId(confirming ? null : entry.id)}
                    >
                      {t(L.delete)}
                    </button>
                  </div>
                </div>

                {confirming ? (
                  <div
                    role="alertdialog"
                    aria-labelledby={headingId}
                    aria-describedby={bodyId}
                    className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3"
                    onKeyDown={(event) => {
                      if (event.key === "Escape") {
                        event.preventDefault();
                        cancelDelete();
                      }
                    }}
                  >
                    <h4 id={headingId} className="font-bold text-red-950">
                      {t(L.confirmDeleteTitle)}
                    </h4>
                    <div id={bodyId} className="mt-1 space-y-1 text-sm text-red-950">
                      <p>{t(L.confirmDeleteBody)}</p>
                      <p>{t(L.physicalEraseNote)}</p>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      <button
                        ref={cancelRef}
                        type="button"
                        className={SECONDARY}
                        onClick={cancelDelete}
                      >
                        {t(L.cancel)}
                      </button>
                      <button
                        type="button"
                        className={DANGER}
                        disabled={isDeleting}
                        onClick={() => void confirmDelete(entry.id)}
                      >
                        {isDeleting ? t(L.deleting) : t(L.delete)}
                      </button>
                    </div>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
