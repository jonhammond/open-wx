import { describe, expect, it } from "vitest";
import { cardText, comparisonMetadata, locationMetadata, ogImagePath, placeName } from "./share";

describe("ogImagePath", () => {
  it("encodes the query", () => {
    expect(ogImagePath("Buffalo, NY")).toBe("/og?q=Buffalo%2C%20NY");
  });
});

describe("placeName", () => {
  it("joins title and detail", () => {
    expect(placeName({ title: "Denver", detail: "Colorado" })).toBe(
      "Denver, Colorado",
    );
  });
  it("omits a null detail", () => {
    expect(placeName({ title: "Denver", detail: null })).toBe("Denver");
  });
  it("drops the country the geocoder ends US names with", () => {
    expect(
      placeName({ title: "Denver", detail: "Colorado, United States" }),
    ).toBe("Denver, Colorado");
    expect(placeName({ title: "United States", detail: null })).toBe(
      "United States",
    );
  });
});

describe("locationMetadata", () => {
  const meta = locationMetadata({
    heading: { title: "Denver", detail: "Colorado" },
    q: "80202",
    units: "si",
  });

  it("builds the title and the share descriptions from the place name", () => {
    const description =
      "Live radar, current conditions, active alerts, and a 3-day forecast for Denver, Colorado.";
    expect(meta.title).toBe("Denver, Colorado weather | open-wx");
    expect(meta.openGraph?.description).toBe(description);
    expect(meta.twitter?.description).toBe(description);
  });
  it("sets no description: the layout's hand-written tag is the only one", () => {
    expect(meta.description).toBeUndefined();
  });
  it("restates the shallow-merged Open Graph fields", () => {
    expect(meta.openGraph).toMatchObject({
      type: "website",
      siteName: "open-wx",
      title: "Denver, Colorado weather",
      url: "/?q=80202&units=si",
      images: [
        {
          url: "/og?q=80202",
          width: 1200,
          height: 630,
          alt: "Denver, Colorado weather on open-wx",
        },
      ],
    });
  });
  it("sets the Twitter card and leaves the canonical alone", () => {
    expect(meta.twitter).toMatchObject({
      card: "summary_large_image",
      images: ["/og?q=80202"],
    });
    expect(meta.alternates).toBeUndefined();
  });
});

describe("cardText", () => {
  it("normalizes to NFC", () => {
    expect(cardText("Cafe\u0301", 20)).toBe("Caf\u00e9");
  });
  it("maps the okina to a left single quote", () => {
    expect(cardText("Hawai\u02bbi", 40)).toBe("Hawai\u2018i");
    expect(cardText("K\u0101ne\u02bbohe", 40)).toBe("K\u0101ne\u2018ohe");
  });
  it("passes Latin letters Geist has", () => {
    for (const t of ["Espa\u00f1ola", "Mayag\u00fcez", "Hag\u00e5t\u00f1a"]) {
      expect(cardText(t, 40)).toBe(t);
    }
  });
  it("keeps curly quotes and dashes", () => {
    expect(cardText("\u201ca\u201d \u2019 \u2013 \u2014", 40)).toBe(
      "\u201ca\u201d \u2019 \u2013 \u2014",
    );
  });
  it("drops an emoji", () => {
    expect(cardText("Sunny \u{1F31E} Day", 40)).toBe("Sunny Day");
  });
  it("reduces CJK to an empty string", () => {
    expect(cardText("\u6771\u4eac", 40)).toBe("");
  });
  it("drops the soft hyphen and long s", () => {
    expect(cardText("a\u00adb\u017fc", 40)).toBe("abc");
  });
  it("collapses whitespace and trims", () => {
    expect(cardText("  a \n\t b  ", 40)).toBe("a b");
  });
  it("truncates with an ellipsis", () => {
    expect(cardText("abcdefghij", 8)).toBe("abcdefg\u2026");
    expect(cardText("abcdefgh", 8)).toBe("abcdefgh");
  });
});

describe("comparisonMetadata", () => {
  const meta = comparisonMetadata({
    a: { title: "Denver", detail: "Colorado" },
    b: { title: "Buffalo", detail: "New York, United States" },
    q: "80202",
    vs: "Buffalo, NY",
    units: "us",
  });

  it("names both places", () => {
    expect(meta.title).toBe("Denver, Colorado vs Buffalo, New York weather | open-wx");
    const description =
      "Current conditions, active alerts, and a 3-day forecast for Denver, Colorado and Buffalo, New York, side by side.";
    expect(meta.openGraph?.description).toBe(description);
    expect(meta.twitter?.description).toBe(description);
    expect(meta.description).toBeUndefined();
  });
  it("keeps vs in the URL and the card on the first place", () => {
    expect(meta.openGraph).toMatchObject({
      url: "/?q=80202&vs=Buffalo%2C%20NY",
      images: [
        { url: "/og?q=80202", alt: "Denver, Colorado weather on open-wx" },
      ],
    });
    expect(meta.twitter).toMatchObject({ images: ["/og?q=80202"] });
  });
});
