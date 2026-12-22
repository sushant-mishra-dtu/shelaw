import { readFileSync } from "node:fs";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { askRights, maskDetails, savedAnswer, savedAnswerFor } from "./api";
import { AskRights } from "./AskRights";
import { RightsPlan } from "./RightsPlan";
import { DISCLAIMER, NO_INFO, type RagResponse } from "./types";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const refusal: RagResponse = {
  status: "no_verified_information",
  message: NO_INFO,
  plan: null,
  citations: [],
  tags: [],
  urgency: "none",
  disclaimer: DISCLAIMER,
  source: "retrieval_only",
};

describe("rights plan screen", () => {
  it("shows every point with its source and the disclaimer", () => {
    const r = savedAnswer("dv_hindi");
    render(<RightsPlan response={r} />);
    expect(screen.getByTestId("disclaimer").textContent).toContain("This is legal information, not legal advice.");
    for (const item of [...r.plan!.rights, ...r.plan!.options, ...r.plan!.next_steps]) {
      const row = screen.getByText(item.text).closest("li")!;
      expect(within(row).getByText(item.citation_ids[0]!)).toBeTruthy();
      expect(row.querySelector("blockquote")!.textContent!.length).toBeGreaterThan(15);
    }
  });

  it("switches a saved answer to Hindi and keeps the citations", async () => {
    render(<RightsPlan response={savedAnswer("dv_hindi")} />);
    await userEvent.click(screen.getByRole("button", { name: "हिन्दी" }));
    expect(screen.getByRole("article").getAttribute("lang")).toBe("hi");
    expect(screen.getAllByText("PWDVA-18").length).toBeGreaterThan(0);
    expect(screen.getByTestId("disclaimer").textContent).toContain(DISCLAIMER);
  });

  it("shows the exact refusal with help numbers and no citations", () => {
    render(<RightsPlan response={refusal} />);
    expect(screen.getByTestId("refusal").textContent).toBe("I don't have verified information");
    for (const n of ["112", "181", "15100"]) expect(document.querySelector(`a[href="tel:${n}"]`)).toBeTruthy();
    expect(document.querySelector("blockquote")).toBeNull();
  });

  it("puts help numbers first in an emergency", () => {
    const { container } = render(<RightsPlan response={savedAnswer("emergency")} />);
    expect(container.querySelector("article")!.firstElementChild!.getAttribute("aria-label")).toBe("Help numbers");
  });
});

describe("asking", () => {
  it("masks contact details before sending", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(refusal)));
    vi.stubGlobal("fetch", fetchMock);
    await askRights({ query_en: "call 98765 43210 or a@b.co" });
    expect(JSON.parse(fetchMock.mock.calls[0]![1].body).query_en).toBe("call [NUMBER] or [EMAIL]");
    expect(maskDetails("section 18, 2 children, 5 lakh")).toBe("section 18, 2 children, 5 lakh");
  });

  it("falls back to a saved answer and says so when the service is down", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("offline")));
    render(<AskRights />);
    await userEvent.type(screen.getByLabelText(/What happened/), "My husband beats me");
    await userEvent.click(screen.getByRole("button", { name: "Show my rights" }));
    expect((await screen.findByRole("status")).textContent).toContain("not based on what you wrote");
    expect(savedAnswerFor("what is the weather")).toBeNull();
  });

  it("bundles the same checked answers as the service", () => {
    for (const name of ["dv_hindi", "posh_marathi", "emergency"]) {
      const read = (p: string) => readFileSync(p, "utf8");
      expect(read(`src/features/rights/cached/${name}.json`)).toBe(read(`../services/rag/cached/${name}.json`));
    }
  });
});
