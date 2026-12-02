// The catch mechanics (docs/DECISIONS.md D4, D7). Pure state and judging; main.ts draws and feeds input.

import { METER, TUNING } from "./generated/rainforest.ts";
import type { Rng } from "./types.ts";

export type Judge = "hit" | "near" | "miss";
export type Outcome = "caught" | "retry" | "fled";

interface DifficultyRow {
  attempts: number;
  flee: number;
  near: number;
  stalk: { steps: number; away: readonly number[]; warn: number; watch: readonly number[]; grace: number };
}

export function tune(difficulty: number): DifficultyRow {
  const rows = TUNING.difficulty as unknown as Record<string, DifficultyRow>;
  return rows[String(difficulty)] || rows["3"];
}

/**
 * What one attempt's result means. A hit always catches. A near miss catches with the difficulty's near chance.
 * A miss uses up an attempt, and the creature may flee.
 */
export function resolve(judge: Judge, difficulty: number, attemptsLeft: number, rng: Rng): Outcome {
  const t = tune(difficulty);
  if (judge === "hit") return "caught";
  if (judge === "near" && rng() < t.near) return "caught";
  if (attemptsLeft <= 1) return "fled";
  return rng() < t.flee ? "fled" : "retry";
}

// --- Net Swipe ------------------------------------------------------------------------------------------------------

/** The meter animation for a difficulty and zone placement. */
export function meterPath(difficulty: number, zone: number): string {
  return `animations/meter-d${difficulty}-z${zone}.anim`;
}

/** Judges a press `elapsedMs` after the meter started playing, against the exact frames the firmware shows. */
export function judgeSwipe(difficulty: number, zone: number, elapsedMs: number): { judge: Judge; x: number } {
  const level = METER.levels[Math.max(0, Math.min(4, difficulty - 1))];
  const positions = level.positions as readonly number[];
  const frame = Math.floor((Math.max(0, elapsedMs) * METER.fps) / 1000) % positions.length;
  const x = positions[frame];
  const [z0, z1] = level.zones[zone] as readonly number[];
  if (x >= z0 && x <= z1) return { judge: "hit", x };
  const off = x < z0 ? z0 - x : x - z1;
  return { judge: off <= TUNING.nearPx ? "near" : "miss", x };
}

// --- Stealth Stalk --------------------------------------------------------------------------------------------------

export type Phase = "away" | "warn" | "watch";

export interface Stalk {
  difficulty: number;
  steps: number;
  progress: number;
  phase: Phase;
  phaseStart: number;
  phaseEnd: number;
}

function between(range: readonly number[], rng: Rng): number {
  return Math.round(range[0] + rng() * (range[1] - range[0]));
}

export function startStalk(difficulty: number, now: number, rng: Rng, progress = 0): Stalk {
  const t = tune(difficulty).stalk;
  return { difficulty, steps: t.steps, progress, phase: "away", phaseStart: now, phaseEnd: now + between(t.away, rng) };
}

/** Moves the creature through away -> warn -> watch -> away as time passes. Returns true if the phase changed. */
export function advance(s: Stalk, now: number, rng: Rng): boolean {
  const t = tune(s.difficulty).stalk;
  let changed = false;
  while (now >= s.phaseEnd) {
    const start = s.phaseEnd;
    if (s.phase === "away") {
      s.phase = "warn";
      s.phaseEnd = start + t.warn;
    } else if (s.phase === "warn") {
      s.phase = "watch";
      s.phaseEnd = start + between(t.watch, rng);
    } else {
      s.phase = "away";
      s.phaseEnd = start + between(t.away, rng);
    }
    s.phaseStart = start;
    changed = true;
  }
  return changed;
}

/** True while the creature is looking and the latency grace has passed: moving now spooks it. */
export function watching(s: Stalk, now: number): boolean {
  return s.phase === "watch" && now - s.phaseStart >= tune(s.difficulty).stalk.grace;
}

export type StalkEvent = "moved" | "backed" | "spooked" | "ready" | "none";

/** One encoder click. Clockwise creeps closer; counter-clockwise backs off and is always safe. */
export function turn(s: Stalk, delta: number, now: number): StalkEvent {
  if (delta < 0) {
    if (s.progress === 0) return "none";
    s.progress -= 1;
    return "backed";
  }
  if (watching(s, now)) return "spooked";
  if (s.progress >= s.steps) return "none";
  s.progress += 1;
  return s.progress >= s.steps ? "ready" : "moved";
}

/** The grab. Before the bar is full it's a lunge from too far away; while it watches, it sees you coming. */
export function grab(s: Stalk, now: number): Judge {
  if (s.progress < s.steps || watching(s, now)) return "miss";
  return "hit";
}

/** After a spook or a failed grab the creature retreats: half the ground is lost. */
export function setBack(s: Stalk): void {
  s.progress = Math.floor(s.progress / 2);
}
