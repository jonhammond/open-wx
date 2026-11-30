import { afterAll, afterEach, beforeAll, describe, expect, it } from "vitest";
import { http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { createCensusGeocoder, titleCaseAddress } from "./census";
import { GeocodeError } from "./fetch-json";

const URL_BASE =
  "https://geocoding.geo.census.gov/geocoder/locations/onelineaddress";
const USER_AGENT = "(example.test, contact@example.test)";

const match = (matchedAddress: string, x = -77.0365, y = 38.8977) => ({
  matchedAddress,
  coordinates: { x, y },
});
const body = (addressMatches: unknown[]) => ({ result: { addressMatches } });

const server = setupServer();
beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

function census(respond: () => Response | Promise<Response>) {
  const requests: Request[] = [];
  server.use(
    http.get(URL_BASE, ({ request }) => {
      requests.push(request);
      return respond();
    }),
  );
  return requests;
}

const geocoder = createCensusGeocoder({
  userAgent: USER_AGENT,
  timeoutMs: 50,
  retryDelayMs: 0,
});
const text = (value: string) => ({ kind: "text", value }) as const;

describe("titleCaseAddress", () => {
  it("title-cases words, keeping the state code and directionals upper case", () => {
    expect(
      titleCaseAddress("1600 PENNSYLVANIA AVE NW, WASHINGTON, DC, 20500"),
    ).toBe("1600 Pennsylvania Ave NW, Washington, DC, 20500");
    expect(titleCaseAddress("12 S MAIN ST, ST LOUIS, MO, 63101")).toBe(
      "12 S Main St, St Louis, MO, 63101",
    );
    expect(titleCaseAddress("350 5TH AVE, NEW YORK, NY, 10118")).toBe(
      "350 5th Ave, New York, NY, 10118",
    );
    expect(titleCaseAddress("9 NE ELM ST, SE CITY, IN, 46000")).toBe(
      "9 NE Elm St, SE City, IN, 46000",
    );
    expect(titleCaseAddress("100 N MAIN ST, WINSTON-SALEM, NC, 27101")).toBe(
      "100 N Main St, Winston-Salem, NC, 27101",
    );
  });
});

describe("Census geocoder", () => {
  it("requests the one-line address endpoint with the current benchmark", async () => {
    const requests = census(() => HttpResponse.json(body([match("A, B, DC")])));
    await geocoder.geocode(text("1600 Pennsylvania Ave NW, Washington, DC"));
    const url = new URL(requests[0].url);
    expect(url.searchParams.get("address")).toBe(
      "1600 Pennsylvania Ave NW, Washington, DC",
    );
    expect(url.searchParams.get("benchmark")).toBe("Public_AR_Current");
    expect(url.searchParams.get("format")).toBe("json");
    expect(requests[0].headers.get("user-agent")).toBe(USER_AGENT);
  });

  it("maps the first match to a place with rounded coordinates", async () => {
    census(() =>
      HttpResponse.json(
        body([
          match(
            "1600 PENNSYLVANIA AVE NW, WASHINGTON, DC, 20500",
            -77.03654321,
            38.89768765,
          ),
          match("OTHER, WASHINGTON, DC, 20001"),
        ]),
      ),
    );
    const result = await geocoder.geocode(text("1600 pennsylvania"));
    expect(result).toEqual({
      status: "ok",
      place: {
        lat: 38.8977,
        lon: -77.0365,
        name: "1600 Pennsylvania Ave NW, Washington, DC, 20500",
      },
      alternatives: [],
    });
  });

  it("returns no-match when there are no address matches", async () => {
    census(() => HttpResponse.json(body([])));
    expect(await geocoder.geocode(text("1 Nowhere"))).toEqual({
      status: "no-match",
    });
  });

  it("throws GeocodeError when the response does not match the schema", async () => {
    census(() => HttpResponse.json({ result: {} }));
    await expect(geocoder.geocode(text("1 Main"))).rejects.toThrow(
      GeocodeError,
    );
  });

  it("throws GeocodeError on an upstream error, retrying a 5xx once", async () => {
    const requests = census(() => HttpResponse.json({}, { status: 503 }));
    await expect(geocoder.geocode(text("1 Main"))).rejects.toThrow(/Census/);
    expect(requests).toHaveLength(2);
  });

  it("makes one attempt when retry is off", async () => {
    const requests = census(() => HttpResponse.json({}, { status: 503 }));
    const once = createCensusGeocoder({
      userAgent: USER_AGENT,
      timeoutMs: 50,
      retry: false,
    });
    await expect(once.geocode(text("1 Main"))).rejects.toThrow(
      "Census geocoder request failed: status 503",
    );
    expect(requests).toHaveLength(1);
  });

  it("does not put the query in an error message", async () => {
    census(() => HttpResponse.json({}, { status: 400 }));
    await expect(geocoder.geocode(text("12 Secret Lane"))).rejects.toSatisfy(
      (error: Error) => !error.message.includes("Secret"),
    );
  });
});
