import { describe, expect, it } from "vitest";
import { toFrame, type Frame } from "./frame-time";
import {
  initialLoop,
  loopControlsOffered,
  loopFramesToMount,
  loopIndexShown,
  loopOnNewest,
  loopReducer,
  loopSlider,
  loopStatus,
  tickDelay,
  type LoopAction,
  type LoopState,
} from "./loop";

const NOW = Date.parse("2026-11-30T00:16:00Z");
const frame = (time: string): Frame => toFrame(time, NOW);
const loopOf3 = () => [
  frame("2026-11-30T00:00:00Z"),
  frame("2026-11-30T00:07:00Z"),
  frame("2026-11-30T00:13:57Z"),
];
const run = (state: LoopState, ...actions: LoopAction[]) =>
  actions.reduce(loopReducer, state);
const synced = (loop = loopOf3()) =>
  run(initialLoop, { type: "sync", loop });

describe("not engaged", () => {
  it("mounts and shows the newest frame only, paused", () => {
    const loop = loopOf3();
    const state = synced(loop);
    expect(loopFramesToMount(state)).toEqual([loop[2]]);
    expect(loopFramesToMount(state)[0]).toBe(loop[2]);
    expect(loopIndexShown(state)).toBe(0);
    expect(loopStatus(state)).toBe("paused");
    expect(loopControlsOffered(state)).toBe(true);
    expect(loopSlider(state)).toEqual({ max: 2, value: 2 });
  });

  it("mounts nothing before the first loop and follows the newest of later ones", () => {
    expect(loopFramesToMount(initialLoop)).toEqual([]);
    const next = [frame("2026-11-30T00:15:58Z")];
    const state = run(synced(), { type: "sync", loop: next });
    expect(loopFramesToMount(state)).toEqual(next);
    expect(loopControlsOffered(state)).toBe(false);
  });

  it("ignores play, seek and tick with a single frame", () => {
    const single = [frame("2026-11-30T00:13:57Z")];
    const state = synced(single);
    expect(run(state, { type: "play" })).toBe(state);
    expect(run(state, { type: "seek", index: 0 })).toBe(state);
    expect(run(state, { type: "tick" })).toBe(state);
  });
});

describe("play", () => {
  it("mounts every frame, shows the newest and loads", () => {
    const loop = loopOf3();
    const state = run(synced(loop), { type: "play" });
    expect(loopFramesToMount(state)).toEqual(loop);
    expect(loopIndexShown(state)).toBe(2);
    expect(loopStatus(state)).toBe("loading");
    expect(loopSlider(state)).toEqual({ max: 2, value: 2 });
  });

  it("plays once loaded, and a load report while paused changes nothing", () => {
    const loaded = run(synced(), { type: "play" }, { type: "loaded" });
    expect(loopStatus(loaded)).toBe("playing");
    const paused = run(synced(), { type: "play" }, { type: "pause" });
    expect(run(paused, { type: "loaded" })).toBe(paused);
    const notEngaged = synced();
    expect(run(notEngaged, { type: "loaded" })).toBe(notEngaged);
  });

  it("resumes from the frame on screen when frames stay mounted", () => {
    const state = run(
      synced(),
      { type: "seek", index: 0 },
      { type: "play" },
    );
    expect(loopStatus(state)).toBe("playing");
    expect(loopIndexShown(state)).toBe(0);
  });
});

describe("tick", () => {
  const playing = () => run(synced(), { type: "play" }, { type: "loaded" });

  it("moves to the next frame and wraps from the newest to the oldest", () => {
    let state = playing();
    expect(loopIndexShown(state)).toBe(2);
    state = run(state, { type: "tick" });
    expect(loopIndexShown(state)).toBe(0);
    state = run(state, { type: "tick" });
    expect(loopIndexShown(state)).toBe(1);
    state = run(state, { type: "tick" });
    expect(loopIndexShown(state)).toBe(2);
  });

  it("dwells longer on the newest", () => {
    let state = playing();
    expect(tickDelay(state)).toBe(1500);
    state = run(state, { type: "tick" });
    expect(tickDelay(state)).toBe(500);
  });

  it("does nothing unless playing", () => {
    const loading = run(synced(), { type: "play" });
    expect(run(loading, { type: "tick" })).toBe(loading);
  });

  it("adopts the latest loop at the wrap only", () => {
    const next = [
      frame("2026-11-30T00:07:00Z"),
      frame("2026-11-30T00:13:57Z"),
      frame("2026-11-30T00:15:58Z"),
    ];
    let state = run(playing(), { type: "sync", loop: next });
    expect(loopFramesToMount(state)).toHaveLength(3);
    expect(loopFramesToMount(state)[0]).not.toBe(next[0]);
    state = run(state, { type: "tick" });
    expect(loopFramesToMount(state)).toEqual(next);
    expect(loopIndexShown(state)).toBe(0);
  });
});

describe("pause and seek", () => {
  it("pause keeps the frame and the mounted frames", () => {
    const state = run(
      synced(),
      { type: "play" },
      { type: "loaded" },
      { type: "tick" },
      { type: "pause" },
    );
    expect(loopStatus(state)).toBe("paused");
    expect(loopIndexShown(state)).toBe(0);
    expect(loopFramesToMount(state)).toHaveLength(3);
  });

  it("seek engages, shows that frame and pauses a playing loop", () => {
    const engaged = run(synced(), { type: "seek", index: 1 });
    expect(loopFramesToMount(engaged)).toHaveLength(3);
    expect(loopIndexShown(engaged)).toBe(1);
    expect(loopStatus(engaged)).toBe("paused");
    for (const before of [
      run(synced(), { type: "play" }),
      run(synced(), { type: "play" }, { type: "loaded" }),
    ]) {
      const after = run(before, { type: "seek", index: 0 });
      expect(loopStatus(after)).toBe("paused");
      expect(loopIndexShown(after)).toBe(0);
    }
  });

  it("clamps a seek into range", () => {
    expect(loopIndexShown(run(synced(), { type: "seek", index: 9 }))).toBe(2);
    expect(loopIndexShown(run(synced(), { type: "seek", index: -3 }))).toBe(0);
  });
});

describe("a new loop from the poll", () => {
  const next = () => [
    frame("2026-11-30T00:07:00Z"),
    frame("2026-11-30T00:13:57Z"),
    frame("2026-11-30T00:15:58Z"),
  ];

  it("keeps the newest on screen when it was", () => {
    const state = run(synced(), { type: "play" }, { type: "pause" }, {
      type: "sync",
      loop: next(),
    });
    expect(loopIndexShown(state)).toBe(2);
    expect(loopFramesToMount(state)).toHaveLength(3);
  });

  it("keeps the same frame time on screen, else moves to the newest", () => {
    const keep = run(synced(), { type: "seek", index: 1 }, { type: "sync", loop: next() });
    expect(loopIndexShown(keep)).toBe(0);
    const gone = run(synced(), { type: "seek", index: 0 }, { type: "sync", loop: next() });
    expect(loopIndexShown(gone)).toBe(2);
  });

  it("is adopted while loading, which stays loading", () => {
    const state = run(synced(), { type: "play" }, { type: "sync", loop: next() });
    expect(loopStatus(state)).toBe("loading");
    expect(loopFramesToMount(state)[2]).toEqual(next()[2]);
  });

  it("keeps state identity for an unchanged loop", () => {
    const state = run(synced(), { type: "seek", index: 1 });
    expect(run(state, { type: "sync", loop: loopOf3() })).toBe(state);
  });

  it("disengages when the loop shrinks to one frame", () => {
    const state = run(synced(), { type: "play" }, { type: "sync", loop: [frame("2026-11-30T00:13:57Z")] });
    expect(loopStatus(state)).toBe("paused");
    expect(loopFramesToMount(state)).toHaveLength(1);
    expect(loopControlsOffered(state)).toBe(false);
  });
});

describe("stop", () => {
  it("returns to the single newest frame", () => {
    const loop = loopOf3();
    const state = run(
      synced(loop),
      { type: "play" },
      { type: "loaded" },
      { type: "tick" },
      { type: "tick" },
      { type: "stop" },
    );
    expect(loopFramesToMount(state)).toEqual([loop[2]]);
    expect(loopIndexShown(state)).toBe(0);
    expect(loopStatus(state)).toBe("paused");
  });
});

describe("moved", () => {
  const paused = (index: number) => run(synced(), { type: "seek", index });

  it("collapses a paused loop to the frame on screen", () => {
    const loop = loopOf3();
    const state = run(synced(loop), { type: "seek", index: 1 }, { type: "moved" });
    expect(loopFramesToMount(state)).toEqual([loop[1]]);
    expect(loopFramesToMount(state)[0]).toBe(loop[1]);
    expect(loopIndexShown(state)).toBe(0);
    expect(loopStatus(state)).toBe("paused");
    expect(loopOnNewest(state)).toBe(false);
    expect(loopSlider(state)).toEqual({ max: 2, value: 1 });
  });

  it("on the newest frame is the ordinary not-engaged state", () => {
    const state = run(paused(2), { type: "moved" });
    expect(state).toEqual({ ...synced(), engaged: false });
    expect(loopOnNewest(state)).toBe(true);
    expect(loopSlider(state)).toEqual({ max: 2, value: 2 });
  });

  it("is ignored when not engaged, loading or playing", () => {
    const idle = synced();
    expect(run(idle, { type: "moved" })).toBe(idle);
    const loading = run(synced(), { type: "play" });
    expect(run(loading, { type: "moved" })).toBe(loading);
    const playing = run(loading, { type: "loaded" });
    expect(run(playing, { type: "moved" })).toBe(playing);
  });

  it("seek from a held frame engages the whole loop at the chosen index", () => {
    const state = run(paused(1), { type: "moved" }, { type: "seek", index: 0 });
    expect(loopFramesToMount(state)).toHaveLength(3);
    expect(loopIndexShown(state)).toBe(0);
    expect(loopStatus(state)).toBe("paused");
  });

  it("play from a held frame loads the whole loop with that frame on screen", () => {
    const state = run(paused(1), { type: "moved" }, { type: "play" });
    expect(loopFramesToMount(state)).toHaveLength(3);
    expect(loopIndexShown(state)).toBe(1);
    expect(loopStatus(state)).toBe("loading");
  });

  it("sync keeps the held frame while it is in the loop, else falls back to the newest", () => {
    const held = run(paused(1), { type: "moved" });
    const kept = run(held, {
      type: "sync",
      loop: [loopOf3()[1], loopOf3()[2], frame("2026-11-30T00:15:58Z")],
    });
    expect(loopOnNewest(kept)).toBe(false);
    expect(loopSlider(kept)).toEqual({ max: 2, value: 0 });
    const gone = run(held, {
      type: "sync",
      loop: [loopOf3()[2], frame("2026-11-30T00:15:58Z")],
    });
    expect(loopOnNewest(gone)).toBe(true);
    const single = run(held, { type: "sync", loop: [frame("2026-11-30T00:15:58Z")] });
    expect(loopOnNewest(single)).toBe(true);
  });

  it("stop clears it", () => {
    const state = run(paused(1), { type: "moved" }, { type: "stop" });
    expect(loopOnNewest(state)).toBe(true);
    expect(loopFramesToMount(state)).toEqual([loopOf3()[2]]);
  });
});
