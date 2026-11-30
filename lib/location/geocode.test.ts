import {
  afterAll,
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { delay, http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { createCensusGeocoder } from "./census";
import {
  createNominatimGeocoder,
  GEOCODE_CACHE_VERSION,
  GeocodeError,
  getGeocoder,
  isStreetAddress,
  withFallback,
  withGeocodeCache,
  withRefinement,
  type Geocoder,
  type GeocodeResult,
} from "./geocode";

const SEARCH_URL = "https://nominatim.openstreetmap.org/search";
const USER_AGENT = "(example.test, contact@example.test)";

const buffalo = {
  lat: "42.8867166",
  lon: "-78.8783922",
  display_name: "Buffalo, Erie County, New York, United States",
  address: { city: "Buffalo", country_code: "us" },
};

const hit = (name: string, countryCode?: string) => ({
  lat: "10.5",
  lon: "20.5",
  display_name: name,
  ...(countryCode ? { address: { country_code: countryCode } } : {}),
});

type Responder = () => Response | Promise<Response>;

const json =
  (body: unknown, status = 200): Responder =>
  () =>
    HttpResponse.json(body as never, { status });

const server = setupServer();

/** Serves the responders in order (the last one repeats) and records each request. */
function nominatim(...responders: Responder[]) {
  const requests: Request[] = [];
  server.use(
    http.get(SEARCH_URL, ({ request }) => {
      requests.push(request);
      return responders[Math.min(requests.length, responders.length) - 1]();
    }),
  );
  return requests;
}

const params = (request: Request) => new URL(request.url).searchParams;

const geocoder = createNominatimGeocoder({
  userAgent: USER_AGENT,
  timeoutMs: 50,
  retryDelayMs: 0,
  spacingMs: 0,
});

const text = (value: string) => ({ kind: "text", value }) as const;
const zip = (value: string) => ({ kind: "zip", value }) as const;

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

describe("Nominatim geocoder", () => {
  describe("request", () => {
    it("sends free text as one unrestricted search", async () => {
      const requests = nominatim(json([buffalo]));
      await geocoder.geocode(text("buffalo, ny"));

      expect(requests).toHaveLength(1);
      expect(Object.fromEntries(params(requests[0]))).toEqual({
        q: "buffalo, ny",
        format: "jsonv2",
        addressdetails: "1",
        limit: "5",
        "accept-language": "en",
      });
    });

    it("sends a ZIP as a structured query restricted to US and territory codes", async () => {
      const requests = nominatim(json([buffalo]));
      await geocoder.geocode(zip("14201"));

      expect(Object.fromEntries(params(requests[0]))).toEqual({
        postalcode: "14201",
        countrycodes: "us,pr,gu,vi,as,mp",
        format: "jsonv2",
        addressdetails: "1",
        limit: "5",
        "accept-language": "en",
      });
    });

    it("identifies the app with the configured User-Agent", async () => {
      const requests = nominatim(json([buffalo]));
      await geocoder.geocode(text("buffalo"));

      expect(requests[0].headers.get("user-agent")).toBe(USER_AGENT);
    });

    it("never sends the NWS API-Key header", async () => {
      const requests = nominatim(json([buffalo]));
      await geocoder.geocode(text("buffalo"));

      expect(requests[0].headers.has("api-key")).toBe(false);
    });
  });

  describe("result", () => {
    it("returns the top hit with coordinates rounded to 4 decimals", async () => {
      nominatim(json([buffalo]));

      expect(await geocoder.geocode(text("buffalo"))).toEqual({
        status: "ok",
        place: {
          lat: 42.8867,
          lon: -78.8784,
          name: "Buffalo, Erie County, New York, United States",
        },
        alternatives: [],
      });
    });

    it("returns the remaining hits as alternatives, in order", async () => {
      nominatim(json([hit("A", "us"), hit("B", "us"), hit("C", "us")]));

      const result = await geocoder.geocode(text("springfield"));

      expect(result).toMatchObject({
        status: "ok",
        place: { name: "A" },
        alternatives: [{ name: "B" }, { name: "C" }],
      });
    });

    it("sorts US and territory hits first and keeps upstream order within each group", async () => {
      nominatim(
        json([
          hit("Paris, France", "fr"),
          hit("Paris, Texas", "us"),
          hit("Paris, Ontario", "ca"),
          hit("San Juan, Puerto Rico", "pr"),
          hit("Hagåtña, Guam", "gu"),
        ]),
      );

      const result = await geocoder.geocode(text("paris"));

      expect(result).toMatchObject({
        place: { name: "Paris, Texas" },
        alternatives: [
          { name: "San Juan, Puerto Rico" },
          { name: "Hagåtña, Guam" },
          { name: "Paris, France" },
          { name: "Paris, Ontario" },
        ],
      });
    });

    it.each(["us", "pr", "gu", "vi", "as", "mp"])(
      "ranks country code %s ahead of a foreign hit",
      async (code) => {
        nominatim(json([hit("Foreign", "fr"), hit("Covered", code)]));

        const result = await geocoder.geocode(text("somewhere"));

        expect(result).toMatchObject({ place: { name: "Covered" } });
      },
    );

    it("ranks a hit with no address after US hits", async () => {
      nominatim(json([hit("Unknown"), hit("Known", "us")]));

      const result = await geocoder.geocode(text("somewhere"));

      expect(result).toMatchObject({
        place: { name: "Known" },
        alternatives: [{ name: "Unknown" }],
      });
    });

    it("returns a foreign top hit when nothing is in the US, leaving coverage to /points", async () => {
      nominatim(json([hit("Toronto, Ontario, Canada", "ca")]));

      const result = await geocoder.geocode(text("toronto"));

      expect(result).toMatchObject({
        status: "ok",
        place: { name: "Toronto, Ontario, Canada" },
      });
    });

    it("drops hits that repeat an earlier display name", async () => {
      // Live Nominatim returns the same place as a node, a way, and a relation.
      nominatim(
        json([
          hit("Paris, France", "fr"),
          hit("Paris, France", "fr"),
          hit("Paris, Texas", "us"),
          hit("Paris, France", "fr"),
        ]),
      );

      const result = await geocoder.geocode(text("paris"));

      expect(result).toMatchObject({
        place: { name: "Paris, Texas" },
        alternatives: [{ name: "Paris, France" }],
      });
      expect(result).toHaveProperty("alternatives.length", 1);
    });

    describe("house number", () => {
      const named = (display_name: string, address: Record<string, string>) => ({
        lat: "40.7622",
        lon: "-73.9682",
        display_name,
        address: { country_code: "us", ...address },
      });
      const nameOf = async (hitBody: unknown) => {
        nominatim(json([hitBody]));
        const result = await geocoder.geocode(text("731 lexington ave"));
        return result.status === "ok" ? result.place.name : null;
      };

      it("joins a leading house number to its street", async () => {
        expect(
          await nameOf(
            named("731, Lexington Avenue, Manhattan, New York, 10022", {
              house_number: "731",
            }),
          ),
        ).toBe("731 Lexington Avenue, Manhattan, New York, 10022");
      });

      it("joins a house number that follows a place name", async () => {
        expect(
          await nameOf(
            named("White House, 1600, Pennsylvania Avenue Northwest, Washington", {
              house_number: "1600",
            }),
          ),
        ).toBe("White House, 1600 Pennsylvania Avenue Northwest, Washington");
      });

      it("leaves a name alone when the hit has no house number", async () => {
        expect(
          await nameOf(named("80202, Denver, Colorado, United States", {})),
        ).toBe("80202, Denver, Colorado, United States");
      });

      it("leaves a name alone when the house number is not one of its parts", async () => {
        expect(
          await nameOf(
            named("Lexington Avenue, Manhattan, New York", {
              house_number: "731",
            }),
          ),
        ).toBe("Lexington Avenue, Manhattan, New York");
      });

      it("joins the house number in alternatives too", async () => {
        nominatim(
          json([
            buffalo,
            named("12, Main Street, Buffalo, Wyoming", { house_number: "12" }),
          ]),
        );
        const result = await geocoder.geocode(text("buffalo"));
        expect(result.status === "ok" && result.alternatives[0].name).toBe(
          "12 Main Street, Buffalo, Wyoming",
        );
      });
    });

    describe("approximate", () => {
      const street = (address: Record<string, string>) => ({
        lat: "39.8849",
        lon: "-104.9629",
        display_name: "East 104th Avenue, Thornton, Colorado, United States",
        address,
      });
      const houseQuery = text("2150 e 104th ave, thornton, co");

      it("marks a street address answered without a house number", async () => {
        nominatim(json([street({ country_code: "us" })]));
        expect(await geocoder.geocode(houseQuery)).toMatchObject({
          status: "ok",
          approximate: true,
        });
      });

      it("does not mark a hit that has the house number", async () => {
        nominatim(json([street({ country_code: "us", house_number: "2150" })]));
        expect(await geocoder.geocode(houseQuery)).not.toHaveProperty(
          "approximate",
        );
      });

      it("does not mark a hit outside coverage", async () => {
        nominatim(json([street({ country_code: "gb" })]));
        expect(await geocoder.geocode(houseQuery)).not.toHaveProperty(
          "approximate",
        );
      });

      it("does not mark a query without a house number", async () => {
        nominatim(json([street({ country_code: "us" })]));
        expect(
          await geocoder.geocode(text("e 104th ave, thornton, co")),
        ).not.toHaveProperty("approximate");
      });
    });

    it("returns no-match for an empty result", async () => {
      nominatim(json([]));

      expect(await geocoder.geocode(text("zzzzqqqq"))).toEqual({
        status: "no-match",
      });
    });
  });

  describe("failures", () => {
    it("retries once after a 5xx and returns the second response", async () => {
      const requests = nominatim(json({}, 503), json([buffalo]));

      const result = await geocoder.geocode(text("buffalo"));

      expect(result.status).toBe("ok");
      expect(requests).toHaveLength(2);
    });

    it("throws after a second 5xx, without a third attempt", async () => {
      const requests = nominatim(json({}, 500));

      await expect(geocoder.geocode(text("buffalo"))).rejects.toThrow(
        GeocodeError,
      );
      expect(requests).toHaveLength(2);
    });

    it("retries once after a timeout", async () => {
      const requests = nominatim(
        async () => {
          await delay(300);
          return HttpResponse.json([]);
        },
        json([buffalo]),
      );

      const result = await geocoder.geocode(text("buffalo"));

      expect(result.status).toBe("ok");
      expect(requests).toHaveLength(2);
    });

    it("throws after a second timeout", async () => {
      const requests = nominatim(async () => {
        await delay(300);
        return HttpResponse.json([]);
      });

      await expect(geocoder.geocode(text("buffalo"))).rejects.toThrow(
        GeocodeError,
      );
      expect(requests).toHaveLength(2);
    });

    it("waits before the retry, to stay within 1 request per second", async () => {
      const spaced = createNominatimGeocoder({
        userAgent: USER_AGENT,
        retryDelayMs: 60,
        spacingMs: 0,
      });
      const times: number[] = [];
      nominatim(
        () => {
          times.push(performance.now());
          return HttpResponse.json({}, { status: 503 });
        },
        () => {
          times.push(performance.now());
          return HttpResponse.json([buffalo]);
        },
      );

      await spaced.geocode(text("buffalo"));

      expect(times[1] - times[0]).toBeGreaterThanOrEqual(55);
    });

    it.each([429, 400, 403, 404])(
      "throws on %i without retrying",
      async (status) => {
        const requests = nominatim(json({}, status));

        await expect(geocoder.geocode(text("buffalo"))).rejects.toThrow(
          GeocodeError,
        );
        expect(requests).toHaveLength(1);
      },
    );

    it.each([
      ["an object instead of an array", { error: "Unable to geocode" }],
      ["a hit without coordinates", [{ display_name: "Nowhere" }]],
      ["a non-numeric latitude", [{ ...buffalo, lat: "north" }]],
      ["an empty latitude", [{ ...buffalo, lat: "" }]],
      ["an out-of-range latitude", [{ ...buffalo, lat: "95.0" }]],
      ["an out-of-range longitude", [{ ...buffalo, lon: "-190.0" }]],
      ["a hit without a display name", [{ lat: "1", lon: "2" }]],
    ])("throws on a 200 body with %s", async (_label, body) => {
      const requests = nominatim(json(body));

      await expect(geocoder.geocode(text("buffalo"))).rejects.toThrow(
        GeocodeError,
      );
      expect(requests).toHaveLength(1);
    });

    it("throws on a 200 body that is not JSON", async () => {
      nominatim(() => HttpResponse.text("<html>busy</html>"));

      await expect(geocoder.geocode(text("buffalo"))).rejects.toThrow(
        GeocodeError,
      );
    });

    it("keeps the query out of the error message, since errors are logged", async () => {
      nominatim(json({}, 429));

      const error = await geocoder
        .geocode(text("1 private street, buffalo"))
        .catch((caught: unknown) => caught);

      expect(error).toBeInstanceOf(GeocodeError);
      expect((error as Error).message).not.toContain("private");
      expect((error as Error).message).toContain("429");
    });
  });
});

/**
 * `unstable_cache` reads its store from a global when called outside a render,
 * so the real implementation runs in these tests against an in-memory store.
 */
function useIncrementalCacheStore() {
  const store = new Map<string, { revalidate?: number }>();

  beforeEach(() => {
    store.clear();
    Object.assign(globalThis, {
      __incrementalCache: {
        isOnDemandRevalidate: false,
        generateSimpleCacheKey: async (key: string) => key,
        get: async (key: string) =>
          store.has(key) ? { isStale: false, value: store.get(key) } : null,
        set: async (key: string, value: { revalidate?: number }) => {
          store.set(key, value);
        },
      },
    });
  });

  afterEach(() => {
    Reflect.deleteProperty(globalThis, "__incrementalCache");
  });

  return store;
}

describe("withGeocodeCache", () => {
  const store = useIncrementalCacheStore();
  const cached = withGeocodeCache(geocoder);

  it("serves a repeated query from the cache", async () => {
    const requests = nominatim(json([buffalo]));

    const first = await cached.geocode(text("buffalo"));
    const second = await cached.geocode(text("buffalo"));

    expect(second).toEqual(first);
    expect(first.status).toBe("ok");
    expect(requests).toHaveLength(1);
  });

  it("stores entries for 30 days", async () => {
    nominatim(json([buffalo]));

    await cached.geocode(text("buffalo"));

    expect([...store.values()].map((entry) => entry.revalidate)).toEqual([
      60 * 60 * 24 * 30,
    ]);
  });

  it("builds the key from text no build can change, not the callback's source", async () => {
    nominatim(json([buffalo]));

    await cached.geocode(text("buffalo"));

    expect([...store.keys()]).toEqual([
      `function () { [native code] }-geocode-v${GEOCODE_CACHE_VERSION}-["text","buffalo"]`,
    ]);
  });

  /**
   * Cached places outlive deploys, so a change to what the geocoders return
   * reaches already-searched addresses only if the version is bumped. If this
   * fails: update the expected value AND raise GEOCODE_CACHE_VERSION.
   */
  it("stores places in the format recorded for this GEOCODE_CACHE_VERSION", async () => {
    nominatim(
      json([
        {
          lat: "40.7621491",
          lon: "-73.9681571",
          display_name:
            "731, Lexington Avenue, Manhattan, New York, 10022, United States",
          address: { house_number: "731", country_code: "us" },
        },
        buffalo,
      ]),
    );
    server.use(
      http.get(
        "https://geocoding.geo.census.gov/geocoder/locations/onelineaddress",
        () =>
          HttpResponse.json({
            result: {
              addressMatches: [
                {
                  matchedAddress: "2150 E 104TH AVE, THORNTON, CO, 80233",
                  coordinates: { x: -104.962926021625, y: 39.884922337201 },
                },
              ],
            },
          }),
      ),
    );
    const query = text("731 lexington ave, new york, ny");

    expect({
      version: GEOCODE_CACHE_VERSION,
      nominatim: await geocoder.geocode(query),
      census: await createCensusGeocoder({ userAgent: USER_AGENT }).geocode(
        query,
      ),
    }).toEqual({
      version: 1,
      nominatim: {
        status: "ok",
        place: {
          lat: 40.7621,
          lon: -73.9682,
          name: "731 Lexington Avenue, Manhattan, New York, 10022, United States",
        },
        alternatives: [
          {
            lat: 42.8867,
            lon: -78.8784,
            name: "Buffalo, Erie County, New York, United States",
          },
        ],
      },
      census: {
        status: "ok",
        place: {
          lat: 39.8849,
          lon: -104.9629,
          name: "2150 E 104th Ave, Thornton, CO, 80233",
        },
        alternatives: [],
      },
    });
  });

  it("caches a genuine empty result", async () => {
    const requests = nominatim(json([]));

    await cached.geocode(text("zzzzqqqq"));
    const second = await cached.geocode(text("zzzzqqqq"));

    expect(second).toEqual({ status: "no-match" });
    expect(requests).toHaveLength(1);
  });

  it("keys entries by query", async () => {
    const requests = nominatim(json([buffalo]));

    await cached.geocode(text("buffalo"));
    await cached.geocode(text("denver"));

    expect(requests).toHaveLength(2);
    expect(store.size).toBe(2);
  });

  it("keys a ZIP separately from the same digits as text", async () => {
    const requests = nominatim(json([buffalo]));

    await cached.geocode(zip("14201"));
    await cached.geocode(text("14201"));

    expect(requests).toHaveLength(2);
  });

  it.each([
    ["a 5xx after the retry", json({}, 503)],
    ["a 429", json({}, 429)],
    ["a malformed 200 body", json({ error: "Unable to geocode" })],
    [
      "a timeout after the retry",
      async () => {
        await delay(300);
        return HttpResponse.json([]);
      },
    ],
  ] satisfies [string, Responder][])(
    "stores nothing when the call throws on %s",
    async (_label, failure) => {
      nominatim(failure);
      await expect(cached.geocode(text("buffalo"))).rejects.toThrow(
        GeocodeError,
      );
      expect(store.size).toBe(0);

      // The next request reaches upstream again instead of a cached failure.
      server.resetHandlers();
      const requests = nominatim(json([buffalo]));
      const result = await cached.geocode(text("buffalo"));

      expect(result.status).toBe("ok");
      expect(requests).toHaveLength(1);
    },
  );
});

describe("getGeocoder", () => {
  const store = useIncrementalCacheStore();

  beforeEach(() => {
    vi.stubEnv("NWS_USER_AGENT", "(env.example.test, env@example.test)");
    vi.stubEnv("NWS_API_KEY", "test-key-0000");
  });

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("identifies itself with NWS_USER_AGENT and caches the result", async () => {
    const requests = nominatim(json([buffalo]));

    await getGeocoder().geocode(text("buffalo"));
    const second = await getGeocoder().geocode(text("buffalo"));

    expect(second.status).toBe("ok");
    expect(requests).toHaveLength(1);
    expect(requests[0].headers.get("user-agent")).toBe(
      "(env.example.test, env@example.test)",
    );
    expect(requests[0].headers.has("api-key")).toBe(false);
    expect(store.size).toBe(1);
  });
});

describe("isStreetAddress", () => {
  it.each([
    ["1600 pennsylvania ave nw, washington, dc", true],
    ["12 main", true],
    ["buffalo, ny", false],
    ["1600", false],
    ["221b baker st", false],
  ])("%s -> %s", (value, expected) => {
    expect(isStreetAddress(text(value))).toBe(expected);
  });

  it("rejects ZIP queries", () => {
    expect(isStreetAddress(zip("80202"))).toBe(false);
  });
});

describe("withFallback", () => {
  const ok: GeocodeResult = {
    status: "ok",
    place: { lat: 1, lon: 2, name: "Found" },
    alternatives: [],
  };
  const miss: GeocodeResult = { status: "no-match" };
  const stub = (outcome: GeocodeResult | Error) => {
    const geocode = vi.fn(async () => {
      if (outcome instanceof Error) throw outcome;
      return outcome;
    });
    return { geocode } satisfies Geocoder;
  };
  const always = () => true;
  const query = text("1 main st");

  it("returns the primary result without asking the fallback", async () => {
    const fallback = stub(ok);
    expect(
      await withFallback(stub(miss), fallback, () => false).geocode(query),
    ).toEqual(miss);
    const primary = stub(ok);
    expect(await withFallback(primary, fallback, always).geocode(query)).toBe(
      ok,
    );
    expect(fallback.geocode).not.toHaveBeenCalled();
  });

  it("asks the fallback when the primary has no match", async () => {
    expect(
      await withFallback(stub(miss), stub(ok), always).geocode(query),
    ).toBe(ok);
  });

  it("returns the fallback's no-match when the primary confirmed a miss", async () => {
    expect(
      await withFallback(stub(miss), stub(miss), always).geocode(query),
    ).toBe(miss);
  });

  it("asks the fallback when the primary throws, only if eligible", async () => {
    const failure = new GeocodeError("primary down");
    expect(
      await withFallback(stub(failure), stub(ok), always).geocode(query),
    ).toBe(ok);
    const fallback = stub(ok);
    await expect(
      withFallback(stub(failure), fallback, () => false).geocode(query),
    ).rejects.toBe(failure);
    expect(fallback.geocode).not.toHaveBeenCalled();
  });

  it("rethrows the primary error when the fallback finds nothing or throws", async () => {
    const failure = new GeocodeError("primary down");
    await expect(
      withFallback(stub(failure), stub(miss), always).geocode(query),
    ).rejects.toBe(failure);
    await expect(
      withFallback(
        stub(failure),
        stub(new GeocodeError("fallback down")),
        always,
      ).geocode(query),
    ).rejects.toBe(failure);
  });

  it("returns an approximate result as is, leaving it to withRefinement", async () => {
    const rough: GeocodeResult = { ...ok, approximate: true };
    const fallback = stub(ok);
    expect(await withFallback(stub(rough), fallback, always).geocode(query)).toBe(
      rough,
    );
    expect(fallback.geocode).not.toHaveBeenCalled();
  });

  it("rethrows the fallback error when the primary returned no-match", async () => {
    const failure = new GeocodeError("fallback down");
    await expect(
      withFallback(stub(miss), stub(failure), always).geocode(query),
    ).rejects.toBe(failure);
  });

  describe("with the cache", () => {
    useIncrementalCacheStore();

    it("does not store an unconfirmed miss in the cache", async () => {
      const primary = stub(miss);
      const fallback = vi
        .fn<Geocoder["geocode"]>()
        .mockRejectedValueOnce(new GeocodeError("fallback down"))
        .mockResolvedValueOnce(ok);
      const cached = withGeocodeCache(
        withFallback(primary, { geocode: fallback }, always),
      );
      await expect(cached.geocode(query)).rejects.toThrow("fallback down");
      expect(await cached.geocode(query)).toEqual(ok);
    });
  });
});

describe("withRefinement", () => {
  const rough: GeocodeResult = {
    status: "ok",
    place: { lat: 1, lon: 2, name: "Main Street" },
    alternatives: [],
    approximate: true,
  };
  const precise: GeocodeResult = {
    status: "ok",
    place: { lat: 3, lon: 4, name: "1 Main St" },
    alternatives: [],
  };
  const miss: GeocodeResult = { status: "no-match" };
  const stub = (outcome: GeocodeResult | Error) => {
    const geocode = vi.fn(async () => {
      if (outcome instanceof Error) throw outcome;
      return outcome;
    });
    return { geocode } satisfies Geocoder;
  };
  const query = text("1 secret lane");
  const quiet = () => {};

  it("replaces an approximate place with the refiner's match", async () => {
    expect(
      await withRefinement(stub(rough), stub(precise), quiet).geocode(query),
    ).toBe(precise);
  });

  it("keeps the approximate place when the refiner finds nothing", async () => {
    expect(
      await withRefinement(stub(rough), stub(miss), quiet).geocode(query),
    ).toBe(rough);
  });

  it("keeps the approximate place and warns, without the query, when the refiner throws", async () => {
    const warn = vi.fn();
    expect(
      await withRefinement(
        stub(rough),
        stub(new GeocodeError("Census geocoder request failed: timeout")),
        warn,
      ).geocode(query),
    ).toBe(rough);
    expect(warn).toHaveBeenCalledOnce();
    expect(warn.mock.calls[0][0]).toContain("request failed: timeout");
    expect(warn.mock.calls[0][0]).not.toContain("secret");
  });

  it("does not ask the refiner about an exact place or a miss", async () => {
    const refiner = stub(precise);
    expect(
      await withRefinement(stub(precise), refiner, quiet).geocode(query),
    ).toBe(precise);
    expect(await withRefinement(stub(miss), refiner, quiet).geocode(query)).toBe(
      miss,
    );
    expect(refiner.geocode).not.toHaveBeenCalled();
  });

  describe("with each side cached", () => {
    useIncrementalCacheStore();

    it("asks the refiner again after a failure, and the base only once", async () => {
      const base = stub(rough);
      const refine = vi
        .fn<Geocoder["geocode"]>()
        .mockRejectedValueOnce(new GeocodeError("refiner down"))
        .mockResolvedValue(precise);
      const geocoder = withRefinement(
        withGeocodeCache(base),
        withGeocodeCache({ geocode: refine }, "geocode-refine"),
        quiet,
      );

      expect(await geocoder.geocode(query)).toEqual(rough);
      expect(await geocoder.geocode(query)).toEqual(precise);
      expect(await geocoder.geocode(query)).toEqual(precise);
      expect(base.geocode).toHaveBeenCalledOnce();
      expect(refine).toHaveBeenCalledTimes(2);
    });
  });
});

describe("Nominatim request queue", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "Date"] });
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  const queued = () =>
    createNominatimGeocoder({ userAgent: USER_AGENT, retryDelayMs: 0 });

  it("starts requests at least 1000 ms apart, one at a time", async () => {
    const requests = nominatim(json([buffalo]));
    const g = queued();
    const all = Promise.all([
      g.geocode(text("a")),
      g.geocode(text("b")),
      g.geocode(text("c")),
    ]);
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    await vi.advanceTimersByTimeAsync(999);
    expect(requests).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    await vi.waitFor(() => expect(requests).toHaveLength(2));
    await vi.advanceTimersByTimeAsync(999);
    expect(requests).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    await all;
    expect(requests).toHaveLength(3);
  });

  it("adds no delay to an idle instance", async () => {
    nominatim(json([buffalo]));
    const g = queued();
    const first = g.geocode(text("a"));
    await vi.advanceTimersByTimeAsync(0);
    await first;
    await vi.advanceTimersByTimeAsync(5000);
    const t = Date.now();
    const second = g.geocode(text("b"));
    await vi.advanceTimersByTimeAsync(0);
    await second;
    expect(Date.now() - t).toBe(0);
  });

  it("spaces a retry from the other requests in the queue", async () => {
    const requests = nominatim(
      json({}, 503),
      json([buffalo]),
      json([buffalo]),
    );
    const g = queued();
    const all = Promise.all([g.geocode(text("a")), g.geocode(text("b"))]);
    await vi.waitFor(() => expect(requests).toHaveLength(1));
    await vi.advanceTimersByTimeAsync(999);
    expect(requests).toHaveLength(1);
    await vi.advanceTimersByTimeAsync(1);
    await vi.waitFor(() => expect(requests).toHaveLength(2));
    await vi.advanceTimersByTimeAsync(999);
    expect(requests).toHaveLength(2);
    await vi.advanceTimersByTimeAsync(1);
    await all;
    expect(requests).toHaveLength(3);
  });

  it("is not blocked by a rejected request", async () => {
    const requests = nominatim(json({}, 400), json([buffalo]));
    const g = queued();
    const first = g.geocode(text("a"));
    const failed = expect(first).rejects.toThrow(GeocodeError);
    const second = g.geocode(text("b"));
    await vi.advanceTimersByTimeAsync(1500);
    await failed;
    expect((await second).status).toBe("ok");
    expect(requests).toHaveLength(2);
  });
});
