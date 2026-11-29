import { expect, test } from "@playwright/test";

test("home page renders the shell", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("link", { name: "open-wx" })).toBeVisible();
  await expect(page.getByRole("search")).toBeVisible();
});

// No spec for the `fetch` cache: MSW replaces global fetch above the layer
// where Next applies it, so mocked responses are never fetch-cached.
