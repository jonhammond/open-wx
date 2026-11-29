import type { MetadataRoute } from "next";

// Every distinct `?q=` costs one Nominatim call and several NWS calls under
// this app's User-Agent, so crawlers are kept to the start page.
export default function robots(): MetadataRoute.Robots {
  return {
    rules: { userAgent: "*", allow: "/", disallow: "/?q=" },
  };
}
