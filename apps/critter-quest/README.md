# Critter Quest

Catch rainforest creatures that wander onto your bar, and fill your field journal.

**Status: alpha (0.1.0).** It's playable, and the journal is saved on the bar, so it survives reinstalling. Net
Swipe's timing hasn't been adjusted for the physical buttons yet. See [CHANGELOG.md](app/CHANGELOG.md).

The bar shows a living rainforest: drips by day, fireflies by night. Every few minutes a bush, a clump of leaves or
the canopy starts to rustle. Something has arrived. Press the main button to meet it, then catch it:

- **Net Swipe** (insects): a marker sweeps under the creature. Press when it is inside the gold-capped zone.
- **Stealth Stalk** (frogs, reptiles, mammals, birds): turn the encoder clockwise to creep closer while its eyes are
  shut. Half-open amber eyes mean it is about to look. When the eyes are wide open, freeze. Fill the bar, then press
  to grab.

Creatures have a rarity (Common, Uncommon, Rare, Elusive, Legendary) and a difficulty from 1 to 5. Night creatures
only come out at night, by the bar's local clock. Elusive and Legendary creatures are photographed for the journal
rather than caught. This is the vertical slice: 10 real rainforest species. The full biome will have about 120.

## Field notes and the Field Guide

Catching (or photographing) a creature unlocks its field notes in the journal, a few at a time. Press the main
button on its page to step through them:

| Catch | Unlocks |
|---|---|
| 1st | scientific name, range, habitat, a fact, and a short link to its Wikipedia article (e.g. `w.wiki/3jN7`) |
| 2nd | size, diet and a second fact |
| 3rd | conservation status and a third fact: notes complete |

Rare creatures complete their notes on the 2nd catch, and Elusive and Legendary ones on the first photo. The last
card says what the next catch reveals. The catch screen shows the fact you just unlocked, and once the notes are
complete, a different fact each time. Unlocking follows the catch counts the journal already keeps.

Every line comes from a source. The [Field Guide](field-guide/README.md) has the same notes with their sources and a
QR code for each creature's article. A phone-readable QR code needs at least 21 rows of pixels and the bar has 16,
so the codes live on that page rather than on the bar.

## Controls

| Input | Ambient | Creature on screen | Journal |
|---|---|---|---|
| Main button (Start; OK does the same) | Open the journal | Meet it / swipe / grab | Next field-notes card |
| Main button, long press | Whistle: a creature comes in 5 to 15 s (2 min cooldown) | | |
| Encoder | Open the journal | Creep forward / back off (Stalk) | Browse |
| Back | Quit | Let it go | Back to the forest |

**Settings** (Apps → Critter Quest → Setup on the bar): *Encounter rate* is Calm (8 to 20 min), Normal (3 to 9 min)
or Busy (1 to 3 min). The journal is kept on the bar in the app's local storage.

## Install

Download `io.github.mertzjames.critters-<version>.tgz` from this app's GitHub Release and upload it to your bar.
Alpha versions (0.x) are listed as pre-releases on the Releases page. Critter Quest isn't in the BUSY Apps Catalog
yet. See [Installing apps](../../docs/INSTALLING.md).

## Change it

- **Creatures:** `renderer/creatures.py` has each record plus its text-grid sprite. `renderer/build.py` validates the
  roster: sizes, lit colours only, known tiers and mechanics, and ASCII text.
- **Field notes:** `renderer/fieldnotes.py` has each creature's notes, every line with its source URL, and its w.wiki
  short link. The build rejects a line without a source and writes the [Field Guide](field-guide/README.md) (QR codes
  from `renderer/qr.py`, a small encoder, since the repo's Python is the standard library plus Pillow).
- **Numbers:** `renderer/tuning.py` sets tier weights, pity, difficulty, stalk timings and encounter rates. It is the
  one source for the app and the review page.
- **Scenes and meters:** `renderer/scenes.py`.
- **Review page:** `python3 renderer/review.py` writes `previews/review.html`, which shows every creature, scene, meter
  and rule as LED dots.

## Develop

```bash
tools/check.sh critter-quest     # regenerate assets, build, typecheck, run tests/game.test.mts
tools/deploy.sh critter-quest    # install and launch on the bar in .env
tools/release.sh critter-quest   # (maintainers, on main) tag a release; CI publishes it
```

The game plan is [docs/playbooks/critter-quest.md](../../docs/playbooks/critter-quest.md). Design notes and decisions
are in [docs/DECISIONS.md](docs/DECISIONS.md).
