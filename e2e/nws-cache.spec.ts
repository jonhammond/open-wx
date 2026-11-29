import { expect, test } from "@playwright/test";
import { FLAKY_LAT, OUTSIDE_COVERAGE } from "./mocks/handlers";

// The mock answers the first two /points requests for this coordinate with a
// 500 and reports the request count as the city name from then on.
test("a getPoint call that throws stores nothing; a successful one is cached", async ({
  page,
}, testInfo) => {
  // The server keeps its cache and request counts, so a retry needs a fresh key.
  const lon = -100 - testInfo.retry;
  const heading = page.getByRole("heading", { level: 1 });

  // Request 1 and its retry (2) both fail, so the call throws.
  await page.goto(`/?q=${FLAKY_LAT},${lon}`);
  await expect(heading).toHaveText("This location could not be loaded");

  // The failure was not stored: the retry reaches upstream again (request 3).
  await page.getByRole("button", { name: "Try again" }).click();
  await expect(heading).toHaveText("Request 3, KS");

  // The success was stored: no fourth request.
  await page.reload();
  await expect(heading).toHaveText("Request 3, KS");
});

test("getPoint returns outside-coverage as a value, not an error", async ({
  page,
}) => {
  const { lat, lon } = OUTSIDE_COVERAGE;
  await page.goto(`/?q=${lat},${lon}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    `${lat}, ${lon} is outside the forecast area`,
  );
});
