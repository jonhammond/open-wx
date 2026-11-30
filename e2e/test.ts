import { readFileSync } from "node:fs";
import path from "node:path";
import { expect as baseExpect, test as base } from "@playwright/test";

export { expect, type Page } from "@playwright/test";

// Radar and basemap requests start in the browser, so MSW inside the Next
// server never sees them. Every spec imports `test` from here, which answers
// those hosts with `page.route`, so no run reaches the live services. A spec
// that needs another answer adds its own route; the newest route wins.
//
// The fixture also fails any spec whose page logs a Content-Security-Policy
// violation, so every spec doubles as a check of the header in next.config.ts.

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

/**
 * The recorded document with the `time` dimension listing `times` (ascending)
 * and the last of them as its default.
 */
export const capabilitiesWith = (times: string[]) =>
  capabilities.replace(
    /(<Dimension name="time" default=")[^"]*(" [^>]*>)[^<]*(<\/Dimension>)/,
    `$1${times.at(-1)}$2${times.join(",")}$3`,
  );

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
    const cspViolations: string[] = [];
    page.on("console", (message) => {
      if (message.text().includes("Content Security Policy")) {
        cspViolations.push(message.text());
      }
    });
    // Chrome reports some violations (a blocked `eval` inside try/catch) as a
    // DOM event only, with nothing in the console, so the event is relayed.
    await page.addInitScript(() => {
      document.addEventListener("securitypolicyviolation", (event) => {
        console.error(
          `Content Security Policy violation: ${event.violatedDirective} blocked ${event.blockedURI} in ${event.sourceFile}`,
        );
      });
    });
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
    baseExpect(cspViolations, "Content-Security-Policy violations").toEqual([]);
  },
});
