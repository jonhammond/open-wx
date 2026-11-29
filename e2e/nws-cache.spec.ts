import { expect, test } from "@playwright/test";
import { FLAKY_LAT, OUTSIDE_COVERAGE } from "./mocks/handlers";

// The mock answers the first two /points requests for this coordinate with a
// 500 and reports the request count as grid x from then on.
test("a getPoint call that throws stores nothing; a successful one is cached", async ({
  page,
}, testInfo) => {
  // The server keeps its cache and request counts, so a retry needs a fresh key.
  const lon = -100 - testInfo.retry;
  const result = page.getByTestId("point");

  // Request 1 and its retry (2) both fail, so the call throws.
  await page.goto(`/probe/point?lat=${FLAKY_LAT}&lon=${lon}`);
  await expect(result).toHaveText("threw");

  // The failure was not stored: this load reaches upstream again (request 3).
  await page.reload();
  await expect(result).toHaveText("ok grid-x=3");

  // The success was stored: no fourth request.
  await page.reload();
  await expect(result).toHaveText("ok grid-x=3");
});

test("getPoint returns outside-coverage as a value, not an error", async ({
  page,
}) => {
  const { lat, lon } = OUTSIDE_COVERAGE;
  await page.goto(`/probe/point?lat=${lat}&lon=${lon}`);
  await expect(page.getByTestId("point")).toHaveText("outside-coverage");
});
