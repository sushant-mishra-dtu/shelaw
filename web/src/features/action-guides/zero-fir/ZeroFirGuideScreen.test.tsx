import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { zeroFirGuide } from "../content";
import type { Lang, LocalizedText } from "../content/types";
import { UI_LABELS } from "../shared/labels";
import { ZeroFirGuideScreen } from "./ZeroFirGuideScreen";

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const guide = zeroFirGuide;

function expectBadge(scope: ParentNode, sourceKey: string) {
  const source = guide.sources[sourceKey];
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
  const source = guide.sources[sourceKey]!;
  const card = container.querySelector<HTMLElement>(
    `[data-source-card="${sourceKey}"]`,
  );
  expect(card, `source card ${sourceKey}`).not.toBeNull();
  expect(card!.textContent).toContain(source.title);
  expect(card!.textContent).toContain(source.checked);
  if (source.note) expect(card!.textContent).toContain(source.note);

  const englishTitle = Array.from(card!.querySelectorAll<HTMLElement>('[lang="en"]')).find(
    (element) => element.textContent?.includes(source.title),
  );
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

function expectSourcedItem(
  item: HTMLElement | null,
  text: LocalizedText,
  sourceKey: string,
  lang: Lang,
) {
  expect(item).not.toBeNull();
  expect(item!.textContent).toContain(text[lang]);
  expectBadge(item!, sourceKey);
}

function expectAllContent(container: HTMLElement, lang: Lang) {
  expect(screen.getByRole("heading", { level: 1, name: guide.title[lang] })).toBeTruthy();
  expect(screen.getByTestId("disclaimer").textContent).toContain(
    guide.disclaimer[lang],
  );

  const danger = screen.getByTestId("danger-warning");
  expectSourcedItem(danger, guide.danger.text, guide.danger.source, lang);

  const summary = screen.getByTestId("summary");
  expectSourcedItem(summary, guide.summary.text, guide.summary.source, lang);

  for (const [label, key] of [
    [UI_LABELS.steps, "steps-heading"],
    [UI_LABELS.rights, "rights-heading"],
    [UI_LABELS.ifRefused, "refused-heading"],
    [UI_LABELS.bring, "bring-heading"],
  ] as const) {
    expect(screen.getByRole("heading", { level: 2, name: label[lang] })).toBeTruthy();
    expect(document.getElementById(key)).toBeTruthy();
  }

  for (const step of guide.steps) {
    expectSourcedItem(
      container.querySelector<HTMLElement>(`[data-step-id="${step.id}"]`),
      step.text,
      step.source,
      lang,
    );
  }
  guide.rights.forEach((item, index) => {
    expectSourcedItem(
      container.querySelector<HTMLElement>(`[data-item="rights-${index}"]`),
      item.text,
      item.source,
      lang,
    );
  });
  guide.if_refused.forEach((item, index) => {
    expectSourcedItem(
      container.querySelector<HTMLElement>(`[data-item="if-refused-${index}"]`),
      item.text,
      item.source,
      lang,
    );
  });
  guide.bring.forEach((item, index) => {
    expectSourcedItem(
      container.querySelector<HTMLElement>(`[data-item="bring-${index}"]`),
      item.text,
      item.source,
      lang,
    );
  });

  for (const sourceKey of Object.keys(guide.sources)) {
    expectSourceCard(container, sourceKey, lang);
  }
}

describe("ZeroFirGuideScreen", () => {
  it("renders every canonical zero-fir item, source, link and disclaimer in English", () => {
    const { container } = render(<ZeroFirGuideScreen />);
    expectAllContent(container, "en");

    expect(screen.getByRole("heading", { level: 2, name: UI_LABELS.sources.en })).toBeTruthy();
    expect(
      screen.getByRole("button", { name: "English" }).getAttribute("aria-pressed"),
    ).toBe("true");
  });

  it("renders every legal statement in Hindi and keeps English-only source metadata marked", async () => {
    const user = userEvent.setup();
    const { container } = render(<ZeroFirGuideScreen />);

    await user.click(screen.getByRole("button", { name: "हिन्दी" }));

    expect(container.querySelector("main")?.getAttribute("lang")).toBe("hi");
    expect(
      screen.getByRole("button", { name: "हिन्दी" }).getAttribute("aria-pressed"),
    ).toBe("true");
    expect(
      screen.queryByRole("heading", { level: 1, name: guide.title.en }),
    ).toBeNull();
    expectAllContent(container, "hi");

    await user.click(screen.getByRole("button", { name: "English" }));
    expect(
      screen.getByRole("heading", { level: 1, name: guide.title.en }),
    ).toBeTruthy();
  });

  it("does not call fetch, write to Web Storage, or log to the console", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    const setItem = vi.spyOn(Storage.prototype, "setItem");
    const error = vi.spyOn(console, "error").mockImplementation(() => undefined);
    const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
    const user = userEvent.setup();

    render(<ZeroFirGuideScreen />);
    await user.click(screen.getByRole("button", { name: "हिन्दी" }));

    expect(fetchSpy).not.toHaveBeenCalled();
    expect(setItem).not.toHaveBeenCalled();
    expect(error).not.toHaveBeenCalled();
    expect(warn).not.toHaveBeenCalled();
  });
});
