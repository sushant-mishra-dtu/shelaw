import { keyring } from "../crypto";
import { leave } from "../quick-exit/quickExit";
import { notifyPanic } from "./listeners";

const CHANNEL = "app.wipe";
/** For browsers that cannot list databases. */
const KNOWN_DATABASES = ["shelaw-voice-queue", "shelaw-vault", "shelaw-evidence"];

export interface Inventory {
  settings: string[];
  databases: string[];
  caches: string[];
  workers: number;
}

export async function inventory(): Promise<Inventory> {
  const list = (await indexedDB.databases?.().catch(() => [])) ?? [];
  const workers = (await navigator.serviceWorker?.getRegistrations().catch(() => [])) ?? [];
  return {
    settings: [...Object.keys(localStorage), ...Object.keys(sessionStorage)],
    databases: list.map((d) => d.name).filter((n): n is string => Boolean(n)),
    caches: typeof caches === "undefined" ? [] : await caches.keys(),
    workers: workers.length,
  };
}

export function deleteDatabase(name: string, limitMs = 2000): Promise<boolean> {
  return new Promise((resolve) => {
    const request = indexedDB.deleteDatabase(name);
    const timer = setTimeout(() => resolve(false), limitMs);
    const done = (ok: boolean) => () => (clearTimeout(timer), resolve(ok));
    request.onsuccess = done(true);
    request.onerror = done(false);
  });
}

export interface WipeReport {
  clean: boolean;
  /** Names of anything that could not be erased. */
  left: string[];
}

/** Erases everything this site keeps in the browser. It cannot reach history, screenshots or an installed icon. */
export async function wipe(): Promise<WipeReport> {
  const left: string[] = [];
  const attempt = async (name: string, act: () => unknown) => {
    try {
      if ((await act()) === false) left.push(name);
    } catch {
      left.push(name);
    }
  };
  keyring.lock();
  await notifyPanic();
  await attempt("settings", () => (localStorage.clear(), sessionStorage.clear()));
  // The worker goes first, so it cannot put a page back into a cache that was just deleted.
  await attempt("offline worker", async () => {
    const all = (await navigator.serviceWorker?.getRegistrations()) ?? [];
    await Promise.all(all.map((r) => r.unregister()));
  });
  await attempt("offline pages", async () => {
    if (typeof caches !== "undefined") await Promise.all((await caches.keys()).map((k) => caches.delete(k)));
  });
  const listed = (await inventory().catch(() => null))?.databases ?? [];
  await Promise.all([...new Set([...listed, ...KNOWN_DATABASES])].map((name) => attempt(name, () => deleteDatabase(name))));
  await attempt("private files", async () => {
    const root = (await navigator.storage?.getDirectory?.()) as (FileSystemDirectoryHandle & { keys(): AsyncIterable<string> }) | undefined;
    if (root) for await (const name of root.keys()) await root.removeEntry(name, { recursive: true });
  }).catch(() => undefined);
  for (const cookie of document.cookie.split(";")) {
    const name = cookie.split("=")[0]?.trim();
    if (name) document.cookie = `${name}=; expires=Thu, 01 Jan 1970 00:00:00 GMT; path=/`;
  }
  // Some screens save on their way out, so settings are cleared once more at the end.
  await attempt("settings", () => (localStorage.clear(), sessionStorage.clear()));
  return { clean: left.length === 0, left };
}

/** Wipes, tells other open tabs to close up, and leaves. */
export async function panic(): Promise<void> {
  document.documentElement.style.visibility = "hidden";
  try {
    if (typeof BroadcastChannel !== "undefined") {
      const channel = new BroadcastChannel(CHANNEL);
      channel.postMessage("wipe");
      channel.close();
    }
    await wipe();
  } finally {
    leave();
  }
}

/** In every other tab: let go of data at once, then leave. The tab that started it does the erasing. */
export function listenForWipe(): () => void {
  if (typeof BroadcastChannel === "undefined") return () => undefined;
  const channel = new BroadcastChannel(CHANNEL);
  channel.onmessage = () => {
    document.documentElement.style.visibility = "hidden";
    keyring.lock();
    void notifyPanic().then(() => leave());
  };
  return () => channel.close();
}
