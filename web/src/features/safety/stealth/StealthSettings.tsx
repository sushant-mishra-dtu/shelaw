"use client";

import { useState } from "react";
import { CARD, PRIMARY, SECONDARY, useText } from "../lang";
import { install, useCanInstall } from "../pwa/install";
import { saveSettings, useSafety, type Disguise } from "../settings";
import { HELP_CODE } from "./secret";

export function StealthSettings() {
  const { t } = useText();
  const { disguise, hasPasscode, digitsOnly } = useSafety();
  const canInstall = useCanInstall();
  const [message, setMessage] = useState("");
  const choices: { id: Disguise; name: string }[] = [
    { id: "none", name: "SheLaw" },
    { id: "calculator", name: t("Calculator", "कैलकुलेटर") },
    { id: "notes", name: t("Notes", "नोट्स") },
  ];

  function choose(id: Disguise) {
    if (id !== "none" && !hasPasscode) return setMessage(t("Set a passcode first. It is your way back in.", "पहले पासकोड बनाएँ। वापस आने का रास्ता वही है।"));
    if (id === "calculator" && !digitsOnly)
      return setMessage(t("The calculator needs a passcode made of numbers only. Change your passcode first.", "कैलकुलेटर के लिए सिर्फ़ अंकों वाला पासकोड चाहिए। पहले पासकोड बदलें।"));
    setMessage("");
    saveSettings({ disguise: id });
  }

  return (
    <section className={CARD}>
      <h2 className="text-xl font-bold">{t("Disguise", "भेस बदलें")}</h2>
      <p>{t("The app can open as a working calculator or notes app.", "ऐप एक असली कैलकुलेटर या नोट्स ऐप की तरह खुल सकता है।")}</p>
      <fieldset>
        <legend className="mb-2 font-semibold">{t("Show this app as", "ऐप को ऐसे दिखाएँ")}</legend>
        <div className="grid grid-cols-3 gap-2">
          {choices.map((c) => (
            <label key={c.id} className="flex min-h-28 cursor-pointer flex-col items-center justify-center gap-2 rounded-2xl border border-stone-400 p-2 text-center has-checked:border-teal-800 has-checked:bg-teal-50 has-focus-visible:outline-2">
              <input type="radio" name="disguise" checked={disguise === c.id} onChange={() => choose(c.id)} className="sr-only" />
              {/* eslint-disable-next-line @next/next/no-img-element -- small local icon, also needed offline */}
              <img src={`/icons/${c.id === "none" ? "shelaw" : c.id}-192.png`} alt="" width={48} height={48} />
              <span className="font-semibold">{c.name}</span>
            </label>
          ))}
        </div>
      </fieldset>
      <p role="status">{message}</p>
      {disguise === "calculator" ? (
        <p>{t("To get back in: type your passcode on the calculator, then press =.", "वापस आने के लिए: कैलकुलेटर पर पासकोड लिखें, फिर = दबाएँ।")}</p>
      ) : null}
      {disguise === "notes" ? <p>{t("To get back in: type your passcode in the search box, then press Enter.", "वापस आने के लिए: खोज वाले डिब्बे में पासकोड लिखें, फिर एंटर दबाएँ।")}</p> : null}
      {disguise !== "none" ? (
        <p>{t(`For help numbers without your passcode, type ${HELP_CODE} the same way.`, `पासकोड के बिना मदद के नंबर देखने हों, तो इसी तरह ${HELP_CODE} लिखें।`)}</p>
      ) : null}
      {canInstall ? (
        <button type="button" onClick={() => void install()} className={PRIMARY}>
          {t("Add to home screen with this name", "इसी नाम से होम स्क्रीन पर जोड़ें")}
        </button>
      ) : (
        <p className="text-sm text-stone-700">
          {t("To add it to your home screen, choose Add to Home screen in your browser's menu.", "होम स्क्रीन पर जोड़ने के लिए ब्राउज़र के मेनू में Add to Home screen चुनें।")}
        </p>
      )}
      <p className="text-sm text-stone-700">
        {t(
          "Choose the disguise before you add the app to your home screen. An app that is already there keeps its old name and icon, so remove it and add it again. On an iPhone, the home screen app starts empty, so set your passcode there again.",
          "होम स्क्रीन पर जोड़ने से पहले भेस चुनें। पहले से जुड़ा ऐप पुराना नाम और निशान ही रखता है, इसलिए उसे हटाकर फिर से जोड़ें। आईफ़ोन पर होम स्क्रीन वाला ऐप खाली शुरू होता है, इसलिए वहाँ पासकोड फिर से बनाएँ।",
        )}
      </p>
      {disguise !== "none" ? (
        <button type="button" onClick={() => choose("none")} className={SECONDARY}>
          {t("Turn the disguise off", "भेस हटाएँ")}
        </button>
      ) : null}
    </section>
  );
}
