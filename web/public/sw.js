/**
 * Offline support. Three rules keep it private:
 * 1. Only pages and files that are the same for everyone are stored, from the lists below.
 * 2. Requests to other sites, and anything that is not a plain GET, are never touched. That covers every API call.
 * 3. Search words in a page's address are dropped before storing.
 */
const VERSION = "2";
const PAGES = `pages-${VERSION}`;
const FILES = "files";
const SETTINGS = "sw-settings";

// Pages that hold no personal data. Members 3, 4 and 6 can add theirs when that is true of them too.
const SHELL = ["/emergency", "/offline", "/safety", "/voice", "/rights", "/"];
const EXTRAS = [
  "/guides/index.json",
  "/guides/home.json",
  "/guides/work.json",
  "/guides/danger.json",
  "/manifests/shelaw.webmanifest",
  "/manifests/calculator.webmanifest",
  "/manifests/notes.webmanifest",
  "/icons/shelaw-192.png",
  "/icons/calculator-192.png",
  "/icons/notes-192.png",
];

async function storePage(path) {
  const response = await fetch(path, { cache: "no-cache", credentials: "omit" });
  if (!response.ok || response.redirected) throw new Error(path);
  const html = await response.clone().text();
  // A page works offline only if its scripts and styles are stored with it.
  const assets = [...new Set(html.match(/\/_next\/static\/[^"'\\\s)<>]+/g) ?? [])];
  const files = await caches.open(FILES);
  await Promise.allSettled(assets.map(async (a) => (await files.match(a)) ?? files.add(a)));
  await (await caches.open(PAGES)).put(path, response);
}

self.addEventListener("install", (event) => {
  event.waitUntil(
    (async () => {
      const pages = await caches.open(PAGES);
      // Help numbers and the offline page must be there. The rest may fail on a poor connection and is stored on first visit.
      await Promise.all(["/emergency", "/offline"].map(storePage));
      await Promise.allSettled(SHELL.slice(2).map(storePage));
      await Promise.allSettled(EXTRAS.map((e) => pages.add(e)));
      await self.skipWaiting();
    })(),
  );
});

self.addEventListener("activate", (event) => {
  event.waitUntil(
    (async () => {
      for (const key of await caches.keys()) if (key.startsWith("pages-") && key !== PAGES) await caches.delete(key);
      await self.clients.claim();
    })(),
  );
});

self.addEventListener("message", (event) => {
  if (event.data?.type !== "low-data") return;
  event.waitUntil(
    (async () => {
      const settings = await caches.open(SETTINGS);
      if (event.data.on) await settings.put("/low-data", new Response("on"));
      else await settings.delete("/low-data");
    })(),
  );
});

const lowData = async () => Boolean(await (await caches.open(SETTINGS)).match("/low-data"));

async function openPage(event, path) {
  const saved = await (await caches.open(PAGES)).match(path);
  if (saved && (await lowData())) return saved;
  try {
    // On a very slow connection the saved copy is better than a long wait.
    const response = await fetch(event.request, saved ? { signal: AbortSignal.timeout(5000) } : undefined);
    if (response.ok && SHELL.includes(path)) event.waitUntil(storePage(path).catch(() => undefined));
    return response;
  } catch {
    return saved ?? (await (await caches.open(PAGES)).match("/offline")) ?? Response.error();
  }
}

async function openFile(request) {
  const files = await caches.open(FILES);
  const saved = await files.match(request);
  if (saved) return saved;
  const response = await fetch(request);
  if (response.ok) await files.put(request, response.clone());
  return response;
}

async function openExtra(event, path) {
  const pages = await caches.open(PAGES);
  const saved = await pages.match(path);
  if (saved && (await lowData())) return saved;
  const fresh = fetch(event.request).then(async (r) => {
    if (r.ok) await pages.put(path, r.clone());
    return r;
  });
  if (!saved) return fresh;
  event.waitUntil(fresh.catch(() => undefined));
  return saved;
}

self.addEventListener("fetch", (event) => {
  const { request } = event;
  const url = new URL(request.url);
  if (request.method !== "GET" || url.origin !== self.location.origin) return;
  const path = url.pathname.length > 1 ? url.pathname.replace(/\/$/, "") : url.pathname;
  if (request.mode === "navigate") event.respondWith(openPage(event, path));
  else if (path.startsWith("/_next/static/")) event.respondWith(openFile(request));
  else if (EXTRAS.includes(path)) event.respondWith(openExtra(event, path));
});
