import {
  afterAll,
  afterEach,
  beforeAll,
  describe,
  expect,
  it,
  vi,
} from "vitest";
import { delay, http, HttpResponse } from "msw";
import { setupServer } from "msw/node";
import { z } from "zod";
import { createNwsClient, httpStatusOf, NwsError } from "./client";

const USER_AGENT = "(example.test, contact@example.test)";
const API_KEY = "test-key-0123456789abcdef";
const PATH = "/points/42.8867,-78.8784";
const URL = `https://api.weather.gov${PATH}`;

const schema = z.object({ properties: z.object({ gridId: z.string() }) });
const body = { properties: { gridId: "BUF", ignored: true } };

type Responder = () => Response | Promise<Response>;

const json =
  (payload: unknown, status = 200): Responder =>
  () =>
    HttpResponse.json(payload as never, { status });

const slow: Responder = async () => {
  await delay(300);
  return HttpResponse.json(body);
};

const server = setupServer();

/** Serves the responders in order (the last one repeats) and records each request. */
function nws(...responders: Responder[]) {
  const requests: Request[] = [];
  server.use(
    http.get(URL, ({ request }) => {
      requests.push(request);
      return responders[Math.min(requests.length, responders.length) - 1]();
    }),
  );
  return requests;
}

const warn = vi.fn<(message: string) => void>();
const client = createNwsClient({
  userAgent: USER_AGENT,
  apiKey: API_KEY,
  timeoutMs: 50,
  warn,
});

const failure = async (promise: Promise<unknown>) => {
  const error = await promise.then(
    () => undefined,
    (reason: unknown) => reason,
  );
  expect(error).toBeInstanceOf(NwsError);
  return error as NwsError;
};

beforeAll(() => server.listen({ onUnhandledFrame: "error" }));
afterEach(() => {
  server.resetHandlers();
  warn.mockClear();
});
afterAll(() => server.close());

describe("NWS client", () => {
  describe("request", () => {
    it("sends the User-Agent, the API-Key, and a GeoJSON Accept header", async () => {
      const requests = nws(json(body));
      await client.get(PATH, schema);

      expect(requests).toHaveLength(1);
      expect(requests[0].headers.get("user-agent")).toBe(USER_AGENT);
      expect(requests[0].headers.get("api-key")).toBe(API_KEY);
      expect(requests[0].headers.get("accept")).toBe("application/geo+json");
    });

    it("returns the body parsed by the schema", async () => {
      nws(json(body));

      expect(await client.get(PATH, schema)).toEqual({
        properties: { gridId: "BUF" },
      });
    });
  });

  describe("5xx and timeout", () => {
    it("retries once after a 5xx and returns the second response", async () => {
      const requests = nws(json({}, 503), json(body));

      expect(await client.get(PATH, schema)).toEqual({
        properties: { gridId: "BUF" },
      });
      expect(requests).toHaveLength(2);
    });

    it("throws after a second 5xx, without a third attempt", async () => {
      const requests = nws(json({}, 500));

      const error = await failure(client.get(PATH, schema));

      expect(error.status).toBe(500);
      expect(requests).toHaveLength(2);
    });

    it("retries once after a timeout", async () => {
      const requests = nws(slow, json(body));

      expect(await client.get(PATH, schema)).toEqual({
        properties: { gridId: "BUF" },
      });
      expect(requests).toHaveLength(2);
    });

    it("throws after a second timeout", async () => {
      const requests = nws(slow);

      const error = await failure(client.get(PATH, schema));

      expect(error.status).toBeUndefined();
      expect(error.message).toContain("timeout");
      expect(requests).toHaveLength(2);
    });
  });

  describe("401 and 403", () => {
    it.each([401, 403])(
      "retries once without the API-Key after a %i",
      async (status) => {
        const requests = nws(json({}, status), json(body));

        expect(await client.get(PATH, schema)).toEqual({
          properties: { gridId: "BUF" },
        });
        expect(requests).toHaveLength(2);
        expect(requests[0].headers.get("api-key")).toBe(API_KEY);
        expect(requests[1].headers.has("api-key")).toBe(false);
        expect(requests[1].headers.get("user-agent")).toBe(USER_AGENT);
      },
    );

    it("logs a warning that names the status and omits the key value", async () => {
      nws(json({}, 403), json(body));
      await client.get(PATH, schema);

      expect(warn).toHaveBeenCalledTimes(1);
      expect(warn.mock.calls[0][0]).toContain("403");
      expect(warn.mock.calls[0][0]).not.toContain(API_KEY);
    });

    it("throws when the keyless request is rejected too, without a third attempt", async () => {
      const requests = nws(json({}, 403));

      const error = await failure(client.get(PATH, schema));

      expect(error.status).toBe(403);
      expect(requests).toHaveLength(2);
    });

    it("still retries a 5xx that follows the keyless fallback", async () => {
      const requests = nws(json({}, 403), json({}, 502), json(body));

      expect(await client.get(PATH, schema)).toEqual({
        properties: { gridId: "BUF" },
      });
      expect(requests).toHaveLength(3);
      expect(requests[2].headers.has("api-key")).toBe(false);
    });

    it("does not log a warning on a normal response", async () => {
      nws(json(body));
      await client.get(PATH, schema);

      expect(warn).not.toHaveBeenCalled();
    });
  });

  describe("other failures", () => {
    it.each([400, 404, 429])(
      "throws on %i with the status, without retrying",
      async (status) => {
        const requests = nws(json({}, status));

        const error = await failure(client.get(PATH, schema));

        expect(error.status).toBe(status);
        expect(requests).toHaveLength(1);
      },
    );

    it("throws on a 200 body that is not JSON", async () => {
      const requests = nws(() => HttpResponse.text("<html>gateway</html>"));

      const error = await failure(client.get(PATH, schema));

      expect(error.message).not.toContain("gateway");
      expect(requests).toHaveLength(1);
    });

    it("throws on a 200 body that fails the schema, naming the path only", async () => {
      nws(json({ properties: { gridId: 12345 } }));

      const error = await failure(client.get(PATH, schema));

      expect(error.message).toContain("properties.gridId");
      expect(error.message).not.toContain("12345");
    });

    it("names the resource in the message and leaves the coordinates out", async () => {
      nws(json({}, 404));

      const error = await failure(client.get(PATH, schema));

      expect(error.message).toContain("points");
      expect(error.message).not.toContain("42.8867");
      expect(error.message).not.toContain("78.8784");
    });

    it("never puts the key value in an error message", async () => {
      nws(json({}, 403));

      const error = await failure(client.get(PATH, schema));

      expect(error.message).not.toContain(API_KEY);
    });
  });
});

describe("httpStatusOf", () => {
  it("reads the status of an HTTP failure", () => {
    expect(httpStatusOf(new NwsError("NWS 503", { status: 503 }))).toBe(503);
  });

  it("is undefined for a timeout, a network failure, or another error", () => {
    expect(httpStatusOf(new NwsError("NWS timed out"))).toBeUndefined();
    expect(httpStatusOf(new Error("boom"))).toBeUndefined();
    expect(httpStatusOf("boom")).toBeUndefined();
    expect(httpStatusOf(null)).toBeUndefined();
  });

  it("reads the status from the digest of an error that crossed a cache boundary", () => {
    const { digest } = new NwsError("NWS 404", { status: 404 });
    const transported = Object.assign(new Error("generic"), { digest });
    expect(httpStatusOf(transported)).toBe(404);
  });

  it("ignores a digest Next generated", () => {
    const transported = Object.assign(new Error("generic"), { digest: "134315638" });
    expect(httpStatusOf(transported)).toBeUndefined();
  });

  it("gives each HTTP failure its own digest and a timeout none", () => {
    const first = new NwsError("NWS 500", { status: 500 });
    const second = new NwsError("NWS 500", { status: 500 });
    expect(first.digest).not.toBe(second.digest);
    expect(new NwsError("NWS timed out").digest).toBeUndefined();
  });
});
