import { expect, test } from "@playwright/test";

test("help numbers and guides open with no connection", async ({ page, context }) => {
  await page.goto("/emergency");
  await page.evaluate(async () => {
    await navigator.serviceWorker.ready;
    while (!(await caches.match("/guides/home.json"))) await new Promise((r) => setTimeout(r, 100));
  });
  await context.setOffline(true);
  await page.reload();
  await expect(page.locator('a[href="tel:112"]').first()).toBeVisible();
  await page.goto("/offline");
  await page.getByRole("button", { name: "Violence at home and dowry" }).click();
  await expect(page.getByRole("heading", { name: "Your rights" })).toBeVisible();
});

test("the calculator disguise survives a reload and opens with the passcode", async ({ page }) => {
  await page.goto("/safety");
  await page.getByLabel("New passcode", { exact: true }).fill("135790");
  await page.getByLabel("New passcode again").fill("135790");
  await page.getByRole("button", { name: "Set passcode" }).click();
  await expect(page.getByText("Your passcode is set.")).toBeVisible();
  await page.getByText("Calculator", { exact: true }).click();
  await page.reload();
  await expect(page).toHaveTitle("Calculator");
  for (const key of "135790=") await page.getByRole("button", { name: key === "=" ? "Equals" : key, exact: true }).click();
  await expect(page.getByRole("heading", { name: "Your safety" })).toBeVisible();
});

test("every check on the test page passes", async ({ page }) => {
  await page.goto("/safety/test");
  await page.evaluate(() => navigator.serviceWorker.ready.then(() => undefined));
  await page.getByRole("button", { name: "Run the checks" }).click();
  await expect(page.getByRole("button", { name: "Run the checks" })).toBeEnabled({ timeout: 30_000 });
  await expect(page.getByText("Fail", { exact: true })).toHaveCount(0);
  await page.getByRole("button", { name: "Erase and show the result" }).click();
  await expect(page.getByText(/^Pass\. Nothing is left/)).toBeVisible({ timeout: 15_000 });
});

test("the home page never shows behind a disguised icon", async ({ page }) => {
  for (const [as, title] of [["calculator", "Calculator"], ["notes", "Notes"]] as const) {
    await page.goto("/emergency");
    await page.evaluate(() => localStorage.clear());
    await page.goto(`/?as=${as}`);
    await expect(page).toHaveTitle(title);
    await expect(page.getByRole("heading", { name: "SheLaw" })).toBeHidden();
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "SheLaw" })).toBeHidden();
  }
});
