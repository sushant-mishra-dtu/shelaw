"use client";

import { useEffect, useId, useRef } from "react";
import type { Lang } from "../content/types";
import { VAULT_LABELS as L, kindLabel, pickText } from "./labels";
import { formatBytes, safeDownloadName } from "./model";
import type { VaultViewer } from "./useEvidenceVault";

const SECONDARY =
  "inline-flex min-h-11 items-center justify-center rounded-full border border-stone-300 bg-white px-4 py-2 text-sm font-semibold text-stone-900 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800";
const PRIMARY =
  "inline-flex min-h-11 items-center justify-center rounded-full bg-teal-800 px-5 py-2 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800";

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

export function EvidenceViewer({
  lang,
  viewer,
  onClose,
}: {
  lang: Lang;
  viewer: VaultViewer;
  onClose(): void;
}) {
  const id = useId();
  const closeRef = useRef<HTMLButtonElement>(null);
  const t = (value: (typeof L)[keyof typeof L]) => pickText(value, lang);

  useEffect(() => {
    closeRef.current?.focus();
  }, [viewer.id]);

  function download() {
    if (viewer.type !== "file") return;
    const url = URL.createObjectURL(new Blob([viewer.bytes], { type: "application/octet-stream" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = safeDownloadName(
      viewer.metadata.source?.fileName ?? "",
      `evidence-${viewer.metadata.kind}`,
    );
    anchor.rel = "noopener";
    anchor.style.display = "none";
    document.body.appendChild(anchor);
    try {
      anchor.click();
    } finally {
      anchor.remove();
      URL.revokeObjectURL(url);
    }
  }

  return (
    <section
      aria-labelledby={`${id}-heading`}
      className="rounded-2xl border border-teal-800 bg-white p-4"
    >
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-wide text-stone-600">
            {kindLabel(viewer.metadata.kind, lang)}
          </p>
          <h2 id={`${id}-heading`} className="break-words text-xl font-bold text-stone-900">
            {viewer.metadata.title}
          </h2>
        </div>
        <button ref={closeRef} type="button" className={SECONDARY} onClick={onClose}>
          {t(L.viewerClose)}
        </button>
      </div>

      <p className="mt-2 break-words text-sm text-stone-700">
        {t(L.added)} {formatDate(viewer.metadata.addedAt, lang)} ·{" "}
        {formatBytes(viewer.metadata.contentBytes)}
        {viewer.metadata.source ? ` · ${viewer.metadata.source.fileName}` : ""}
      </p>

      {viewer.metadata.note ? (
        <div className="mt-3 rounded-xl bg-stone-100 p-3">
          <p className="text-sm font-semibold text-stone-800">{t(L.noteLabel)}</p>
          <p className="mt-1 whitespace-pre-wrap break-words text-sm text-stone-800" dir="auto">
            {viewer.metadata.note}
          </p>
        </div>
      ) : null}

      <div className="mt-4">
        {viewer.type === "text" ? (
          <>
            <h3 className="text-sm font-semibold text-stone-800">{t(L.noteHeading)}</h3>
            <p className="mt-2 whitespace-pre-wrap break-words text-base leading-relaxed" dir="auto">
              {viewer.text}
            </p>
          </>
        ) : null}

        {viewer.type === "photo" ? (
          // Decrypted blob URLs stay local and must never be sent to an image optimizer.
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={viewer.url}
            alt={viewer.metadata.title}
            className="max-h-[70vh] w-full rounded-xl bg-stone-100 object-contain"
          />
        ) : null}

        {viewer.type === "audio" ? (
          <audio
            controls
            src={viewer.url}
            aria-label={viewer.metadata.title}
            className="w-full"
          />
        ) : null}

        {viewer.type === "file" ? (
          <div className="space-y-3 rounded-xl border border-stone-200 bg-stone-50 p-3">
            <p className="text-sm text-stone-800">{t(L.documentViewerHint)}</p>
            <button type="button" className={PRIMARY} onClick={download}>
              {t(L.download)}
            </button>
            <p className="rounded-lg bg-amber-50 p-3 text-sm text-amber-950">{t(L.downloadWarning)}</p>
          </div>
        ) : null}
      </div>
    </section>
  );
}
