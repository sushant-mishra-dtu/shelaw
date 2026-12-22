"use client";

import { usePathname } from "next/navigation";
import { Activity, useEffect, useLayoutEffect, type ReactNode } from "react";
import { EmergencyScreen } from "./civic/Emergency";
import { LangProvider, PRIMARY, useText } from "./lang";
import { startAutoLock } from "./lock/autoLock";
import { LockScreen } from "./lock/LockScreen";
import { listenForWipe } from "./panic/panic";
import { catchInstallOffer } from "./pwa/install";
import { startWorker } from "./pwa/worker";
import { QuickExitButton } from "./quick-exit/QuickExit";
import { listenForEscape } from "./quick-exit/quickExit";
import { coverUp, readSettings, saveSettings, useSafety, type Disguise } from "./settings";
import { Calculator } from "./stealth/Calculator";
import { wearIdentity } from "./stealth/identity";
import { Notes } from "./stealth/Notes";
import { openWithoutPasscode } from "./stealth/secret";

/** These open while the app is locked, because they hold nothing personal and may be needed in a hurry. */
const ALWAYS_OPEN = ["/emergency", "/offline"];

/**
 * Runs before the page is painted. Without it, the real screen could flash up for a moment before the disguise
 * or the lock covers it.
 */
export const COVER = `try{var d=JSON.parse(localStorage.getItem("app.settings")||"{}").disguise||(/[?&]as=(calculator|notes)\\b/.exec(location.search)||[])[1]||"none";if(d!=="none")document.title=d==="notes"?"Notes":"Calculator";if(d!=="none"||(localStorage.getItem("app.lock")&&!/^\\/(emergency|offline)\\/?$/.test(location.pathname))){var c=document.createElement("style");c.id="cover";c.textContent="body{visibility:hidden}";document.head.appendChild(c)}}catch(e){}`;

function HelpOnly({ hasPasscode }: { hasPasscode: boolean }) {
  const { lang, t } = useText();
  return (
    <>
      <div lang={lang} className="mx-auto max-w-xl px-4 pt-6">
        {hasPasscode ? (
          <button type="button" onClick={() => coverUp()} className={PRIMARY}>
            {t("Close", "बंद करें")}
          </button>
        ) : (
          <button type="button" onClick={openWithoutPasscode} className={PRIMARY}>
            {t("Open the app", "ऐप खोलें")}
          </button>
        )}
      </div>
      <EmergencyScreen />
    </>
  );
}

function Gate({ children }: { children: ReactNode }) {
  const path = usePathname();
  const s = useSafety();
  const disguised = s.coveredForNow || (s.disguise !== "none" && !s.uncovered);
  const locked = s.hasPasscode && !s.unlocked && !ALWAYS_OPEN.includes(path);
  const cover = s.helpOnly ? "help" : disguised ? (s.disguise === "notes" ? "notes" : "calculator") : locked ? "lock" : null;

  return (
    <>
      {/* Kept in memory but out of sight, so nothing she typed is lost when the app locks itself. */}
      <Activity mode={cover ? "hidden" : "visible"}>{children}</Activity>
      {cover === "help" ? <HelpOnly hasPasscode={s.hasPasscode} /> : null}
      {cover === "calculator" ? <Calculator /> : null}
      {cover === "notes" ? <Notes /> : null}
      {cover === "lock" ? <LockScreen /> : null}
      {cover === "calculator" || cover === "notes" ? null : <QuickExitButton />}
    </>
  );
}

/** Wrap the whole app in this once, in the root layout. It holds the lock, the disguise, quick exit and offline support. */
export function SafetyRoot({ children }: { children: ReactNode }) {
  const { disguise, ready } = useSafety();

  // Before paint, and before the cover comes off below.
  useLayoutEffect(() => {
    // An app installed in disguise says so in its first address. On iPhones that is all it has to go on.
    const as = new URLSearchParams(location.search).get("as");
    if (as) {
      if ((as === "calculator" || as === "notes") && readSettings().disguise === "none" && !localStorage.getItem("app.settings")) {
        saveSettings({ disguise: as satisfies Disguise });
        coverUp();
      }
      history.replaceState(history.state, "", location.pathname);
    }
  }, []);

  useEffect(() => {
    void startWorker(readSettings().lowData);
    const stop = [listenForEscape(), listenForWipe(), catchInstallOffer(), startAutoLock()];
    // Coming back with the browser's Back button can revive a page that was hidden on the way out.
    const revive = (e: PageTransitionEvent) => {
      if (e.persisted) document.documentElement.style.visibility = "";
    };
    window.addEventListener("pageshow", revive);
    return () => {
      stop.forEach((f) => f());
      window.removeEventListener("pageshow", revive);
    };
  }, []);

  useEffect(() => wearIdentity(disguise), [disguise]);
  useLayoutEffect(() => {
    if (ready) document.getElementById("cover")?.remove();
  }, [ready]);

  return (
    <LangProvider>
      <script dangerouslySetInnerHTML={{ __html: COVER }} />
      <Gate>{children}</Gate>
    </LangProvider>
  );
}
