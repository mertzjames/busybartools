// Logic tests for Critter Quest (run by tests/check.sh under Node 24):
//   node --experimental-strip-types --test tests/game.test.mts
//
// Spawning and pity, Net Swipe judging against the exported meter frames, the Stealth Stalk state machine, catch
// resolution, the save file, the screen diff and its recovery, journal cards and field notes, and the generated
// data (sprites, animation files).
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

import { CREATURES, METER, TUNING } from "../app/shared/generated/rainforest.ts";
import { dayPart, nextArrivalMs, pickCreature, tierWeights } from "../app/shared/spawn.ts";
import { advance, grab, judgeSwipe, meterPath, resolve, setBack, startStalk, tune, turn, watching } from "../app/shared/catch.ts";
import { fresh, load, save, SAVE_KEY, type Store } from "../app/shared/save.ts";
import { backdropPath, panel, pips, silhouette, spritePos, stalkBar } from "../app/shared/view.ts";
import { createScreen, type ScreenIO } from "../app/shared/screen.ts";
import { catchFact, catchLine, FULL_STAGE, journalCards, notesStage } from "../app/shared/cards.ts";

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

// ---- the screen diff (D12) ----

/** A fake bar that records requests and can be told to refuse them, like a busy or taken-over bar. */
function fakeBar() {
  const log: string[] = [];
  const held = new Map<string, string>(); // what the bar shows: id -> JSON
  const bar = { log, held, refuse: false };
  const io: ScreenIO = {
    async draw(els) {
      log.push("draw " + els.map((e) => e.id).join(","));
      if (bar.refuse) throw new Error("Not drawn due to low priority"); // the bar's 409 during a takeover
      for (const e of els) held.set(e.id, JSON.stringify(e));
    },
    async clear(ids) {
      log.push(ids ? "clear " + ids.join(",") : "clear all");
      if (bar.refuse) throw new Error("this application_name is currently not displaying anything");
      if (!ids) return void held.clear();
      // The bar refuses the whole request if any id is missing, and an empty list when it holds nothing of ours.
      if (!held.size || ids.some((id) => !held.has(id))) throw new Error("one of element_ids is non-existent");
      for (const id of ids) held.delete(id);
    },
  };
  return { bar, io };
}

const el = (id: string, v = 0) => ({ id, type: "text", text: id + v });

test("screen: sends only what changed, and clears what is no longer wanted", async () => {
  const { bar, io } = fakeBar();
  const drawn: string[][] = [];
  const s = createScreen((ids) => drawn.push(ids));
  s.show([el("stage"), el("name")]);
  assert.equal(await s.flush(io), true);
  s.show([el("stage"), el("name", 1)]);
  assert.equal(await s.flush(io), true);
  s.show([el("stage")]);
  assert.equal(await s.flush(io), true);
  assert.equal(await s.flush(io), true);
  assert.deepEqual(bar.log, ["draw stage,name", "draw name", "clear name"]);
  assert.deepEqual(drawn, [["stage", "name"], ["name"]]);
  assert.deepEqual([...bar.held.keys()], ["stage"]);
});

test("screen: a failed draw is not forgotten; everything is redrawn once the bar accepts it", async () => {
  const { bar, io } = fakeBar();
  const s = createScreen(() => {});
  s.show([el("stage"), el("eye")]);
  await s.flush(io);
  bar.refuse = true;
  s.patch([el("eye", 1)]);
  assert.equal(await s.flush(io), false);
  assert.equal(s.onBar("eye"), false);
  assert.equal((s.lastError as Error).message, "Not drawn due to low priority");
  bar.refuse = false;
  bar.log.length = 0;
  assert.equal(await s.flush(io), true);
  assert.deepEqual(bar.log, ["clear all", "draw stage,eye"]);
  assert.equal(bar.held.get("eye"), JSON.stringify(el("eye", 1)));
});

test("screen: a refused clear leaves no stale element behind", async () => {
  const { bar, io } = fakeBar();
  const s = createScreen(() => {});
  s.show([el("stage"), el("panel"), el("sprite")]);
  await s.flush(io);
  bar.held.delete("panel"); // the bar lost one of ours, so clearing it is refused as a whole
  s.show([el("stage")]);
  assert.equal(await s.flush(io), false);
  assert.equal(await s.flush(io), true);
  assert.deepEqual([...bar.held.keys()], ["stage"]);
});

test("screen: probe notices a takeover that ended while nothing changed", async () => {
  const { bar, io } = fakeBar();
  const s = createScreen(() => {});
  assert.equal(await s.probe(io), true); // nothing drawn yet: nothing to check
  s.show([el("stage")]);
  await s.flush(io);
  assert.equal(await s.probe(io), true);
  bar.held.clear(); // another app took the screen and let go: ours are gone, and nothing told us
  assert.equal(await s.probe(io), false);
  assert.equal(await s.flush(io), true);
  assert.deepEqual([...bar.held.keys()], ["stage"]);
});

test("screen: keeps redrawing while the screen is taken, then recovers", async () => {
  const { bar, io } = fakeBar();
  const s = createScreen(() => {});
  s.show([el("stage")]);
  await s.flush(io);
  bar.refuse = true;
  s.patch([el("eye")]);
  for (let i = 0; i < 3; i++) assert.equal(await s.flush(io), false);
  bar.refuse = false;
  assert.equal(await s.flush(io), true);
  assert.deepEqual([...bar.held.keys()].sort(), ["eye", "stage"]);
});

test("screen: resend redraws an unchanged element, and reports it drawn", async () => {
  const { bar, io } = fakeBar();
  const drawn: string[][] = [];
  const s = createScreen((ids) => drawn.push(ids));
  s.show([el("stage"), el("meter")]);
  await s.flush(io);
  s.resend("meter");
  s.show([el("stage"), el("meter")]);
  await s.flush(io);
  assert.deepEqual(bar.log, ["draw stage,meter", "draw meter"]);
  assert.deepEqual(drawn, [["stage", "meter"], ["meter"]]);
});

test("screen: a change made while a draw is in flight is sent next", async () => {
  const { bar, io } = fakeBar();
  const s = createScreen(() => {});
  s.show([el("eye", 0)]);
  const first = s.flush(io);
  s.patch([el("eye", 1)]); // before the request resolves
  await first;
  await s.flush(io);
  assert.equal(bar.held.get("eye"), JSON.stringify(el("eye", 1)));
});

const byId = (id: string) => CREATURES.find((k) => k.id === id)!;
const titles = (cards: { title: string }[]) => cards.map((k) => k.title);

test("journal cards: unseen and seen creatures show no notes", () => {
  const c = byId("glasswing-butterfly");
  const base = { caught: 0, seen: 0, photo: false, total: 3, count: CREATURES.length };
  assert.deepEqual(journalCards(c, base), [{ title: "???", body: "not yet seen   3/" + CREATURES.length }]);
  const seen = journalCards(c, { ...base, seen: 2 });
  assert.deepEqual(titles(seen), [c.name, c.name]);
  assert.equal(seen[1].body, "Catch it to read its field notes");
  assert.equal(journalCards(c, { ...base, seen: 1, photo: true })[1].body, "Photograph it to read its field notes");
});

test("journal cards: a common creature's notes unlock over three catches", () => {
  const c = byId("glasswing-butterfly"); // common: stages at 1, 2, 3 catches; 3 facts
  const at = (caught: number) => journalCards(c, { caught, seen: caught, photo: false, total: 1, count: 10 });
  assert.deepEqual(titles(at(1)), [c.name, "Species", "Range", "Habitat", "Fact 1/3", "Read more at", "Next catch"]);
  assert.equal(at(1)[0].body, "caught x1   1/10");
  assert.equal(at(1)[6].body, "reveals its size, diet and a fact");
  assert.deepEqual(titles(at(2)), [c.name, "Species", "Range", "Habitat", "Size", "Diet", "Fact 1/3", "Fact 2/3",
    "Read more at", "Next catch"]);
  assert.equal(at(2)[9].body, "reveals its status and a fact");
  const full = at(3);
  assert.deepEqual(titles(full), [c.name, "Species", "Range", "Habitat", "Size", "Diet", "Status", "Fact 1/3",
    "Fact 2/3", "Fact 3/3", "Read more at"]);
  assert.deepEqual(titles(at(9)), titles(full));
  assert.deepEqual(full[full.length - 1], { title: "Read more at", body: c.notes.link, wide: true });
  assert.equal(full.filter((k) => k.wide).length, 1, "only the link card is wide");
  assert.deepEqual(full.filter((k) => k.title.startsWith("Fact ")).map((k) => k.body), c.notes.facts);
});

test("journal cards: rarer creatures reveal faster", () => {
  const morpho = byId("blue-morpho"); // rare: 1, 2, 2
  assert.equal(notesStage(morpho, 1), 1);
  assert.equal(notesStage(morpho, 2), FULL_STAGE);
  const one = journalCards(morpho, { caught: 1, seen: 1, photo: false, total: 1, count: 10 });
  assert.equal(one[one.length - 1].body, "reveals its size, diet, status and 2 facts");
  const jaguar = byId("jaguar"); // legendary: everything on the first photo
  assert.equal(notesStage(jaguar, 0), 0);
  assert.equal(notesStage(jaguar, 1), FULL_STAGE);
  const cards = journalCards(jaguar, { caught: 1, seen: 1, photo: true, total: 1, count: 10 });
  assert.equal(cards[0].body.split(" ")[0], "photo");
  assert.ok(!titles(cards).includes("Next photo"));
  const beetle = byId("rhinoceros-beetle"); // two facts: its last stage adds only the status
  const two = journalCards(beetle, { caught: 2, seen: 2, photo: false, total: 1, count: 10 });
  assert.equal(two[two.length - 1].body, "reveals its status");
});

test("after a catch: what the result line says, and which fact it shows", () => {
  const c = byId("glasswing-butterfly");
  assert.equal(catchLine(c, 0, 1), "New in your journal");
  assert.equal(catchLine(c, 1, 2), "New field notes!");
  assert.equal(catchLine(c, 2, 3), "Notes complete!");
  assert.equal(catchLine(c, 3, 4), "Logged x4");
  assert.equal(catchFact(c, 0, 1), c.notes.facts[0]);
  assert.equal(catchFact(c, 1, 2), c.notes.facts[1]);
  assert.equal(catchFact(c, 2, 3), c.notes.facts[2]);
  const later = [4, 5, 6].map((n) => catchFact(c, n - 1, n));
  assert.deepEqual([...later].sort(), [...c.notes.facts].sort(), "once complete, the facts take turns");
  const morpho = byId("blue-morpho");
  assert.equal(catchLine(morpho, 1, 2), "Notes complete!");
  assert.equal(catchFact(morpho, 1, 2), morpho.notes.facts[1], "a jump of two stages shows the first new fact");
  const beetle = byId("rhinoceros-beetle");
  assert.ok(beetle.notes.facts.includes(catchFact(beetle, 2, 3)), "a stage with no new fact still shows one");
});

test("every creature ships field notes and a short link", () => {
  for (const c of CREATURES) {
    const n = c.notes;
    for (const t of [n.scientific, n.range, n.habitat, n.size, n.diet, n.status, ...n.facts]) {
      assert.ok(t.length > 0 && t.length <= 64, c.id + ": " + t);
      assert.match(t, /^[\x20-\x7e]+$/, c.id + ": ASCII only");
    }
    assert.ok(n.facts.length >= 2 && n.facts.length <= 3, c.id);
    assert.match(n.link, /^w\.wiki\/[A-Za-z0-9_~-]+$/, c.id);
  }
});
