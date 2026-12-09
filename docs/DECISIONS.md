# Repository decisions

Decisions about the repo as a whole. Each app keeps its own log in `apps/<app>/docs/DECISIONS.md`, for example
[Wizarding Thanksgiving's](../apps/wizard-thanksgiving/docs/DECISIONS.md). Newest at the bottom.

---

## R1 — A collection: one folder per app under `apps/`
*2026-11-25*

**Decision:** The repo is a collection of BUSY Bar tools, apps and animations. Each app is self-contained in
`apps/<folder>/`: its BUSY JS project in `app/`, optional generators and tests, and its own README and decision log.
Wizarding Thanksgiving moved from the repo root to `apps/wizard-thanksgiving/` with its history intact.

**Why:** More apps and tools are coming. A fixed per-app convention (`app/`, optional `prebuild.sh` and
`tests/check.sh`) lets one set of tools build, test, deploy and release any app without per-app scripts.

---

## R2 — Shared code goes in `lib/` and `tools/`, and is promoted when a second app needs it
*2026-11-25*

**Decision:**
- `lib/python/busybar/` holds what's already generic: the `.anim` writer and reader (`anim.py`), and LED-style
  previews (`preview.py`).
- `tools/` holds the shared scripts: `check`, `deploy`, `release`, `new-app` and `screens`.
- App-specific code stays with the app, such as Wizarding Thanksgiving's canvas, fonts, effects and sprites. Move a
  module into `lib/` when a second app wants it, not before.

**Why:** It avoids guessing at abstractions from a single example, while making the obviously reusable parts easy to
find.

---

## R3 — Formal GitHub Releases, built by CI from version tags
*2026-11-25 · replaces the earlier `releases/` folder*

**Decision:**
- Uploadable packages are published as **GitHub Releases**, not committed to the repo.
- `tools/release.sh <app>` tags `<app-folder>-v<version>` from a clean, current `main`.
- `.github/workflows/release.yml` checks that the tag matches the manifest version and is on `main`, builds and tests
  from the **committed** assets, and publishes the release with `<app-id>-<version>.tgz`, install steps and a
  SHA-256.

**Why:**
- Releases give one download page per version with notes and checksums, without binaries piling up in git history.
- Building from committed assets means users get exactly what was reviewed and tested on a device. Re-rendering on
  Linux could shift a pixel, because `libm` differs between platforms.
- Uploading a renamed `.tgz` works: installing `wizard.thanksgiving-1.0.0.tgz` through the stage → install → launch
  API was verified on a bar.

---

## R4 — Branch model: `main` (releases) ← `dev` (integration) ← `<contributor>/<topic>`
*2026-11-25*

**Decision:**
- `main` is the formal release branch. `dev` is the integration branch.
- All work happens on `<github-username>/<topic>` branches cut from `dev`, with a topic prefix such as `feat-`,
  `fix-`, `new-app-`, `tool-`, `docs-` or `hotfix-`.
- PRs go into `dev` (squash merge). Releases promote `dev` → `main` (merge commit). Hotfixes branch from `main` and
  are merged back into `dev`.
- Both protected branches require a PR and the CI `check` job, and block force pushes and deletion.

**Why:** You asked for development rigor. `main` always equals what's released, `dev` always builds, and CI checks
every change before it lands. Details are in [CONTRIBUTING.md](../CONTRIBUTING.md).

---

## R5 — Public-repo hygiene
*2026-11-25*

**Decision:**
- No personal or network details in files, docs or commit messages: home IPs and subnets, time zones, local paths,
  names beyond the GitHub identity, photos of homes, tokens.
- Tools default to the bar's USB address. Real addresses and passwords live in the git-ignored `.env`.
- Before the repo went public, its history was squashed to a single clean commit to remove earlier home-network
  details. The PR checklist repeats the rule.

**Why:** The repo is public and git history is permanent.

---

## R6 — CI
*2026-11-25*

**Decision:** `.github/workflows/ci.yml` runs on every PR and every push to `dev` and `main`:
1. It installs pinned Pillow and Node 24.
2. It runs `tools/check.sh`, which regenerates assets, typechecks, builds and runs each app's tests.
3. It reports, without failing, any regenerated assets that differ from the commit.
4. It builds again from the committed assets, which is what a release ships.

**Why:** Generators, TypeScript and packaging are all tested on every change. The difference report flags forgotten
asset commits without failing builds over cross-platform pixel noise.

---

## R7 — AGENTS.md is the single source for AI agents; CLAUDE.md imports it
*2026-11-25*

**Decision:**
- A vendor-neutral `AGENTS.md` at the root holds the instructions for AI coding agents: commands, repo map, workflow
  rules, definition of done, privacy, platform pitfalls and code style.
- `CLAUDE.md` imports it (`@AGENTS.md`) and adds only Claude Code specifics: plan first, look at LED previews, treat
  the device as a shared physical screen, and git and commit-message rules.
- Apps can have their own pair. Wizarding Thanksgiving's covers renderer invariants, clock parity and pixel-art rules.
  `tools/new-app.sh` generates stubs for new apps.

**Why:**
- One source means the two instruction sets can't drift apart. `AGENTS.md` is read by most coding agents, and
  Claude Code loads `CLAUDE.md`, which pulls it in.
- The rules come from this project's real failures: `src/*.ts` entry points, installing over a running app, black as
  unlit, and the wrong `npx busy-cli` package. They also draw on the BUSY scaffold's own guidance about conserving
  device resources.
- One rule was added after a near-miss while writing these guides: generate files with real file tools or
  uniquely named heredoc delimiters, never a nested `<<EOF` inside another `<<EOF`. That mistake made a shell run
  documentation text as commands. Nothing was harmed, but backticks in prose became command substitutions.

---

## R8 — The shared render kit
*2026-11-25 · when three more scene-based apps were planned*

**Decision:** Wizarding Thanksgiving's generic renderer modules moved into the shared kit, under R2's "promote when a
second app needs it" rule:
- **Python** (`lib/python/busybar/`): `canvas.py`, `font.py`, `fx.py`, `sprite.py`, and the build pipeline as
  `showbuild.py`.
- **TypeScript** (`lib/ts/busybar/`): `xpmtext.ts`, `walltime.ts` and `drawqueue.ts`. Apps import them by relative
  path from `app/shared/`.

Additions:
- `font.register_font()` for app-local glyphs and fonts, and `export_json(names)`.
- Calendar and countdown math in `walltime.ts`.
- Kit tests in `lib/tests/`, which `tools/check.sh` (and so CI) runs first.

**Verification:**
- Wizarding Thanksgiving's 13 generated outputs (`.anim`, `show.ts`, icons, mockup) are byte-identical before and
  after the move, and its clock parity test passes.
- `busy-cli build` still emits only `scripts/main.js`, with the shared TypeScript bundled in. busy-cli only splits
  out modules located inside the app directory.
- Deployed to a bar: the clock card rendered the time and date correctly.

**Why:** The Advent Calendar, Christmas Day and New Year's Eve apps reuse the same pipeline. One tested kit keeps their
art, fonts and live text consistent and avoids four copies drifting apart.

---

## R9 — Parallel workstreams: worktrees, exclusive ownership, orchestrator-only shared files
*2026-11-25*

**Decision:** The holiday apps were built by four sub-agents at once, following `docs/playbooks/holiday-apps.md`:
- each had its own git worktree and `<contributor>/<topic>` branch;
- each could change only its own `apps/<folder>/`;
- `lib/`, `tools/`, root docs and CI were frozen for them;
- the orchestrator relayed each agent's findings to the others while they worked, reviewed every agent's LED strips
  before publishing anything, published one review artifact per workstream, and opened one PR per workstream into
  `dev`. Scene PRs stay open until the user approves the scenes;
- shared-code fixes the agents found went into separate orchestrator PRs (#10), and the catalog rows into this one.

**Why:** Exclusive path ownership meant no two branches ever touched the same file, so the PRs can merge in any
order. Relaying findings spread lessons quickly, for example dark skin tones needing lighter values for the eyes,
contrast traps, captions over a dimmed frame, and fine time-window reviews.

---

## R10 — Holiday date rules, a shared show runner and party effects in the kit
*2026-11-26 · before the second round of holiday apps*

**Decision:** Three additions to the shared kit, ahead of sixteen more holiday apps:
- **`lib/ts/busybar/holidays.ts`:** date rules for every holiday the apps celebrate.
  - Fixed dates, and the nth or last weekday of a month.
  - Western Easter, by the Gregorian computus.
  - Hanukkah, from the arithmetic Hebrew calendar (Dershowitz & Reingold).
  - Lunar New Year, from a table (2025–2036) checked against several published calendars, plus the zodiac.
  - `nextOccurrence(t, rule, spanDays)` finds the occurrence the bar's date is in, or the next one.
- **`lib/ts/busybar/showrunner.ts`:** the scene-and-card playback loop that each app had its own copy of.
  - It plays scenes, and cards made of pages of live text.
  - It redraws text when the minute rolls over and keeps one request in flight.
  - It handles the buttons.
  - It can re-pick the playlist each cycle from the date.
- **`lib/python/busybar/party.py`:** fireworks, confetti, snowfall and glitter, copied from New Year's Eve.

**Why:**
- Sixteen apps need countdowns to dates that move: floating Mondays, Easter, Hanukkah and Lunar New Year. One tested
  implementation beats sixteen guesses.
  - Computing Hanukkah means it never needs a table update.
  - Lunar New Year depends on astronomical new moons, so a table is the honest option.
- The runner lets each new app's `main.ts` shrink to configuration, and its correctness is tested once with fake
  timers. Several apps need fireworks or confetti (Independence Day, Lunar New Year, St. Patrick's Day).

**Alternatives:**
- Migrating the four released apps onto the runner and the kit effects now. Rejected: it would change released
  apps for no visible gain. New Year's Eve keeps its own `party.py`, and a kit test checks that the two copies draw
  identical pixels.
- A Lunar New Year algorithm. Rejected: it needs a lunar ephemeris, which is too much code for a 12-row table.

**Follow-up (from the first apps built on the runner):**
- A line that keeps its text and style from one page to the next now stays on screen instead of fading in again.
  Kwanzaa's `HABARI GANI?` headline and the principle split over two pages showed the problem.
- `start(from)` restarts the cycle at a given step, so a mode switch can land on a card at once (MLK Day needed it).

---

## R11 — App settings and sun times in the kit
*2026-11-26 · from review feedback on Hanukkah, Kwanzaa and Lunar New Year*

**Decision:**
- Apps expose user choices through the firmware's own settings (`app/src/appmeta/settings.json`), read once at start
  with `lib/ts/busybar/settings.ts`. Examples: Kwanzaa's candle order, Lunar New Year's greeting language, and how
  Hanukkah finds sundown.
- `lib/ts/busybar/sun.ts` computes sunrise and sunset (the NOAA approximation).
  - The location comes from the app's `geolocation` setting when the bar has coordinates.
  - Otherwise it is estimated from the time zone: the UTC offset in the bar's timestamp gives the zone's meridian,
    paired with latitude 39°N.

**Why:**
- The firmware already shows a Setup page on the bar (enum, boolean and integer fields can be edited there), plus
  every field in the web interface. One more on-device menu would duplicate it.
- Apps may only call a short list of endpoints. `/api/time/timezone` is not on it, but `/api/time` carries the UTC
  offset, and `apps/settings` carries the location.
- The time-zone estimate lands within about 30 minutes of the true US sunset (tests check New York, Chicago and Los
  Angeles), which is close enough to light a candle. A location setting makes it exact.

**Safety:** `loadSettings` never throws. A failed request, an older settings version or a mistyped value falls back to
the default, so a show never fails to start because of settings.

---

## R12 — Publishing to the BUSY Apps Catalog: new app IDs, a vendored kit, catalog files in app/
*2026-11-27*

**Decision:**
- Apps are published to the official [BUSY Apps Catalog](https://github.com/busy-app/busy-apps-catalog) from this
  repo. Each catalog entry pins a commit on `main` and points `subdir` at `apps/<app>/app`. The process is in
  [CATALOG.md](CATALOG.md).
- **New app IDs.** `busybartools.<app>` has one dot, and the catalog requires at least two. The holiday apps become
  `io.github.mertzjames.<app>` (same suffix as before), the form the catalog suggests for GitHub-hosted apps.
  busy-cli 0.6.0 caps an ID at 32 characters, so Lunar New Year becomes `io.github.mertzjames.lunarny`. An ID is
  permanent once published, and it belongs to this repo. Apps that already had a GitHub Release with the old ID
  (Advent Calendar, Christmas Day, Hanukkah, New Year's Eve) go to 1.1.0. The rest were never released and stay 1.0.0.
- **The TypeScript kit is vendored.** The catalog builds the `subdir` alone, offline, in a container, so
  `../../../../lib/ts` doesn't exist there. `tools/vendor-kit.sh` copies `lib/ts/busybar` into every app as
  `app/shared/vendor/busybar/`, and app code imports it from there. `lib/ts` stays the only place to edit.
  `tools/check.sh` fails if a copy differs or if any import in `app/` leaves the folder.
- **Catalog files live in `app/`:** `CATALOG.md` (description), `CHANGELOG.md` (a section per version) and
  `screenshots/` (72×16 PNGs captured from a bar with `tools/screens.py --raw`). The catalog only reads files
  inside `subdir`. `tools/catalog.py` checks an app at a commit against the catalog's rules, can build `app/` alone
  the way the catalog does, and prints the catalog manifest.
- **Wizarding Thanksgiving stays out of the catalog** and keeps its `wizard.thanksgiving` ID. Its scenes lean on a
  well-known book series (a sorting hat, "Expecto", house colors, a quoted speech), and the catalog's terms reject
  apps that infringe third-party rights. It stays available from GitHub Releases.

**Why:**
- The catalog's rules come from its CI source (`tools/lib_fetch.py`, `tools/lib_build.py`, `tools/lib_app_id.py`),
  not only its guide. The build mounts only `subdir`. The catalog's own check allows 63-character IDs, but the busy-cli build it runs
  stops at 32, so 32 is the real limit.
- Pinning commits on `main` matters: the catalog needs every published commit to stay reachable, and only `main` is
  never rewritten.
- Screenshots come from the device because the catalog's PR checklist asks that they were captured on a bar or in
  the official emulator.

**Alternatives:**
- Move the kit into each app outright and delete `lib/ts`. Rejected: a fix would then have to be copied into 20 apps
  by hand.
- A separate repo per app, or a generated flat `catalog/` tree. Rejected: either duplicates every app and splits its
  history.
- Pointing `subdir` at `apps/<app>` so the README could be the description. Rejected: the build needs
  `package.json` at the `subdir` root, and the READMEs are written for developers (with tables and code, which the
  catalog's Markdown subset rejects).

## R13 — ON CALL during a running app: a Mac-side helper quits and relaunches it
*2026-12-09*

**Decision:**
- `tools/oncall.sh` runs on the Mac that takes calls. A small Swift watcher (`tools/oncall/micwatch.swift`) asks
  Core Audio whether any process is recording (`kAudioProcessPropertyIsRunningInput`, macOS 14.2+, with a
  device-level fallback). When the microphone has been on for 2 s, the script quits the running app
  (`POST /api/apps/quit`) so the bar shows its own ON CALL screen. When it has been off for 5 s, the script launches
  the app named by `--app` / `BUSYBAR_ONCALL_APP` again, but only if it had to quit one.
- No app changes. It works for every app, including ones from outside this repo.

**Why:**
- If a call starts while an app is running, the app keeps the screen and ON CALL never shows. Tested on a bar
  (firmware 1.5.1, API 27.16.0): with ON CALL already showing, `apps/launch` succeeds, but ON CALL stays on screen
  over the running app. Once the app quits, ON CALL appears.
- Apps can't see the call. The bar's OpenAPI spec, `/api/status`, `/api/busy/snapshot` (still `NOT_STARTED` during
  a call) and the state stream have nothing about it, and `GET /api/busy` returns 404. The BUSY desktop app uses a
  private channel. So the signal has to come from the Mac.
- The Core Audio process property is true only while something records, so a headset that is just playing audio
  doesn't count. It reads the state without opening the microphone, so it needs no microphone permission.
- The hold times stop short blips (a notification sound, a brief dictation) from closing and reopening the app.

**Alternatives:**
- The helper sets a flag in the bar's storage, and the shared kit polls it and pauses the show behind its own ON CALL
  card. Rejected for now: every app needs a rebuild and release, each adds a request every few seconds, and the card
  would have to be original art instead of BUSY's own screen. The app would keep its place, though.
- Lowering the apps' draw priority. It doesn't help: the problem is which app is in the foreground, not which draw
  wins.
- Remembering which app was running. The API can't tell, so the helper relaunches a configured app instead.
