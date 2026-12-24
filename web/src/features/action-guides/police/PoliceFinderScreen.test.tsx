import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { POLICE_LABELS } from "./labels";
import { PoliceFinderScreen } from "./PoliceFinderScreen";
import {
  DELHI_STATE_UT_ID,
  NCRB_LOCATOR_ID,
  getSourceById,
  getStateUt,
  type OfficialSource,
} from "./sources";
import type { PoliceEnvironment } from "./usePoliceFinder";

interface EnvironmentHandle {
  env: PoliceEnvironment;
  lock(): void;
  panic(): void;
}

function createEnvironment(): EnvironmentHandle {
  const lockListeners = new Set<() => void>();
  const panicListeners = new Set<() => void | Promise<void>>();

  return {
    env: {
      onLock(listener) {
        lockListeners.add(listener);
        return () => {
          lockListeners.delete(listener);
        };
      },
      onPanic(listener) {
        panicListeners.add(listener);
        return () => {
          panicListeners.delete(listener);
        };
      },
    },
    lock() {
      for (const listener of [...lockListeners]) listener();
    },
    panic() {
      for (const listener of [...panicListeners]) void listener();
    },
  };
}

function sourceLinkName(source: OfficialSource, lang: "en" | "hi" = "en"): string {
  return `${POLICE_LABELS.openOfficial[lang]}: ${source.name} (${POLICE_LABELS.opensNewTab[lang]})`;
}

function expectSafeExternalLink(
  link: HTMLElement,
  source: OfficialSource,
  lang: "en" | "hi" = "en",
) {
  expect(link.getAttribute("href")).toBe(source.url);
  expect(link.getAttribute("target")).toBe("_blank");
  const rel = new Set((link.getAttribute("rel") ?? "").split(/\s+/));
  expect(rel.has("noopener")).toBe(true);
  expect(rel.has("noreferrer")).toBe(true);
  expect(link.getAttribute("referrerpolicy")).toBe("no-referrer");
  expect(link.getAttribute("aria-label")).toBe(sourceLinkName(source, lang));
  expect(link.textContent).toBe(POLICE_LABELS.openOfficial[lang]);
}

const originalGeolocation = Object.getOwnPropertyDescriptor(
  window.navigator,
  "geolocation",
);

beforeEach(() => {
  Object.defineProperty(window.navigator, "geolocation", {
    configurable: true,
    value: {
      getCurrentPosition: vi.fn(),
      watchPosition: vi.fn(),
    },
  });
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  if (originalGeolocation) {
    Object.defineProperty(window.navigator, "geolocation", originalGeolocation);
  } else {
    Reflect.deleteProperty(window.navigator, "geolocation");
  }
});

describe("PoliceFinderScreen", () => {
  it("shows emergency 112, the Zero FIR link, jurisdiction distinction and no station directory", () => {
    render(<PoliceFinderScreen environment={createEnvironment().env} />);

    expect(
      screen.getByRole("heading", { level: 1, name: POLICE_LABELS.title.en }),
    ).toBeTruthy();

    const call112 = screen.getByRole("link", { name: POLICE_LABELS.call112.en });
    expect(call112.getAttribute("href")).toBe("tel:112");

    const zeroFir = screen.getByRole("link", {
      name: POLICE_LABELS.zeroFirLink.en,
    });
    expect(zeroFir.getAttribute("href")).toBe("/zero-fir");
    expect(zeroFir.getAttribute("target")).toBeNull();

    const warning = screen.getByTestId("jurisdiction-warning");
    expect(warning.textContent).toContain(POLICE_LABELS.jurisdictionHeading.en);
    expect(warning.textContent).toContain(POLICE_LABELS.jurisdictionIntro.en);
    expect(warning.textContent).toContain(POLICE_LABELS.nearestExplanation.en);
    expect(warning.textContent).toContain(POLICE_LABELS.jurisdictionExplanation.en);
    expect(warning.textContent).toContain(POLICE_LABELS.confirmJurisdiction.en);

    expect(
      screen.getByTestId("no-station-directory-note").textContent,
    ).toContain(POLICE_LABELS.sourcesNote.en);
    expect(screen.getByTestId("no-state-selected").textContent).toContain(
      POLICE_LABELS.noStateSelected.en,
    );
    expect(screen.queryByTestId("selected-state-source")).toBeNull();
    expect(screen.queryByTestId("location-context")).toBeNull();
  });

  it("renders the NCRB locator and dedicated Delhi KYPS links with safe external attributes", () => {
    const { container } = render(
      <PoliceFinderScreen environment={createEnvironment().env} />,
    );

    const ncrb = getSourceById(NCRB_LOCATOR_ID)!;
    const kyps = getSourceById("delhi-police-kyps")!;
    const rendered = [
      screen.getByTestId(`official-source-${ncrb.id}`),
      screen.getByTestId(`official-source-${kyps.id}`),
    ];

    expectSafeExternalLink(
      within(rendered[0]!).getByRole("link", { name: sourceLinkName(ncrb) }),
      ncrb,
    );
    expectSafeExternalLink(
      within(rendered[1]!).getByRole("link", { name: sourceLinkName(kyps) }),
      kyps,
    );

    for (const card of rendered) {
      const cardSource = getSourceById(card.getAttribute("data-source-id") ?? "")!;
      const time = card.querySelector("time");
      expect(time?.getAttribute("datetime")).toBe(cardSource.checked);
      expect(time?.textContent).toBe(cardSource.checked);
      expect(card.textContent).toContain(cardSource.coverageNote.en);
    }

    for (const link of container.querySelectorAll<HTMLAnchorElement>("a[href]")) {
      const href = link.getAttribute("href") ?? "";
      expect(href).not.toMatch(/^\s*javascript:/i);
      if (href.startsWith("http")) {
        const rel = new Set((link.getAttribute("rel") ?? "").split(/\s+/));
        expect(link.getAttribute("target")).toBe("_blank");
        expect(rel.has("noopener")).toBe(true);
        expect(rel.has("noreferrer")).toBe(true);
        expect(link.getAttribute("referrerpolicy")).toBe("no-referrer");
      }
    }
  });

  it("shows a selected State portal and coverage limits without searching station records", async () => {
    const user = userEvent.setup();
    render(<PoliceFinderScreen environment={createEnvironment().env} />);

    const select = screen.getByLabelText(POLICE_LABELS.stateLabel.en);
    await user.selectOptions(select, "goa");

    const selectedRegion = screen.getByTestId("selected-state-region");
    expect(selectedRegion.getAttribute("aria-live")).toBe("polite");
    expect(screen.queryByTestId("no-state-selected")).toBeNull();

    const state = getStateUt("goa")!;
    const source = getSourceById(state.sourceId)!;
    const selectedSource = screen.getByTestId("selected-state-source");
    expect(selectedSource.textContent).toContain(source.coverageNote.en);
    expectSafeExternalLink(
      within(selectedSource).getByRole("link", { name: sourceLinkName(source) }),
      source,
    );
    expect(selectedSource.querySelector("time")?.textContent).toBe(source.checked);

    expect(
      screen.getByTestId("no-station-directory-note").textContent,
    ).toContain(POLICE_LABELS.sourcesNote.en);
    expect(screen.queryByTestId("station-results")).toBeNull();
    expect(screen.queryByTestId("nearest-station-result")).toBeNull();
  });

  it("keeps manual locality context in memory only and never calls network, storage, geolocation or console", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const getItem = vi.spyOn(Storage.prototype, "getItem");
    const removeItem = vi.spyOn(Storage.prototype, "removeItem");
    const clearStorage = vi.spyOn(Storage.prototype, "clear");
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const log = vi.spyOn(console, "log").mockImplementation(() => undefined);
    const user = userEvent.setup();

    render(<PoliceFinderScreen environment={createEnvironment().env} />);

    const select = screen.getByLabelText(POLICE_LABELS.stateLabel.en);
    const input = screen.getByLabelText(POLICE_LABELS.localityLabel.en);
    await user.selectOptions(select, "goa");
    await user.type(input, "Panaji, Goa");

    expect((input as HTMLInputElement).value).toBe("Panaji, Goa");
    expect(screen.getByTestId("location-context").textContent).toContain(
      "Panaji, Goa",
    );
    expect(screen.getByTestId("location-context").textContent).toContain("Goa");

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
    expect(getItem).not.toHaveBeenCalled();
    expect(removeItem).not.toHaveBeenCalled();
    expect(clearStorage).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
    expect(log).not.toHaveBeenCalled();
    expect(
      (window.navigator.geolocation.getCurrentPosition as ReturnType<typeof vi.fn>),
    ).not.toHaveBeenCalled();
    expect(
      (window.navigator.geolocation.watchPosition as ReturnType<typeof vi.fn>),
    ).not.toHaveBeenCalled();
    expect(
      screen.queryByRole("button", { name: /use my location|मेरी जगह/i }),
    ).toBeNull();
    expect(window.location.href).toBe("http://localhost:3000/");
    expect(window.location.search).toBe("");
  });

  it("clears State/UT choice and locality context on lock and on panic", async () => {
    const handle = createEnvironment();
    const user = userEvent.setup();
    render(<PoliceFinderScreen environment={handle.env} />);

    const select = screen.getByLabelText(
      POLICE_LABELS.stateLabel.en,
    ) as HTMLSelectElement;
    const input = screen.getByLabelText(
      POLICE_LABELS.localityLabel.en,
    ) as HTMLInputElement;

    await user.selectOptions(select, DELHI_STATE_UT_ID);
    await user.type(input, "Saket");
    expect(select.value).toBe(DELHI_STATE_UT_ID);
    expect(input.value).toBe("Saket");
    expect(screen.queryByTestId("selected-state-source")).not.toBeNull();
    expect(screen.queryByTestId("location-context")).not.toBeNull();

    act(() => {
      handle.lock();
    });

    expect(select.value).toBe("");
    expect(input.value).toBe("");
    expect(screen.queryByTestId("selected-state-source")).toBeNull();
    expect(screen.queryByTestId("location-context")).toBeNull();

    await user.selectOptions(select, "goa");
    await user.type(input, "Mapusa");
    expect(select.value).toBe("goa");
    expect(input.value).toBe("Mapusa");

    act(() => {
      handle.panic();
    });

    expect(select.value).toBe("");
    expect(input.value).toBe("");
    expect(screen.queryByTestId("selected-state-source")).toBeNull();
    expect(screen.queryByTestId("location-context")).toBeNull();
  });

  it("lets the user clear location information and applies the locality length guard", async () => {
    const user = userEvent.setup();
    render(<PoliceFinderScreen environment={createEnvironment().env} />);

    const select = screen.getByLabelText(
      POLICE_LABELS.stateLabel.en,
    ) as HTMLSelectElement;
    const input = screen.getByLabelText(
      POLICE_LABELS.localityLabel.en,
    ) as HTMLInputElement;

    await user.selectOptions(select, "delhi");
    fireEvent.change(input, { target: { value: "x".repeat(200) } });
    expect(input.value).toHaveLength(120);
    expect(input.getAttribute("maxlength")).toBe("120");

    const clearButton = screen.getByRole("button", {
      name: POLICE_LABELS.clearLocation.en,
    });
    await user.click(clearButton);

    expect(select.value).toBe("");
    expect(input.value).toBe("");
    expect(screen.queryByTestId("location-context")).toBeNull();
    expect(
      screen.queryByRole("button", { name: POLICE_LABELS.clearLocation.en }),
    ).toBeNull();
  });

  it("switches interface copy to Hindi while keeping official source names and registry notes together", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <PoliceFinderScreen environment={createEnvironment().env} />,
    );

    await user.selectOptions(
      screen.getByLabelText(POLICE_LABELS.stateLabel.en),
      DELHI_STATE_UT_ID,
    );
    await user.type(
      screen.getByLabelText(POLICE_LABELS.localityLabel.en),
      "Dwarka",
    );
    await user.click(screen.getByRole("button", { name: "हिन्दी" }));

    expect(container.querySelector("main")?.getAttribute("lang")).toBe("hi");
    expect(
      screen.getByRole("heading", { level: 1, name: POLICE_LABELS.title.hi }),
    ).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "हिन्दी" }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(screen.getByLabelText(POLICE_LABELS.stateLabel.hi)).toBeTruthy();
    expect(screen.getByLabelText(POLICE_LABELS.localityLabel.hi)).toBeTruthy();
    expect(screen.getByTestId("jurisdiction-warning").textContent).toContain(
      POLICE_LABELS.jurisdictionHeading.hi,
    );
    expect(screen.getByTestId("no-station-directory-note").textContent).toContain(
      POLICE_LABELS.sourcesNote.hi,
    );
    expect(
      screen.getByRole("link", { name: POLICE_LABELS.call112.hi }).getAttribute(
        "href",
      ),
    ).toBe("tel:112");
    expect(
      screen.getByRole("link", { name: POLICE_LABELS.zeroFirLink.hi }).getAttribute(
        "href",
      ),
    ).toBe("/zero-fir");

    const kyps = getSourceById("delhi-police-kyps")!;
    const kypsCard = screen.getByTestId(`official-source-${kyps.id}`);
    expect(kypsCard.textContent).toContain(kyps.coverageNote.hi);
    expect(kypsCard.textContent).not.toContain(kyps.coverageNote.en);
    expect(kypsCard.querySelector("time")?.textContent).toBe(kyps.checked);
    expect(within(kypsCard).getByText(kyps.name).getAttribute("lang")).toBe("en");
    expectSafeExternalLink(
      within(kypsCard).getByRole("link", { name: sourceLinkName(kyps, "hi") }),
      kyps,
      "hi",
    );

    const delhi = getStateUt(DELHI_STATE_UT_ID)!;
    const delhiSource = getSourceById(delhi.sourceId)!;
    const stateCard = screen.getByTestId(
      `official-source-${delhiSource.id}`,
    );
    expect(within(stateCard).getByText(delhiSource.name).getAttribute("lang")).toBe(
      "en",
    );
    expect(stateCard.textContent).toContain(delhiSource.coverageNote.hi);
  });

  it("provides labelled controls, descriptions and accessible status regions", async () => {
    const user = userEvent.setup();
    render(<PoliceFinderScreen environment={createEnvironment().env} />);

    const select = screen.getByRole("combobox", {
      name: POLICE_LABELS.stateLabel.en,
    });
    const input = screen.getByRole("textbox", {
      name: POLICE_LABELS.localityLabel.en,
    });

    const describedBy = (input.getAttribute("aria-describedby") ?? "")
      .split(/\s+/)
      .filter(Boolean);
    expect(describedBy.length).toBeGreaterThanOrEqual(2);
    for (const id of describedBy) {
      expect(document.getElementById(id)).not.toBeNull();
    }
    expect(input.getAttribute("autocomplete")).toBe("off");
    expect(select.getAttribute("autocomplete")).toBe("off");

    const groups = select.querySelectorAll("optgroup");
    expect(groups).toHaveLength(2);
    expect(groups[0]?.getAttribute("label")).toBe(POLICE_LABELS.statesGroup.en);
    expect(groups[1]?.getAttribute("label")).toBe(
      POLICE_LABELS.unionTerritoriesGroup.en,
    );

    await user.selectOptions(select, DELHI_STATE_UT_ID);
    expect(
      screen.getByRole("heading", {
        level: 3,
        name: POLICE_LABELS.selectedStatePortal.en,
      }),
    ).toBeTruthy();
    expect(
      screen.getByRole("heading", {
        level: 3,
        name: POLICE_LABELS.locatorsHeading.en,
      }),
    ).toBeTruthy();
  });
});
