import "fake-indexeddb/auto";
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { keyring } from "@/features/safety/crypto";
import { SafetyRoot } from "@/features/safety/SafetyRoot";
import { coverUp, refreshSafety, uncover } from "@/features/safety/settings";
import HomePage from "./page";

vi.mock("next/navigation", () => ({ usePathname: () => "/" }));

afterEach(() => {
  cleanup();
  keyring.lock();
  localStorage.clear();
  uncover();
  document.head.innerHTML = "";
  history.replaceState(null, "", "/");
});

const open = (address: string) => {
  history.replaceState(null, "", address);
  act(() => {
    coverUp();
    refreshSafety();
  });
  render(
    <SafetyRoot>
      <HomePage />
    </SafetyRoot>,
  );
};
// Hidden pages stay in memory, so this asks what a person can see.
const seen = () => screen.queryByRole("heading", { name: "SheLaw" });

describe("home page", () => {
  it("links to every part of the app", () => {
    open("/");
    expect(seen()).toBeTruthy();
    const links = screen.getAllByRole("link").map((a) => a.getAttribute("href"));
    expect(links).toEqual(expect.arrayContaining(["/voice", "/rights", "/emergency", "/safety", "/portal", "/channels"]));
  });

  it.each([
    ["calculator", "Calculator"],
    ["notes", "Notes"],
  ])("never shows behind the %s icon, on the first start or later", (disguise, title) => {
    open(`/?as=${disguise}`);
    expect(seen()).toBeNull();
    expect(document.title).toBe(title);
    cleanup();
    open("/");
    expect(seen()).toBeNull();
  });

  it("stays behind the lock until the passcode is typed", async () => {
    await keyring.setPasscode("135790");
    open("/");
    expect(seen()).toBeNull();
    await userEvent.type(screen.getByLabelText("Passcode"), "135790{Enter}");
    await waitFor(() => expect(seen()).toBeTruthy());
  });
});
