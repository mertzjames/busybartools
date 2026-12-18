# Critter Quest: decisions

What was decided, why, and what else was considered. Newest at the bottom. The approved game plan is
[docs/playbooks/critter-quest.md](../../../docs/playbooks/critter-quest.md).

---

## D1: An ambient collecting game, starting with the tropical rainforest

*2026-12-01*

**Decision:** The bar shows a living biome scene. Creatures rustle in at random and are caught with the main button
and the encoder, then logged in a field journal. The first release is the tropical rainforest, built first as a
10-creature vertical slice and then grown to about 120 creatures. Each later release adds one biome.

**Why:** The rainforest has the richest roster and the most colour, which reads best on LEDs. A vertical slice proves
the loop on the device before most of the art is drawn.

**Alternatives:** Temperate forest first (more familiar, but greener and browner on 16 px). All biomes at once (too
much art before the mechanics are proven).

## D2: Real species with real names, in original pixel art

*2026-12-01*

**Decision:** Every creature is a real animal, insect, plant or fungus from the biome, named as it is. There are no
invented monsters and nothing from any existing creature-collecting franchise. The structure comes from real ecology:
habitat layer, active time and realm. Rare colour morphs (albino, leucistic, melanistic) take the place of special
variants.

**Why:** The brief asked for creatures based on what lives in each biome. Real species are educational and carry no
IP risk.

## D3: Field-journal framing

*2026-12-01*

**Decision:** The player catches animals with a net or jar and collects plants as specimens. Elusive and Legendary
creatures are photographed rather than caught: the mechanic is the same, but the verb and the journal stamp differ.

**Why:** It suits real (and sometimes endangered) species, and gives the rarest tiers a distinct feel.

## D4: Two axes, rarity and difficulty, in one tuning file

*2026-12-01*

**Decision:** Rarity sets how often a creature appears: Common 55%, Uncommon 27%, Rare 13%, Elusive 4.5%,
Legendary 0.5%. A tier with nobody active at this time of day passes its share down to the next tier, and a Rare or
better is guaranteed after 15 encounters without one. Difficulty (1 to 5) feeds every mechanic through one table:
tries, flee chance, near-miss catch chance, zone width, sweep speed and stalk timings. `renderer/tuning.py` is the
single source for the app (generated TypeScript) and the review page.

**Why:** They are deliberately independent. A common fly can be hard to catch, and a rare orchid easy once found.
Catching is mostly skill: a clean hit always catches, so a physical button feels fair.

## D5: Sprites are text grids, at most 24x16, lit colours only

*2026-12-01*

**Decision:** Sprites are `busybar.sprite` text grids that face right, with a `mirror` helper for symmetric
butterflies, moths and frogs. They use no near-black pixels; dark details use lit browns, reds and greys. The slice's
10 sprites are hand-drawn. The full roster will use about 15 parametric body-plan templates, with hand-drawn Elusive
and Legendary creatures.

**Why:** The display is 16 px tall. Black is an unlit LED and reads as a hole.

## D6: Full-screen backdrops with the rustle baked in

*2026-12-01*

**Decision:** The backdrops are full-screen 72x16 loops at 15 fps, 4 s long, by day and by night. Each layer (floor,
understory, canopy) gets a rustle variant: the same loop with that patch shaking, plus two glinting eyes at night.
Creatures appear where their layer rustled. The sprites, text and UI are `xpmbitmap`/text/rectangle elements drawn
over the backdrop.

**Why:** `.anim` frames are opaque, and transparent `xpmbitmap` overlays over an animation are proven (Advent
Calendar). Baking the rustle into a backdrop variant means switching from ambient to rustle never jumps.

**Alternatives:** A small rustle `.anim` over the backdrop (it would paint an opaque box).

## D7: Net Swipe meters are pre-rendered and judged by elapsed time

*2026-12-01*

**Decision:** Each meter is a small opaque 44x5 `.anim` at 30 fps: a track, a gold-capped zone and a marker that
sweeps back and forth. There is one per difficulty and zone placement (5 x 3). The marker's x for every frame is
exported, and the app judges a press from milliseconds since the draw. A press within 3 px of the zone is a near miss.

**Why:** Timer redraws manage about 3 fps, too slow for a timing game. The firmware plays `.anim` smoothly by itself,
and judging against the exported positions keeps what the player sees and what the app scores identical. The
milestone 0 device spike measures the latency offset and checks that 30 fps plays as written.

## D8: Slice art, scenes, meters and rules approved

*2026-12-02*

**Decision:** The owner approved all 23 review items with no change requests: the 10 slice creatures, the 8 day and
night scenes (rustle eyes included), the Net Swipe meters, and the tier, difficulty, controls and pacing rules. The
review page is generated by `renderer/review.py` and records approvals in an Artifact database.

**Why:** It is the gate before game logic is written on top of the art and the numbers.

## D9: Shiny morphs at 1 in 4,096, and sourced field notes for every creature

*2026-12-02*

**Decision:** Both are requested for future releases. Neither is in the slice.
- **Shiny morphs:** they replace the plan's 1-in-256 rare morphs. A shiny is a real colour morph with a shimmer,
  rolled at 1 in 4,096 encounters whatever the tier. It is never pitied or lured.
- **Field notes:** every creature carries a sourced fact sheet: scientific name, size, diet, range, IUCN status and
  two or three facts, each with its source. The validator rejects an unsourced fact.

**Why:** The owner wants shinies to be "super super rare". At the normal encounter rate on a bar running 16 hours a
day, 1 in 4,096 is roughly one a month. Real, checkable information keeps the game educational and honest about real
species. The slice's one-line facts are placeholders until sourced.

## D10: The slice's game loop

*2026-12-02*

**Decision:**
- **Modes:** ambient → rustle → intro → Net Swipe or Stealth Stalk → verdict → result → ambient, plus a journal.
- **Main button:** Start, with OK mirroring it. Timing actions (swipe, grab) use `press`, for the earliest
  timestamp. Menus use `short`, and the whistle is a `long` press in ambient.
- **Drawing:** one draw queue job flushes a diff of elements against what is on screen, so only changed elements
  are sent. The meter is always re-sent, so it restarts at frame 0, and its start time is taken when its draw
  request resolves.
- **Attempts:** a miss consumes an attempt. Stalk keeps half its progress after a miss.
- **Saving:** the journal (caught and seen counts, encounters, pity) is saved to `localStorage` key `cq.v1`, and a
  bad save starts fresh.

**Why:** The bar redraws at about 3 fps, so everything moving is either a firmware `.anim` or an encoder-driven
redraw. Keeping one request in flight and sending only diffs is easy on the bar's web server.

**To measure on the device (milestone 0):**
- whether apps receive `start`;
- whether a `long` press is followed by a `short`;
- `METER_LAG_MS` (0 for now);
- whether 30 fps meters play as written;
- built-in text widths, scrolling and `localStorage` persistence.

## D11: First run on a real bar

*2026-12-02*

**Decision:** These checks were made on the dev bar (firmware 1.5.1, API 27.16.0). They are kept as facts the design
relies on, and one bug was fixed.
- **Works as designed:**
  - the day and night backdrops and the rustles, including the night eyes;
  - time of day from `TimeGet`;
  - intro → Stealth Stalk → GOT IT → CAUGHT → the scrolling fact;
  - Net Swipe's 30 fps meter, with the judge agreeing with the marker on screen;
  - attempt pips, retries with a new zone, and the journal (silhouettes, counts, browsing);
  - settings read with `AppsSettingsGet`;
  - built-in text scrolling for long names and facts.
- **`localStorage` persists.** It is written to the bar's storage as soon as it is set, and survives quitting and
  reinstalling. One immediate relaunch looked empty and did not happen again.
- **Fixed:** rectangles drew a 1 px white border by default. All rectangles now go through `rect()` with
  `border_width: 0`, and a test guards it.
- **Fixed:** an early grab said "IT SAW YOU" when the creature wasn't looking. It now says "TOO FAR".

**Still open:** these need a person at the real controls, because remote input sends taps only.
- whether the physical Start button reaches apps;
- whether a long press also sends a short (the whistle);
- physical button latency against the meter (`METER_LAG_MS` is still 0);
- how the encoder feels when creeping.

The firmware logged one harmless `Interval ... not found` error.

## D12: Redraw everything when the bar loses our elements

*2026-12-16*

**Decision:** The draw diff moved into `app/shared/screen.ts`, which tracks what the app wants on screen against
what the bar last accepted. Any failed draw or clear marks the screen lost. The next flush then clears all of the
app's elements and redraws everything wanted, retrying with back-off from 1 s to 15 s. Every 10 s the app sends a
no-op clear (`element_ids: []`) to notice a loss that no request reported. Net Swipe ignores presses while the meter
is not known to be on screen, and the meter's start time resets whenever it is redrawn.

**Why:** On the dev bar (firmware 1.6.2, API 29.1.0), playing for a while left the screen stuck on the system's
"Loading..." page while the app kept running. Probing the bar showed:
- a draw from a lower-priority app is refused with 409 "Not drawn due to low priority", and the bar does not log it;
- after a higher-priority app lets go, our elements are gone, and nothing tells the app;
- a clear is refused as a whole (400) if any id is missing, and a clear of `[]` succeeds only while the app has
  something drawn;
- busy-lib 0.21.1 reports every error response as the TypeError "Expected a function", because the runtime's
  `Response` has no `clone()`, so the app cannot tell these cases apart.

The old diff marked an element as sent before the request ran, so a refused draw was never sent again, and a
dropped screen was never redrawn. Taking the screen for 5 s with a test app at priority 60 reproduced it. With this
change the game redraws within about 2 s of the screen being released, including changes made while it was taken.

**Alternatives:** Re-sending the backdrop on a timer would restart its animation visibly. Re-sending only the
failed elements does not help when the bar has dropped all of them. Upgrading busy-lib (1.0.1 is out) could make the
errors readable, but it affects every app and is its own change.

## D13: busy-lib 1.0.1 through the kit's device client

*2026-12-17*

**Decision:** Critter Quest follows the repo's move to busy-lib 1.0.1 (R14): `app/shared/device.ts` is the kit's
`createDevice(__BUSY_ADDR__)`, and the calls use the camelCase names. `screen.ts` keeps its own recovery (D12),
not the draw queue's held-screen hook, and now keeps the last error so the log says why the screen was lost.

**Why:** With busy-lib 0.21 every failure read "Expected a function". On the dev bar the log now reads "screen lost
(Not drawn due to low priority)" during a takeover, then "screen redrawn". `screen.ts` already redraws after any
failure and probes for silent losses, so the queue's hook would only duplicate it. The bundle dropped from 45 KB to
22 KB.

**Verified on the dev bar (firmware 1.6.2):** a 5 s takeover by a priority-60 test app in the forest, and another in
the journal with two pages browsed while the screen was held, both redrew within about 2 s, the journal on the page
browsed to. Back left the journal, and Back again quit to the bar's launcher.

## D14: No special handling for On Call

*2026-12-17*

**Decision:** Critter Quest does nothing special for On Call. It relies on the journal being saved whenever it
changes: when a creature appears (encounters and pity) and when one is caught or gets away.

**Why:** Starting On Call (`PUT /api/busy/snapshot` with theme `on_call`) stops the running app at once, with no
event first, so no app code can run. Tested twice on the dev bar (firmware 1.6.2, API 29.1.0):
- the bar showed ON CALL, and `/api/apps/running` reported no app;
- launching the app during the call was refused with 409 "not started due to low priority";
- when the call ended, the bar restarted Critter Quest by itself within 5 s, the second time with no launch attempt
  and an empty app queue;
- the saved journal was unchanged, and the restarted app showed the same counts and responded to input.

A call costs only the creature on screen when it starts. Its sighting and the pity counter were already saved.
The whistle cooldown is kept in memory and resets on restart, which is harmless.

**Alternatives:** Saving an encounter in progress so it resumes after the call. That isn't worth the extra state for
a creature that would have wandered off anyway. Another test elsewhere saw the bar go back to its Apps menu after a
call instead of restarting the app. That was not reproduced here. If it happens, the journal is still safe and the
player relaunches the game.

## D15: First alpha as 0.1.0, a GitHub pre-release only

*2026-12-17*

**Decision:** The slice ships as version 0.1.0. It is published as a GitHub pre-release, because every 0.x version
is (repo decision R17), and it is not submitted to the BUSY Apps Catalog yet. `app/CHANGELOG.md`, `app/CATALOG.md`
and `app/screenshots/` are written now, so a later version can go to the catalog without extra work. The changelog
and README call it an alpha and list what is known.

**Why:** The game loop, the journal, screen recovery (D12) and On Call (D14) have been played and checked on a real
bar, so it is ready for people who choose to try it. Some things are not finished:
- the facts are unsourced placeholders (D9; done in D16);
- `METER_LAG_MS` is still 0;
- the whistle's long press is unchecked on the physical buttons (D11).

The catalog shows apps to every BUSY user, so it waits for those. A pre-release keeps the alpha off the repo's
"latest release" link.

**Alternatives:**
- A version such as `0.1.0-alpha.1`. Rejected: the catalog accepts only `MAJOR.MINOR.PATCH`.
- Submitting the alpha to the catalog as well. Deferred until the open items above are done.

## D16: Sourced field notes in the journal, and a Field Guide with QR codes

*2026-12-18*

**Decision:** D9's field notes are in. Each creature has a scientific name, range, habitat, size, diet, IUCN status
and two or three facts, and every line carries the URL of a page that supports it (`renderer/fieldnotes.py`; the
build rejects an unsourced line). Only the text ships to the bar.
- **On the bar:** the notes unlock when a creature is first caught or photographed. On its journal page, the main
  button steps through cards (title on top, a scrolling line below) and wraps back to the first. The last card is a
  w.wiki short link to the creature's Wikipedia article. Each catch shows one fact, a different one each time.
- **Field Guide:** `field-guide/README.md`, generated by the build, with every note, its sources, the sprite and a
  QR code for the Wikipedia article. The QR codes come from `renderer/qr.py`, a small byte-mode, level-M encoder
  (versions 1 to 10). Apple's Vision framework, which the iPhone camera uses, decoded all ten.
- **Species:** the rhinoceros beetle is *Xylotrupes gideon* (a brown, single-horned Southeast Asian beetle like the
  sprite). Its sources are thinner than the others', so it has two facts.

**Why:** The owner wants the game to teach: where each animal lives, interesting facts and a link to learn more.
Two old one-liners were wrong when checked: a glasswing is hard to spot, not "nearly invisible", and the 850-times
lifting claim for rhinoceros beetles is anecdotal (the one measurement, on another beetle, was for carrying).
Statuses come from the IUCN assessments that Wikipedia cites, or from GBIF's IUCN lookup for unassessed insects,
since the Red List site needs JavaScript.

**Alternatives:**
- A QR code on the bar. A standard code needs at least 21 rows and the bar has 16. Micro QR (15x15) and rectangular
  rMQR fit, but the iPhone and Android camera apps read neither, and Micro QR holds about a dozen characters.
- Full Wikipedia URLs on the bar. Too long to read as they scroll by, or to type.
- A QR package for Python. The repo's Python is the standard library plus Pillow, and the encoder is about 250 lines.
- Switching to the Hercules beetle (*Dynastes hercules*), which is better documented. Not done: it would change the
  species, its realm and its sprite. It remains an option.

## D17: Field notes unlock over several catches

*2026-12-18*

**Decision:** D16's notes unlock in three stages instead of all at once.
- **Stages:** 1 is the scientific name, range, habitat, fact 1 and the link. 2 adds size, diet and fact 2. 3 adds
  the conservation status and fact 3, and the notes are complete.
- **Catches needed** (`NOTE_STAGES` in `renderer/tuning.py`): Common and Uncommon reach stages 1, 2 and 3 at 1, 2
  and 3 catches. Rare reaches them at 1, 2 and 2. Elusive and Legendary get everything on the first photo.
- **On the bar:** locked notes are left out, and the last card says what the next catch reveals ("reveals its size,
  diet and a fact"). The catch screen says "New field notes!" or "Notes complete!" and shows the fact that catch
  unlocked. After that it shows the unlocked facts in turn.
- **The stage is worked out from the journal's catch counts.** There is no new save data and no migration, and
  existing journals pick up the stages they have already earned.
- **The link card is wide:** it hides the sprite and centres "Read more at" and the link across all 72 columns.
  The built-in `tiny` font averages about 3.7 px a character, but `w` is 5 px, so links overflowed the 44 px panel
  and scrolled.

**Why:** The owner wants each capture to teach something new, so repeat catches of common creatures still pay off.
Players catch far fewer creatures than the bar offers: one journal had 22 catches in 4,403 encounters. A Legendary
creature may be met only a few times a year, so the rarer tiers reveal faster.

**Cost on the bar:** no extra storage, draws or requests, and about 1 KB of code. The notes text was already
shipped (D16 added about 4 KB to `main.js`). The heap was not measured: the bar has no heap API and the local
`jerry` has memory statistics turned off. At the planned 120 species, notes (about 385 bytes each) and sprites
(about 290 bytes each) would take roughly 80 KB of the 128 KiB heap. The roster will need loading per biome, or
notes read on demand, before then.

**Alternatives:**
- One note per catch, about 10 catches to complete. Rejected: few players would ever finish a common creature.
- A separate research counter per species. Not needed: the catch count already says how far a player has got.
- Showing locked cards as "???". Rejected: it adds presses that teach nothing. One teaser card does the job.
