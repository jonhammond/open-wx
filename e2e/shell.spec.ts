import { HOURLY_SLOW_LAT } from "./mocks/handlers";
import { expect, test } from "./test";

test("every response carries the security headers", async ({ request }) => {
  for (const path of ["/", "/?q=40.10,-95.10", "/robots.txt"]) {
    const headers = (await request.get(path)).headers();
    const csp = headers["content-security-policy"];

    expect(csp, path).toContain("default-src 'self'");
    expect(csp, path).toContain("frame-ancestors 'none'");
    expect(csp, path).toContain("object-src 'none'");
    // React needs eval in development only; this server is a production build.
    expect(csp, path).not.toContain("unsafe-eval");
    expect(headers["x-content-type-options"], path).toBe("nosniff");
    expect(headers["referrer-policy"], path).toBe(
      "strict-origin-when-cross-origin",
    );
    expect(headers["permissions-policy"], path).toBe("geolocation=(self)");
  }
});

test("the document names its canonical URL and a theme color per scheme", async ({
  page,
}) => {
  await page.goto("/");

  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
    "href",
    "https://open-wx.jonhammond.org",
  );
  await expect(page.locator('meta[name="color-scheme"]')).toHaveAttribute(
    "content",
    "light dark",
  );
  await expect(page.locator('meta[name="theme-color"]')).toHaveCount(2);
  await expect(page.locator('meta[property="og:title"]')).toHaveAttribute(
    "content",
    "open-wx",
  );
});

test("the skip link is the first tab stop and moves focus to the content", async ({
  page,
}) => {
  await page.goto("/?q=40.11,-95.11");
  await expect(page.getByRole("region", { name: "Now" })).toBeVisible();

  const skip = page.getByRole("link", { name: "Skip to content" });
  await expect(skip).not.toBeInViewport();

  await page.keyboard.press("Tab");
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();

  await page.keyboard.press("Enter");
  await expect(page).toHaveURL(/#main$/);
  // The next tab stop is inside <main>, past the header's search form.
  await page.keyboard.press("Tab");
  expect(
    await page.evaluate(() =>
      document.querySelector("main")?.contains(document.activeElement),
    ),
  ).toBe(true);
});

for (const width of [320, 390, 768]) {
  test(`a result page fits a ${width}px viewport without sideways scrolling`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height: 800 });
    await page.goto(`/?q=40.12,-95.${width}`);
    await expect(page.getByRole("region", { name: "Now" })).toContainText("°F");
    await expect(
      page.getByRole("region", { name: "Next 72 hours" }).locator("tbody tr"),
    ).not.toHaveCount(0);

    const overflow = await page.evaluate(
      () =>
        document.documentElement.scrollWidth -
        document.documentElement.clientWidth,
    );
    expect(overflow).toBe(0);
  });
}

test("the footer starts below the first screen, where streamed content cannot shift it", async ({
  page,
}) => {
  await page.goto("/");
  const top = await page
    .locator("footer")
    .evaluate((footer) => footer.getBoundingClientRect().top);
  expect(top).toBeGreaterThanOrEqual(page.viewportSize()!.height);
});

test("panels streaming in on a phone shift the layout by less than 0.1", async ({
  page,
}, testInfo) => {
  // Lighthouse's phone viewport. The hourly forecast answers after 3 s, so
  // the page paints its shell and skeletons first and fills in over time.
  await page.setViewportSize({ width: 412, height: 823 });
  await page.addInitScript(() => {
    const state = window as unknown as { cls: number };
    state.cls = 0;
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        const shift = entry as unknown as {
          value: number;
          hadRecentInput: boolean;
        };
        if (!shift.hadRecentInput) state.cls += shift.value;
      }
    }).observe({ type: "layout-shift", buffered: true });
  });

  await page.goto(`/?q=${HOURLY_SLOW_LAT},${-120 - testInfo.retry}`);
  await expect(
    page.getByRole("region", { name: "Next 72 hours" }).locator("tbody tr"),
  ).not.toHaveCount(0);

  const cls = await page.evaluate(
    () => (window as unknown as { cls: number }).cls,
  );
  expect(cls).toBeLessThan(0.1);
});

test("the map script loads only once the radar nears the screen", async ({
  page,
}) => {
  await page.setViewportSize({ width: 412, height: 823 });
  await page.goto("/?q=40.13,-95.13");
  const radar = page.getByRole("region", { name: "Radar", exact: true });
  await expect(radar).toContainText("Radar at");
  // Settled: every panel is in and nothing is still loading, so a map that
  // was going to load without a scroll would be here by now.
  await expect(
    page.getByRole("region", { name: "Next 72 hours" }).locator("tbody tr"),
  ).not.toHaveCount(0);
  await page.waitForLoadState("networkidle");
  await expect(radar.locator("canvas")).toHaveCount(0);

  await radar.scrollIntoViewIfNeeded();
  await expect(radar.locator("canvas")).toHaveCount(1);
});
