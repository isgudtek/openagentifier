import { interpolate } from "remotion";

/** OAW house palette — matches the openagentifier UI exactly. */
export const C = {
  bg: "#0b0d1c",
  bg2: "#12152a",
  card: "#151935",
  card2: "#171b38",
  line: "#2a3060",
  line2: "#343a66",
  text: "#eef0ff",
  mut: "#8b93c9",
  soft: "#b8bfe6",
  acc: "#4353e8",
  acc2: "#7f8cff",
  mint: "#5eead4",
  ok: "#34d399",
  bad: "#ff6b81",
  warn: "#fbbf24",
} as const;

export const SANS =
  "ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Roboto, sans-serif";
export const MONO =
  "ui-monospace, SFMono-Regular, Menlo, Consolas, monospace";

/** 0→1 entrance helper. */
export const appear = (frame: number, at: number, dur = 12): number =>
  interpolate(frame, [at, at + dur], [0, 1], {
    extrapolateLeft: "clamp",
    extrapolateRight: "clamp",
  });

/** Fade + rise style from an entrance value. */
export const rise = (o: number, px = 18): React.CSSProperties => ({
  opacity: o,
  transform: `translateY(${(1 - o) * px}px)`,
});

/** Typewriter: characters revealed from `start` at `cps` chars/sec (30fps assumed). */
export const typed = (text: string, frame: number, start: number, cps = 24): string => {
  const n = Math.floor(((frame - start) / 30) * cps);
  if (n <= 0) return "";
  return text.slice(0, Math.min(text.length, n));
};

/** Show how many items of a staggered list are visible: step every `step` frames from `start`. */
export const countIn = (frame: number, start: number, step: number): number =>
  Math.max(0, Math.floor((frame - start) / step) + 1);

/** Scene timing (30 fps) — mirrored in voiceover-tts.txt. */
export const T = {
  intro: { from: 0, dur: 210 }, //      0:00–0:07
  terminal: { from: 210, dur: 270 }, //  0:07–0:16
  analyze: { from: 480, dur: 420 }, //   0:16–0:30
  review: { from: 900, dur: 420 }, //    0:30–0:44
  generate: { from: 1320, dur: 390 }, // 0:44–0:57
  demo: { from: 1710, dur: 720 }, //     0:57–1:21
  outro: { from: 2430, dur: 240 }, //    1:21–1:29
} as const;

export const TOTAL = 2670; // 1:29
