"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { CARD, DANGER, SECONDARY, useText } from "../lang";
import { deleteDatabase, inventory, panic, type Inventory } from "./panic";

const DB_NAMES: Record<string, { en: string; hi: string }> = {
  "shelaw-voice-queue": { en: "Recordings waiting to be sent, encrypted", hi: "भेजने के इंतज़ार में रिकॉर्डिंग, कूट भाषा में" },
};

/** Shows everything this app keeps on the phone, with a way to delete it. */
export function DataControls() {
  const { t, tx } = useText();
  const [found, setFound] = useState<Inventory | null>(null);
  const [message, setMessage] = useState("");
  const dialog = useRef<HTMLDialogElement>(null);
  const refresh = useCallback(() => void inventory().then(setFound), []);
  useEffect(refresh, [refresh]);

  async function removeDatabase(name: string) {
    const ok = await deleteDatabase(name);
    setMessage(ok ? t("Deleted.", "मिटा दिया।") : t("Close other tabs of this app and try again.", "इस ऐप के दूसरे टैब बंद करके फिर कोशिश करें।"));
    refresh();
  }
  async function removePages() {
    for (const key of await caches.keys()) await caches.delete(key);
    setMessage(t("Offline pages deleted. They come back the next time you are online.", "ऑफ़लाइन पेज मिटा दिए। इंटरनेट आने पर वे फिर आ जाएँगे।"));
    refresh();
  }

  return (
    <section className={CARD}>
      <h2 className="text-xl font-bold">{t("What is kept, and deleting it", "क्या सहेजा है, और उसे मिटाना")}</h2>
      <p>
        {t(
          "Our servers do not keep your words, recordings or answers. When cloud models are switched on, those companies receive the text you send and may keep it by their own rules. This is what is on this phone:",
          "हमारे सर्वर आपके शब्द, रिकॉर्डिंग या जवाब नहीं रखते। जब क्लाउड मॉडल चालू हों, तो आपका भेजा हुआ टेक्स्ट उन कंपनियों को मिलता है और वे अपने नियमों से उसे रख सकती हैं। इस फ़ोन पर यह है:",
        )}
      </p>
      {found ? (
        <ul className="divide-y divide-stone-200">
          <li className="py-2">
            {found.settings.length > 0 ? t("Settings, such as your disguise and lock. No story text.", "सेटिंग, जैसे भेस और लॉक। आपकी कोई बात नहीं।") : t("No settings", "कोई सेटिंग नहीं")}
          </li>
          {found.databases.map((name) => (
            <li key={name} className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>{DB_NAMES[name] ? tx(DB_NAMES[name]) : t(`Saved data: ${name}`, `सहेजा हुआ डेटा: ${name}`)}</span>
              <button type="button" onClick={() => void removeDatabase(name)} className={SECONDARY}>
                {t("Delete", "मिटाएँ")}
              </button>
            </li>
          ))}
          {found.caches.length > 0 ? (
            <li className="flex flex-wrap items-center justify-between gap-2 py-2">
              <span>{t("Pages and guides for offline use. The same for everyone.", "ऑफ़लाइन इस्तेमाल के पेज और जानकारी। सबके लिए एक जैसी।")}</span>
              <button type="button" onClick={() => void removePages()} className={SECONDARY}>
                {t("Delete", "मिटाएँ")}
              </button>
            </li>
          ) : null}
        </ul>
      ) : null}
      <p role="status">{message}</p>
      <button type="button" onClick={() => dialog.current?.showModal()} className={DANGER}>
        {t("Erase everything and leave", "सब मिटाएँ और बाहर जाएँ")}
      </button>
      <dialog ref={dialog} aria-labelledby="wipe-title" className="m-auto max-w-sm space-y-3 rounded-2xl p-5 backdrop:bg-black/60">
        <h3 id="wipe-title" className="text-lg font-bold">
          {t("Erase everything?", "सब मिटा दें?")}
        </h3>
        <p>
          {t(
            "This deletes your settings, recordings and saved evidence from this app. It cannot be undone. If evidence matters for your case, save a copy somewhere safe first.",
            "इससे ऐप की सेटिंग, रिकॉर्डिंग और सहेजे हुए सबूत मिट जाएँगे। यह वापस नहीं होगा। अगर सबूत आपके मामले के लिए ज़रूरी हैं, तो पहले कहीं सुरक्षित जगह उनकी कॉपी रखें।",
          )}
        </p>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => void panic()} className={DANGER}>
            {t("Erase and leave", "मिटाएँ और बाहर जाएँ")}
          </button>
          <button type="button" autoFocus onClick={() => dialog.current?.close()} className={SECONDARY}>
            {t("Keep it", "रहने दें")}
          </button>
        </div>
      </dialog>
      <div className="text-sm text-stone-700">
        <p className="font-semibold">{t("What this cannot erase", "यह क्या नहीं मिटा सकता")}</p>
        <ul className="list-disc pl-5">
          <li>{t("Your browser's history. Delete this site there, or use a private window.", "ब्राउज़र की हिस्ट्री। वहाँ से यह साइट हटाएँ, या प्राइवेट विंडो में खोलें।")}</li>
          <li>{t("The icon on your home screen. Press and hold it, then remove it.", "होम स्क्रीन का निशान। उसे दबाकर रखें, फिर हटाएँ।")}</li>
          <li>{t("Calls in your phone's call list, screenshots and downloaded files.", "फ़ोन की कॉल सूची, स्क्रीनशॉट और डाउनलोड की हुई फ़ाइलें।")}</li>
        </ul>
      </div>
    </section>
  );
}
