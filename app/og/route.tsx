import type { NextRequest } from "next/server";
import { ImageResponse } from "next/og";
import { cardText, sharePlace } from "@/lib/location/share";

const COLORS = {
  bg: "#141d27",
  text: "#e8eef3",
  muted: "#9aaab9",
  accent: "#a3b0ff",
  hairline: "#2f3e4e",
};
const FEATURES = ["Radar", "Conditions", "Alerts", "3-day forecast"];
const OK_CACHE =
  "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800";

// Only Geist Regular is bundled, so hierarchy comes from size and color. Text
// goes through `cardText`: a glyph the font lacks would make next/og fetch a
// font or emoji from a third-party CDN.
function titleSize(title: string): number {
  if (title.length <= 16) return 112;
  return title.length <= 28 ? 88 : 64;
}

function Card({
  title,
  detail,
  generic,
}: {
  title: string;
  detail: string | null;
  generic: boolean;
}) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: 80,
        backgroundColor: COLORS.bg,
        color: COLORS.text,
      }}
    >
      {generic ? (
        <div style={{ display: "flex" }} />
      ) : (
        <div style={{ display: "flex", fontSize: 40, color: COLORS.accent }}>
          open-wx
        </div>
      )}
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div
          style={{
            display: "flex",
            fontSize: titleSize(title),
            letterSpacing: "-0.02em",
            color: generic ? COLORS.accent : COLORS.text,
          }}
        >
          {title}
        </div>
        {detail ? (
          <div
            style={{
              display: "flex",
              fontSize: 44,
              marginTop: 16,
              color: COLORS.muted,
            }}
          >
            {detail}
          </div>
        ) : null}
      </div>
      <div style={{ display: "flex", flexDirection: "column" }}>
        <div
          style={{
            display: "flex",
            fontSize: 30,
            color: COLORS.muted,
            paddingBottom: 24,
          }}
        >
          {/* One box per word: Satori spaces a "·" inside a text run unevenly. */}
          {FEATURES.map((feature, i) => (
            <div key={feature} style={{ display: "flex" }}>
              {i > 0 ? (
                <div style={{ display: "flex", margin: "0 14px" }}>·</div>
              ) : null}
              {feature}
            </div>
          ))}
        </div>
        <div
          style={{
            display: "flex",
            height: 1,
            backgroundColor: COLORS.hairline,
          }}
        />
      </div>
    </div>
  );
}

export async function GET(request: NextRequest) {
  const q = request.nextUrl.searchParams.get("q") ?? undefined;
  let heading = null;
  let failed = false;
  try {
    heading = await sharePlace(q);
  } catch (error) {
    failed = true;
    console.warn("og: place lookup failed", error);
  }

  const title = heading ? cardText(heading.title, 48) : "";
  const detail = heading?.detail ? cardText(heading.detail, 60) : "";
  const element =
    title === "" ? (
      <Card title="open-wx" detail="Weather for any US location" generic />
    ) : (
      <Card title={title} detail={detail || null} generic={false} />
    );

  return new ImageResponse(element, {
    width: 1200,
    height: 630,
    // Lowercase: the library's default is lowercase and ours must replace it.
    // A transient upstream failure must not be cached.
    headers: { "cache-control": failed ? "no-store" : OK_CACHE },
  });
}
