// The field journal, kept in localStorage. Versioned, and loading never throws: a missing, broken or unknown save
// starts a fresh journal.

export const SAVE_KEY = "cq.v1";

export interface Journal {
  v: 1;
  /** Times caught (or photographed), by creature id. */
  caught: Record<string, number>;
  /** Creatures met at least once. */
  seen: Record<string, number>;
  encounters: number;
  /** Encounters since the last Rare or better. */
  pity: number;
}

export interface Store {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
}

export function fresh(): Journal {
  return { v: 1, caught: {}, seen: {}, encounters: 0, pity: 0 };
}

function counts(v: unknown): Record<string, number> {
  const out: Record<string, number> = {};
  if (!v || typeof v !== "object") return out;
  for (const k of Object.keys(v as object)) {
    const n = (v as Record<string, unknown>)[k];
    if (typeof n === "number" && n > 0 && isFinite(n)) out[k] = Math.floor(n);
  }
  return out;
}

export function load(store: Store | null): Journal {
  if (!store) return fresh();
  try {
    const raw = store.getItem(SAVE_KEY);
    if (!raw) return fresh();
    const d = JSON.parse(raw) as Partial<Journal>;
    if (!d || d.v !== 1) return fresh();
    const num = (n: unknown) => (typeof n === "number" && n >= 0 && isFinite(n) ? Math.floor(n) : 0);
    return { v: 1, caught: counts(d.caught), seen: counts(d.seen), encounters: num(d.encounters), pity: num(d.pity) };
  } catch {
    return fresh();
  }
}

/** Saves the journal. Returns false if storage refused it; the game keeps running either way. */
export function save(store: Store | null, j: Journal): boolean {
  if (!store) return false;
  try {
    store.setItem(SAVE_KEY, JSON.stringify(j));
    return true;
  } catch {
    return false;
  }
}

/** The device's localStorage, or null where there is none. */
export function deviceStore(): Store | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}
