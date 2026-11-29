import { expect, test } from "@playwright/test";
import { MOCK_GRID_ID } from "./mocks/handlers";

test("home page renders the shell", async ({ page }) => {
  await page.goto("/");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("open-wx");
});

test("a server-side upstream fetch is served by MSW", async ({ page }) => {
  await page.goto("/probe");
  await expect(page.getByTestId("upstream-status")).toHaveText("200");
  await expect(page.getByTestId("upstream-grid")).toHaveText(MOCK_GRID_ID);
});

test("a 'use cache: remote' value is reused across requests", async ({
  page,
}) => {
  await page.goto("/probe");
  const first = await page.getByTestId("cached-at").textContent();
  expect(first).toMatch(/^\d{4}-\d{2}-\d{2}T/);

  await page.reload();
  await expect(page.getByTestId("cached-at")).toHaveText(first!);
});

test("an unstable_cache value is reused across requests", async ({ page }) => {
  await page.goto("/probe");
  const first = await page.getByTestId("unstable-cached-at").textContent();
  expect(first).toMatch(/^\d{4}-\d{2}-\d{2}T/);

  await page.reload();
  await expect(page.getByTestId("unstable-cached-at")).toHaveText(first!);
});

// No spec for the `fetch` cache: MSW replaces global fetch above the layer
// where Next applies it, so mocked responses are never fetch-cached. That
// cache is checked against live upstream on /probe instead.
