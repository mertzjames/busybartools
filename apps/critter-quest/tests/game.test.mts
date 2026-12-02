// Logic tests for Critter Quest (run by tests/check.sh under Node 24):
//   node --experimental-strip-types --test tests/game.test.mts
//
// Spawning and pity, Net Swipe judging against the exported meter frames, the Stealth Stalk state machine, catch
// resolution, the save file, and the generated data (sprites, animation files).
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { CREATURES, METER, TUNING } from "../app/shared/generated/rainforest.ts";
import { dayPart, nextArrivalMs, pickCreature, tierWeights } from "../app/shared/spawn.ts";
import { advance, grab, judgeSwipe, meterPath, resolve, setBack, startStalk, tune, turn, watching } from "../app/shared/catch.ts";
import { fresh, load, save, SAVE_KEY, type Store } from "../app/shared/save.ts";
import { backdropPath, panel, pips, silhouette, spritePos, stalkBar } from "../app/shared/view.ts";

const APP = new URL("../app/src/", import.meta.url);

/** Seeded generator (mulberry32) so every run is the same. */
function seeded(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

test("day runs 06:00 to 18:59", () => {
  assert.equal(dayPart(5), "night");
  assert.equal(dayPart(6), "day");
  assert.equal(dayPart(18), "day");
  assert.equal(dayPart(19), "night");
  assert.equal(dayPart(0), "night");
});

test("tier weights pass down from empty tiers and always total 100", () => {
  for (const part of ["day", "night"] as const) {
    const w = tierWeights(CREATURES, part);
    const total = Object.values(w).reduce((a, b) => a + b, 0);
    assert.ok(Math.abs(total - 100) < 1e-9, `${part}: ${total}`);
  }
  // Nobody Elusive is active by day in the slice: its 4.5% goes to Rare.
  const day = tierWeights(CREATURES, "day");
  assert.equal(day.elusive, 0);
  assert.equal(day.rare, 17.5);
});

test("only creatures active now appear, at roughly their tier's share", () => {
  const rng = seeded(1);
  const counts: Record<string, number> = {};
  let pity = 0;
  const N = 20000;
  for (let i = 0; i < N; i++) {
    const s = pickCreature(CREATURES, "night", 0, rng)!; // pity held at 0 to measure raw odds
    assert.ok(s.creature.active === "night" || s.creature.active === "any", s.creature.id);
    counts[s.creature.rarity] = (counts[s.creature.rarity] || 0) + 1;
    pity = s.pity;
  }
  assert.ok(pity >= 0);
  assert.ok(Math.abs(counts.common / N - 0.55) < 0.02, `common ${counts.common / N}`);
  assert.ok(Math.abs(counts.uncommon / N - 0.27) < 0.02, `uncommon ${counts.uncommon / N}`);
  assert.ok(Math.abs(counts.rare / N - 0.13) < 0.015, `rare ${counts.rare / N}`);
});

test("pity guarantees a Rare or better, then resets", () => {
  const rng = seeded(2);
  for (let i = 0; i < 200; i++) {
    const s = pickCreature(CREATURES, "day", TUNING.pity, rng)!;
    assert.ok(["rare", "elusive", "legendary"].includes(s.creature.rarity), s.creature.rarity);
    assert.equal(s.pity, 0);
  }
  const common = CREATURES.filter((c) => c.rarity === "common");
  const s = pickCreature(common, "day", 3, rng)!;
  assert.equal(s.pity, 4);
});

test("arrival delays stay inside the encounter-rate ranges", () => {
  const rng = seeded(3);
  for (const rate of ["calm", "normal", "busy"] as const) {
    const [lo, hi] = TUNING.encounterMin[rate];
    for (let i = 0; i < 500; i++) {
      const ms = nextArrivalMs(rate, rng);
      assert.ok(ms >= lo * 60000 && ms <= hi * 60000, `${rate} ${ms}`);
    }
  }
});

test("Net Swipe judges against the frame the firmware is showing", () => {
  for (let d = 1; d <= 5; d++) {
    const level = METER.levels[d - 1];
    for (let z = 0; z < 3; z++) {
      const [z0, z1] = level.zones[z];
      level.positions.forEach((x, frame) => {
        const ms = (frame * 1000) / METER.fps + 1; // 1 ms into the frame
        const got = judgeSwipe(d, z, ms);
        assert.equal(got.x, x);
        const off = x < z0 ? z0 - x : x > z1 ? x - z1 : 0;
        assert.equal(got.judge, off === 0 ? "hit" : off <= TUNING.nearPx ? "near" : "miss", `d${d} z${z} f${frame}`);
      });
      // It loops: one full cycle later reads the same frame.
      const cycle = (level.positions.length * 1000) / METER.fps;
      assert.deepEqual(judgeSwipe(d, z, 5), judgeSwipe(d, z, cycle + 5));
      assert.ok(existsSync(new URL(meterPath(d, z), APP)), meterPath(d, z));
    }
  }
});

test("catch resolution: hits always catch; the last miss always flees", () => {
  const rng = seeded(4);
  for (let d = 1; d <= 5; d++) {
    assert.equal(resolve("hit", d, 1, rng), "caught");
    assert.equal(resolve("miss", d, 1, rng), "fled");
  }
  // Flee chance after a miss matches the table.
  let fled = 0;
  for (let i = 0; i < 10000; i++) if (resolve("miss", 3, 2, rng) === "fled") fled++;
  assert.ok(Math.abs(fled / 10000 - tune(3).flee) < 0.02);
  // A near miss catches at the near chance.
  let caught = 0;
  for (let i = 0; i < 10000; i++) if (resolve("near", 1, 3, rng) === "caught") caught++;
  assert.ok(Math.abs(caught / 10000 - tune(1).near) < 0.02);
});

test("Stealth Stalk: creep while it looks away, freeze while it watches", () => {
  const rng = seeded(5);
  const t = tune(2).stalk;
  const s = startStalk(2, 0, rng);
  assert.equal(s.phase, "away");
  assert.equal(s.steps, t.steps);
  assert.ok(s.phaseEnd >= t.away[0] && s.phaseEnd <= t.away[1]);

  // Creeping while it looks away fills the bar; backing off never hurts.
  assert.equal(turn(s, 1, 10), "moved");
  assert.equal(turn(s, -1, 20), "backed");
  assert.equal(turn(s, -1, 30), "none");

  // away -> warn: still safe to move during the warning.
  let now = s.phaseEnd;
  assert.ok(advance(s, now, rng));
  assert.equal(s.phase, "warn");
  assert.equal(turn(s, 1, now + 1), "moved");

  // warn -> watch: a grace period for input latency, then moving spooks it.
  now = s.phaseEnd;
  advance(s, now, rng);
  assert.equal(s.phase, "watch");
  assert.equal(watching(s, now + t.grace - 1), false);
  assert.equal(turn(s, 1, now + t.grace - 1), "moved");
  assert.equal(turn(s, 1, now + t.grace), "spooked");
  assert.equal(grab(s, now + t.grace), "miss");

  // Back to away; fill the bar and grab.
  now = s.phaseEnd;
  advance(s, now, rng);
  assert.equal(s.phase, "away");
  while (s.progress < s.steps - 1) assert.equal(turn(s, 1, now), "moved");
  assert.equal(grab(s, now), "miss", "a lunge from too far");
  assert.equal(turn(s, 1, now), "ready");
  assert.equal(grab(s, now), "hit");

  setBack(s);
  assert.equal(s.progress, Math.floor(t.steps / 2));
});

test("advance catches up across several phases at once", () => {
  const rng = seeded(6);
  const s = startStalk(5, 0, rng);
  assert.ok(advance(s, 60000, rng));
  assert.ok(s.phaseEnd > 60000);
  assert.ok(s.phaseStart <= 60000);
});

function memoryStore(): Store & { data: Map<string, string> } {
  const data = new Map<string, string>();
  return { data, getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v) };
}

test("the journal round-trips and survives bad data", () => {
  const store = memoryStore();
  assert.deepEqual(load(store), fresh());
  const j = fresh();
  j.caught["jaguar"] = 2;
  j.seen["jaguar"] = 3;
  j.encounters = 40;
  j.pity = 7;
  assert.ok(save(store, j));
  assert.deepEqual(load(store), j);

  store.data.set(SAVE_KEY, "{not json");
  assert.deepEqual(load(store), fresh());
  store.data.set(SAVE_KEY, JSON.stringify({ v: 2, caught: { a: 1 } }));
  assert.deepEqual(load(store), fresh());
  store.data.set(SAVE_KEY, JSON.stringify({ v: 1, caught: { a: 2, b: -1, c: "x" }, seen: null, encounters: -3 }));
  assert.deepEqual(load(store), { v: 1, caught: { a: 2 }, seen: {}, encounters: 0, pity: 0 });

  assert.equal(load(null).v, 1);
  assert.equal(save(null, j), false);
  const broken: Store = { getItem: () => null, setItem: () => { throw new Error("full"); } };
  assert.equal(save(broken, j), false);
});

test("every sprite is a valid XPM2 that fits beside the panel", () => {
  for (const c of CREATURES) {
    const lines = c.xpm.split("\n");
    assert.equal(lines[0], "! XPM2");
    const [w, h, n, cpp] = lines[1].split(" ").map(Number);
    assert.equal(w, c.w);
    assert.equal(h, c.h);
    assert.equal(cpp, 1);
    assert.ok(n <= 32, `${c.id}: ${n} colors`);
    const rows = lines.slice(2 + n);
    assert.equal(rows.length, h, c.id);
    const keys = new Set(lines.slice(2, 2 + n).map((l) => l[0]));
    for (const r of rows) {
      assert.equal(r.length, w, c.id);
      for (const ch of r) assert.ok(keys.has(ch), `${c.id}: ${ch}`);
    }
    const p = spritePos(c);
    assert.ok(p.x >= 0 && p.x + c.w <= 26 && p.y >= 0 && p.y + c.h <= 16, `${c.id} at ${p.x},${p.y}`);
    const sil = silhouette(c.xpm, "#112233");
    assert.ok(sil.includes(". c none"));
    assert.equal(sil.split("\n").filter((l) => l.endsWith("c #112233")).length, n - 1);
  }
});

test("no rectangle keeps the firmware's default white border", () => {
  const els = [panel(), ...pips(2), ...stalkBar(3, 10), ...stalkBar(10, 10)];
  for (const el of els) {
    assert.equal(el.type, "rectangle");
    assert.equal(el.border_width, 0, el.id);
  }
  // And main.ts builds its rectangles only through rect().
  const src = readFileSync(new URL("main.ts", APP), "utf8");
  assert.ok(!src.includes('type: "rectangle"'), "main.ts: use rect() so the border is off");
});

test("every backdrop the game can ask for exists", () => {
  for (const part of ["day", "night"]) {
    for (const layer of [null, "floor", "understory", "canopy"]) {
      const path = backdropPath(part, layer);
      assert.ok(existsSync(new URL(path, APP)), path);
    }
  }
  for (const c of CREATURES) assert.ok(["floor", "understory", "canopy"].includes(c.layer), c.id);
});
