import { keyring } from "../crypto";
import { coverUp } from "../settings";

export const AWAY_MS = 2 * 60 * 1000;
export const IDLE_MS = 5 * 60 * 1000;

/** Locks after two minutes in the background or five minutes without a touch. */
export function startAutoLock(now: () => number = Date.now): () => void {
  let hiddenAt = 0;
  let touchedAt = now();
  const touch = () => {
    touchedAt = now();
  };
  const check = () => {
    if (!keyring.isUnlocked()) return;
    if ((hiddenAt && now() - hiddenAt >= AWAY_MS) || now() - touchedAt >= IDLE_MS) coverUp();
  };
  const onVisibility = () => {
    if (document.hidden) hiddenAt = now();
    else {
      check(); // timers sleep in the background, so the time is checked on the way back
      hiddenAt = 0;
      touch();
    }
  };
  const timer = setInterval(check, 15_000);
  document.addEventListener("visibilitychange", onVisibility);
  for (const e of ["pointerdown", "keydown"] as const) window.addEventListener(e, touch, { passive: true, capture: true });
  return () => {
    clearInterval(timer);
    document.removeEventListener("visibilitychange", onVisibility);
    for (const e of ["pointerdown", "keydown"] as const) window.removeEventListener(e, touch, { capture: true });
  };
}
