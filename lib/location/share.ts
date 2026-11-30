import type { Metadata } from "next";
import { getPoint } from "@/lib/nws/points";
import type { Units } from "@/lib/units";
import { locationHref, placeHeading, type PlaceHeading } from "./display";
import { resolveLocationOnce } from "./resolve";

export function ogImagePath(q: string): string {
  return `/og?q=${encodeURIComponent(q)}`;
}

/**
 * The place as one line. The geocoder ends a US name with the country, which
 * the title of a US-only site does not need.
 */
export function placeName(heading: PlaceHeading): string {
  const name =
    heading.detail === null
      ? heading.title
      : `${heading.title}, ${heading.detail}`;
  return name.replace(/, United States$/, "");
}

/** Title and card for two places; the card stays A's. */
export function comparisonMetadata({
  a,
  b,
  q,
  vs,
  units,
}: {
  a: PlaceHeading;
  b: PlaceHeading;
  q: string;
  vs: string;
  units: Units;
}): Metadata {
  const nameA = placeName(a);
  const nameB = placeName(b);
  const title = `${nameA} vs ${nameB} weather`;
  const description = `Current conditions, active alerts, and a 3-day forecast for ${nameA} and ${nameB}, side by side.`;
  const base = locationMetadata({ heading: a, q, units });
  return {
    ...base,
    title: `${title} | open-wx`,
    openGraph: {
      ...base.openGraph,
      title,
      description,
      url: locationHref({ q, units, vs }),
    },
    twitter: { ...base.twitter, title, description },
  };
}

/**
 * No live numbers: a crawler caches this text far longer than a forecast holds.
 * No top-level `description`: the layout writes that tag by hand, and one here
 * would be a second tag.
 */
export function locationMetadata({
  heading,
  q,
  units,
}: {
  heading: PlaceHeading;
  q: string;
  units: Units;
}): Metadata {
  const name = placeName(heading);
  const title = `${name} weather`;
  const description = `Live radar, current conditions, active alerts, and a 3-day forecast for ${name}.`;
  const image = ogImagePath(q);
  return {
    title: `${title} | open-wx`,
    // Metadata merges shallowly, so the layout's type and siteName are restated.
    openGraph: {
      type: "website",
      siteName: "open-wx",
      title,
      description,
      url: locationHref({ q, units }),
      images: [
        {
          url: image,
          width: 1200,
          height: 630,
          alt: `${name} weather on open-wx`,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title,
      description,
      images: [image],
    },
  };
}

// The character map of the Geist Regular file bundled with next 16.4
// (node_modules/next/dist/compiled/@vercel/og/Geist-Regular.ttf). A character
// outside it makes next/og fetch Google Fonts, which this app never allows.
// Recheck the list when `next` is upgraded.
const MISSING_LATIN_EXT_A = new Set([
  0x114, 0x115, 0x12c, 0x12d, 0x138, 0x13f, 0x140, 0x149, 0x14e, 0x14f, 0x17f,
]);
const EXTRA = new Set([
  0x2bc, 0x2013, 0x2014, 0x2018, 0x2019, 0x201c, 0x201d, 0x2026,
]);

function inGeist(char: string): boolean {
  const c = char.codePointAt(0)!;
  return (
    (c >= 0x20 && c <= 0x7e) ||
    (c >= 0xa0 && c <= 0xff && c !== 0xad) ||
    (c >= 0x100 && c <= 0x17f && !MISSING_LATIN_EXT_A.has(c)) ||
    EXTRA.has(c)
  );
}

/** Text the OG renderer can draw from its one bundled font. */
export function cardText(text: string, max: number): string {
  const clean = [...text.normalize("NFC").replace(/\u02bb/g, "\u2018")]
    .filter(inGeist)
    .join("")
    .replace(/\s+/g, " ")
    .trim();
  return clean.length > max
    ? `${clean.slice(0, max - 1).trimEnd()}\u2026`
    : clean;
}

/**
 * The place a shared link or card names, or `null` when there is none (empty,
 * no match, outside coverage). Upstream failures throw.
 */
export async function sharePlace(
  q: string | undefined,
): Promise<PlaceHeading | null> {
  const location = await resolveLocationOnce(q);
  if (location.status !== "ok") return null;
  const result = await getPoint(location.lat, location.lon);
  if (result.status === "outside-coverage") return null;
  return placeHeading(location, result.point.place);
}
