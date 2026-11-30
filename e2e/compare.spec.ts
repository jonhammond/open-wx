import { expect, test, type Page } from "./test";
import { FLAKY_LAT } from "./mocks/handlers";

const A = "Buffalo, NY";
const B = "80202";
const URL_AB = `/?q=${encodeURIComponent(A)}&vs=${B}`;

const main = (page: Page) => page.getByRole("main");
const colA = (page: Page) => page.getByRole("region", { name: "First location" });
const colB = (page: Page) => page.getByRole("region", { name: "Second location" });
const h2 = (scope: ReturnType<typeof main>, name: string) =>
  scope.getByRole("heading", { level: 2, name, exact: true });

test("both columns render their own title and the page has one h1", async ({
  page,
}) => {
  await page.goto(URL_AB);
  await expect(h2(colA(page), "Buffalo")).toBeVisible();
  await expect(h2(colB(page), "80202")).toBeVisible();
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(
    "Comparing Buffalo, NY and 80202",
  );
  for (const col of [colA(page), colB(page)]) {
    await expect(
      col.getByRole("heading", { level: 3, name: "Next 3 days" }),
    ).toBeVisible();
    await expect(
      col.getByRole("heading", { level: 3, name: "Next 72 hours" }),
    ).toBeVisible();
  }
});

test("the radar is omitted and its hosts are not contacted", async ({ page }) => {
  const hosts: string[] = [];
  page.on("request", (r) => hosts.push(new URL(r.url()).host));
  await page.goto(URL_AB);
  await expect(h2(colB(page), "80202")).toBeVisible();
  await expect(main(page).getByRole("heading", { name: "Radar" })).toHaveCount(0);
  expect(hosts).not.toContain("tiles.openfreemap.org");
  expect(hosts).not.toContain("opengeo.ncep.noaa.gov");
  expect(hosts).not.toContain("radar.weather.gov");
});

test("a B with no match leaves A intact", async ({ page }) => {
  await page.goto(`/?q=${encodeURIComponent(A)}&vs=zzzz-nowhere`);
  await expect(
    colB(page).getByRole("heading", { level: 2, name: /No place matches/ }),
  ).toBeVisible();
  await expect(colB(page).getByRole("link", { name: /^Remove/ })).toBeVisible();
  await expect(h2(colA(page), "Buffalo")).toBeVisible();
  await expect(
    colA(page).getByRole("heading", { level: 3, name: "Now" }),
  ).toBeVisible();
});

test("a failing B shows the column error and leaves A intact", async ({
  page,
}, testInfo) => {
  // The mock fails the first two /points requests for a coordinate and counts
  // them per coordinate; -120 keeps clear of the -100 that nws-cache.spec uses.
  const failing = `${FLAKY_LAT},${-120 - testInfo.retry}`;
  await page.goto(`/?q=${encodeURIComponent(A)}&vs=${failing}`);
  await expect(
    h2(colB(page), "This location could not be loaded"),
  ).toBeVisible();
  await expect(
    colB(page).getByRole("link", { name: "Remove this location" }),
  ).toHaveAttribute("href", `/?q=${encodeURIComponent(A)}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(h2(colA(page), "Buffalo")).toBeVisible();
  await expect(
    colA(page).getByRole("heading", { level: 3, name: "Now" }),
  ).toBeVisible();
});

test("columns sit side by side at 1280 px and stack at 390 px", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto(URL_AB);
  await expect(h2(colB(page), "80202")).toBeVisible();
  const a = (await colA(page).boundingBox())!;
  const b = (await colB(page).boundingBox())!;
  expect(b.x).toBeGreaterThan(a.x + a.width - 1);
  expect(Math.abs(b.y - a.y)).toBeLessThan(2);
  // Subgrid: the same panel starts at the same height in both columns.
  for (const name of ["Now", "Next 3 days", "Next 72 hours"]) {
    const [ya, yb] = await Promise.all(
      [colA(page), colB(page)].map(async (col) => {
        const heading = col.getByRole("heading", { level: 3, name, exact: true });
        await expect(heading).toBeVisible();
        return (await heading.boundingBox())!.y;
      }),
    );
    expect(Math.abs(ya - yb), name).toBeLessThan(2);
  }

  await page.setViewportSize({ width: 390, height: 900 });
  const a2 = (await colA(page).boundingBox())!;
  const b2 = (await colB(page).boundingBox())!;
  expect(b2.y).toBeGreaterThanOrEqual(a2.y + a2.height - 1);
});

test("Remove lands on the other location alone", async ({ page }) => {
  await page.goto(URL_AB);
  await colA(page).getByRole("link", { name: "Remove Buffalo" }).click();
  await expect(page).toHaveURL(/\/\?q=80202$/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("80202");

  await page.goto(URL_AB);
  await colB(page).getByRole("link", { name: "Remove 80202" }).click();
  await expect(page).toHaveURL(`/?q=${encodeURIComponent(A)}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Buffalo");
});

test("the units toggle keeps vs", async ({ page }) => {
  await page.goto(URL_AB);
  await expect(h2(colB(page), "80202")).toBeVisible();
  const link = page.getByRole("group", { name: "Units" }).getByRole("link", {
    name: "°C",
  });
  await expect(link).toHaveAttribute("href", `${URL_AB}&units=si`.replace("&vs=80202&units=si", "&units=si&vs=80202"));
  await link.click();
  await expect(page).toHaveURL(/units=si/);
  expect(new URL(page.url()).searchParams.get("vs")).toBe(B);
});

test("the Compare with form on a single result goes to ?q=A&vs=B", async ({
  page,
}) => {
  await page.goto(`/?q=${encodeURIComponent(A)}&units=si`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Buffalo");
  await page.getByLabel("Compare with").fill(B);
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  await expect(page).toHaveURL(/vs=80202/);
  const params = new URL(page.url()).searchParams;
  expect(params.get("q")).toBe(A);
  expect(params.get("units")).toBe("si");
});

test("the title names both places", async ({ page }) => {
  await page.goto(URL_AB);
  await expect(h2(colB(page), "80202")).toBeVisible();
  await expect(page).toHaveTitle(
    "Buffalo, Erie County, New York vs 80202, Denver, Colorado weather | open-wx",
  );
});

test("vs equal to q renders the single view", async ({ page }) => {
  await page.goto(`/?q=${encodeURIComponent(A)}&vs=${encodeURIComponent(" buffalo, ny")}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Buffalo");
  await expect(colA(page)).toHaveCount(0);
});

test("both locations appear in recent locations afterwards", async ({ page }) => {
  await page.goto(URL_AB);
  await expect(h2(colB(page), "80202")).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() => localStorage.getItem("open-wx:recent:v1")),
    )
    .toMatch(/Buffalo[\s\S]*80202|80202[\s\S]*Buffalo/);
  await page.goto("/");
  const recent = page.getByRole("region", { name: "Recent locations" });
  await expect(recent.getByRole("link", { name: /Buffalo/ })).toBeVisible();
  await expect(recent.getByRole("link", { name: /80202/ })).toBeVisible();
});
