// Who shows up, and when (docs/DECISIONS.md D4). Pure: the clock and the random source are passed in.

import { TUNING } from "./generated/rainforest.ts";
import type { Creature, Rng } from "./types.ts";

export type DayPart = "day" | "night";

/** Day runs 06:00 to 18:59 by the bar's local clock. */
export function dayPart(hour: number): DayPart {
  return hour >= 6 && hour < 19 ? "day" : "night";
}

export function isActive(c: Creature, part: DayPart): boolean {
  return c.active === "any" || c.active === part;
}

const RARE_UP = ["rare", "elusive", "legendary"];

/**
 * Tier weights for this time of day. A tier with nobody active passes its weight down to the next tier, so the
 * odds always add up to 100 among creatures that can actually appear.
 */
export function tierWeights(creatures: readonly Creature[], part: DayPart): Record<string, number> {
  const tiers = TUNING.tiers as readonly string[];
  const weight: Record<string, number> = {};
  for (const t of tiers) weight[t] = (TUNING.tierWeight as Record<string, number>)[t];
  for (let i = tiers.length - 1; i > 0; i--) {
    const t = tiers[i];
    if (!creatures.some((c) => c.rarity === t && isActive(c, part))) {
      weight[tiers[i - 1]] += weight[t];
      weight[t] = 0;
    }
  }
  return weight;
}

/** Picks one key from a weight table. */
function weighted(weights: Record<string, number>, rng: Rng): string | null {
  let total = 0;
  for (const k of Object.keys(weights)) total += weights[k];
  if (total <= 0) return null;
  let r = rng() * total;
  for (const k of Object.keys(weights)) {
    if (weights[k] <= 0) continue;
    r -= weights[k];
    if (r < 0) return k;
  }
  // Floating-point leftovers land on the last tier with weight.
  const keys = Object.keys(weights).filter((k) => weights[k] > 0);
  return keys[keys.length - 1];
}

export interface Spawn {
  creature: Creature;
  /** The pity counter after this encounter. */
  pity: number;
}

/**
 * Picks the next creature. `pity` counts encounters since the last Rare or better; once it reaches TUNING.pity,
 * only Rare or better can appear (if any is active now).
 */
export function pickCreature(creatures: readonly Creature[], part: DayPart, pity: number, rng: Rng): Spawn | null {
  const weights = tierWeights(creatures, part);
  if (pity >= TUNING.pity) {
    const forced: Record<string, number> = {};
    let any = false;
    for (const t of RARE_UP) {
      forced[t] = weights[t];
      if (weights[t] > 0) any = true;
    }
    if (any) for (const t of Object.keys(weights)) weights[t] = forced[t] || 0;
  }
  const tier = weighted(weights, rng);
  if (!tier) return null;
  const pool = creatures.filter((c) => c.rarity === tier && isActive(c, part));
  if (!pool.length) return null;
  const creature = pool[Math.min(pool.length - 1, Math.floor(rng() * pool.length))];
  return { creature, pity: RARE_UP.indexOf(tier) >= 0 ? 0 : pity + 1 };
}

export type Rate = "calm" | "normal" | "busy";

/** Milliseconds until the next creature arrives at this encounter rate. */
export function nextArrivalMs(rate: Rate, rng: Rng): number {
  const range = (TUNING.encounterMin as Record<string, readonly number[]>)[rate] || TUNING.encounterMin.normal;
  const minutes = range[0] + rng() * (range[1] - range[0]);
  return Math.round(minutes * 60000);
}
