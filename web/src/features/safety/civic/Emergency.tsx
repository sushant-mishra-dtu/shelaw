"use client";

import { useId, useState } from "react";
import helplines from "../data/helplines.json";
import nalsa from "../data/nalsa.json";
import resources from "../data/resources.json";
import { CARD, FIELD, LangSwitch, SECONDARY, useText } from "../lang";
import { nearestCentres, OSC_INFO, searchCentres, type Centre } from "./osc";

const LINK = "font-semibold text-teal-900 underline underline-offset-4";
const outside = { target: "_blank", rel: "noopener noreferrer", referrerPolicy: "no-referrer" } as const;

export function CallButtons() {
  const { tx, t } = useText();
  return (
    <section aria-label={t("Call for help", "मदद के लिए कॉल करें")} className="space-y-3">
      <ul className="space-y-3">
        {helplines.helplines
          .filter((h) => h.primary)
          .map((h) => (
            <li key={h.id}>
              <a href={`tel:${h.number}`} className="flex min-h-20 items-center justify-between gap-4 rounded-2xl bg-red-800 px-5 py-3 text-white">
                <span>
                  <span className="block text-lg font-bold">{tx(h.name)}</span>
                  <span className="block text-sm">{tx(h.for)}</span>
                </span>
                <span className="text-3xl font-bold tabular-nums">{h.number}</span>
              </a>
            </li>
          ))}
      </ul>
      <p className="text-sm text-stone-700">
        {t(
          "This opens your phone's dialler with the number filled in. Press call there. The call stays in your phone's call list until you delete it.",
          "इससे आपके फ़ोन का डायलर नंबर के साथ खुलेगा। वहाँ कॉल दबाइए। कॉल फ़ोन की कॉल सूची में रहेगी, जब तक आप उसे न हटाएँ।",
        )}
      </p>
    </section>
  );
}

export function OtherHelplines() {
  const { tx, t } = useText();
  return (
    <section className={CARD}>
      <h2 className="text-xl font-bold">{t("Other helplines", "दूसरी हेल्पलाइन")}</h2>
      <ul className="divide-y divide-stone-200">
        {helplines.helplines
          .filter((h) => !h.primary)
          .map((h) => (
            <li key={h.id} className="py-3">
              <a href={`tel:${h.number}`} className="flex min-h-11 items-center justify-between gap-4">
                <span>
                  <span className="block font-semibold">{tx(h.name)}</span>
                  <span className="block text-sm text-stone-700">{tx(h.for)}</span>
                </span>
                <span className="text-xl font-bold tabular-nums text-teal-900 underline underline-offset-4">{h.number}</span>
              </a>
            </li>
          ))}
      </ul>
    </section>
  );
}

function CentreCard({ centre }: { centre: Centre }) {
  const { tx, t } = useText();
  const [copied, setCopied] = useState(false);
  return (
    <li className="space-y-1 py-3">
      <p className="font-semibold">{tx(centre.district)}</p>
      <address lang="en" className="not-italic">
        {centre.address}
      </address>
      <p lang="en" className="break-all text-sm text-stone-700">
        {centre.email}
      </p>
      <button
        type="button"
        onClick={() =>
          void navigator.clipboard.writeText(centre.address).then(
            () => setCopied(true),
            () => setCopied(false),
          )
        }
        className="min-h-11 font-semibold text-teal-900 underline underline-offset-4"
      >
        {copied ? t("Address copied", "पता कॉपी हो गया") : t("Copy address", "पता कॉपी करें")}
      </button>
    </li>
  );
}

export function OscFinder() {
  const { tx, t } = useText();
  const id = useId();
  const [query, setQuery] = useState("");
  const [near, setNear] = useState<Centre[] | null>(null);
  const [status, setStatus] = useState<"idle" | "finding" | "blocked">("idle");
  const list = near ?? searchCentres(query);

  function locate() {
    setStatus("finding");
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        setNear(nearestCentres([coords.latitude, coords.longitude]));
        setStatus("idle");
      },
      () => setStatus("blocked"),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 600_000 },
    );
  }

  return (
    <section className={CARD}>
      <h2 className="text-xl font-bold">{t("One Stop Centre (Sakhi) near you", "आपके पास का वन स्टॉप सेंटर (सखी)")}</h2>
      <p>{tx(OSC_INFO.services.text)}</p>
      <label htmlFor={id} className="block font-semibold">
        {t("Search in Delhi by district, area or PIN code", "दिल्ली में ज़िले, इलाके या पिन कोड से खोजें")}
      </label>
      <input
        id={id}
        value={query}
        autoComplete="off"
        onChange={(e) => {
          setQuery(e.target.value);
          setNear(null);
        }}
        className={FIELD}
      />
      <button type="button" onClick={locate} disabled={status === "finding"} className={SECONDARY}>
        {status === "finding" ? t("Finding", "खोज रहे हैं") : t("Use my location", "मेरी जगह से खोजें")}
      </button>
      <p className="text-sm text-stone-700">
        {t(
          "We compare your location with this list on your phone. We do not send it to us or save it. Your phone's own location service may use the internet.",
          "आपकी जगह का मिलान इसी फ़ोन पर इस सूची से होता है। हम इसे न कहीं भेजते हैं, न सहेजते हैं। फ़ोन की अपनी लोकेशन सेवा इंटरनेट का इस्तेमाल कर सकती है।",
        )}
      </p>
      <div aria-live="polite">
        {status === "blocked" ? (
          <p className="rounded-xl bg-amber-100 p-3">{t("We could not get your location. Please search by area.", "जगह नहीं मिल पाई। कृपया इलाके से खोजें।")}</p>
        ) : null}
        {list.length === 0 ? (
          <p className="rounded-xl bg-amber-100 p-3">
            {t("We only have Delhi's centres so far. Call", "अभी हमारे पास सिर्फ़ दिल्ली के सेंटर हैं। अपने इलाके का सेंटर जानने के लिए")}{" "}
            <a href="tel:181" className={LINK}>
              181
            </a>{" "}
            {t("to find the one near you.", "पर कॉल करें।")}
          </p>
        ) : (
          <ul className="divide-y divide-stone-200">
            {(near ? list.slice(0, 3) : list).map((c) => (
              <CentreCard key={c.id} centre={c} />
            ))}
          </ul>
        )}
      </div>
      <p className="text-sm text-stone-700">
        {t(`From the Delhi government's ${OSC_INFO.list_year} list. Places can move, so call 181 before you travel.`, `दिल्ली सरकार की ${OSC_INFO.list_year} की सूची से। जगह बदल सकती है, इसलिए निकलने से पहले 181 पर कॉल करें।`)}
      </p>
    </section>
  );
}

export function LegalAid() {
  const { lang, t } = useText();
  return (
    <section className={CARD}>
      <h2 className="text-xl font-bold">{t("A free lawyer from NALSA", "नालसा से मुफ़्त वकील")}</h2>
      <ul className="list-disc space-y-1 pl-5">
        {nalsa.points.map((p) => (
          <li key={p.en}>{p[lang]}</li>
        ))}
      </ul>
      <blockquote lang="en" className="border-l-4 border-teal-800 pl-3 text-sm">
        &ldquo;{nalsa.source.quote}&rdquo; {nalsa.source.act}, section {nalsa.source.section}
      </blockquote>
      <p className="flex flex-wrap gap-x-6 gap-y-2">
        <a href={`tel:${nalsa.helpline}`} className={`${LINK} inline-flex min-h-11 items-center`}>
          {t(`Call ${nalsa.helpline}`, `${nalsa.helpline} पर कॉल करें`)}
        </a>
        <a href={nalsa.apply_url} {...outside} className={`${LINK} inline-flex min-h-11 items-center`}>
          {t("Apply on the official site", "सरकारी साइट पर आवेदन करें")}
        </a>
        <a href={nalsa.source.url} {...outside} className={`${LINK} inline-flex min-h-11 items-center`}>
          {t("Read NALSA's answers", "नालसा के जवाब पढ़ें")}
        </a>
      </p>
    </section>
  );
}

export function SupportList() {
  const { tx, t } = useText();
  return (
    <section className={CARD}>
      <h2 className="text-xl font-bold">{t("Shelter, treatment and someone to talk to", "ठहरने की जगह, इलाज और बात करने वाला")}</h2>
      <ul className="divide-y divide-stone-200">
        {resources.resources.map((r) => (
          <li key={r.id} className="space-y-1 py-3">
            <p className="font-semibold">{tx(r.title)}</p>
            <p>{tx(r.text)}</p>
            <p className="flex flex-wrap gap-x-6 text-sm">
              {r.tel ? (
                <a href={`tel:${r.tel}`} className={`${LINK} inline-flex min-h-11 items-center`}>
                  {t(`Call ${r.tel}`, `${r.tel} पर कॉल करें`)}
                </a>
              ) : null}
              <a href={r.source_url} {...outside} className="inline-flex min-h-11 items-center text-stone-700 underline underline-offset-4">
                {r.link ? t("Open the site", "साइट खोलें") : `${t("Source", "स्रोत")}: ${r.source}`}
              </a>
            </p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export function EmergencyScreen() {
  const { lang, t } = useText();
  return (
    <main lang={lang} className="mx-auto max-w-xl space-y-6 px-4 pb-28 pt-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-3xl font-bold">{t("Get help now", "अभी मदद लें")}</h1>
        <LangSwitch />
      </div>
      <CallButtons />
      <OtherHelplines />
      <OscFinder />
      <LegalAid />
      <SupportList />
      <p className="text-sm text-stone-700">{t(`Numbers and links checked on ${helplines.checked}.`, `नंबर और लिंक ${helplines.checked} को जाँचे गए।`)}</p>
    </main>
  );
}
