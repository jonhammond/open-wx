import { describe, expect, it } from "vitest";
import {
  addRecent,
  parseRecent,
  recentEntry,
  RECENT_MAX,
  serializeRecent,
  type RecentLocation,
} from "./recent";

const e = (n: number): RecentLocation => ({
  q: `q${n}`,
  title: `T${n}`,
  detail: null,
});

describe("addRecent", () => {
  it("adds to an empty list", () => {
    expect(addRecent([], e(1))).toEqual([e(1)]);
  });

  it("puts the newest first", () => {
    expect(addRecent([e(1)], e(2))).toEqual([e(2), e(1)]);
  });

  it("dedupes case-insensitively, moving the entry to the front with the new title", () => {
    const list = [e(1), { q: "Buffalo, NY", title: "Old", detail: null }, e(3)];
    expect(
      addRecent(list, { q: " buffalo, ny ", title: "Buffalo", detail: " Erie County, New York " }),
    ).toEqual([
      { q: "buffalo, ny", title: "Buffalo", detail: "Erie County, New York" },
      e(1),
      e(3),
    ]);
  });

  it("replaces an entry that names the same place under another query", () => {
    const buffalo = { q: "Buffalo, NY", title: "Buffalo", detail: "Erie County, New York" };
    expect(
      addRecent([e(1), buffalo], { ...buffalo, q: "buffalo new york", title: "BUFFALO" }),
    ).toEqual([{ ...buffalo, q: "buffalo new york", title: "BUFFALO" }, e(1)]);
  });

  it("keeps entries that share a title when either has no detail, or the details differ", () => {
    const a = { q: "39.74, -104.99", title: "Denver, CO", detail: null };
    const b = { q: "39.6, -105.1", title: "Denver, CO", detail: null };
    expect(addRecent([a], b)).toEqual([b, a]);
    const il = { q: "Springfield, IL", title: "Springfield", detail: "Sangamon County, Illinois" };
    const mo = { q: "Springfield, MO", title: "Springfield", detail: "Greene County, Missouri" };
    expect(addRecent([il], mo)).toEqual([mo, il]);
  });

  it("stores an empty detail as null", () => {
    expect(addRecent([], { q: "a", title: "A", detail: "  " })).toEqual([
      { q: "a", title: "A", detail: null },
    ]);
  });

  it("caps at the maximum, dropping the oldest", () => {
    let list: RecentLocation[] = [];
    for (let i = 1; i <= RECENT_MAX + 1; i++) list = addRecent(list, e(i));
    expect(list).toHaveLength(RECENT_MAX);
    expect(list[0]).toEqual(e(RECENT_MAX + 1));
    expect(list).not.toContainEqual(e(1));
  });

  it("ignores an empty q or title", () => {
    const list = [e(1)];
    expect(addRecent(list, { q: "  ", title: "x", detail: null })).toEqual(list);
    expect(addRecent(list, { q: "x", title: " ", detail: null })).toEqual(list);
  });

  it("does not mutate its input", () => {
    const list = Object.freeze([e(1), e(2)]) as RecentLocation[];
    const out = addRecent(list, e(2));
    expect(out).not.toBe(list);
    expect(list).toEqual([e(1), e(2)]);
  });
});

describe("recentEntry", () => {
  it("keeps the heading and drops the country the geocoder ends a US name with", () => {
    expect(
      recentEntry("Buffalo, NY", {
        title: "Buffalo",
        detail: "Erie County, New York, United States",
      }),
    ).toEqual({ q: "Buffalo, NY", title: "Buffalo", detail: "Erie County, New York" });
    expect(recentEntry("usa", { title: "Lebanon", detail: "United States" })).toEqual({
      q: "usa",
      title: "Lebanon",
      detail: null,
    });
    expect(recentEntry("1, 2", { title: "Denver, CO", detail: null })).toEqual({
      q: "1, 2",
      title: "Denver, CO",
      detail: null,
    });
  });
});

describe("parseRecent", () => {
  it("returns [] for null, bad JSON, and wrong shapes", () => {
    expect(parseRecent(null)).toEqual([]);
    expect(parseRecent("{nope")).toEqual([]);
    expect(parseRecent('{"q":"a"}')).toEqual([]);
    expect(parseRecent('[{"q":"a"}]')).toEqual([]);
    expect(parseRecent('[{"q":"a","title":"a"}]')).toEqual([]);
    expect(parseRecent('[{"q":"","title":"a","detail":null}]')).toEqual([]);
    expect(parseRecent('[{"q":"a","title":"a","detail":""}]')).toEqual([]);
    expect(
      parseRecent(`[{"q":"${"x".repeat(201)}","title":"a","detail":null}]`),
    ).toEqual([]);
  });

  it("rejects a non-object entry and drops keys it does not know", () => {
    expect(parseRecent('[null]')).toEqual([]);
    expect(parseRecent('["a"]')).toEqual([]);
    expect(parseRecent('[{"q":"a","title":"a","detail":7}]')).toEqual([]);
    expect(
      parseRecent('[{"q":"a","title":"a","detail":null,"extra":1}]'),
    ).toEqual([{ q: "a", title: "a", detail: null }]);
  });

  it("caps an over-long list", () => {
    const list = Array.from({ length: 9 }, (_, i) => e(i));
    expect(parseRecent(JSON.stringify(list))).toEqual(list.slice(0, RECENT_MAX));
  });

  it("round-trips through serialize", () => {
    const list = [e(1), { q: "80202", title: "80202", detail: "Denver, Colorado" }];
    expect(parseRecent(serializeRecent(list))).toEqual(list);
  });
});
