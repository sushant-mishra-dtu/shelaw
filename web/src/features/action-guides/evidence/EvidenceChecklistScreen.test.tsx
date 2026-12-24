import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { evidenceChecklist } from "../content";
import type { ExplainerItem, Lang } from "../content/types";
import { UI_LABELS } from "../shared/labels";
import { EvidenceChecklistScreen } from "./EvidenceChecklistScreen";
import { filterGroups } from "./filterGroups";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const checklist = evidenceChecklist;

function expectBadge(scope: ParentNode, sourceKey: string) {
  const source = checklist.sources[sourceKey];
  expect(source, `source ${sourceKey}`).toBeDefined();
  const badge = scope.querySelector<HTMLElement>(
    `[data-source-badge="${sourceKey}"]`,
  );
  expect(badge, `badge for ${sourceKey}`).not.toBeNull();
  if (source!.url === null) {
    expect(badge!.tagName).toBe("SPAN");
    expect(badge!.textContent).toContain(source!.title);
    expect(badge!.getAttribute("lang")).toBe("en");
  } else {
    expect(badge!.tagName).toBe("A");
    expect(badge!.textContent).toContain(sourceKey);
    expect(badge!.getAttribute("href")).toBe(`#source-${sourceKey}`);
  }
}

function expectSourceCard(container: HTMLElement, sourceKey: string, lang: Lang) {
  const source = checklist.sources[sourceKey]!;
  const card = container.querySelector<HTMLElement>(
    `[data-source-card="${sourceKey}"]`,
  );
  expect(card, `source card ${sourceKey}`).not.toBeNull();
  expect(card!.textContent).toContain(source.title);
  expect(card!.textContent).toContain(source.checked);
  if (source.note) expect(card!.textContent).toContain(source.note);

  const englishTitle = Array.from(
    card!.querySelectorAll<HTMLElement>('[lang="en"]'),
  ).find((element) => element.textContent?.includes(source.title));
  expect(englishTitle, `English source title for ${sourceKey}`).toBeTruthy();

  const links = within(card!).queryAllByRole("link");
  if (source.url) {
    const link = within(card!).getByRole("link", {
      name: UI_LABELS.readOnIndiaCode[lang],
    });
    expect(link.getAttribute("href")).toBe(source.url);
    expect(link.getAttribute("target")).toBe("_blank");
    expect(link.getAttribute("rel")).toBe("noreferrer noopener");
    expect(link.getAttribute("referrerpolicy")).toBe("no-referrer");
  } else {
    expect(links.length).toBe(0);
  }
}

function expectExplainer(
  item: HTMLElement | null,
  content: ExplainerItem,
  lang: Lang,
) {
  expect(item).not.toBeNull();
  expect(item!.textContent).toContain(content.text[lang]);
  expect(item!.textContent).toContain(content.why[lang]);
  expect(item!.textContent).toContain(`${UI_LABELS.why[lang]}:`);
  expectBadge(item!, content.source);
}

function expectAllContent(container: HTMLElement, lang: Lang) {
  expect(
    screen.getByRole("heading", { level: 1, name: checklist.title[lang] }),
  ).toBeTruthy();
  expect(screen.getByTestId("disclaimer").textContent).toContain(
    checklist.disclaimer[lang],
  );

  const note = screen.getByTestId("note");
  expect(note.textContent).toContain(checklist.note.text[lang]);
  expectBadge(note, checklist.note.source);

  for (const label of [
    UI_LABELS.checklist,
    UI_LABELS.packaging,
    UI_LABELS.safety,
    UI_LABELS.sources,
  ]) {
    expect(screen.getByRole("heading", { level: 2, name: label[lang] })).toBeTruthy();
  }

  for (const group of checklist.groups) {
    const groupEl = container.querySelector<HTMLElement>(
      `[data-group-id="${group.id}"]`,
    );
    expect(groupEl, `group ${group.id}`).not.toBeNull();
    expect(
      within(groupEl!).getByRole("heading", { level: 3, name: group.title[lang] }),
    ).toBeTruthy();
    for (const item of group.items) {
      expectExplainer(
        groupEl!.querySelector<HTMLElement>(`[data-item-id="${item.id}"]`),
        item,
        lang,
      );
    }
  }

  for (const item of checklist.packaging) {
    expectExplainer(
      container.querySelector<HTMLElement>(
        `[data-packaging-id="${item.id}"]`,
      ),
      item,
      lang,
    );
  }

  checklist.safety.forEach((item, index) => {
    const safety = container.querySelector<HTMLElement>(
      `[data-safety-index="${index}"]`,
    );
    expect(safety).not.toBeNull();
    expect(safety!.textContent).toContain(item.text[lang]);
    expectBadge(safety!, item.source);
  });

  for (const sourceKey of Object.keys(checklist.sources)) {
    expectSourceCard(container, sourceKey, lang);
  }
}

describe("EvidenceChecklistScreen", () => {
  it("renders every canonical checklist item, packaging tip, safety note and source in English", () => {
    const { container } = render(<EvidenceChecklistScreen />);
    expectAllContent(container, "en");
    expect(
      screen.getByRole("button", { name: "English" }).getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("renders all legal content in Hindi and keeps English-only source metadata marked", async () => {
    const user = userEvent.setup();
    const { container } = render(<EvidenceChecklistScreen />);

    await user.click(screen.getByRole("button", { name: "हिन्दी" }));

    expect(container.querySelector("main")?.getAttribute("lang")).toBe("hi");
    expect(
      screen.getByRole("button", { name: "हिन्दी" }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      screen.queryByRole("heading", { level: 1, name: checklist.title.en }),
    ).toBeNull();
    expectAllContent(container, "hi");

    await user.click(screen.getByRole("button", { name: "English" }));
    expect(
      screen.getByRole("heading", { level: 1, name: checklist.title.en }),
    ).toBeTruthy();
  });

  it("filters groups by active tags and hides sources used only by hidden groups", () => {
    const { container } = render(<EvidenceChecklistScreen activeTags={["POSH"]} />);
    const visibleGroups = Array.from(
      container.querySelectorAll<HTMLElement>("[data-group-id]"),
    ).map((element) => element.getAttribute("data-group-id"));
    expect(visibleGroups).toEqual(["digital", "workplace", "people"]);

    expect(container.querySelector('[data-group-id="injury"]')).toBeNull();
    expect(container.querySelector('[data-group-id="dowry_money"]')).toBeNull();
    expect(container.querySelector('[data-item-id="see_doctor"]')).toBeNull();
    expect(container.querySelector('[data-item-id="medical_duty"]')).toBeNull();
    expect(container.querySelector('[data-item-id="work_diary"]')).not.toBeNull();

    expect(container.querySelector('[data-source-card="PWDVA-7"]')).toBeNull();
    expect(container.querySelector('[data-source-card="GUIDANCE"]')).not.toBeNull();

    expect(screen.getByText(checklist.note.text.en)).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: UI_LABELS.packaging.en })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: UI_LABELS.safety.en })).toBeTruthy();
  });

  it("shows every group when active tags are empty and handles several tags without duplicates", () => {
    const all = filterGroups(checklist.groups, []);
    expect(all.map((group) => group.id)).toEqual(
      checklist.groups.map((group) => group.id),
    );

    const { container, rerender } = render(<EvidenceChecklistScreen activeTags={[]} />);
    expect(container.querySelectorAll("[data-group-id]").length).toBe(
      checklist.groups.length,
    );

    rerender(
      <EvidenceChecklistScreen activeTags={["POSH", "dowry", "POSH"]} />,
    );
    const ids = Array.from(
      container.querySelectorAll<HTMLElement>("[data-group-id]"),
    ).map((element) => element.getAttribute("data-group-id"));
    expect(ids).toEqual(["digital", "dowry_money", "workplace", "people"]);
    expect(container.querySelectorAll('[data-group-id="people"]').length).toBe(1);
  });

  it("shows an empty state when no group matches and keeps general sections visible", async () => {
    const user = userEvent.setup();
    const { container } = render(
      <EvidenceChecklistScreen activeTags={["not_a_real_tag"]} />,
    );

    expect(container.querySelectorAll("[data-group-id]").length).toBe(0);
    expect(screen.getByTestId("empty-groups").textContent).toContain(
      UI_LABELS.emptyGroups.en,
    );
    expect(screen.getByTestId("disclaimer").textContent).toContain(
      checklist.disclaimer.en,
    );
    expect(screen.getByRole("heading", { level: 2, name: UI_LABELS.packaging.en })).toBeTruthy();
    expect(screen.getByRole("heading", { level: 2, name: UI_LABELS.safety.en })).toBeTruthy();
    expect(container.querySelector('[data-source-card="GUIDANCE"]')).not.toBeNull();
    expect(container.querySelector('[data-source-card="PWDVA-7"]')).toBeNull();
    for (const item of checklist.packaging) {
      expect(container.querySelector(`[data-packaging-id="${item.id}"]`)).not.toBeNull();
    }
    checklist.safety.forEach((_item, index) => {
      expect(container.querySelector(`[data-safety-index="${index}"]`)).not.toBeNull();
    });

    await user.click(screen.getByRole("button", { name: "हिन्दी" }));
    expect(screen.getByTestId("empty-groups").textContent).toContain(
      UI_LABELS.emptyGroups.hi,
    );
  });

  it("does not call fetch, write to Web Storage, or log to the console", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const user = userEvent.setup();

    render(<EvidenceChecklistScreen />);
    await user.click(screen.getByRole("button", { name: "हिन्दी" }));

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });
});
