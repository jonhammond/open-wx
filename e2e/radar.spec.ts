import { HONOLULU_LAT, NO_RADAR_LAT } from "./mocks/handlers";
import {
  capabilitiesAt,
  capabilitiesWith,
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

// The ten frames of the recorded loop: the last frame of each 6-minute slot of
// the clock from 23:18 to 00:12 UTC, then the newest as the document names it.
const LOOP_TIMES = [
  "2026-11-29T23:22:04.000Z",
  "2026-11-29T23:28:01.000Z",
  "2026-11-29T23:34:17.000Z",
  "2026-11-29T23:40:11.000Z",
  "2026-11-29T23:46:11.000Z",
  "2026-11-29T23:52:00.000Z",
  "2026-11-29T23:57:59.000Z",
  "2026-11-30T00:04:16.000Z",
  "2026-11-30T00:09:54.000Z",
  RECORDED_FRAME,
];

const playButton = (page: Page) =>
  page.getByRole("button", { name: "Play radar loop" });
const slider = (page: Page) =>
  page.getByRole("slider", { name: "Radar frame" });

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

  test("offers a paused loop that has requested only the newest frame", async ({
    page,
  }) => {
    await page.clock.setFixedTime("2026-11-30T00:16:00Z");
    const tiles = tileRequests(page);
    await page.goto("/?q=40.08,-95.08");

    await expect(playButton(page)).toHaveAttribute("aria-pressed", "false");
    await expect(slider(page)).toHaveAttribute("max", "9");
    await expect(slider(page)).toHaveValue("9");
    await expect(slider(page)).toHaveAttribute(
      "aria-valuetext",
      "Radar at 6:13 PM CST",
    );
    await expect.poll(() => tiles.length).toBeGreaterThan(0);
    expect(new Set(tiles.map((tile) => tile.get("TIME")))).toEqual(
      new Set([RECORDED_FRAME]),
    );
  });

  test("Play requests all ten loop frames and moves off the newest", async ({
    page,
  }) => {
    await page.clock.setFixedTime("2026-11-30T00:16:00Z");
    const tiles = tileRequests(page);
    await page.goto("/?q=40.09,-95.09");
    await expect(slider(page)).toHaveValue("9");

    await playButton(page).click();
    await expect(playButton(page)).toHaveAttribute("aria-pressed", "true");
    await expect
      .poll(() => new Set(tiles.map((tile) => tile.get("TIME"))))
      .toEqual(new Set(LOOP_TIMES));
    await expect.poll(() => slider(page).inputValue()).not.toBe("9");
  });

  test("Pause leaves the frame and its label where they are", async ({
    page,
  }) => {
    await page.clock.setFixedTime("2026-11-30T00:16:00Z");
    await page.goto("/?q=40.10,-95.10");
    await expect(slider(page)).toHaveValue("9");

    await playButton(page).click();
    await expect.poll(() => slider(page).inputValue()).not.toBe("9");
    await playButton(page).click();
    await expect(playButton(page)).toHaveAttribute("aria-pressed", "false");

    const value = await slider(page).inputValue();
    const text = await slider(page).getAttribute("aria-valuetext");
    await expect(radar(page)).toContainText(text ?? "");
    await page.waitForTimeout(1000);
    await expect(slider(page)).toHaveValue(value);
    await expect(slider(page)).toHaveAttribute("aria-valuetext", text ?? "");
    await expect(radar(page)).toContainText(text ?? "");
  });

  test("scrubbing shows and requests a frame without playing", async ({
    page,
  }) => {
    await page.clock.setFixedTime("2026-11-30T00:16:00Z");
    const tiles = tileRequests(page);
    await page.goto("/?q=40.11,-95.11");
    await expect(slider(page)).toHaveValue("9");

    await slider(page).fill("0");
    await expect(radar(page)).toContainText("Radar at 5:22 PM CST");
    await expect(slider(page)).toHaveAttribute(
      "aria-valuetext",
      "Radar at 5:22 PM CST",
    );
    await expect(playButton(page)).toHaveAttribute("aria-pressed", "false");
    await expect
      .poll(() => tiles.some((tile) => tile.get("TIME") === LOOP_TIMES[0]))
      .toBe(true);
    await expect(map(page)).toBeVisible();

    await slider(page).fill("9");
    await expect(radar(page)).toContainText("Radar at 6:13 PM CST");
    await expect(slider(page)).toHaveAttribute(
      "aria-valuetext",
      "Radar at 6:13 PM CST",
    );
  });

  test("the label follows the frame the slider is on", async ({ page }) => {
    await page.route(/request=GetCapabilities/, (route) =>
      route.fulfill({
        headers: { "access-control-allow-origin": "*" },
        contentType: "text/xml",
        body: capabilitiesWith([
          "2026-11-30T00:00:30.000Z",
          "2026-11-30T00:07:10.000Z",
          "2026-11-30T00:13:57.000Z",
        ]),
      }),
    );
    await page.clock.setFixedTime("2026-11-30T00:16:00Z");
    await page.goto("/?q=40.12,-95.12");
    await expect(slider(page)).toHaveAttribute("max", "2");

    for (const [value, label] of [
      ["0", "Radar at 6:00 PM CST"],
      ["1", "Radar at 6:07 PM CST"],
      ["2", "Radar at 6:13 PM CST"],
    ]) {
      await slider(page).fill(value);
      await expect(radar(page)).toContainText(label);
      await expect(slider(page)).toHaveAttribute("aria-valuetext", label);
    }
  });

  test("stops playing when the radar leaves the screen", async ({ page }) => {
    await page.clock.setFixedTime("2026-11-30T00:16:00Z");
    await page.goto("/?q=40.13,-95.13");
    await expect(slider(page)).toHaveValue("9");

    await playButton(page).click();
    await expect(playButton(page)).toHaveAttribute("aria-pressed", "true");
    await expect.poll(() => slider(page).inputValue()).not.toBe("9");

    await map(page).evaluate((element) => {
      window.scrollBy(0, element.getBoundingClientRect().bottom + 200);
    });
    await expect(playButton(page)).toHaveAttribute("aria-pressed", "false");
    await expect(radar(page)).toContainText("Radar at 6:13 PM CST");
    await expect(slider(page)).toHaveValue("9");
  });

  test("moving the map with the loop paused requests only the frame on screen", async ({
    page,
  }) => {
    await page.clock.setFixedTime("2026-11-30T00:16:00Z");
    const tiles = tileRequests(page);
    await page.goto("/?q=40.14,-95.14");
    await expect(slider(page)).toHaveValue("9");

    await playButton(page).click();
    await expect.poll(() => slider(page).inputValue()).not.toBe("9");
    await playButton(page).click();
    await expect(playButton(page)).toHaveAttribute("aria-pressed", "false");
    const value = await slider(page).inputValue();
    const text = await slider(page).getAttribute("aria-valuetext");
    const before = tiles.length;

    await page.getByRole("button", { name: "Zoom in" }).click();
    await expect.poll(() => tiles.length).toBeGreaterThan(before);
    await expect(slider(page)).toHaveValue(value);
    await expect(slider(page)).toHaveAttribute("aria-valuetext", text ?? "");
    await expect(radar(page)).toContainText(text ?? "");
    expect(
      new Set(tiles.slice(before).map((tile) => tile.get("TIME"))),
    ).toEqual(new Set([LOOP_TIMES[Number(value)]]));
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
