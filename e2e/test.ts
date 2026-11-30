import { readFileSync } from "node:fs";
import path from "node:path";
import { test as base } from "@playwright/test";

export { expect, type Page } from "@playwright/test";

// Radar and basemap requests start in the browser, so MSW inside the Next
// server never sees them. Every spec imports `test` from here, which answers
// those hosts with `page.route`, so no run reaches the live services. A spec
// that needs another answer adds its own route; the newest route wins.

export const WMS_HOST = "https://opengeo.ncep.noaa.gov/**";
export const BASEMAP_HOST = "https://tiles.openfreemap.org/**";
export const LOOP_HOST = "https://radar.weather.gov/**";

/** The newest frame in the recorded `GetCapabilities` document. */
export const RECORDED_FRAME = "2026-11-30T00:13:57Z";

const capabilities = readFileSync(
  path.join(__dirname, "mocks/fixtures/radar/capabilities.xml"),
  "utf8",
);

/** The recorded document naming another newest frame. */
export const capabilitiesAt = (time: string) =>
  capabilities.replace(`default="${RECORDED_FRAME}"`, `default="${time}"`);

const CORS = { "access-control-allow-origin": "*" };

const BLANK_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==",
  "base64",
);
const BLANK_GIF = Buffer.from(
  "R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7",
  "base64",
);

export const test = base.extend({
  page: async ({ page }, run) => {
    // An empty style: the map loads and draws the radar layer over nothing.
    await page.route(BASEMAP_HOST, (route) =>
      route.fulfill({
        headers: CORS,
        json: { version: 8, sources: {}, layers: [] },
      }),
    );
    await page.route(WMS_HOST, (route) => {
      const { searchParams } = new URL(route.request().url());
      return searchParams.get("request") === "GetCapabilities"
        ? route.fulfill({
            headers: CORS,
            contentType: "text/xml",
            body: capabilities,
          })
        : route.fulfill({
            headers: CORS,
            contentType: "image/png",
            body: BLANK_PNG,
          });
    });
    await page.route(LOOP_HOST, (route) =>
      route.fulfill({ contentType: "image/gif", body: BLANK_GIF }),
    );
    await run(page);
  },
});
