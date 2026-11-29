import { describe, expect, it } from "vitest";
import { parseEnv } from "./env";

const valid = {
  NWS_USER_AGENT: "(example.test, contact@example.test)",
  NWS_API_KEY: "test-key-0000",
};

describe("parseEnv", () => {
  it("returns the required values", () => {
    expect(parseEnv(valid)).toEqual({
      NWS_USER_AGENT: valid.NWS_USER_AGENT,
      NWS_API_KEY: valid.NWS_API_KEY,
      MOCK_UPSTREAM: false,
    });
  });

  it("trims surrounding whitespace", () => {
    const env = parseEnv({ ...valid, NWS_API_KEY: "  test-key-0000\n" });
    expect(env.NWS_API_KEY).toBe("test-key-0000");
  });

  it.each(["NWS_USER_AGENT", "NWS_API_KEY"] as const)(
    "throws naming %s when it is missing",
    (name) => {
      const source: Record<string, string | undefined> = { ...valid };
      delete source[name];
      expect(() => parseEnv(source)).toThrow(name);
    },
  );

  it("treats an empty or whitespace-only value as missing", () => {
    expect(() => parseEnv({ ...valid, NWS_API_KEY: "   " })).toThrow(
      "NWS_API_KEY",
    );
  });

  it("rejects the unfilled contact placeholder", () => {
    expect(() =>
      parseEnv({ ...valid, NWS_USER_AGENT: "(example.test, <contact-email>)" }),
    ).toThrow("NWS_USER_AGENT");
  });

  it("never includes a value in the error message", () => {
    const secret = "do-not-leak-this-value";
    let message = "";
    try {
      parseEnv({ NWS_USER_AGENT: "<contact-email>", NWS_API_KEY: secret });
    } catch (error) {
      message = (error as Error).message;
    }
    expect(message).toContain("NWS_USER_AGENT");
    expect(message).not.toContain(secret);
    expect(message).not.toContain("contact-email");
  });

  it("enables MOCK_UPSTREAM only for the value 1", () => {
    expect(parseEnv({ ...valid, MOCK_UPSTREAM: "1" }).MOCK_UPSTREAM).toBe(true);
    expect(parseEnv({ ...valid, MOCK_UPSTREAM: "" }).MOCK_UPSTREAM).toBe(false);
    expect(parseEnv({ ...valid, MOCK_UPSTREAM: "0" }).MOCK_UPSTREAM).toBe(
      false,
    );
  });
});
