import type { NextConfig } from "next";

const isDev = process.env.NODE_ENV === "development";

// The hosts the browser contacts besides this app (`lib/radar/source.ts` and
// the basemap styles in `radar-canvas.client.tsx`). MapLibre fetches the
// style, vector tiles, glyphs, sprites, WMS tiles, and `GetCapabilities`
// (`connect-src`) and decodes images from blobs; the station loop is an <img>.
const BASEMAP = "https://tiles.openfreemap.org";
const MRMS = "https://opengeo.ncep.noaa.gov";
const RIDGE = "https://radar.weather.gov";

// No nonce: a nonce needs per-request rendering, which rules out the
// prerendered shell (Next CSP guide, "Static vs Dynamic Rendering"). Next's
// inline streaming scripts are therefore allowed with 'unsafe-inline'. React
// needs eval in development only.
const csp = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  `img-src 'self' data: blob: ${RIDGE}`,
  `connect-src 'self' ${BASEMAP} ${MRMS}`,
  // The MapLibre worker is a same-origin file (`setWorkerUrl`), not a blob.
  "worker-src 'self'",
  "font-src 'self'",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
].join("; ");

const nextConfig: NextConfig = {
  cacheComponents: true,
  partialPrefetching: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "Content-Security-Policy", value: csp },
          { key: "Permissions-Policy", value: "geolocation=(self)" },
          { key: "X-Content-Type-Options", value: "nosniff" },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
