# Critter Quest: plan for a creature-catching game

> Status: **approved** with the recommended defaults in section 7. "Critter Quest" is a working title. The app's
> own `apps/critter-quest/docs/DECISIONS.md` records choices made during the build.

An ambient collecting game for the BUSY Bar. The bar shows a living biome scene. Every so often, a creature
rustles into view. Catch it with the main button and the encoder, then log it in your **field journal**. Each biome
has 100 to 150 creatures drawn from the real animals, insects, plants and fungi that live there. Creatures are
tiered by **rarity** (how often they appear) and **difficulty** (how hard they are to catch).

The first release ships one biome. Each later release adds another.

**Originality rule.** The creatures are real species, drawn as original pixel art. Nothing comes from any existing
creature-collecting franchise: no invented "monsters", no capture balls, no evolution, no type chart, no "trainer",
"gym" or "dex" vocabulary. Real ecology supplies the structure instead (habitat layer, active time, diet, rare
colour morphs).

---

## 1. Core loop

```
 AMBIENT ──(random timer)──▶ RUSTLE ──(press)──▶ ENCOUNTER ──▶ CATCH MINIGAME ──▶ RESULT ──▶ JOURNAL
    ▲          (no press: creature leaves)            │ (back: let it go)        │
    └─────────────────────────────────────────────────┴──────────────────────────┘
```

1. **Ambient.** A looping biome backdrop `.anim` (rain, swaying leaves, drifting mist). An optional small clock
   keeps the bar useful as a display.
2. **Rustle.** A creature spawns at a random time, every 2 to 20 minutes depending on the *Encounter rate* setting.
   A bush shakes, or eyes blink, or a silhouette appears, with an optional chirp. It waits about 60 s; ignore it and
   it leaves. A creature never interrupts a higher-priority BUSY session.
3. **Encounter.** The creature is revealed with its name, its tier as a coloured pip, and NEW if you've never seen it.
4. **Catch.** A short minigame (section 2), chosen by the creature's category and tuned by its difficulty.
5. **Result.** Caught, which is logged to the journal with a one-line field fact. Or *it slipped away*. After a
   failed attempt, the creature may flee or allow a retry, up to its attempt limit.
6. **Journal.** Browse with the encoder to see seen vs caught silhouettes, catch counts, completion % and rare morphs.

---

## 2. Brainstorm: using the main button and the encoder

### 2.1 Input vocabulary

The firmware gives us `start`, `ok` and `back` with `short`, `long`, `press`, `release` and `repeat`, plus `encoder`
with `delta ±1`. From those we can build:

| Gesture | How it's detected | Feels like |
|---|---|---|
| Tap | `short` | throw, confirm |
| Double tap | two `short`s within ~350 ms | quick double swipe |
| Hold / charge | `press` → `release`; duration = release time − press time | wind-up, power throw |
| Hold steady | `press`, then no `release` for N ms | patience, gentle harvest |
| Mash | count `short` or `repeat` per second | struggle, shake a branch |
| Tick | one encoder `delta` | aim one step, reel one notch |
| Direction | sign of `delta` | left/right, reel in/let out |
| Spin speed | deltas per second over a sliding window | shake a bush, fast reel |
| Wiggle | alternating signs | rattle a twig, tease out a lizard |
| Stillness | no encoder events for N ms | wait, stay hidden |
| Hold + turn | encoder deltas while the main button is held | fine aim, tension control |

**Main button.** We plan to use `start`, the big top button, as the main "action". `ok` mirrors it as a fallback.
The spike (section 6) confirms that apps receive `start` reliably. If they don't, `ok` becomes the main button.
`back` always means *let it go* or *leave*. Long-press `back` quits.

### 2.2 Catch mechanics (candidate minigames)

Each is sketched for a 72×16 screen. **Bold** marks the four recommended for the first release.

1. **Net Swipe (timing).** A marker sweeps across a meter that the firmware plays as an `.anim`. Tap the main button
   when the marker is in the sweet zone. Difficulty shrinks the zone and speeds the sweep. The press is judged by
   elapsed ms since the animation started, so no per-frame redraws are needed.
   *Good for flying insects and darting birds.*
2. **Stealth Stalk (red light / green light).** Turn the encoder forward to creep closer. A distance bar fills.
   When the creature's eye opens (lit amber), stop turning. Moving while it watches spooks it. Get close enough,
   then tap to catch. Encoder-driven and turn-based, so it's latency-proof.
   *Good for frogs, lizards and ground mammals.*
3. **Reel Tension.** After a bite, the creature pulls. Turn the encoder in the opposite direction to keep a tension
   needle in the green. Too slack and it escapes; too tight and the line snaps. Hold the main button for a burst reel.
   *Good for fish, river turtles and caimans.*
4. **Call Match (tune).** The creature's call shows as a waveform. Turn the encoder to match your wave's frequency
   to it, then tap to lock. A close match calms it, and the catch window opens. Encoder-driven, so it works at 3 fps.
   *Good for birds, frogs, cicadas and monkeys.*
5. **Firefly Mimic (pattern).** The creature flashes a rhythm (long and short glows). Repeat it with taps and holds.
   Longer patterns mean higher difficulty. It's made for LEDs.
   *Good for fireflies, bioluminescent fungi and click beetles.*
6. **Charge Toss (power).** Hold to charge (a meter fills via `.anim`) and release at the right power for the
   creature's distance. Over- or under-throwing misses.
   *Good for canopy creatures.*
7. **Bush Shake → Grab.** Spin the encoder fast to shake foliage until a hidden creature pops out, then tap
   quickly before it hides again. A two-stage combo.
   *Good for rare ground creatures.*
8. **Steady Hand (specimen).** Hold the main button while the encoder stays still. A collection meter fills; any
   wobble resets part of it. Plants don't flee. Their challenge is *finding* them (rarity), so this stays gentle.
   *Good for plants and fungi (collected as pressed specimens or photos, never uprooted).*
9. **Focus Shot (photo mode).** The creature appears blurred, using pre-rendered blur levels. Turn the encoder to
   pull focus, and tap when it's sharp. Elusive and endangered species could be *photographed* rather than caught,
   which fits a field-journal theme.
10. **Track Trail (sequence).** Arrows (← ←, → ←) show footprints. Repeat the sequence with encoder flicks within
    a time limit.

**Recommendation.** Ship four mechanics in v1, chosen to cover different skills:
- Net Swipe (timing)
- Stealth Stalk (patience)
- Call Match (precision)
- Steady Hand (calm, for plants)

Add Reel Tension and Firefly Mimic next. They need river creatures and night play to shine. Each mechanic is a small
state machine in `app/shared/catch/<mechanic>.ts` that reads the same parameter block (below), so adding one never
touches the others.

### 2.3 Optional strategy layer: field kit

Before the minigame, turn the encoder to choose a tool: **net**, **jar**, **lure/bait**, **camera** or
**specimen press**. The right tool for the creature (jar for beetles, bait for mammals) widens the sweet zone or
slows the creature. The wrong one still works, just harder. Bait comes from catches and can also boost spawn odds
for 10 minutes. Leave this out of the MVP if it slows the loop down.

### 2.4 Platform fit

- **Timing mechanics** (Net Swipe, Charge Toss) play their meter as a firmware `.anim` and judge input against
  `Date.now()` captured when the draw was sent. Input and animation-start latency are unknown, so the spike
  measures them. Windows start generous (≥ 250 ms at difficulty 1) with a calibration offset constant.
- **Encoder-driven mechanics** (Stalk, Call Match, Reel, Focus) redraw one small element per change. They keep one
  request in flight with `drawqueue.ts` and coalesce fast spins, so 3 to 5 fps is enough.
- If timing proves too laggy on the device, the encoder-driven mechanics carry the game. The design doesn't depend
  on frame-perfect timing.

---

## 3. Tiers

There are two independent axes. Rarity is how often a creature appears. Difficulty is how hard it is to catch. They
correlate, but deliberately not always: a common housefly is hard to catch, and a rare orchid is easy once found.

### 3.1 Rarity (spawn weight)

| Tier | Pip colour | Share of roster (of 120) | Spawn weight | Notes |
|---|---|---|---|---|
| Common | green | ~45 | 55% | always available |
| Uncommon | blue | ~35 | 27% | |
| Rare | purple | ~24 | 13% | |
| Elusive | gold | ~12 | 4.5% | often time-of-day gated |
| Legendary | white shimmer | ~4 | 0.5% | condition-gated (e.g. night + 50 species caught) |

**Shiny morphs (super rare).** Any creature can appear as a *shiny*: a real colour morph (albino, leucistic,
melanistic, erythristic or xanthic for animals, variegated for plants) that shimmers with a sparkle effect. The
odds are **1 in 4,096 encounters**, independent of tier. At the normal encounter rate on a bar running 16 hours a
day, that's about one shiny a month, so a shiny Legendary is a once-in-a-lifetime event. Each shiny is a separate
journal stamp, and its palette is baked into its own sprite. The shiny roll can't be pitied or lured.

**Pity timer.** Guarantee a Rare or better if 15 encounters pass without one.

### 3.2 Difficulty 1 to 5

Difficulty feeds every mechanic through one parameter block:

```ts
{ zone: 0.30 → 0.08,       // sweet-zone width (fraction of meter)
  speed: 1.0 → 2.2,        // sweep / drift / pull speed multiplier
  attempts: 3 → 1,         // tries before it flees
  fleeChance: 0.1 → 0.5,   // chance it flees after each miss
  patternLen: 3 → 7 }      // for Mimic / Track
```

Catch chance is mostly skill: a perfect hit always catches, and a near-miss rolls a small chance scaled by
difficulty. That keeps the game fair on a physical button.

### 3.3 Other creature attributes (real ecology, not a type chart)

- **Category:** mammal, bird, reptile, amphibian, fish, insect, arachnid/other invertebrate, plant, fungus.
  Category sets the default mechanic.
- **Layer:** forest floor, understory, canopy, emergent or river. Layer sets the backdrop and where the creature
  appears on screen.
- **Active:** diurnal, nocturnal, crepuscular (dawn and dusk) or any. This is driven by `device.TimeGet()` and
  `sun.ts`. Bats, owls, fireflies and kinkajous appear only at night.
- **Field notes (real information):** every creature carries a verified fact sheet:
  - scientific name;
  - typical size;
  - diet;
  - range;
  - IUCN conservation status;
  - two or three short facts;
  - the source each fact came from (for example the IUCN Red List, museum or university species pages).

  The front display shows one fact line at a time, scrolling, in the journal and after a catch. The 160×80 back
  display can show the whole sheet. The roster validator refuses an entry without a source for each fact, and facts
  are reviewed alongside the art before each biome ships. The slice's one-line facts are placeholders until their
  sources are added.

---

## 4. Biomes and roster

### 4.1 Release order (proposal)

1. **Tropical rainforest.** First: the richest roster and the most colour, which reads best on LEDs.
2. Temperate deciduous forest
3. Coral reef
4. Desert
5. Savanna
6. Boreal forest (taiga)
7. Tundra and polar
8. Temperate grassland
9. Freshwater (rivers, lakes, wetlands)
10. Mountain and alpine
11. Open ocean and deep sea
12. Mangroves and coast

### 4.2 Rainforest roster shape (~120)

The roster spans the three great rainforest realms: Amazon, Congo and Southeast Asia. Each creature is tagged by
realm, which allows a region filter later.

| Group | Count | Examples (Common → Legendary) |
|---|---|---|
| Insects | 28 | leafcutter ant, glasswing butterfly, blue morpho, rhinoceros beetle, orchid mantis, giant stick insect, Atlas moth |
| Other invertebrates | 8 | golden orb-weaver, giant millipede, emperor scorpion, Goliath birdeater |
| Amphibians | 12 | cane toad, glass frog, red-eyed tree frog, Wallace's flying frog, golden poison frog |
| Reptiles | 12 | green iguana, basilisk lizard, emerald tree boa, flying dragon lizard, green anaconda |
| Birds | 22 | blue-and-yellow macaw, keel-billed toucan, hoatzin, Wilson's bird-of-paradise, harpy eagle |
| Mammals | 20 | agouti, howler monkey, two-toed sloth, tarsier, pangolin, okapi, orangutan, jaguar |
| Fish | 6 | neon tetra, discus, arowana, arapaima |
| Plants and fungi | 12 | strangler fig, bromeliad, passionflower, pitcher plant, ghost fungus, Rafflesia |

**Legendary candidates:** jaguar (night), harpy eagle (dawn), Rafflesia (rare bloom), okapi (Congo, after 50
catches).

The full 120-entry list is generated in the implementation PR and reviewed as a table before any art is drawn.

### 4.3 Roster data format

The roster is data the generator reads, using only the standard library (no YAML):

```json
{ "id": "red-eyed-tree-frog", "name": "Red-eyed Tree Frog", "category": "amphibian",
  "layer": "understory", "active": "nocturnal", "rarity": "uncommon", "difficulty": 2,
  "mechanic": "stalk", "realm": "amazon", "fact": "Flashes red eyes to startle predators." }
```

A validator (part of `tests/check.sh`) checks:
- unique ids;
- names of 18 characters or fewer, or the name is flagged to scroll;
- tier counts within ±3 of targets;
- every category present;
- every mechanic known;
- ASCII-only facts;
- a deny-list of franchise terms.

---

## 5. Art and technical design

### 5.1 Sprites

The display is 16 px tall, so creatures are **at most 16 px tall and 8 to 28 px wide**.

Hand-drawing 120 sprites is the biggest single cost, so we use templates:
- About 15 **body-plan templates**: perched bird, flying bird, frog, lizard, snake, beetle, butterfly, moth,
  spider, monkey, cat, small mammal, fish, flower, fungus.
- Each template is a parametric pixel grid in `renderer/` (built on `busybar.sprite` / `canvas`). Parameters cover
  palette, pattern (spots, stripes, bands), tail or crest length, eye colour and size.
- Elusive and Legendary creatures get fully hand-drawn sprites.

Two guardrails:
- Eyes and outlines use **lit** colours, never near-black (AGENTS.md).
- The generator rejects any pixel darker than a luminance floor.

Every creature is reviewed as a `busybar.preview.led` contact sheet before shipping.

### 5.2 Assets: keep them off the JS heap

The heap is 128 KiB, which is too small to hold 120 sprite strings. Instead:

- **Per-creature idle `.anim`** (2 to 4 frames, 2 to 4 fps, baked colours, morph variants as separate files) in
  `app/src/animations/creatures/<biome>/<id>.anim`. The firmware loads it, the heap pays nothing, and it can be
  positioned with `x`/`y`. A rough estimate is 1 to 3 KB each, so about 0.3 MB per biome.
- **Shared effect `.anim`s:** rustle, net arc, sparkle catch, puff flee, the meter sweep at 5 difficulty speeds, and
  the biome backdrops.
- **JS keeps only a compact roster table** (`app/shared/generated/roster-<biome>.ts`): numeric fields plus name and
  fact, about 15 KB per biome. If the heap gets tight, facts move to the journal screens as small `.anim`/`.png`
  text cards.

### 5.3 App structure (follows the app convention)

```
apps/critter-quest/
  app/src/main.ts                 entry: wires input → game state machine; nothing else
  app/shared/game.ts              states: ambient, rustle, encounter, catch, result, journal
  app/shared/spawn.ts             seeded RNG, tier weights, time-of-day filter, pity timer
  app/shared/catch/*.ts           one file per mechanic, pure (input events + clock → outcome)
  app/shared/save.ts              localStorage: versioned, compact (see 5.4)
  app/shared/generated/           roster tables (generated, committed)
  app/src/animations/             backdrops, effects, creature idles (generated, committed)
  app/src/appmeta/settings.json   encounter rate, biome, sound, clock, main button
  renderer/                       Python: roster JSON, sprite templates, build + review tools
  tests/check.sh                  roster validator + TS unit tests for spawn/catch/save
  docs/DECISIONS.md, README.md
```

The game logic is pure TypeScript with an injected clock and RNG, so spawn rates, catch judging and save migration
are unit-tested without a device.

### 5.4 Save data

`localStorage` key `cq.v1`, stored as one JSON object:
- per-biome **caught-count bytes** (base64; 120 bytes) and a **morph bitset**;
- totals and streaks;
- the pity counter;
- unlocked conditions.

That comes to well under 1 KB. A `version` field allows migrations when a biome is added.

### 5.5 Settings (on the bar)

| Setting | Options |
|---|---|
| Encounter rate | calm (~15 min), normal (~6 min), busy (~2 min) |
| Biome | the biomes unlocked so far |
| Sound | on / off |
| Clock | show the clock in ambient mode |
| Main button | Start / OK |

### 5.6 Being a good citizen on a shared display

- Use priority 50, which yields to BUSY sessions (priority 90).
- Rustles are subtle, with no flashing full-screen alerts.
- No more than one draw request in flight.
- Timers stay at human scale while ambient. The fast loop runs only during a minigame.

---

## 6. Milestones

| Milestone | Scope | Exit criteria |
|---|---|---|
| **0. Device spike** | A throwaway app on the dev bar that logs `start`/`ok` `press`→`release` timing, encoder event rate during a fast spin, press latency vs a known `.anim` start, negative `x` on elements, `localStorage` size limit, and `.snd` playback | Numbers recorded in DECISIONS.md; main button and timing windows chosen |
| **1. Vertical slice** | 10 rainforest creatures (2 per tier), Net Swipe + Stealth Stalk, the ambient → journal loop, save | Playable on the bar; `tools/check.sh` green |
| **2. Rainforest v1.0** | Full ~120 roster with sourced field notes, 4 mechanics, time-of-day, shiny morphs, pity, settings, journal | Art and facts review; catalog files; version 1.0.0 |
| **3. Polish** | Reel Tension, Firefly Mimic, field kit/bait, sound | |
| **4+. Biome packs** | One biome per minor release (1.1, 1.2, …), reusing templates | A roster table review plus an art review per biome |

**Open question for later:** whether all biomes stay in one app or ship as separate apps. One app keeps a single
journal, but the package grows by about 0.3 MB per biome. Measure the install size at milestone 2 and decide then.

---

## 7. Decisions (approved)

1. **First biome:** tropical rainforest.
2. **Real species, real names.** That's educational, legally clean and matches "based on the animals of the biome".
3. **Field-journal framing.** The player catches animals with a net or jar, collects plants as specimens, and
   photographs Elusive and Legendary creatures.
4. **App name:** "Critter Quest" for now. It can be renamed before the catalog release.
