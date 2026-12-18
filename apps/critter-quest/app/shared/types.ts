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
  notes: FieldNotes;
  w: number;
  h: number;
  /** XPM2 sprite source, tone-mapped, '.' transparent. */
  xpm: string;
}

/** Sourced field notes (renderer/fieldnotes.py). The sources stay in the repo; only the text ships. */
export interface FieldNotes {
  scientific: string;
  range: string;
  habitat: string;
  size: string;
  diet: string;
  status: string; // IUCN Red List category
  facts: string[];
  link: string; // short link without the scheme, e.g. "w.wiki/3jN7"
}

/** Random source in [0, 1). The app passes Math.random; tests pass a seeded generator. */
export type Rng = () => number;
