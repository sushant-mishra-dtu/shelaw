import "fake-indexeddb/auto";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { EmergencyScreen } from "./civic/Emergency";
import { CENTRES, nearestCentres, searchCentres } from "./civic/osc";
import { keyring, LockedError, onLock, onPanic } from "./crypto";
import { delayAfter, Keyring } from "./crypto/keyring";
import helplines from "./data/helplines.json";
import nalsa from "./data/nalsa.json";
import osc from "./data/osc.json";
import resources from "./data/resources.json";
import { AWAY_MS, IDLE_MS, startAutoLock } from "./lock/autoLock";
import { wipe } from "./panic/panic";
import { listenForEscape, quickExit, setNavigator } from "./quick-exit/quickExit";
import { COVER, SafetyRoot } from "./SafetyRoot";
import { SafetyScreen } from "./SafetyScreen";
import { coverUp, refreshSafety, saveSettings, uncover } from "./settings";
import { calculate } from "./stealth/calculate";

let path = "/safety";
vi.mock("next/navigation", () => ({ usePathname: () => path }));

const memory = () => {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k), dump: () => [...m.values()].join() };
};
const FAST = 1000;
const gone = vi.fn<(url: string) => void>();

beforeEach(() => {
  path = "/safety";
  gone.mockReset();
  setNavigator(gone);
  HTMLDialogElement.prototype.showModal ??= function (this: HTMLDialogElement) {
    this.open = true;
  };
  HTMLDialogElement.prototype.close ??= function (this: HTMLDialogElement) {
    this.open = false;
  };
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  keyring.lock();
  localStorage.clear();
  sessionStorage.clear();
  uncover();
  document.documentElement.style.visibility = "";
  document.head.innerHTML = "";
});

describe("35 encryption", () => {
  it("uses AES-256-GCM with 600,000 PBKDF2 rounds and never stores the passcode or the key", async () => {
    const derive = vi.spyOn(crypto.subtle, "deriveKey");
    const store = memory();
    const ring = new Keyring(() => store);
    await ring.setPasscode("246813579");
    expect(derive.mock.calls[0]![0]).toMatchObject({ name: "PBKDF2", hash: "SHA-256", iterations: 600_000 });
    expect(derive.mock.calls[0]![2]).toMatchObject({ name: "AES-GCM", length: 256 });
    expect(store.dump()).not.toContain("246813579");
    const sealed = await ring.encryptBytes(new TextEncoder().encode("evidence"));
    expect(sealed.iv).toHaveLength(12);
    expect(new TextDecoder().decode(sealed.data)).not.toContain("evidence");
    expect(new TextDecoder().decode(await ring.decryptBytes(sealed))).toBe("evidence");
  });

  it("uses a new IV each time and notices changed or swapped data", async () => {
    const store = memory();
    const ring = new Keyring(() => store, FAST);
    await ring.setPasscode("secret99");
    const a = await ring.encryptJson({ n: 1 }, "photo-1");
    const b = await ring.encryptJson({ n: 1 }, "photo-1");
    expect([...a.iv]).not.toEqual([...b.iv]);
    expect(await ring.decryptJson(a, "photo-1")).toEqual({ n: 1 });
    await expect(ring.decryptJson(a, "photo-2")).rejects.toThrow();
    new Uint8Array(a.data)[0]! ^= 1;
    await expect(ring.decryptJson(a, "photo-1")).rejects.toThrow();
  });

  it("refuses to work while locked and tells listeners", async () => {
    const store = memory();
    const ring = new Keyring(() => store, FAST);
    await expect(ring.encryptJson(1)).rejects.toBeInstanceOf(LockedError);
    await ring.setPasscode("secret99");
    const heard = vi.fn();
    ring.onLock(heard);
    ring.lock();
    expect(heard).toHaveBeenCalledOnce();
    await expect(ring.encryptJson(1)).rejects.toBeInstanceOf(LockedError);
  });

  it("keeps old data readable after the passcode changes and after a restart", async () => {
    const store = memory();
    const ring = new Keyring(() => store, FAST);
    await ring.setPasscode("first-one");
    const sealed = await ring.encryptJson("kept");
    expect((await ring.changePasscode("nope-nope", "second-one")).ok).toBe(false);
    expect((await ring.changePasscode("first-one", "second-one")).ok).toBe(true);
    const later = new Keyring(() => store, FAST);
    expect((await later.unlock("first-one")).ok).toBe(false);
    expect((await later.unlock("second-one")).ok).toBe(true);
    expect(await later.decryptJson(sealed)).toBe("kept");
  });
});

describe("34 lock", () => {
  it("makes guessing slower after five misses, even with the right code", async () => {
    let now = 1_000_000;
    const store = memory();
    const ring = new Keyring(() => store, FAST, () => now);
    await ring.setPasscode("135790");
    ring.lock();
    for (let i = 0; i < 4; i++) expect(await ring.unlock("000000")).toEqual({ ok: false, reason: "wrong" });
    expect(await ring.unlock("000000")).toMatchObject({ reason: "wrong", retryAt: now + 15_000 });
    expect(await ring.unlock("135790")).toMatchObject({ reason: "wait" });
    now += 15_001;
    expect((await ring.unlock("135790")).ok).toBe(true);
    expect(delayAfter(50)).toBe(300_000);
  });
  it("needs at least six characters", async () => {
    await expect(new Keyring(memory, FAST).setPasscode("12345")).rejects.toThrow("too_short");
  });
  it("opens with the phone's fingerprint secret and only with that", async () => {
    const store = memory();
    const ring = new Keyring(() => store, FAST);
    await ring.setPasscode("135790");
    const sealed = await ring.encryptJson("kept");
    const secret = new Uint8Array(32).fill(5);
    expect((await ring.addBiometric("135790", new Uint8Array([1, 2]), new Uint8Array(32).fill(9), secret)).ok).toBe(true);
    ring.lock();
    expect(await ring.unlockWithSecret(new Uint8Array(32).fill(6))).toBe(false);
    expect(await ring.unlockWithSecret(secret)).toBe(true);
    expect(await ring.decryptJson(sealed)).toBe("kept");
    ring.removeBiometric();
    ring.lock();
    expect(await ring.unlockWithSecret(secret)).toBe(false);
  });
  it("locks after two minutes away or five idle minutes", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    let now = 0;
    const stop = startAutoLock(() => now);
    await keyring.setPasscode("135790");
    now = AWAY_MS + 1;
    vi.advanceTimersByTime(15_000);
    expect(keyring.isUnlocked()).toBe(true);
    now = IDLE_MS;
    vi.advanceTimersByTime(15_000);
    expect(keyring.isUnlocked()).toBe(false);
    await keyring.unlock("135790");
    window.dispatchEvent(new Event("pointerdown"));
    vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    document.dispatchEvent(new Event("visibilitychange"));
    now += AWAY_MS;
    vi.advanceTimersByTime(15_000);
    expect(keyring.isUnlocked()).toBe(false);
    stop();
    vi.useRealTimers();
  });
});

describe("28 to 31 civic data", () => {
  it("shows the numbers as dial links, even when the app is locked", async () => {
    await keyring.setPasscode("135790");
    keyring.lock();
    path = "/emergency";
    render(
      <SafetyRoot>
        <EmergencyScreen />
      </SafetyRoot>,
    );
    for (const n of ["112", "181", "14490", "1098", "1930", "15100"]) expect(document.querySelector(`a[href="tel:${n}"]`)).toBeTruthy();
  });
  it("finds Delhi centres by area, PIN and place, and points elsewhere to 181", async () => {
    expect(CENTRES).toHaveLength(11);
    expect(searchCentres("Malviya Nagar").map((c) => c.id)).toEqual(["south"]);
    expect(searchCentres("110085").map((c) => c.id)).toEqual(["north-west"]);
    expect(searchCentres("पूर्वी").length).toBeGreaterThan(1);
    expect(nearestCentres([28.62, 77.1])[0]!.id).toBe("west");
    expect(nearestCentres([19.07, 72.87])).toEqual([]);
    render(<EmergencyScreen />);
    await userEvent.type(screen.getByLabelText(/Search in Delhi/), "Pune");
    expect(screen.getByText(/only have Delhi's centres/).querySelector('a[href="tel:181"]')).toBeTruthy();
  });
  it("uses her location only on the phone", async () => {
    const fetched = vi.fn();
    vi.stubGlobal("fetch", fetched);
    Object.defineProperty(navigator, "geolocation", { configurable: true, value: { getCurrentPosition: (ok: (p: unknown) => void) => ok({ coords: { latitude: 28.53, longitude: 77.21 } }) } });
    render(<EmergencyScreen />);
    await userEvent.click(screen.getByRole("button", { name: "Use my location" }));
    expect(screen.getAllByText("Copy address")).toHaveLength(3);
    expect(screen.getByText("South Delhi")).toBeTruthy();
    expect(fetched).not.toHaveBeenCalled();
  });
  it("gives every entry an official source and holds no personal mobile numbers", () => {
    const urls = [...helplines.helplines, ...resources.resources, nalsa.source, osc].map((x) => ("source_url" in x ? x.source_url : x.url));
    for (const u of urls) expect(new URL(u).hostname).toMatch(/\.gov\.in$|\.nic\.in$/);
    expect(JSON.stringify(osc)).not.toMatch(/\b[6-9]\d{9}\b/);
  });
});

describe("32 disguise", () => {
  it.each([
    ["12+3×4", "24"],
    ["10-2-3", "5"],
    ["0.1+0.2", "0.3"],
    ["-5×-2", "10"],
    ["50%", "0.5"],
    ["8÷0", "Error"],
    ["5+", "Error"],
  ])("works out %s = %s", (sum, answer) => expect(calculate(sum)).toBe(answer));

  const app = () =>
    render(
      <SafetyRoot>
        <p>private page</p>
      </SafetyRoot>,
    );
  const type = async (keys: string[]) => {
    for (const k of keys) await userEvent.click(screen.getByRole("button", { name: k }));
  };

  it("looks and works like a calculator until the passcode is typed", async () => {
    await keyring.setPasscode("135790");
    saveSettings({ disguise: "calculator" });
    app();
    expect(document.title).toBe("Calculator");
    expect(document.querySelector('link[rel="manifest"]')!.getAttribute("href")).toBe("/manifests/calculator.webmanifest");
    act(() => coverUp());
    expect(screen.getByText("private page").closest("[style*='display: none']")).toBeTruthy();
    expect(screen.queryByText("Leave now")).toBeNull();
    await type(["7", "Plus", "8", "Equals"]);
    expect(screen.getByRole("status").textContent).toBe("15");
    await type(["Clear", "1", "3", "5", "7", "9", "0", "Equals"]);
    await waitFor(() => expect(screen.queryByRole("heading", { name: "Calculator" })).toBeNull());
    expect(screen.getByText("private page").closest("[style*='display: none']")).toBeNull();
  });

  it("opens help numbers with 181 while everything else stays locked", async () => {
    await keyring.setPasscode("135790");
    saveSettings({ disguise: "calculator" });
    app();
    act(() => coverUp());
    await type(["1", "8", "1", "Equals"]);
    expect(document.querySelector('a[href="tel:112"]')).toBeTruthy();
    expect(keyring.isUnlocked()).toBe(false);
    await userEvent.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.getByRole("heading", { name: "Calculator" })).toBeTruthy();
  });

  it("opens from the notes search box", async () => {
    await keyring.setPasscode("blue-river");
    saveSettings({ disguise: "notes" });
    app();
    act(() => coverUp());
    expect(document.title).toBe("Notes");
    await userEvent.type(screen.getByRole("searchbox"), "milk{Enter}");
    expect(screen.getByText("Shopping")).toBeTruthy();
    await userEvent.clear(screen.getByRole("searchbox"));
    await userEvent.type(screen.getByRole("searchbox"), "blue-river{Enter}");
    await waitFor(() => expect(screen.queryByRole("searchbox")).toBeNull());
  });

  it("asks for a passcode first, and for numbers only with the calculator", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ guides: [] })));
    render(<SafetyScreen />);
    await userEvent.click(screen.getByRole("radio", { name: "Calculator" }));
    expect(screen.getByText(/Set a passcode first/)).toBeTruthy();
    await act(() => keyring.setPasscode("blue-river"));
    await userEvent.click(screen.getByRole("radio", { name: "Calculator" }));
    expect(screen.getByText(/needs a passcode made of numbers only/)).toBeTruthy();
    await userEvent.click(screen.getByRole("radio", { name: "Notes" }));
    expect((screen.getByRole("radio", { name: "Notes" }) as HTMLInputElement).checked).toBe(true);
  });

  it("starts covered when installed as a calculator, with a way in before any passcode exists", async () => {
    path = "/"; // where the installed icon opens
    history.replaceState(null, "", "/?as=calculator");
    act(() => {
      coverUp();
      refreshSafety();
    });
    app();
    expect(location.search).toBe("");
    expect(screen.getByRole("heading", { name: "Calculator" })).toBeTruthy();
    await type(["1", "8", "1", "Equals"]);
    await userEvent.click(screen.getByRole("button", { name: "Open the app" }));
    expect(screen.queryByRole("heading", { name: "Calculator" })).toBeNull();
  });

  it("hides the page before the first paint when locked or disguised", () => {
    const run = () => {
      document.head.innerHTML = "";
      new Function(COVER)();
      return document.getElementById("cover") !== null;
    };
    expect(run()).toBe(false);
    // The home page says SheLaw in large letters, so a disguised icon must never flash it, even on its first start.
    for (const disguise of ["calculator", "notes"]) {
      history.replaceState(null, "", `/?as=${disguise}`);
      expect(run()).toBe(true);
    }
    history.replaceState(null, "", "/");
    localStorage.setItem("app.settings", JSON.stringify({ disguise: "notes" }));
    expect(run()).toBe(true);
    localStorage.clear();
    localStorage.setItem("app.lock", "{}");
    expect(run()).toBe(true);
    history.replaceState(null, "", "/emergency");
    expect(run()).toBe(false);
    history.replaceState(null, "", "/");
  });
});

describe("lock screen", () => {
  it("covers every page but help, and unlocks", async () => {
    await keyring.setPasscode("135790");
    keyring.lock();
    render(
      <SafetyRoot>
        <p>private page</p>
      </SafetyRoot>,
    );
    await userEvent.type(screen.getByLabelText("Passcode"), "999999{Enter}");
    expect(await screen.findByText(/did not work/)).toBeTruthy();
    await userEvent.type(screen.getByLabelText("Passcode"), "135790{Enter}");
    await waitFor(() => expect(screen.queryByLabelText("Passcode")).toBeNull());
  });
  it("sets a passcode from the safety page", async () => {
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ guides: [] })));
    render(<SafetyScreen />);
    await userEvent.type(screen.getByLabelText("New passcode"), "135790");
    await userEvent.type(screen.getByLabelText("New passcode again"), "135791");
    await userEvent.click(screen.getByRole("button", { name: "Set passcode" }));
    expect(screen.getByText("The two passcodes are different.")).toBeTruthy();
    await userEvent.clear(screen.getByLabelText("New passcode again"));
    await userEvent.type(screen.getByLabelText("New passcode again"), "135790");
    await userEvent.click(screen.getByRole("button", { name: "Set passcode" }));
    expect(await screen.findByText("Your passcode is set.")).toBeTruthy();
    expect(keyring.isUnlocked()).toBe(true);
  });
});

describe("33 quick exit", () => {
  it("hides the page, locks and swaps in the neutral site she picked", async () => {
    await keyring.setPasscode("135790");
    saveSettings({ exitSite: "weather" });
    render(
      <SafetyRoot>
        <p>x</p>
      </SafetyRoot>,
    );
    sessionStorage.setItem("x", "1");
    await userEvent.click(screen.getByRole("button", { name: "Leave now" }));
    expect(gone).toHaveBeenCalledWith("https://mausam.imd.gov.in/");
    expect(document.documentElement.style.visibility).toBe("hidden");
    expect(keyring.isUnlocked()).toBe(false);
    expect(sessionStorage.length).toBe(0);
  });
  it("covers the page with the calculator when there is no connection", () => {
    vi.spyOn(navigator, "onLine", "get").mockReturnValue(false);
    render(
      <SafetyRoot>
        <p>x</p>
      </SafetyRoot>,
    );
    act(() => quickExit());
    expect(gone).not.toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Calculator" })).toBeTruthy();
    expect(document.documentElement.style.visibility).toBe("");
  });
  it("needs three quick presses of Escape", () => {
    const act3 = vi.fn();
    const stop = listenForEscape(act3);
    const press = () => window.dispatchEvent(new KeyboardEvent("keydown", { key: "Escape" }));
    press();
    press();
    expect(act3).not.toHaveBeenCalled();
    press();
    expect(act3).toHaveBeenCalledOnce();
    stop();
  });
});

describe("36 erase everything", () => {
  const openDb = (name: string) =>
    new Promise<IDBDatabase>((r) => {
      const q = indexedDB.open(name, 1);
      q.onsuccess = () => r(q.result);
    });

  function browser() {
    const stored = new Set(["pages-1", "files"]);
    const unregister = vi.fn(async () => true);
    vi.stubGlobal("caches", { keys: async () => [...stored], delete: async (k: string) => stored.delete(k) });
    Object.defineProperty(navigator, "serviceWorker", { configurable: true, value: { getRegistrations: async () => [{ unregister }], getRegistration: async () => undefined } });
    return { stored, unregister };
  }

  it("erases settings, databases, offline pages and the worker after listeners let go", async () => {
    const { stored, unregister } = browser();
    await keyring.setPasscode("135790");
    localStorage.setItem("a", "1");
    sessionStorage.setItem("b", "1");
    const vault = await openDb("member3-vault");
    const release = onPanic(() => vault.close());
    const locked = vi.fn();
    const stop = onLock(locked);
    expect(await wipe()).toEqual({ clean: true, left: [] });
    expect(localStorage.length + sessionStorage.length + stored.size).toBe(0);
    expect(await indexedDB.databases()).toEqual([]);
    expect(unregister).toHaveBeenCalled();
    expect(locked).toHaveBeenCalled();
    release();
    stop();
  });
  it("says what is left when a database is still open", async () => {
    browser();
    const db = await openDb("stuck");
    expect(await wipe()).toEqual({ clean: false, left: ["stuck"] });
    db.close();
  });
  it("asks once, then erases and leaves", async () => {
    browser();
    vi.stubGlobal("fetch", async () => new Response(JSON.stringify({ guides: [] })));
    localStorage.setItem("a", "1");
    render(<SafetyScreen />);
    await userEvent.click(screen.getByRole("button", { name: "Erase everything and leave" }));
    const dialog = within(document.querySelector("dialog")!);
    expect(localStorage.getItem("a")).toBe("1");
    await userEvent.click(dialog.getByRole("button", { name: "Erase and leave", hidden: true }));
    await waitFor(() => expect(gone).toHaveBeenCalledWith("https://www.google.com/"), { timeout: 4000 });
    expect(localStorage.length).toBe(0);
  });
});

describe("37 nothing is logged", () => {
  it("has no console output, analytics or writes to storage outside the known places", () => {
    const files = readdirSync("src", { recursive: true, encoding: "utf8" })
      .map((f) => f.replaceAll("\\", "/"))
      .filter((f) => /\.tsx?$/.test(f) && !f.includes(".test."));
    expect(files.length).toBeGreaterThan(30);
    for (const f of files) {
      const code = readFileSync(`src/${f}`, "utf8");
      expect(code, f).not.toMatch(/console\.|gtag|sentry|posthog|mixpanel|sendBeacon/i);
      if (/(local|session)Storage\.setItem/.test(code)) expect(f).toMatch(/safety\/(settings|SafetyTestBench|stealth\/Notes)/);
    }
  });
});

describe("38 installable app", () => {
  it.each(["shelaw", "calculator", "notes"])("%s has a full manifest, and a disguise never names SheLaw", (name) => {
    const text = readFileSync(`public/manifests/${name}.webmanifest`, "utf8");
    const manifest = JSON.parse(text) as { id: string; display: string; start_url: string; icons: { src: string; sizes: string; purpose: string }[] };
    expect(manifest.display).toBe("standalone");
    expect(manifest.icons.some((i) => i.sizes === "512x512" && i.purpose === "maskable")).toBe(true);
    for (const i of manifest.icons) expect(existsSync(`public${i.src}`)).toBe(true);
    if (name !== "shelaw") expect(text).not.toMatch(/shelaw/i);
    expect(manifest.start_url).toBe(`/?as=${name}`);
  });
});
