"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { keyring } from "../crypto";
import { unlockWithBiometric } from "../crypto/biometric";
import { CARD, DANGER, FIELD, LangSwitch, PRIMARY, SECONDARY, useText } from "../lang";
import { panic } from "../panic/panic";
import { showHelpOnly, useSafety } from "../settings";

/** Seconds left before another try is allowed. */
function useCountdown(until: number): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    if (until <= Date.now()) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [until]);
  return Math.max(0, Math.ceil((until - now) / 1000));
}

export function LockScreen() {
  const { lang, t } = useText();
  const { hasBiometric } = useSafety();
  const id = useId();
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [retryAt, setRetryAt] = useState(0);
  const [forgot, setForgot] = useState(false);
  const left = useCountdown(retryAt);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const result = await keyring.unlock(code);
    setCode("");
    setBusy(false);
    if (result.ok) return;
    setRetryAt(result.retryAt ?? 0);
    setMessage(result.reason === "wait" ? "" : t("That passcode did not work.", "यह पासकोड सही नहीं है।"));
  }

  return (
    <main lang={lang} className="mx-auto max-w-sm space-y-5 px-4 pb-28 pt-16">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-2xl font-bold">{t("Locked", "लॉक है")}</h1>
        <LangSwitch />
      </div>
      <form onSubmit={(e) => void submit(e)} className="space-y-3">
        <label htmlFor={id} className="block font-semibold">
          {t("Passcode", "पासकोड")}
        </label>
        <input id={id} type="password" autoComplete="off" value={code} onChange={(e) => setCode(e.target.value)} aria-describedby={`${id}-m`} className={FIELD} />
        <button type="submit" disabled={busy || left > 0 || !code} className={`${PRIMARY} w-full`}>
          {busy ? t("Checking", "जाँच रहे हैं") : t("Unlock", "खोलें")}
        </button>
        <p id={`${id}-m`} role="status">
          {message} {left > 0 ? t(`Try again in ${left} seconds.`, `${left} सेकंड बाद फिर कोशिश करें।`) : ""}
        </p>
      </form>
      {hasBiometric ? (
        <button
          type="button"
          onClick={() => void unlockWithBiometric().then((ok) => !ok && setMessage(t("That did not work. Use your passcode.", "यह नहीं हुआ। पासकोड डालें।")))}
          className={`${SECONDARY} w-full`}
        >
          {t("Use fingerprint or face", "उँगली या चेहरे से खोलें")}
        </button>
      ) : null}
      <button type="button" onClick={showHelpOnly} className={`${DANGER} w-full`}>
        {t("Help numbers, no passcode needed", "मदद के नंबर, पासकोड के बिना")}
      </button>
      {forgot ? (
        <div className={CARD}>
          <p>
            {t(
              "Nobody can recover a forgotten passcode, not even us. You can erase everything in this app and start again. Saved evidence would be gone for good.",
              "भूला हुआ पासकोड कोई वापस नहीं ला सकता, हम भी नहीं। आप ऐप का सब कुछ मिटाकर फिर से शुरू कर सकती हैं। सहेजे हुए सबूत हमेशा के लिए मिट जाएँगे।",
            )}
          </p>
          <button type="button" onClick={() => void panic()} className={DANGER}>
            {t("Erase everything and leave", "सब मिटाएँ और बाहर जाएँ")}
          </button>
        </div>
      ) : (
        <button type="button" onClick={() => setForgot(true)} className="min-h-11 underline underline-offset-4">
          {t("I forgot my passcode", "मैं पासकोड भूल गई")}
        </button>
      )}
    </main>
  );
}
