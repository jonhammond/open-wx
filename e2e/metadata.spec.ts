import { expect, test, type Page } from "./test";
import { GEOCODER_DOWN, MOCK_CITY } from "./mocks/handlers";

// Assumes the mock geocoder's "buffalo, ny" hit (display name
// "Buffalo, Erie County, New York, United States", shown without the country)
// and the `/points` city MOCK_CITY, state KS, for coordinate input.
const PLACE = "Buffalo, NY";
const PLACE_NAME = "Buffalo, Erie County, New York";
const NO_MATCH = "nowhere-in-particular";
const COORDS = "39.1,-95.7";
const enc = encodeURIComponent;

const meta = (page: Page, selector: string) =>
  page.locator(selector).getAttribute("content");

const PNG_SIGNATURE = "89504e47";

function pngSize(body: Buffer) {
  expect(body.subarray(0, 4).toString("hex")).toBe(PNG_SIGNATURE);
  return { width: body.readUInt32BE(16), height: body.readUInt32BE(20) };
}

test("a result page carries the place in its title and share tags", async ({
  page,
}) => {
  await page.goto(`/?q=${enc(PLACE)}`);
  await expect(page).toHaveTitle(`${PLACE_NAME} weather | open-wx`);
  expect(await meta(page, 'meta[property="og:image"]')).toMatch(
    new RegExp(`/og\\?q=${enc(PLACE)}$`),
  );
  expect(await meta(page, 'meta[property="og:url"]')).toMatch(
    new RegExp(`/\\?q=${enc(PLACE)}$`),
  );
  expect(await meta(page, 'meta[name="twitter:card"]')).toBe(
    "summary_large_image",
  );

  await page.goto(`/?q=${enc(PLACE)}&units=si`);
  expect(await meta(page, 'meta[property="og:url"]')).toMatch(/units=si$/);
});

test("coordinate input titles the page with the /points city and state", async ({
  page,
}) => {
  await page.goto(`/?q=${enc(COORDS)}`);
  await expect(page).toHaveTitle(`${MOCK_CITY}, KS weather | open-wx`);
});

test("the home page and a no-match page use the default title and image", async ({
  page,
}) => {
  for (const url of ["/", `/?q=${enc(NO_MATCH)}`]) {
    await page.goto(url);
    await expect(page).toHaveTitle("open-wx");
    expect(await meta(page, 'meta[property="og:image"]')).toMatch(/\/og$/);
  }
});

test("an HTML-limited bot gets the image tag in the head", async ({
  request,
}) => {
  const response = await request.get(`/?q=${enc(PLACE)}`, {
    headers: { "user-agent": "facebookexternalhit/1.1" },
  });
  const html = await response.text();
  const head = html.slice(0, html.indexOf("</head>"));
  expect(head).toContain('property="og:image"');
  expect(head).toContain(`/og?q=${enc(PLACE)}`);
});

test("/og renders a place card as a cacheable 1200x630 PNG", async ({
  request,
}) => {
  const place = await request.get(`/og?q=${enc(PLACE)}`);
  expect(place.status()).toBe(200);
  expect(place.headers()["content-type"]).toBe("image/png");
  expect(place.headers()["cache-control"]).toContain("s-maxage=86400");
  const body = await place.body();
  expect(pngSize(body)).toEqual({ width: 1200, height: 630 });

  const generic = await (await request.get("/og")).body();
  expect(body.equals(generic)).toBe(false);
});

test("/og for a no-match query is the generic card", async ({ request }) => {
  const response = await request.get(`/og?q=${enc(NO_MATCH)}`);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("image/png");
  const generic = await (await request.get("/og")).body();
  expect((await response.body()).equals(generic)).toBe(true);
});

// The geocoder mock answers 503 for this query on every request, so the card
// and the page both see a failure. (The flaky-latitude scenario recovers after
// two requests and cannot serve both.)
test("a failing upstream gives an uncached generic card and the error state", async ({
  page,
  request,
}) => {
  const response = await request.get(`/og?q=${enc(GEOCODER_DOWN)}`);
  expect(response.status()).toBe(200);
  expect(response.headers()["content-type"]).toBe("image/png");
  expect(response.headers()["cache-control"]).toBe("no-store");

  await page.goto(`/?q=${enc(GEOCODER_DOWN)}`);
  await expect(
    page.getByText("This location could not be loaded"),
  ).toBeVisible();
  await expect(page).toHaveTitle("open-wx");
});
