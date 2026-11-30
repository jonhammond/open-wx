import { sameFrame, type Frame } from "./frame-time";

/** Wait before the next step, in ms; the newest frame dwells longer. */
export const STEP_MS = 500;
export const NEWEST_DWELL_MS = 1500;

/** Playback waits this long for the frames to load before it starts anyway. */
export const LOADING_CAP_MS = 8000;

export type LoopStatus = "paused" | "loading" | "playing";

export type LoopState = {
  /** The newest loop the poll has produced. */
  latest: readonly Frame[];
  /** Whether every frame of `mounted` is on the map; false means only the newest. */
  engaged: boolean;
  /** The loop on the map while engaged. */
  mounted: readonly Frame[];
  /** Index into `mounted` while engaged. */
  index: number;
  status: LoopStatus;
  /**
   * While not engaged: an older frame the viewer left on screen when they
   * moved the map, the only one mounted. Null means the newest.
   */
  held: Frame | null;
};

export type LoopAction =
  | { type: "sync"; loop: readonly Frame[] }
  | { type: "play" }
  | { type: "pause" }
  | { type: "seek"; index: number }
  | { type: "tick" }
  | { type: "loaded" }
  | { type: "moved" }
  | { type: "stop" };

export const initialLoop: LoopState = {
  latest: [],
  engaged: false,
  mounted: [],
  index: 0,
  status: "paused",
  held: null,
};

const timeOf = (frame: Frame) => (frame.pinned ? frame.time : null);

/** Same frames, compared by time, not by reference. */
function sameLoop(a: readonly Frame[], b: readonly Frame[]): boolean {
  return a.length === b.length && a.every((frame, i) => sameFrame(frame, b[i]));
}

const disengaged = (state: LoopState): LoopState => ({
  ...state,
  engaged: false,
  mounted: [],
  index: 0,
  status: "paused",
  held: null,
});

const engage = (state: LoopState, index: number, status: LoopStatus): LoopState => ({
  ...state,
  engaged: true,
  mounted: state.latest,
  index,
  status,
  held: null,
});

/** Where `frame` sits in `loop`, matched by time; -1 when it is not there. */
const positionIn = (loop: readonly Frame[], frame: Frame) => {
  const time = timeOf(frame);
  return loop.findIndex((other) => time !== null && timeOf(other) === time);
};

function sync(state: LoopState, loop: readonly Frame[]): LoopState {
  const latest = sameLoop(state.latest, loop) ? state.latest : loop;
  if (!state.engaged) {
    if (state.held && (latest.length < 2 || positionIn(latest, state.held) === -1)) {
      return { ...state, latest, held: null };
    }
    return latest === state.latest ? state : { ...state, latest };
  }
  if (latest.length < 2) return disengaged({ ...state, latest });
  // While playing, the loop changes at the wrap, so a step never jumps.
  if (state.status === "playing" || sameLoop(state.mounted, latest)) {
    return latest === state.latest ? state : { ...state, latest };
  }
  const onNewest = state.index === state.mounted.length - 1;
  const time = timeOf(state.mounted[state.index]);
  const found = latest.findIndex((frame) => time !== null && timeOf(frame) === time);
  return {
    ...state,
    latest,
    mounted: latest,
    index: onNewest || found === -1 ? latest.length - 1 : found,
  };
}

export function loopReducer(state: LoopState, action: LoopAction): LoopState {
  switch (action.type) {
    case "sync":
      return sync(state, action.loop);
    case "play":
      if (state.latest.length < 2 || state.status !== "paused") return state;
      return state.engaged
        ? { ...state, status: "playing" }
        : engage(
            state,
            state.held
              ? Math.max(positionIn(state.latest, state.held), 0)
              : state.latest.length - 1,
            "loading",
          );
    case "pause":
      return state.status === "paused" ? state : { ...state, status: "paused" };
    case "seek": {
      if (state.latest.length < 2) return state;
      const count = state.engaged ? state.mounted.length : state.latest.length;
      const index = Math.min(Math.max(action.index, 0), count - 1);
      return state.engaged
        ? { ...state, index, status: "paused" }
        : engage(state, index, "paused");
    }
    case "tick": {
      if (state.status !== "playing") return state;
      if (state.index < state.mounted.length - 1) {
        return { ...state, index: state.index + 1 };
      }
      // The wrap is the one place the loop is replaced.
      return { ...state, index: 0, mounted: state.latest };
    }
    case "loaded":
      return state.status === "loading" ? { ...state, status: "playing" } : state;
    case "moved": {
      if (!state.engaged || state.status !== "paused") return state;
      const onNewest = state.index === state.mounted.length - 1;
      return {
        ...disengaged(state),
        held: onNewest ? null : state.mounted[state.index],
      };
    }
    case "stop":
      return state.engaged || state.held || state.status !== "paused"
        ? disengaged(state)
        : state;
  }
}

/** The frames to put on the map: the whole loop when engaged, else the newest. */
export function loopFramesToMount(state: LoopState): readonly Frame[] {
  if (state.engaged) return state.mounted;
  if (state.held) return [state.held];
  const newest = state.latest.at(-1);
  return newest ? [newest] : [];
}

/** The index of the frame on screen within `loopFramesToMount`. */
export const loopIndexShown = (state: LoopState): number =>
  state.engaged ? state.index : 0;

export const loopStatus = (state: LoopState): LoopStatus => state.status;

export const loopControlsOffered = (state: LoopState): boolean =>
  state.latest.length > 1;

/** The scrubber's range; before the loop is engaged it already spans the whole loop. */
export function loopSlider(state: LoopState): { max: number; value: number } {
  if (state.engaged) return { max: state.mounted.length - 1, value: state.index };
  const max = Math.max(state.latest.length - 1, 0);
  const held = state.held ? positionIn(state.latest, state.held) : -1;
  return { max, value: held === -1 ? max : held };
}

/** Milliseconds before the next tick. */
export const tickDelay = (state: LoopState): number =>
  state.engaged && state.index === state.mounted.length - 1
    ? NEWEST_DWELL_MS
    : STEP_MS;

/** Whether the newest frame is the one on screen. */
export const loopOnNewest = (state: LoopState): boolean =>
  state.engaged ? state.index === state.mounted.length - 1 : state.held === null;
