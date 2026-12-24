"use client";

import { useState } from "react";
import type { Lang } from "../content/types";
import { LanguageToggle } from "../shared/LanguageToggle";
import { AddEvidenceForm } from "./AddEvidenceForm";
import { EvidenceList } from "./EvidenceList";
import { EvidenceViewer } from "./EvidenceViewer";
import {
  VAULT_ERROR_MESSAGES,
  VAULT_LABELS as L,
  pickText,
} from "./labels";
import { useEvidenceVault, defaultVaultEnvironment, type VaultEnvironment } from "./useEvidenceVault";

const CARD = "rounded-2xl border border-stone-300 bg-white p-4";
const PRIMARY =
  "inline-flex min-h-11 items-center justify-center rounded-full bg-teal-800 px-5 py-2 text-sm font-semibold text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-teal-800";

export function EvidenceVaultScreen({
  initialLang = "en",
  environment = defaultVaultEnvironment,
}: {
  initialLang?: Lang;
  /** Test seam only. The route always uses the real Safety integration. */
  environment?: VaultEnvironment;
} = {}) {
  const [lang, setLang] = useState<Lang>(initialLang);
  const vault = useEvidenceVault(environment);
  const t = (text: (typeof L)[keyof typeof L]) => pickText(text, lang);

  return (
    <main lang={lang} className="mx-auto max-w-3xl space-y-6 px-4 pb-28 pt-6">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <h1 className="text-3xl font-bold">{t(L.title)}</h1>
        <LanguageToggle lang={lang} onChange={setLang} />
      </header>

      {vault.phase === "checking" ? (
        <p role="status" className={`${CARD} text-stone-700`}>
          {t(L.checking)}
        </p>
      ) : null}

      {vault.phase === "no_passcode" ? (
        <section className={CARD} aria-labelledby="vault-no-passcode-heading">
          <h2 id="vault-no-passcode-heading" className="text-xl font-bold">
            {t(L.noPasscodeTitle)}
          </h2>
          <p className="mt-2 text-base leading-relaxed">{t(L.noPasscodeBody)}</p>
          <a href="/safety" className={`${PRIMARY} mt-4`}>
            {t(L.setPasscode)}
          </a>
        </section>
      ) : null}

      {vault.phase === "locked" ? (
        <section className={CARD} aria-labelledby="vault-locked-heading">
          <h2 id="vault-locked-heading" className="text-xl font-bold">
            {t(L.lockedTitle)}
          </h2>
          <p className="mt-2 text-base leading-relaxed">{t(L.lockedBody)}</p>
        </section>
      ) : null}

      {vault.phase === "storage_error" ? (
        <section className={CARD} aria-labelledby="vault-storage-error-heading">
          <h2 id="vault-storage-error-heading" className="text-xl font-bold">
            {t(L.storageErrorTitle)}
          </h2>
          <p role="alert" className="mt-2 text-base leading-relaxed text-red-900">
            {pickText(VAULT_ERROR_MESSAGES[vault.error ?? "unknown"], lang)}
          </p>
          <button type="button" className={`${PRIMARY} mt-4`} onClick={() => void vault.retry()}>
            {t(L.retry)}
          </button>
        </section>
      ) : null}

      {vault.phase === "ready" ? (
        <>
          <section className="rounded-2xl border border-amber-300 bg-amber-50 p-4" aria-labelledby="vault-safety-heading">
            <h2 id="vault-safety-heading" className="text-lg font-bold text-amber-950">
              {t(L.safetyHeading)}
            </h2>
            <ul className="mt-2 list-disc space-y-2 pl-5 text-sm leading-relaxed text-amber-950">
              <li>{t(L.passcodeWarning)}</li>
              <li>{t(L.clearingWarning)}</li>
              <li>{t(L.backupWarning)}</li>
            </ul>
            <label className="mt-3 flex min-h-11 items-start gap-3 rounded-xl bg-amber-100 p-3 text-sm font-semibold text-amber-950">
              <input
                type="checkbox"
                checked={vault.acknowledged}
                onChange={(event) => vault.setAcknowledged(event.target.checked)}
                className="mt-0.5 h-5 w-5 shrink-0 accent-teal-800"
              />
              <span>{t(L.acknowledge)}</span>
            </label>
            <p className="mt-2 text-xs leading-relaxed text-amber-950">{t(L.perTabNote)}</p>
          </section>

          {vault.error ? (
            <p role="alert" className="rounded-xl bg-red-50 p-3 text-sm text-red-900">
              {pickText(VAULT_ERROR_MESSAGES[vault.error], lang)}
            </p>
          ) : null}

          {vault.loading ? (
            <p role="status" className={`${CARD} text-stone-700`}>
              {t(L.loading)}
            </p>
          ) : (
            <>
              <AddEvidenceForm
                lang={lang}
                acknowledged={vault.acknowledged}
                onAdd={vault.addEvidence}
              />

              {vault.viewerLoadingId ? (
                <p role="status" className={`${CARD} text-stone-700`}>
                  {t(L.viewerOpening)}
                </p>
              ) : null}

              {vault.viewer ? (
                <EvidenceViewer lang={lang} viewer={vault.viewer} onClose={vault.closeViewer} />
              ) : null}

              <EvidenceList
                lang={lang}
                entries={vault.entries}
                viewerLoadingId={vault.viewerLoadingId}
                deletingId={vault.deletingId}
                onView={(id) => void vault.openEvidence(id)}
                onDelete={vault.deleteEvidence}
              />
            </>
          )}
        </>
      ) : null}
    </main>
  );
}
