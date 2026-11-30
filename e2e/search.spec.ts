import { expect, test, type Page } from "./test";
import {
  CENSUS_ADDRESS,
  COUNTED_PLACE,
  GEOCODER_DOWN,
  MOCK_CITY,
  STREET_ONLY_ADDRESS,
} from "./mocks/handlers";

const heading = (page: Page) => page.getByRole("heading", { level: 1 });
const field = (page: Page) => page.getByRole("searchbox", { name: "Location" });

async function search(page: Page, text: string) {
  await page.goto("/");
  await field(page).fill(text);
  await page.getByRole("button", { name: "Search" }).click();
}

const queryOf = (page: Page) => new URL(page.url()).searchParams.get("q");

test("with no query, the page shows the empty state and example links", async ({
  page,
}) => {
  await page.goto("/");
  await expect(heading(page)).toHaveText(
    "Radar, alerts, and a 3-day forecast for any US location",
  );
  await expect(field(page)).toHaveValue("");
  await expect(page.getByRole("link", { name: "80202" })).toHaveAttribute(
    "href",
    "/?q=80202",
  );
  await expect(page.getByRole("contentinfo")).toContainText(
    "not an official National Weather Service product",
  );
});

test.describe("?q= round-trips for each input type", () => {
  test("city", async ({ page }) => {
    await search(page, "Buffalo, NY");
    await expect(heading(page)).toHaveText("Buffalo");
    expect(queryOf(page)).toBe("Buffalo, NY");
    await expect(page.getByRole("main").getByText("Erie County, New York")).toBeVisible();
    await expect(field(page)).toHaveValue("Buffalo, NY");

    // The URL alone restores the result and the field.
    await page.reload();
    await expect(heading(page)).toHaveText("Buffalo");
    await expect(field(page)).toHaveValue("Buffalo, NY");
  });

  test("ZIP code", async ({ page }) => {
    await search(page, "80202");
    await expect(heading(page)).toHaveText("80202");
    expect(queryOf(page)).toBe("80202");
    await expect(page.getByRole("main").getByText("Denver, Colorado")).toBeVisible();
  });

  test("street address", async ({ page }) => {
    const address = "1600 Pennsylvania Ave NW, Washington, DC";
    await search(page, address);
    await expect(heading(page)).toHaveText("White House");
    expect(queryOf(page)).toBe(address);
  });

  test("street address Nominatim misses resolves through the Census fallback", async ({
    page,
  }) => {
    await search(page, CENSUS_ADDRESS);
    await expect(heading(page)).toHaveText("350 5th Ave");
    await expect(page.getByRole("main").getByText("New York, NY, 10118")).toBeVisible();
    await expect(page.getByRole("contentinfo")).toContainText(
      "U.S. Census Bureau Geocoder",
    );
  });

  test("street address Nominatim answers with the street alone is refined by Census", async ({
    page,
  }) => {
    await search(page, STREET_ONLY_ADDRESS);
    await expect(heading(page)).toHaveText("20 W 34th St");
    await expect(page.getByRole("main").getByText("New York, NY, 10118")).toBeVisible();
  });

  test("coordinates", async ({ page }) => {
    await search(page, "39.7392, -104.9903");
    await expect(heading(page)).toHaveText(`${MOCK_CITY}, KS`);
    expect(queryOf(page)).toBe("39.7392, -104.9903");
    await expect(page.getByText("39.7392, -104.9903")).toBeVisible();
  });

  test("browser location, rounded to 3 decimals", async ({ browser }) => {
    const context = await browser.newContext({
      permissions: ["geolocation"],
      geolocation: { latitude: 42.88645, longitude: -78.87837 },
    });
    const page = await context.newPage();
    await page.goto("/");
    await page.getByRole("button", { name: "Use my location" }).click();
    await expect(heading(page)).toHaveText(`${MOCK_CITY}, KS`);
    expect(queryOf(page)).toBe("42.886,-78.878");
    await expect(field(page)).toHaveValue("42.886,-78.878");
    await context.close();
  });
});

test("a blocked location request explains itself and leaves the URL alone", async ({
  browser,
}) => {
  const context = await browser.newContext({ permissions: [] });
  const page = await context.newPage();
  await page.goto("/");
  await page.getByRole("button", { name: "Use my location" }).click();
  // Next's route announcer is an alert too.
  await expect(
    page.getByRole("alert").filter({ hasText: "Location access is blocked" }),
  ).toBeVisible();
  expect(queryOf(page)).toBeNull();
  await context.close();
});

test("other geocoder matches are offered as links that skip the geocoder", async ({
  page,
}) => {
  await page.goto("/?q=Buffalo, NY");
  const alternative = page.getByRole("link", {
    name: "Buffalo, Johnson County, Wyoming, United States",
  });
  await expect(alternative).toHaveAttribute("href", "/?q=44.3483%2C-106.6989");

  await alternative.click();
  await expect(heading(page)).toHaveText(`${MOCK_CITY}, KS`);
  await expect(field(page)).toHaveValue("44.3483,-106.6989");
});

test("a query with no geocoder match shows the no-match state", async ({
  page,
}) => {
  await search(page, "qwertyville, zz");
  await expect(heading(page)).toHaveText("No place matches “qwertyville, zz”");
  await expect(page.getByText("Try one of these")).toBeVisible();
});

test("an over-long query is no match and is echoed back shortened", async ({
  page,
}) => {
  await page.goto(`/?q=${"x".repeat(300)}`);
  await expect(heading(page)).toHaveText(
    `No place matches “${"x".repeat(80)}…”`,
  );
});

test("a place outside NWS coverage shows the coverage state", async ({
  page,
}) => {
  await search(page, "London");
  await expect(heading(page)).toHaveText("London is outside the forecast area");
  await expect(page.getByText("Greater London, England")).toBeVisible();
});

test("a geocoder failure shows a retry, and the next search recovers", async ({
  page,
}) => {
  await page.goto(`/?q=${GEOCODER_DOWN}`);
  await expect(heading(page)).toHaveText("This location could not be loaded");
  await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();

  // The error belongs to that query only.
  await field(page).fill("80202");
  await page.getByRole("button", { name: "Search" }).click();
  await expect(heading(page)).toHaveText("80202");
});

test("the server render carries the query in the field", async ({
  request,
}) => {
  const html = await (await request.get("/?q=80202")).text();
  expect(html).toContain('value="80202"');
});

test("a geocode result is reused across requests", async ({
  page,
}, testInfo) => {
  // The server keeps its cache and request counts, so a retry needs a new key.
  await page.goto(`/?q=${COUNTED_PLACE} ${testInfo.retry}`);
  await expect(heading(page)).toHaveText("Counted Place 1");

  await page.reload();
  await expect(heading(page)).toHaveText("Counted Place 1");
});

test("robots.txt keeps crawlers off query URLs", async ({ request }) => {
  const body = await (await request.get("/robots.txt")).text();
  expect(body).toContain("Disallow: /?q=");
});

test("an unknown path renders the not-found page", async ({ page }) => {
  const response = await page.goto("/no-such-page");
  expect(response?.status()).toBe(404);
  await expect(heading(page)).toHaveText("Page not found");
});
