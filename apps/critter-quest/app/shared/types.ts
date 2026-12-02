// Shapes shared by the generated roster and the game logic.

export type Rarity = "common" | "uncommon" | "rare" | "elusive" | "legendary";
export type Layer = "floor" | "understory" | "canopy";
export type Active = "day" | "night" | "any";
export type Mechanic = "net" | "stalk";

export interface Creature {
  id: string;
  name: string;
  category: string;
  layer: string; // Layer
  active: string; // Active
  rarity: string; // Rarity
  difficulty: number; // 1..5
  mechanic: string; // Mechanic
  fact: string;
  w: number;
  h: number;
  /** XPM2 sprite source, tone-mapped, '.' transparent. */
  xpm: string;
}

/** Random source in [0, 1). The app passes Math.random; tests pass a seeded generator. */
export type Rng = () => number;
