import { expect, test, type Page } from "./test";
import {
  ALERTS_LAT,
  HONOLULU_LAT,
  HOURLY_FLAKY_LAT,
  HOURLY_SLOW_LAT,
  MARINE_LAT,
  STALE_STATIONS_LAT,
  STATION_DOWN_LAT,
} from "./mocks/handlers";

// The mocked forecasts are the ones recorded for Buffalo on 2026-11-29, so
// their times are fixed. The mocked location is in America/Chicago unless a
// scenario says otherwise.

const panel = (page: Page, name: string) => page.getByRole("region", { name });
const now = (page: Page) => panel(page, "Now");
const days = (page: Page) => panel(page, "Next 3 days");
const hourly = (page: Page) => panel(page, "Next 72 hours");
const alerts = (page: Page) => panel(page, "Active alerts");

const tableRows = (page: Page) => hourly(page).locator("tbody tr");

test("a result page shows conditions, 3 days, 72 hours, and alerts", async ({
  page,
}) => {
  await page.goto("/?q=40.01,-95.01");

  await expect(alerts(page)).toHaveText("No active alerts for this location.");

  // The recorded observation: 9 °C, 11.1 km/h from 120°, 100813 Pa, 16093 m.
  await expect(now(page)).toContainText("48°F");
  await expect(now(page)).toContainText("Mostly Cloudy");
  await expect(now(page)).toContainText("Feels like 45°");
  const stat = (label: string) =>
    now(page).locator("div").filter({ has: page.getByText(label, { exact: true }) }).locator("dd");
  await expect(stat("Wind")).toHaveText("ESE 7 mph");
  await expect(stat("Visibility")).toHaveText("10 mi");
  await expect(stat("Humidity")).toHaveText("66%");
  await expect(stat("Dew point")).toHaveText("37°");
  await expect(stat("Pressure")).toHaveText("29.77 inHg");
  await expect(now(page)).toContainText(
    /Observed at Buffalo, Greater Buffalo International Airport \(KBUF\), \w{3} \d{1,2}:\d\d [AP]M C[SD]T/,
  );

  const rows = days(page).getByRole("listitem");
  await expect(rows).toHaveCount(3);
  await expect(rows.nth(0)).toContainText("This Afternoon");
  await expect(rows.nth(0)).toContainText("Sun, Nov 29");
  await expect(rows.nth(0)).toContainText("Chance Rain Showers");
  await expect(rows.nth(0)).toContainText("Precipitation 29%. Wind SE 5 mph.");
  await expect(rows.nth(0)).toContainText("Low 42°");
  await expect(rows.nth(0)).toContainText("High 52°");
  await expect(rows.nth(1)).toContainText("Monday");
  await expect(rows.nth(1)).toContainText("Nov 30");
  await expect(rows.nth(1)).not.toContainText("Mon, Nov 30");
  await expect(rows.nth(1)).toContainText("Wind NW 9 to 18 mph.");
  await expect(rows.nth(2)).toContainText("Tuesday");

  await expect(hourly(page)).toContainText(
    /Coldest \w{3} \d{1,2} [AP]M at \d+°, warmest \w{3} \d{1,2} [AP]M at \d+°\./,
  );
  // Both plots render, and each is reachable from the keyboard.
  const plots = hourly(page).getByRole("application");
  await expect(plots).toHaveCount(2);
  // Pointing at an hour reads out both values for it.
  await plots.first().hover();
  await expect(
    hourly(page).getByText(/^Temperature\d+°$/).first(),
  ).toBeVisible();
  await expect(
    hourly(page).getByText(/^Precipitation\d+%$/).first(),
  ).toBeVisible();

  // The table is the chart's text alternative: 72 hours from 6 PM EST.
  await hourly(page).getByText("Show the hourly data as a table").click();
  await expect(tableRows(page)).toHaveCount(72);
  await expect(tableRows(page).first()).toHaveText("Sun 5 PM49°43%");
});

test("active alerts are listed most severe first, with times in the location's zone", async ({
  page,
}) => {
  await page.goto(`/?q=${ALERTS_LAT},-87.3`);

  const items = alerts(page).getByRole("listitem");
  await expect(items).toHaveCount(2);

  const warning = items.nth(0);
  // Severity is in words and in the icon, not only in the color.
  await expect(warning.locator("summary")).toContainText("Warning");
  await expect(warning.locator("summary")).toContainText(
    "Special Marine Warning",
  );
  await expect(warning.locator("summary")).toContainText(
    "until Sun 6:00 PM CST",
  );
  await expect(items.nth(1).locator("summary")).toContainText("Advisory");
  await expect(items.nth(1).locator("summary")).toContainText(
    "Small Craft Advisory",
  );
  await expect(items.nth(1).locator("summary")).toContainText(
    "until Mon 8:00 AM CST",
  );

  const detail = warning.getByText(/Severity: severe\./);
  await expect(detail).toBeHidden();
  await warning.getByText("Show details").click();
  await expect(detail).toBeVisible();
  await expect(detail).toContainText("Issued Sun 5:11 PM CST by NWS Mobile AL.");

  // Only the advisory carries an instruction.
  await expect(warning).not.toContainText("What to do:");
  await items.nth(1).getByText("Show details").click();
  await expect(items.nth(1)).toContainText(
    "What to do: Inexperienced mariners, especially those operating smaller vessels, should avoid navigating in hazardous conditions.",
  );
});

test.describe("a viewer in another time zone", () => {
  // Neither the browser's zone nor the server's is the location's.
  test.use({ timezoneId: "Europe/Berlin" });

  test("sees every time in the location's zone", async ({ page }) => {
    await page.goto(`/?q=${HONOLULU_LAT},-157.8`);

    await expect(
      page.getByText("Times shown in location time (HST)"),
    ).toBeVisible();
    await expect(now(page)).toContainText(/\d{1,2}:\d\d [AP]M HST/);

    // 5 PM EST on Sunday is noon in Honolulu; 6 PM EST is 1 PM.
    const rows = days(page).getByRole("listitem");
    await expect(rows.nth(0)).toContainText("Sun, Nov 29");
    await expect(rows.nth(1)).toContainText("Monday");
    await expect(rows.nth(1)).toContainText("Nov 30");

    await hourly(page).getByText("Show the hourly data as a table").click();
    await expect(tableRows(page).first()).toHaveText("Sun 1 PM49°43%");
    // Midnight EST on Monday is still Sunday evening there.
    await expect(tableRows(page).nth(6)).toHaveText(/^Sun 7 PM/);
  });
});

test("panels stream independently: a slow hourly forecast does not hold back the rest", async ({
  page,
}, testInfo) => {
  // A cached hourly forecast would answer at once, so a retry needs its own cell.
  await page.goto(`/?q=${HOURLY_SLOW_LAT},${-100 - testInfo.retry}`, {
    waitUntil: "commit",
  });

  await expect(now(page)).toContainText("Observed at");
  await expect(days(page).getByRole("listitem")).toHaveCount(3);
  await expect(alerts(page)).toContainText("No active alerts");
  // The others are up while this one is still on its skeleton.
  await expect(
    hourly(page).getByRole("status").filter({ hasText: "Loading the hourly forecast" }),
  ).toBeAttached();
  await expect(hourly(page).getByRole("application")).toHaveCount(0);

  await expect(hourly(page).getByRole("application")).toHaveCount(2);
});

test("one panel failing leaves the others up, and its retry recovers", async ({
  page,
}, testInfo) => {
  // The mock fails this cell's first two hourly requests: the client's attempt
  // and its retry. A retried spec needs a cell that has not been asked yet.
  await page.goto(`/?q=${HOURLY_FLAKY_LAT},${-100 - testInfo.retry}`);

  const failure = hourly(page).getByRole("alert");
  await expect(failure).toContainText("The hourly forecast didn't load");
  await expect(now(page)).toContainText("Observed at");
  await expect(days(page).getByRole("listitem")).toHaveCount(3);
  await expect(alerts(page)).toContainText("No active alerts");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Mock City, KS",
  );

  // The failure was not cached, so the retry reaches upstream again.
  await failure.getByRole("button", { name: "Try again" }).click();
  await expect(hourly(page).getByRole("application")).toHaveCount(2);
  await expect(failure).toHaveCount(0);
  await expect(now(page)).toContainText("Observed at");
});

test("with no recent observation nearby, the panel shows the forecast and says so", async ({
  page,
}) => {
  await page.goto(`/?q=${STALE_STATIONS_LAT},-100`);

  await expect(now(page)).toContainText("49°F");
  await expect(now(page)).toContainText("Chance Rain Showers");
  await expect(now(page)).toContainText("Forecast for Sun 5 PM CST.");
  await expect(now(page)).toContainText(
    "No nearby station has reported in the last 90 minutes.",
  );
  await expect(now(page)).not.toContainText("Observed at");
});

test("a station that answers with an error is passed over for the next one", async ({
  page,
}) => {
  await page.goto(`/?q=${STATION_DOWN_LAT},-100`);

  await expect(now(page)).toContainText("48°F");
  await expect(now(page)).toContainText("Observed at Working Station (KOK2)");
});

test("a marine point has alerts but no forecast panels", async ({ page }) => {
  await page.goto(`/?q=${MARINE_LAT},-70`);

  await expect(
    page.getByRole("heading", { name: "No forecast for this point" }),
  ).toBeVisible();
  await expect(alerts(page)).toContainText("No active alerts");
  await expect(now(page)).toHaveCount(0);
  await expect(hourly(page)).toHaveCount(0);
});

test.describe("units", () => {
  const link = (page: Page, name: string) =>
    page.getByRole("group", { name: "Units" }).getByRole("link", { name });

  test("units=si shows metric values and labels", async ({ page }) => {
    await page.goto("/?q=40.01,-95.01&units=si");

    await expect(now(page)).toContainText("9°C");
    await expect(now(page)).toContainText("Feels like 7°");
    const stat = (label: string) =>
      now(page)
        .locator("div")
        .filter({ has: page.getByText(label, { exact: true }) })
        .locator("dd");
    await expect(stat("Wind")).toHaveText("ESE 11 km/h");
    await expect(stat("Visibility")).toHaveText("16 km");
    await expect(stat("Dew point")).toHaveText("3°");
    await expect(stat("Pressure")).toHaveText("1008 hPa");

    const rows = days(page).getByRole("listitem");
    await expect(rows.nth(0)).toContainText("Low 6°");
    await expect(rows.nth(0)).toContainText("High 11°");
    await expect(rows.nth(0)).toContainText("Wind SE 8 km/h.");
    await expect(rows.nth(1)).toContainText("Wind NW 14 to 29 km/h.");

    await expect(hourly(page).getByText("Temperature, °C")).toBeVisible();
    await hourly(page).getByText("Show the hourly data as a table").click();
    await expect(tableRows(page).first()).toHaveText("Sun 5 PM9°43%");
  });

  test("the toggle switches both ways and marks the active unit", async ({
    page,
  }) => {
    await page.goto("/?q=40.01,-95.01");
    await expect(link(page, "°F")).toHaveAttribute("aria-current", "true");
    await expect(link(page, "°C")).not.toHaveAttribute("aria-current", "true");

    await link(page, "°C").click();
    await expect(page).toHaveURL(/units=si/);
    await expect(now(page)).toContainText("9°C");
    await expect(link(page, "°C")).toHaveAttribute("aria-current", "true");

    await link(page, "°F").click();
    await expect(page).not.toHaveURL(/units=/);
    await expect(now(page)).toContainText("48°F");
  });

  test("a search from a metric page keeps units=si", async ({ page }) => {
    await page.goto("/?q=40.01,-95.01&units=si");
    // The static shell holds a form with an empty field and no units. The
    // streamed form, which carries both, replaces it; until then the page has
    // two forms, so wait for the visible field to show the query.
    const field = page.getByRole("searchbox", { name: "Location" });
    await expect(field).toHaveValue("40.01,-95.01");
    await field.fill("39.5,-95.5");
    await page.getByRole("button", { name: "Search" }).click();
    await expect(page).toHaveURL(/units=si/);
    await expect(now(page)).toContainText("°C");
  });

  test("any other units value behaves as the default", async ({ page }) => {
    await page.goto("/?q=40.01,-95.01&units=SI");
    await expect(now(page)).toContainText("48°F");
  });
});
