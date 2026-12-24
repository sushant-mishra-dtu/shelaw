import "fake-indexeddb/auto";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import HomePage from "@/app/page";
import PortalPage from "@/app/portal/page";
import RightsPage from "@/app/rights/page";
import LawyersLayout from "@/app/(lawyers)/layout";
import { keyring } from "@/features/safety/crypto";
import { wipe } from "@/features/safety/panic/panic";
import { SafetyRoot } from "@/features/safety/SafetyRoot";
import { coverUp, refreshSafety, uncover } from "@/features/safety/settings";
import { HelpFirst } from "./components/HelpFirst";
import { IntakeModal } from "./components/IntakeModal";
import { readIntakeContext } from "./lib/storage";

vi.mock("next/navigation", () => ({ usePathname: () => "/match", useSearchParams: () => new URLSearchParams() }));

const STORY = "My husband beats me and I hid the knife";
const lead = {
  id: "LEAD-1", issue_tags: [], issue_labels: [], purpose: "filing", language: null, city: null, status: "new",
  summary_text: `SUMMARY ${STORY}`, created_at: "2026-12-24T10:00:00+00:00",
};
const reply = { lead, lawyer: {}, urgency: "high", contact_links: { simulated: true, summary_preview: lead.summary_text } };
const calls: string[] = [];

beforeEach(() => {
  calls.length = 0;
  vi.stubGlobal("fetch", vi.fn(async (url: string) => {
    calls.push(url);
    return new Response(JSON.stringify(url.endsWith("/taxonomy") ? { languages: [], cities: [] } : reply));
  }));
});
afterEach(() => {
  cleanup();
  keyring.lock();
  localStorage.clear();
  uncover();
  vi.unstubAllGlobals();
});

const share = async () => {
  render(
    <LawyersLayout>
      <IntakeModal open onClose={() => undefined} lawyer={{ id: "ananya-sharma", name: "Adv. Ananya Sharma", firm: "x" }} defaults={{ query: STORY }} />
    </LawyersLayout>,
  );
  await userEvent.click(screen.getByRole("checkbox"));
  await userEvent.click(screen.getByRole("button", { name: /Create intake summary/ }));
  await screen.findByText("Your intake summary is ready");
};

describe("sharing with a made-up advocate", () => {
  it("shows the step but can reach nobody", async () => {
    const opened = vi.spyOn(window, "open").mockReturnValue(null);
    await share();
    await userEvent.click(screen.getByRole("button", { name: /WhatsApp/ }));
    expect(screen.getByText(/Nothing was sent/)).toBeTruthy();
    await userEvent.click(screen.getByRole("button", { name: /Call \(demo\)/ }));
    expect(screen.getByText(/No call was made/)).toBeTruthy();
    const outside = screen.getAllByRole("link").map((a) => a.getAttribute("href") ?? "").filter((h) => !h.startsWith("/") && !h.startsWith("#"));
    expect(outside).toEqual(["tel:112", "tel:181"]);
    expect(opened).not.toHaveBeenCalled();
    expect(calls.every((u) => u.startsWith("http://localhost:8000/lawyer-matching/"))).toBe(true);
  });

  it("puts real help first when she may be in danger", async () => {
    await share();
    expect(within(screen.getByRole("alert")).getByRole("link", { name: /112/ })).toBeTruthy();
  });

  it("keeps her story off the phone's storage, and the wipe clears the tab too", async () => {
    await share();
    expect(readIntakeContext("ananya-sharma")?.query).toBe(STORY);
    expect(JSON.stringify([{ ...localStorage }, { ...sessionStorage }])).not.toContain("knife");
    await wipe();
    expect(readIntakeContext("ananya-sharma")).toBeNull();
  });
});

it("sits behind the lock like every other page", async () => {
  await keyring.setPasscode("135790");
  act(() => {
    coverUp();
    refreshSafety();
  });
  render(
    <SafetyRoot>
      <LawyersLayout>
        <h1>Find a lawyer</h1>
      </LawyersLayout>
    </SafetyRoot>,
  );
  const seen = () => screen.queryByRole("heading", { name: "Find a lawyer" });
  expect(seen()).toBeNull();
  await userEvent.type(screen.getByLabelText("Passcode"), "135790{Enter}");
  await waitFor(() => expect(seen()).toBeTruthy());
});

describe("one app", () => {
  const files = (dir: string): string[] =>
    readdirSync(dir).flatMap((n) => (statSync(join(dir, n)).isDirectory() ? files(join(dir, n)) : [join(dir, n)]));
  const routes = files("src/app")
    .filter((f) => /[\\/]page\.tsx$/.test(f))
    .map((f) => f.replaceAll("\\", "/").replace(/^src\/app/, "").replace(/\/\([^)]+\)/g, "").replace(/\/page\.tsx$/, "") || "/");

  it("gives every page one address", () => {
    expect(new Set(routes).size).toBe(routes.length);
  });

  it("has no link to a page that does not exist", () => {
    const exists = (h: string) => routes.includes(h) || /^\/lawyers\/[^/]+$/.test(h);
    for (const f of files("src").filter((x) => /\.tsx?$/.test(x) && !x.includes(".test."))) {
      for (const [, href] of readFileSync(f, "utf8").matchAll(/href(?:=|: ?)\{?["`](\/[^"`?#$]*)/g)) {
        if (!href || /^\/(icons|manifests|guides)\//.test(href)) continue;
        expect(exists(href.replace(/(.)\/$/, "$1/x")), `${f}: ${href}`).toBe(true);
      }
    }
  });

  it("lets her reach the guides and the lawyers from the home page, the rights page and the portal", () => {
    const links = (page: React.ReactNode) => {
      const view = render(page);
      const all = within(view.container).getAllByRole("link").map((a) => a.getAttribute("href"));
      view.unmount();
      return all;
    };
    expect(links(<HomePage />)).toEqual(
      expect.arrayContaining(["/zero-fir", "/dir", "/evidence/checklist", "/evidence/vault", "/dossier", "/police", "/find-lawyer", "/lawyers/test"]),
    );
    expect(links(<RightsPage />)).toEqual(expect.arrayContaining(["/zero-fir", "/match"]));
    expect(links(<PortalPage />)).toEqual(expect.arrayContaining(["/portal/lawyer", "/ngo"]));
    expect(links(<LawyersLayout>x</LawyersLayout>)).toEqual(expect.arrayContaining(["/", "/emergency"]));
    expect(links(<HelpFirst />)).toContain("tel:181");
  });
});

it("styles only its own pages", () => {
  const css = readFileSync("src/features/lawyers/lawyers.css", "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  let depth = 0;
  let start = 0;
  const top: string[] = [];
  [...css].forEach((c, i) => {
    if (c === "{" && depth++ === 0) top.push(css.slice(start, i).trim());
    if (c === "}" && --depth === 0) start = i + 1;
  });
  expect(depth).toBe(0);
  expect(top.filter((s) => s !== ".lawyers" && !s.startsWith("@keyframes lawyers-"))).toEqual([]);
});
