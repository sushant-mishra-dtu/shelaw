import { readFileSync } from "node:fs";
import { beforeEach, describe, expect, it } from "vitest";

/** Runs public/sw.js against a small stand-in for the browser's worker world. */
const ORIGIN = "https://app.test";
type Handler = (event: Record<string, unknown>) => void;

function world(online: () => boolean) {
  const stores = new Map<string, Map<string, Response>>();
  const requests: string[] = [];
  const pathOf = (r: string | Request) => (typeof r === "string" ? r : new URL(r.url).pathname);
  const fetchFake = async (r: string | Request) => {
    const path = pathOf(r);
    requests.push(path);
    if (!online()) throw new TypeError("offline");
    return new Response(`page ${path} <script src="/_next/static/chunks/a.js"></script>`);
  };
  const cache = (m: Map<string, Response>) => ({
    match: async (r: string | Request) => m.get(pathOf(r))?.clone(),
    put: async (r: string | Request, v: Response) => void m.set(pathOf(r), v),
    add: async (r: string) => void m.set(r, await fetchFake(r)),
    delete: async (r: string) => m.delete(r),
  });
  const caches = {
    open: async (n: string) => cache(stores.get(n) ?? stores.set(n, new Map()).get(n)!),
    keys: async () => [...stores.keys()],
    delete: async (n: string) => stores.delete(n),
  };
  const handlers: Record<string, Handler> = {};
  const self = { addEventListener: (n: string, h: Handler) => (handlers[n] = h), skipWaiting: async () => undefined, clients: { claim: async () => undefined }, location: { origin: ORIGIN } };
  new Function("self", "caches", "fetch", readFileSync("public/sw.js", "utf8"))(self, caches, fetchFake);

  const settle = async (name: string, extra: Record<string, unknown> = {}) => {
    const jobs: Promise<unknown>[] = [];
    handlers[name]!({ ...extra, waitUntil: (p: Promise<unknown>) => jobs.push(p) });
    await Promise.all(jobs);
  };
  const get = async (url: string, init: { method?: string; mode?: string } = {}) => {
    const jobs: Promise<unknown>[] = [];
    let answer: Promise<Response> | undefined;
    const request = { url: new URL(url, ORIGIN).href, method: init.method ?? "GET", mode: init.mode ?? "cors" };
    handlers.fetch!({ request, respondWith: (p: Promise<Response>) => (answer = p), waitUntil: (p: Promise<unknown>) => jobs.push(p) });
    const response = answer ? await answer : undefined;
    await Promise.allSettled(jobs);
    return response;
  };
  return { stores, requests, settle, get };
}

describe("offline worker", () => {
  let online = true;
  let w: ReturnType<typeof world>;
  beforeEach(async () => {
    online = true;
    w = world(() => online);
    await w.settle("install");
    await w.settle("activate");
  });

  it("opens help numbers, guides and their scripts with no connection", async () => {
    online = false;
    expect(await (await w.get("/emergency", { mode: "navigate" }))!.text()).toContain("page /emergency");
    expect(await (await w.get("/guides/home.json"))!.text()).toContain("home.json");
    expect((await w.get("/_next/static/chunks/a.js"))!.ok).toBe(true);
  });
  it("opens the home page with no connection, also from a disguised icon", async () => {
    online = false;
    expect(await (await w.get("/?as=calculator", { mode: "navigate" }))!.text()).toBe('page / <script src="/_next/static/chunks/a.js"></script>');
  });
  it("shows the offline page for anything it does not have", async () => {
    online = false;
    expect(await (await w.get("/dossier", { mode: "navigate" }))!.text()).toContain("page /offline");
  });
  it("never touches API calls, other sites or posts", async () => {
    expect(await w.get("https://api.test/rag/query", { method: "POST" })).toBeUndefined();
    expect(await w.get("https://api.test/voice/capabilities")).toBeUndefined();
    expect(await w.get("/triage", { method: "POST" })).toBeUndefined();
    expect(await w.get("/api/anything")).toBeUndefined();
  });
  it("stores only listed pages, and drops search words from addresses", async () => {
    await w.get("/dossier?name=private", { mode: "navigate" });
    await w.get("/emergency?q=private", { mode: "navigate" });
    const keys = [...w.stores.values()].flatMap((m) => [...m.keys()]);
    expect(keys.join()).not.toMatch(/private|dossier/);
  });
  it("opens saved pages without the network in low-data mode", async () => {
    await w.settle("message", { data: { type: "low-data", on: true } });
    w.requests.length = 0;
    await w.get("/emergency", { mode: "navigate" });
    expect(w.requests).toEqual([]);
    await w.settle("message", { data: { type: "low-data", on: false } });
    await w.get("/emergency", { mode: "navigate" });
    expect(w.requests.length).toBeGreaterThan(0);
  });
  it("removes pages from older versions", async () => {
    w.stores.set("pages-0", new Map());
    await w.settle("activate");
    expect([...w.stores.keys()]).not.toContain("pages-0");
  });
});
