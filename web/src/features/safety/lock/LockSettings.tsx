"use client";

import { useEffect, useId, useState, type FormEvent } from "react";
import { keyring } from "../crypto";
import { biometricSupported, enrolBiometric } from "../crypto/biometric";
import { MIN_PASSCODE } from "../crypto/keyring";
import { CARD, FIELD, PRIMARY, SECONDARY, useText } from "../lang";
import { coverUp, useSafety } from "../settings";

function CodeField({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1 block font-semibold">
        {label}
      </label>
      <input id={id} type="password" autoComplete="off" value={value} onChange={(e) => onChange(e.target.value)} className={FIELD} />
    </div>
  );
}

export function LockSettings() {
  const { t } = useText();
  const { hasPasscode, hasBiometric, disguise, unlocked } = useSafety();
  const [current, setCurrent] = useState("");
  const [next, setNext] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>("");
  const [canUseBody, setCanUseBody] = useState(false);
  const [mode, setMode] = useState<"none" | "change" | "body">("none");

  useEffect(() => {
    let live = true;
    void biometricSupported().then((ok) => live && setCanUseBody(ok));
    return () => {
      live = false;
    };
  }, []);

  function problem(): string {
    if (next.length < MIN_PASSCODE) return t(`Use at least ${MIN_PASSCODE} characters.`, `कम से कम ${MIN_PASSCODE} अक्षर या अंक रखें।`);
    if (disguise === "calculator" && !/^\d+$/.test(next)) return t("The calculator disguise needs a passcode made of numbers only.", "कैलकुलेटर वाले भेस के लिए पासकोड में सिर्फ़ अंक हों।");
    if (next !== again) return t("The two passcodes are different.", "दोनों पासकोड अलग हैं।");
    return "";
  }
  const wrong = t("The current passcode is not right.", "मौजूदा पासकोड सही नहीं है।");

  async function savePasscode(e: FormEvent) {
    e.preventDefault();
    const issue = problem();
    if (issue) return setMessage(issue);
    setBusy(true);
    const ok = hasPasscode ? (await keyring.changePasscode(current, next)).ok : await keyring.setPasscode(next).then(() => true);
    setBusy(false);
    setMessage(ok ? t("Your passcode is set.", "आपका पासकोड बन गया।") : wrong);
    if (!ok) return;
    setCurrent("");
    setNext("");
    setAgain("");
    setMode("none");
  }

  async function addBody(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    const result = await enrolBiometric(current);
    setBusy(false);
    setCurrent("");
    if (result.ok) {
      setMode("none");
      return setMessage(t("Fingerprint or face unlock is on.", "उँगली या चेहरे से खोलना चालू है।"));
    }
    setMessage(result.reason === "unsupported" ? t("This phone cannot do this safely. Your passcode still works.", "यह फ़ोन इसे सुरक्षित ढंग से नहीं कर सकता। पासकोड काम करता रहेगा।") : wrong);
  }

  return (
    <section className={CARD}>
      <h2 className="text-xl font-bold">{t("Passcode lock", "पासकोड लॉक")}</h2>
      <p>
        {t(
          "The passcode locks the app and encrypts saved evidence. It is never stored, so nobody can recover it. A longer one is much harder to guess. Pick one that people close to you would not guess.",
          "पासकोड ऐप को लॉक करता है और सहेजे हुए सबूतों को कूट भाषा में बदल देता है। यह कहीं सहेजा नहीं जाता, इसलिए कोई इसे वापस नहीं ला सकता। लंबा पासकोड बहुत मुश्किल से पकड़ में आता है। ऐसा रखें जो आपके करीबी लोग न भाँप सकें।",
        )}
      </p>
      {!hasPasscode || mode === "change" ? (
        <form onSubmit={(e) => void savePasscode(e)} className="space-y-3">
          {hasPasscode ? <CodeField label={t("Current passcode", "मौजूदा पासकोड")} value={current} onChange={setCurrent} /> : null}
          <CodeField label={t("New passcode", "नया पासकोड")} value={next} onChange={setNext} />
          <CodeField label={t("New passcode again", "नया पासकोड फिर से")} value={again} onChange={setAgain} />
          <button type="submit" disabled={busy} className={PRIMARY}>
            {busy ? t("Setting up", "बना रहे हैं") : t("Set passcode", "पासकोड बनाएँ")}
          </button>
        </form>
      ) : null}
      {mode === "body" ? (
        <form onSubmit={(e) => void addBody(e)} className="space-y-3">
          <p>
            {t(
              "Someone could use your finger or face while you sleep, so turn this on only if that is not a risk. Your phone will save a passkey named Notes, which stays in the phone's settings even after you erase this app's data.",
              "सोते समय कोई आपकी उँगली या चेहरे का इस्तेमाल कर सकता है, इसलिए इसे तभी चालू करें जब यह ख़तरा न हो। फ़ोन Notes नाम की एक पासकी सहेजेगा, जो ऐप का डेटा मिटाने के बाद भी फ़ोन की सेटिंग में रहेगी।",
            )}
          </p>
          <CodeField label={t("Current passcode", "मौजूदा पासकोड")} value={current} onChange={setCurrent} />
          <button type="submit" disabled={busy || !current} className={PRIMARY}>
            {t("Turn on", "चालू करें")}
          </button>
        </form>
      ) : null}
      <p role="status">{message}</p>
      {hasPasscode && mode === "none" ? (
        <div className="flex flex-wrap gap-2">
          {unlocked ? (
            <button type="button" onClick={() => coverUp()} className={PRIMARY}>
              {t("Lock now", "अभी लॉक करें")}
            </button>
          ) : null}
          <button type="button" onClick={() => (setMessage(""), setMode("change"))} className={SECONDARY}>
            {t("Change passcode", "पासकोड बदलें")}
          </button>
          {hasBiometric ? (
            <button type="button" onClick={() => keyring.removeBiometric()} className={SECONDARY}>
              {t("Turn off fingerprint or face", "उँगली या चेहरे वाला बंद करें")}
            </button>
          ) : canUseBody ? (
            <button type="button" onClick={() => (setMessage(""), setMode("body"))} className={SECONDARY}>
              {t("Add fingerprint or face", "उँगली या चेहरा जोड़ें")}
            </button>
          ) : null}
        </div>
      ) : null}
      <p className="text-sm text-stone-700">
        {t("It locks by itself after 2 minutes in the background or 5 minutes without a touch.", "ऐप पीछे चला जाए तो 2 मिनट में, या 5 मिनट तक न छूने पर, यह अपने आप लॉक हो जाता है।")}
      </p>
    </section>
  );
}
