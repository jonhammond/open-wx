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
