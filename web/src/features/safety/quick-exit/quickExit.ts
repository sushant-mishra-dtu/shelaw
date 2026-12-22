import { coverUp, EXIT_SITES, readSettings } from "../settings";

let go = (url: string) => location.replace(url);
/** Tests replace the navigation, which jsdom cannot do. */
export const setNavigator = (fn: (url: string) => void) => {
  go = fn;
};

/** Swaps this page for a neutral site. The page is replaced, so Back does not return to it. */
export function leave() {
  go(EXIT_SITES[readSettings().exitSite].url);
}

export function quickExit() {
  // Hide first: the next site can take seconds to load on a slow connection.
  document.documentElement.style.visibility = "hidden";
  try {
    sessionStorage.clear();
    if (!navigator.onLine) {
      // No neutral site can load, so the working calculator covers the screen instead.
      coverUp(true);
      document.documentElement.style.visibility = "";
      return;
    }
    coverUp();
  } catch {
    // Leaving matters more than tidying up.
  }
  leave();
}

/** Three quick presses of Escape. Returns a function that stops listening. */
export function listenForEscape(act: () => void = quickExit, withinMs = 1500): () => void {
  let presses: number[] = [];
  const onKey = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || e.repeat) return;
    const now = performance.now();
    presses = [...presses.filter((t) => now - t < withinMs), now];
    if (presses.length >= 3) {
      presses = [];
      act();
    }
  };
  window.addEventListener("keydown", onKey, true);
  return () => window.removeEventListener("keydown", onKey, true);
}
