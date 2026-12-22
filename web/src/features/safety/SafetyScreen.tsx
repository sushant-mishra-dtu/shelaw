"use client";

import { CARD, LangSwitch, useText } from "./lang";
import { LockSettings } from "./lock/LockSettings";
import { DataControls } from "./panic/DataControls";
import { Guides } from "./pwa/Guides";
import { tellWorker } from "./pwa/worker";
import { EXIT_SITES, saveSettings, useSafety, type ExitSite } from "./settings";
import { StealthSettings } from "./stealth/StealthSettings";

function ExitAndData() {
  const { t } = useText();
  const { exitSite, lowData } = useSafety();
  return (
    <section className={CARD}>
      <h2 className="text-xl font-bold">{t("Leaving quickly", "तुरंत बाहर जाना")}</h2>
      <p>
        {t(
          "Press Leave now, or press Escape three times on a keyboard. The page is swapped for the site you pick, and Back does not bring it back. Pages you opened before it stay in your browser's history.",
          "तुरंत बाहर दबाएँ, या कीबोर्ड पर एस्केप तीन बार दबाएँ। पेज की जगह आपकी चुनी हुई साइट खुलेगी, और पीछे जाने पर यह पेज नहीं आएगा। उससे पहले खोले पेज ब्राउज़र की हिस्ट्री में रहते हैं।",
        )}
      </p>
      <p>
        {t(
          "Without internet, a calculator covers the page instead. Reload the page to come back.",
          "इंटरनेट न हो तो पेज के ऊपर कैलकुलेटर आ जाता है। वापस आने के लिए पेज को फिर से लोड करें।",
        )}
      </p>
      <label className="block font-semibold">
        {t("Go to", "यहाँ जाएँ")}
        <select
          value={exitSite}
          onChange={(e) => saveSettings({ exitSite: e.target.value as ExitSite })}
          className="mt-1 block min-h-12 w-full rounded-xl border border-stone-500 bg-white px-3 text-base font-normal"
        >
          {Object.entries(EXIT_SITES).map(([id, s]) => (
            <option key={id} value={id}>
              {s.name}
            </option>
          ))}
        </select>
      </label>
      <label className="flex min-h-12 items-center gap-3">
        <input
          type="checkbox"
          checked={lowData}
          onChange={(e) => {
            saveSettings({ lowData: e.target.checked });
            void tellWorker(e.target.checked);
          }}
          className="size-5 accent-teal-800"
        />
        {t("Use less data: open saved pages instead of loading them again", "कम डेटा: पेज दोबारा लोड करने के बजाय सहेजे हुए पेज खोलें")}
      </label>
    </section>
  );
}

export function SafetyScreen() {
  const { lang, t } = useText();
  return (
    <main lang={lang} className="mx-auto max-w-xl space-y-6 px-4 pb-28 pt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold">{t("Your safety", "आपकी सुरक्षा")}</h1>
        <LangSwitch />
      </div>
      {/* A plain link, so it opens from the stored copy when there is no connection. */}
      <a href="/emergency" className="flex min-h-14 items-center justify-center rounded-2xl bg-red-800 px-5 text-lg font-bold text-white">
        {t("Get help now", "अभी मदद लें")}
      </a>
      <LockSettings />
      <StealthSettings />
      <ExitAndData />
      <DataControls />
      <Guides />
    </main>
  );
}
