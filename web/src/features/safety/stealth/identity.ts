import type { Disguise } from "../settings";

export const IDENTITY: Record<Disguise, { title: string | null; file: "shelaw" | "calculator" | "notes"; color: string }> = {
  none: { title: null, file: "shelaw", color: "#115e59" },
  calculator: { title: "Calculator", file: "calculator", color: "#1f2937" },
  notes: { title: "Notes", file: "notes", color: "#b45309" },
};

function setTag(selector: string, make: () => HTMLElement, attribute: string, value: string) {
  const el = document.head.querySelector<HTMLElement>(selector) ?? document.head.appendChild(make());
  if (el.getAttribute(attribute) !== value) el.setAttribute(attribute, value);
}
const link = (rel: string) => () => Object.assign(document.createElement("link"), { rel });
const meta = (name: string) => () => Object.assign(document.createElement("meta"), { name });

/**
 * Gives the tab, and an app installed from now on, the chosen name and icon. Returns a function that stops.
 * An app that is already installed keeps the name and icon it was installed with.
 */
export function wearIdentity(disguise: Disguise): () => void {
  const { title, file, color } = IDENTITY[disguise];
  setTag('link[rel="manifest"]', link("manifest"), "href", `/manifests/${file}.webmanifest`);
  setTag('link[rel="icon"]', link("icon"), "href", `/icons/${file}-192.png`);
  setTag('link[rel="apple-touch-icon"]', link("apple-touch-icon"), "href", `/icons/${file}-apple-180.png`);
  setTag('meta[name="apple-mobile-web-app-title"]', meta("apple-mobile-web-app-title"), "content", title ?? "SheLaw");
  setTag('meta[name="theme-color"]', meta("theme-color"), "content", color);
  if (!title) return () => undefined;
  // Moving between pages changes the title, so it is put back each time.
  const before = document.title;
  const apply = () => {
    if (document.title !== title) document.title = title;
  };
  apply();
  const watcher = new MutationObserver(apply);
  watcher.observe(document.head, { childList: true, subtree: true, characterData: true });
  return () => {
    watcher.disconnect();
    if (before !== title) document.title = before;
  };
}
