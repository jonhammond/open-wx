import { HONOLULU_LAT, NO_RADAR_LAT } from "./mocks/handlers";
import {
  capabilitiesAt,
  expect,
  RECORDED_FRAME,
  test,
  WMS_HOST,
  type Page,
} from "./test";

// The mocked location is in America/Chicago, and the recorded newest frame is
// 2026-11-30T00:13:57Z, which is 6:13 PM CST. The browser's clock is set just
// after that frame, so the label does not depend on when the run happens.

const NEXT_FRAME = "2026-11-30T00:15:58Z";

const radar = (page: Page) =>
  page.getByRole("region", { name: "Radar", exact: true });
const map = (page: Page) =>
  page.getByRole("region", { name: "Radar map centered on Mock City, KS" });

/** The query of each tile request the page makes, oldest first. */
function tileRequests(page: Page): URLSearchParams[] {
  const seen: URLSearchParams[] = [];
  page.on("request", (request) => {
    const { searchParams } = new URL(request.url());
    if (searchParams.get("request") === "GetMap") seen.push(searchParams);
  });
  return seen;
}

/** Answers the frame-time lookup with whatever `time()` names at that moment. */
const serveFrame = (page: Page, time: () => string) =>
  page.route(/request=GetCapabilities/, (route) =>
    route.fulfill({
      headers: { "access-control-allow-origin": "*" },
      contentType: "text/xml",
      body: capabilitiesAt(time()),
    }),
  );

test.describe("the radar map", () => {
  // Neither the browser's zone nor the server's is the location's.
  test.use({ timezoneId: "Europe/Berlin" });

  test("is labeled with the capture time of the frame its tiles request", async ({
    page,
  }) => {
    await page.clock.setFixedTime("2026-11-30T00:16:00Z");
    const tiles = tileRequests(page);
    await page.goto("/?q=40.02,-95.02");

    await expect(radar(page)).toContainText("Radar at 6:13 PM CST");
    await expect(radar(page)).not.toContainText("delayed");
    await expect(map(page)).toBeVisible();
    await expect.poll(() => tiles.length).toBeGreaterThan(0);
    expect(new Set(tiles.map((tile) => tile.get("TIME")))).toEqual(
      new Set([RECORDED_FRAME]),
    );
    expect(tiles[0].get("layers")).toBe("conus_bref_qcd");
  });

  test("moves to a newer frame when the next check finds one", async ({
    page,
  }) => {
    let newest = RECORDED_FRAME;
    await serveFrame(page, () => newest);
    await page.clock.install({ time: "2026-11-30T00:16:00Z" });
    const tiles = tileRequests(page);
    await page.goto("/?q=40.03,-95.03");

    await expect(radar(page)).toContainText("Radar at 6:13 PM CST");
    await expect.poll(() => tiles.length).toBeGreaterThan(0);

    // An unchanged frame asks for nothing new.
    await page.clock.fastForward("01:00");
    await expect(radar(page)).toContainText("Radar at 6:13 PM CST");
    const before = tiles.length;

    newest = NEXT_FRAME;
    await page.clock.fastForward("01:00");
    await expect(radar(page)).toContainText("Radar at 6:15 PM CST");
    await expect.poll(() => tiles.length).toBeGreaterThan(before);
    expect(
      new Set(tiles.slice(before).map((tile) => tile.get("TIME"))),
    ).toEqual(new Set([NEXT_FRAME]));
  });

  test("says so when the newest frame is more than 15 minutes old", async ({
    page,
  }) => {
    await page.clock.setFixedTime("2026-11-30T00:40:00Z");
    await page.goto("/?q=40.04,-95.04");

    await expect(radar(page)).toContainText("Radar at 6:13 PM CST, delayed");
  });

  test("still draws, labeled Latest radar, when the frame time cannot be read", async ({
    page,
  }) => {
    await page.route(/request=GetCapabilities/, (route) =>
      route.fulfill({ status: 503, body: "Service Unavailable" }),
    );
    const tiles = tileRequests(page);
    await page.goto("/?q=40.05,-95.05");

    await expect(radar(page)).toContainText("Latest radar");
    await expect(radar(page)).not.toContainText("Radar at");
    await expect(map(page)).toBeVisible();
    await expect.poll(() => tiles.length).toBeGreaterThan(0);
    expect(tiles.every((tile) => !tile.has("TIME") && tile.has("refresh"))).toBe(
      true,
    );
  });

  test("keeps the radar layer when the basemap follows a color scheme change", async ({
    page,
  }) => {
    await page.clock.setFixedTime("2026-11-30T00:16:00Z");
    const styles: string[] = [];
    page.on("request", (request) => {
      if (request.url().includes("/styles/")) styles.push(request.url());
    });
    const tiles = tileRequests(page);
    await page.emulateMedia({ colorScheme: "light" });
    await page.goto("/?q=40.07,-95.07");

    await expect.poll(() => tiles.length).toBeGreaterThan(0);
    expect(styles).toEqual(["https://tiles.openfreemap.org/styles/positron"]);
    const before = tiles.length;

    await page.emulateMedia({ colorScheme: "dark" });
    await expect
      .poll(() => styles)
      .toContain("https://tiles.openfreemap.org/styles/dark");
    await expect.poll(() => tiles.length).toBeGreaterThan(before);
    expect(tiles.at(-1)?.get("TIME")).toBe(RECORDED_FRAME);
  });

  test("gives way to the station loop in a browser without WebGL", async ({
    page,
  }) => {
    await page.addInitScript(() => {
      HTMLCanvasElement.prototype.getContext = () => null;
    });
    await page.goto("/?q=40.06,-95.06");

    await expect(radar(page).getByRole("img")).toHaveAttribute(
      "src",
      "https://radar.weather.gov/ridge/standard/KTWX_loop.gif",
    );
    await expect(map(page)).toHaveCount(0);
    await expect(radar(page)).not.toContainText("Latest radar");
  });
});

test("a location outside every mosaic gets the station loop, not the map", async ({
  page,
}) => {
  let wmsRequests = 0;
  await page.route(WMS_HOST, (route) => {
    wmsRequests += 1;
    return route.abort();
  });
  await page.goto(`/?q=${HONOLULU_LAT},-157.9`);

  const loop = radar(page).getByRole("img");
  await expect(loop).toHaveAttribute(
    "src",
    "https://radar.weather.gov/ridge/standard/KTWX_loop.gif",
  );
  await expect(loop).toHaveAccessibleName(/radar loop around Mock City, KS/);
  await expect(radar(page)).toContainText("NWS radar loop from station KTWX");
  await expect(radar(page).locator("canvas")).toHaveCount(0);
  expect(wmsRequests).toBe(0);
});

test("a point with no radar station outside every mosaic says so", async ({
  page,
}) => {
  await page.goto(`/?q=${NO_RADAR_LAT},-100`);

  await expect(radar(page)).toContainText("No radar for this point.");
  await expect(radar(page).getByRole("img")).toHaveCount(0);
  await expect(radar(page).locator("canvas")).toHaveCount(0);
});

test("a Hawaii location gets the map, with tiles from the Hawaii mosaic", async ({
  page,
}) => {
  const tiles = tileRequests(page);
  await page.goto("/?q=21.31,-157.86");

  await expect(map(page)).toBeVisible();
  await expect.poll(() => tiles.length).toBeGreaterThan(0);
  expect(tiles[0].get("layers")).toBe("hawaii_bref_qcd");
  await expect(radar(page).getByRole("img")).toHaveCount(0);
});
