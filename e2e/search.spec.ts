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

test.describe("recent locations", () => {
  const KEY = "open-wx:recent:v1";
  const recentHeading = (page: Page) =>
    page.getByRole("heading", { name: "Recent locations" });
  const recentLinks = (page: Page) =>
    page.getByRole("region", { name: "Recent locations" }).getByRole("link");
  // The visit is recorded when the result page hydrates, which can be after
  // its text is on screen, so wait for the write before leaving the page.
  const recorded = (page: Page, q: string) =>
    expect
      .poll(() => page.evaluate((key) => localStorage.getItem(key), KEY))
      .toContain(JSON.stringify(q));

  test("appears after a visit, links to it, and is absent on a fresh visit", async ({
    page,
  }) => {
    await page.goto("/");
    await expect(field(page)).toBeVisible();
    await expect(recentHeading(page)).toHaveCount(0);
    await search(page, "Buffalo, NY");
    await expect(heading(page)).toHaveText("Buffalo");
    await expect(page.getByRole("main").getByText("Erie County, New York")).toBeVisible();
    await recorded(page, "Buffalo, NY");
    await page.goto("/");
    await expect(recentHeading(page)).toBeVisible();
    const link = recentLinks(page).first();
    await expect(link).toHaveAttribute("href", "/?q=Buffalo%2C%20NY");
    await expect(link).toHaveText("Buffalo");
    await expect(
      page.getByRole("region", { name: "Recent locations" }),
    ).toContainText("Erie County, New York");
    await link.click();
    await expect(heading(page)).toHaveText("Buffalo");
  });

  test("is newest first and capped at 5", async ({ page }) => {
    await page.goto("/");
    await page.evaluate((key) => {
      const list = [1, 2, 3, 4, 5].map((n) => ({ q: `old${n}`, title: `Old ${n}`, detail: null }));
      localStorage.setItem(key, JSON.stringify(list));
    }, KEY);
    await search(page, "80202");
    await expect(heading(page)).toHaveText("80202");
    await expect(page.getByRole("main").getByText("Denver, Colorado")).toBeVisible();
    await recorded(page, "80202");
    await page.goto("/");
    await expect(recentLinks(page)).toHaveCount(5);
    await expect(recentLinks(page).first()).toHaveAttribute("href", "/?q=80202");
    await expect(page.getByRole("link", { name: "Old 5" })).toHaveCount(0);
  });

  test("does not duplicate a location revisited in another letter case", async ({
    page,
  }) => {
    await search(page, "Buffalo, NY");
    await expect(heading(page)).toHaveText("Buffalo");
    await expect(page.getByRole("main").getByText("Erie County, New York")).toBeVisible();
    await recorded(page, "Buffalo, NY");
    await page.goto("/?q=buffalo%2C%20ny");
    await expect(heading(page)).toHaveText("Buffalo");
    await expect(page.getByRole("main").getByText("Erie County, New York")).toBeVisible();
    await recorded(page, "buffalo, ny");
    await page.goto("/");
    await expect(recentLinks(page)).toHaveCount(1);
  });

  test("shows on the no-match state, not on a result page", async ({ page }) => {
    await search(page, "Buffalo, NY");
    await expect(heading(page)).toHaveText("Buffalo");
    await expect(page.getByRole("main").getByText("Erie County, New York")).toBeVisible();
    await expect(recentHeading(page)).toHaveCount(0);
    await recorded(page, "Buffalo, NY");
    await search(page, "qwertyville, zz");
    await expect(heading(page)).toHaveText("No place matches “qwertyville, zz”");
    await expect(recentHeading(page)).toBeVisible();
  });

  test("Clear empties the list", async ({ page }) => {
    await page.goto("/");
    await page.evaluate((key) => {
      localStorage.setItem(key, JSON.stringify([{ q: "a", title: "A", detail: null }]));
    }, KEY);
    await page.reload();
    await expect(recentHeading(page)).toBeVisible();
    await page.getByRole("button", { name: "Clear recent locations" }).click();
    await expect(recentHeading(page)).toHaveCount(0);
    expect(await page.evaluate((key) => localStorage.getItem(key), KEY)).toBeNull();
    await expect(field(page)).toBeFocused();
  });

  test("blocked storage renders normally with no errors", async ({ page }) => {
    const errors: Error[] = [];
    page.on("pageerror", (error) => errors.push(error));
    await page.addInitScript(() => {
      Object.defineProperty(window, "localStorage", {
        get() {
          throw new DOMException("blocked", "SecurityError");
        },
      });
    });
    await page.goto("/");
    await expect(heading(page)).toBeVisible();
    await expect(recentHeading(page)).toHaveCount(0);
    await search(page, "Buffalo, NY");
    await expect(heading(page)).toHaveText("Buffalo");
    await expect(page.getByRole("main").getByText("Erie County, New York")).toBeVisible();
    await expect(page.getByRole("region", { name: "Active alerts" })).toBeVisible();
    await expect(recentHeading(page)).toHaveCount(0);
    expect(errors).toEqual([]);
  });

  test("links carry units=si", async ({ page }) => {
    await page.goto("/");
    await page.evaluate((key) => {
      localStorage.setItem(key, JSON.stringify([{ q: "80202", title: "80202", detail: "Denver, Colorado" }]));
    }, KEY);
    await page.goto("/?units=si");
    await expect(recentLinks(page).first()).toHaveAttribute(
      "href",
      "/?q=80202&units=si",
    );
  });
});
