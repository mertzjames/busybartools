// Weather Clock: the time and date in rotation with the local weather (now, feels like, humidity, wind, today's
// high/low, chance of precipitation, sunrise and sunset, UV and a 5-day forecast), beside or behind an animated
// scene of the current weather. Around each sunrise and sunset the scene moves through golden hour, the sun on
// the horizon and the afterglow, in a version for the weather (docs/DECISIONS.md D8).
//
// Each scene is a card for the shared show runner (lib/ts/busybar/showrunner.ts): a looping backdrop .anim plus
// pages of live pixel-font text. The playlist is one card, re-picked at the start of every cycle (about a minute)
// from the latest reading and the bar's time, so the scene follows the weather and the sun (D2). Weather comes
// from Open-Meteo for the location in the app's settings (D1), every 15 minutes (@shared/api).
//
// Buttons: Back = quit, OK = back to live weather and refresh now, START = switch layout until the next start,
//          encoder = demo every scene (weather and sunrise/sunset) with a made-up reading.

import { device } from "@shared/device";
import { createFeed, loadCache, type Feed } from "@shared/api";
import { createShow, loadSettings, type Card, type LocalTime, type Page, type Step } from "@shared/kit";
import { toPages } from "@shared/pages";
import {
  DEMO_COUNT, SETTINGS_DEFAULTS, SETTINGS_VERSION, cardName, demoWeather, settingsFrom, slides, type Layout,
  type Settings, type Weather,
} from "@shared/weather";
import { FONTS, SHOW } from "@shared/generated/show";
import manifest from "./appmeta/manifest.json";

const report = (err: unknown) => console.error(`${manifest.id}: ${err instanceof Error ? err.message : String(err)}`);

let settings: Settings = settingsFrom(SETTINGS_DEFAULTS);
let layout: Layout = settings.layout;
let weather: Weather | null = null;
let demo = -1; // >= 0: showing demo step `demo` instead of live weather
let lastT: LocalTime | null = null; // the bar's time at the last cycle (for picking the scene between cycles)

/** The reading on screen right now: the demo's, or the live one. */
function reading(t: LocalTime | null): Weather | null {
  return demo >= 0 && t ? demoWeather(demo, t, Date.now()) : weather;
}

function pages(t: LocalTime): Page[] {
  return toPages(slides(reading(t), settings, t, Date.now(), SHOW.layout.ms), layout, settings.clock, t);
}

// One card per layout and scene; they share the page builder and differ only in the backdrop.
const cards: Record<string, Card> = {};
for (const lay of ["win", "full"]) {
  for (const asset of SHOW.assets) cards[lay + "_" + asset] = { path: "animations/" + lay + "_" + asset + ".anim", pages };
}
cards.clock = cards.win_sky; // the runner's fallback playlist (before the first cycle has read the bar's time)

function current(t: LocalTime | null): string {
  return cardName(layout, reading(t), Date.now(), t);
}

function steps(t: LocalTime): Step[] {
  lastT = t;
  return [{ kind: "card", card: current(t) }];
}

function main(): void {
  const show = createShow({
    app: manifest.id,
    device,
    fonts: FONTS,
    scenes: [{ path: "animations/win_sky.anim", ms: 1000 }],
    cards,
    steps,
    report,
  });
  let feed: Feed | null = null;
  let started = false;
  let quit = false;

  void loadSettings(device, manifest.id, SETTINGS_VERSION, SETTINGS_DEFAULTS, report).then((values) => {
    if (quit) return;
    settings = settingsFrom(values);
    layout = settings.layout;
    const at = settings.location;
    if (at) {
      weather = loadCache(at, Date.now());
      feed = createFeed(at, (w) => {
        const before = current(lastT);
        weather = w;
        // a new scene shows at once; otherwise the next cycle (within a minute) picks up the new numbers
        if (demo < 0 && current(lastT) !== before) show.start();
      }, report);
      feed.start();
    }
    started = true;
    show.start();
  });

  const unbind = listen("input", (event) => {
    if (quit) return;
    if (event.key === "back" && event.action === "short") {
      quit = true;
      if (feed) feed.stop();
      show.stop();
      setTimeout(unbind, 0); // the listener is the last handle: unbind after this callback returns
      return;
    }
    if (!started) return; // settings still loading (a moment at most)
    if (event.key === "encoder") {
      demo = demo < 0 ? (event.delta > 0 ? 0 : DEMO_COUNT - 1) : (demo + event.delta + DEMO_COUNT) % DEMO_COUNT;
      show.start();
    } else if (event.action !== "short") {
      return;
    } else if (event.key === "ok") {
      demo = -1;
      if (feed) feed.refresh();
      show.start();
    } else if (event.key === "start") {
      layout = layout === "win" ? "full" : "win";
      show.start();
    }
  });
}

main();
