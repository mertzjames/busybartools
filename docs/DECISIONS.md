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
- **The holiday apps go in the Clocks category.** The catalog has no holiday or seasonal category. Each app shows the
  time, the date and a countdown to its holiday between scenes, so Clocks describes what it does all year. (Art was
  the first draft for Advent Calendar and Hanukkah, and was changed before either was published.) `tools/catalog.py`
  defaults to `clocks`. A category is fixed once an app's first version is published.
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

---

## R13 — Work around a JerryScript parser bug, and parse builds with JerryScript in `tools/check.sh`
*2026-11-28*

**Decision:**
- Inside an object literal wrapped in parentheses, a property whose value is an arrow function with one bare
  parameter fails to parse on the bar's JavaScript engine: `({x: u => n})` is a syntax error, while
  `({x: (u) => n})`, `{x: u => n}` and `({x: function (u) { return n; }})` all parse. The build minifies
  `(t: LocalTime) => …` to `t=>…` and `.map((p) => ({ … }))` keeps its parentheses, so this can't be avoided in
  the source with parentheses. Where such a property is needed, use a `function` expression, or return the object
  from a `function` with a `return` statement.
- `tools/check.sh` parses each app's built `scripts/main.js` with `jerry --parse-only` when `jerry` is installed
  (`brew install jerryscript`), and fails if it doesn't parse. Without `jerry` the step is skipped, so CI is
  unchanged.

**Why:** Thirteen holiday apps (every show-runner app without settings) showed only "Syntax error" on the bar,
although `tsc` and the build passed. Their cards built each line's text with `text: (t) => …` inside
`page.lines.map((line, k) => ({ … }))`. JerryScript 3.0 on a Mac reproduces the error exactly. The apps with settings
build their cards differently, so they never hit it.

**Alternatives:**
- Turn off minification. Rejected: `busy-cli build` owns the build configuration, and the catalog builds with it.
- Install JerryScript in CI. Deferred: there's no package for Ubuntu, so CI would have to build it from source.

---

## R14 — busy-lib 1.x, through one device client in the kit
*2026-12-17*

**Decision:**
- Every app moves from `@busy-app/busy-lib` `^0.21.1` to `^1.0.1`.
- The kit gains `lib/ts/busybar/device.ts`. `createDevice(addr)` wraps busy-lib's `BusyBarAppClient`, its client
  for apps running on the bar, and exposes only the four requests the apps make: `displayDraw`, `displayClear`,
  `timeGet` and `appsSettingsGet`. Each app's `app/shared/device.ts` is now `createDevice(__BUSY_ADDR__)`.
- busy-lib 1.0 renamed its methods to camelCase, so the kit's structural interfaces (`ShowDevice`,
  `SettingsDevice`), the apps' direct calls and the test fakes are renamed to match.
- `tools/new-app.sh` rewrites the output of `@busy-app/create-app` 0.5.0 (still the latest, still on busy-lib 0.21) to
  the same busy-lib version and device client.
- `device.ts` is the only kit file that imports busy-lib. The rest stays structural, so `lib/tests` runs it with
  fakes and no npm install.

**Why:**
- busy-lib 0.21 turned every error response into the TypeError "Expected a function": its error handler calls
  `Response.clone()`, which the bar's runtime doesn't have. On a bar, a refused draw (409 "Not drawn due to low
  priority" while a higher-priority app holds the screen) and a clear with nothing drawn (400) logged the same
  useless line. busy-lib 1.0 builds the error from the body it already read.
- busy-lib 1.0's README recommends `BusyBarAppClient` for on-device apps. It skips the `/version` handshake, the
  auth headers and the abort pipeline of `BusyBar` (the firmware can't cancel a request anyway), so each request
  runs less JavaScript. The bundles no longer contain `clone()`, `AbortSignal`, `DOMException` or the version
  handshake, and protobufjs (a new busy-lib dependency) is not bundled.

**Verification:**
- `tools/check.sh` passes for every app, including the JerryScript parse of each `main.js`.
- On a bar (firmware 1.6.2, API 29.1.0): Kwanzaa (show runner, settings, live text) and New Year's Eve (its own draw
  and time code) drew their scenes and live cards, read the bar's time, and quit with Back. With the screen held by
  a test app at priority 60, Kwanzaa logged "Not drawn due to low priority" and "this application_name is currently
  not displaying anything", where it used to log "Expected a function".
- A throwaway app scaffolded with `tools/new-app.sh` built and passed `tools/check.sh`.

**Alternatives:** Keeping `new BusyBar(...)` and only renaming the methods was a smaller diff, but it keeps the
heavier per-request pipeline and puts every method in the bundle. Pinning 0.21 and catching its TypeError hides the
real error, which is the problem.

---

## R15 — Apps may use internet services, and must say what they send
*2026-11-30*

**Decision:** An app may fetch data from the internet (Weather Clock, the first, calls Open-Meteo). Such an app
must:
- say in its README and `app/CATALOG.md` what it sends, to whom and how often, and credit the data source as its
  license asks;
- send as little as it needs (Weather Clock rounds coordinates to about 1 km) and use no service that needs a
  personal key in the app;
- make one request at a time, back off after a failure, and cache the last good answer (in `localStorage`, with
  every access in try/catch);
- keep working without the network. The clock and anything else that doesn't depend on the data still runs.

**Why:** These apps run on a shared screen in someone's home or office, and the catalog shows their description
before install. Apps share CPU with the bar's web server, and a TLS request takes 1–2 s on the bar.

**Alternatives:** Keeping every app offline. Rejected: a live-data clock was asked for. BUSY's own signed services
(`apps-api.busy.app`, used by the official Weather app) are another option, but they aren't documented for
third-party apps (Weather Clock D1).

---

## R16 — Recover when a higher-priority app holds the display
*2026-12-17*

**Decision:**
- The kit's draw queue takes an `onHeld` callback. When the bar refuses a request with 409 because a higher-priority
  app holds the display, the queue logs it once, drops its pending jobs (they would be refused too) and calls
  `onHeld`. The first request that succeeds afterwards logs that the display is back.
- A clear that the bar answers with "this application_name is currently not displaying anything" isn't reported:
  the elements it meant to remove are already gone. This happens when a hold starts and the app's next request is a
  clear rather than a draw.
- On `onHeld` an app forgets what it thinks is on screen (the bar dropped its elements) and redraws the current step
  after `HELD_RETRY_MS` (3 s). The redraw is the probe: while the display is still held it is refused, and the cycle
  repeats, at one request every 3 s.
- `createShow` does this for every show-runner app. Advent Calendar, Christmas Day, New Year's Eve and Wizarding
  Thanksgiving do it in their own loops. Wizarding Thanksgiving's hand-written queue is replaced by the kit's.
- On Call needs nothing from the apps. With the current BUSY update the bar handles an ON CALL session itself, so
  the apps carry no On Call code and the `tools/oncall.sh` helper (#45) was dropped.

**Why:** On firmware 1.6.2 a higher-priority draw (another app, a script, a home-automation integration) makes the
bar refuse the running app's draws and drop its elements. Before this change the apps logged an error for every
refused draw, and when the other app let go the bar showed its "Loading..." page until the app's next step happened
to redraw. A show-runner card could also keep lines it believed were still on screen. On a bar, with a priority-60
takeover for 10–12 s, Kwanzaa, Christmas Day and New Year's Eve now log two lines and are back within 1–2 s of the
release.

**Alternatives:**
- Polling `/api/apps/running` or the display state to detect the hold. Rejected: no endpoint reports who holds the
  display, and a draw is the only reliable probe.
- A periodic heartbeat redraw, to notice a hold that starts and ends inside one scene. Rejected for now: it costs a
  request every few seconds all day. Without it, such a short hold leaves "Loading..." up until the scene ends
  (at most one scene, about 10 s).
- Quitting the app on a 409. Rejected: the screen would stay on the Apps menu after the other app lets go.

---

## R17 — 0.x versions are published as GitHub pre-releases
*2026-12-17*

**Decision:** The Release workflow publishes any `0.x` version (such as `0.1.0`) with `--prerelease`. Its notes
open with a line saying it is a pre-release. Alpha and beta releases use plain `0.x` versions, and the app's
`CHANGELOG.md` and README say "alpha" or "beta". From `1.0.0` on, releases are published as before.

**Why:** Critter Quest is the first app to ship before it's finished. Its alpha should reach people who want to try
it without showing up as the repo's latest release, which is what the holiday apps' download links point to.
Semantic versioning already treats `0.x` as unstable, so the version alone decides. No flag or tag suffix can be
forgotten or mistyped.

**Alternatives:**
- A suffix such as `0.1.0-alpha.1`. Rejected: the BUSY Apps Catalog accepts only `MAJOR.MINOR.PATCH`, so the same
  version could not be submitted there later.
- An input or tag pattern that marks a release as a pre-release. Rejected: it's one more thing to get right at
  release time, for no case that `0.x` doesn't cover.

---

## R18 — One Clock setting in every app, 24-hour by default
*2026-12-18*

**Decision:**
- Every app that shows the time of day offers the same enum setting, `clock` (label "Clock"): `24h` (default) or
  `12h`. It is in each app's `app/src/appmeta/settings.json`, identical everywhere, and a kit test checks that.
- The kit's `walltime.ts` has `clockTime(t)`: `07:05` / `19:05`, or `7:05` in 12-hour form. There is no AM/PM there,
  because the apps' clock fonts have only digits and `:`. Advent Calendar and Weather Clock, whose fonts have
  letters, keep their AM/PM in 12-hour form.
- `loadClockSetting()` in `settings.ts` reads the setting once at start and sets the mode `clockTime` uses. Apps that
  already load settings add `clock: "24h"` to their defaults and call `setClockMode`. The mode is module state in
  the app's vendored kit, so the apps' pure card functions keep their signatures and the mockups keep working.
- Adding a field doesn't change a settings file's `version`: older stored values stay valid, and a missing `clock`
  falls back to the default.
- Versions: apps not yet tagged or in the catalog take the setting in their current version. Wizarding Thanksgiving
  goes to 1.2.0, and Hanukkah's unpublished 1.1.1 becomes 1.2.0.

**Why:** A user wanted 12-hour time on the clock cards, ideally following the bar's own Clock app. That setting
exists (`app.busy.clock`, `time_format`), but on firmware 1.6.2 an app on the bar can't read it: `/api/apps/settings`
for another app's id returns 403, and reading its settings file with `/api/storage/read` returns 400. Neither
busy-lib nor busylib-py exposes a time format in its device state; the state stream's only time field is the time
zone. The default matches the bar's Clock app.

**Alternatives:**
- Reading the Clock app's setting. Not possible from an app (above). A script on a computer could copy it into each
  installed app's settings; that only helps bars set up from this repo, so it wasn't built.
- A `mode` parameter on every card function. Rejected: Memorial Day and Veterans Day already use `mode` for their
  holiday modes, and every mockup and test would need changing for no behavioral gain.
- 12-hour with AM/PM in the clock fonts. Rejected: they have no letters, and adding a second line or a small suffix
  changes every app's card layout.
