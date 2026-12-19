// Critter Quest: rainforest creatures wander onto the bar; catch them with the main button and the encoder.
//
// Modes: ambient -> rustle -> intro -> net | stalk -> result -> ambient, plus the journal. Backdrops and meters are
// .anim files the firmware plays by itself; everything else is a few xpmbitmap, text and rectangle elements drawn
// over them, sent through one draw queue that only sends what changed (docs/DECISIONS.md D6, D7).
//
// Buttons: main = Start (OK does the same). Encoder = creep / browse. Back = let go / leave / quit.

import { device } from "@shared/device";
import { createDrawQueue, loadSettings, parseLocal } from "@shared/kit";
import { CREATURES, TUNING } from "@shared/generated/rainforest";
import {
  advance, grab, judgeSwipe, meterPath, resolve, setBack, startStalk, tune, turn, watching, type Judge, type Stalk,
} from "@shared/catch";
import { dayPart, nextArrivalMs, pickCreature, type DayPart, type Rate } from "@shared/spawn";
import { deviceStore, load, save } from "@shared/save";
import { catchFact, catchLine, journalCards } from "@shared/cards";
import { createScreen, type ScreenIO } from "@shared/screen";
import {
  eye, isPhoto, nameLine, panel, pips, rect, silhouette, sprite, stage, stalkBar, text, tierColor, TEXT_X, wideText,
  type El,
} from "@shared/view";
import type { Creature } from "@shared/types";
import manifest from "./appmeta/manifest.json";

const APP = manifest.id;
const PRIORITY = 50;
const SETTINGS_VERSION = 1; // app/src/appmeta/settings.json "version"
const INTRO_MS = 2500;
const VERDICT_MS = 1000;
const RESULT_MS = 2800;
const FACT_MS = 7000;
const STALK_TICK_MS = 100;
const WHISTLE_COOLDOWN_MS = 120000;
const CLOCK_REFRESH_MS = 600000;
/** How often to check that the bar still shows our elements (another app may have taken the screen). */
const PROBE_MS = 10000;
const RETRY_MIN_MS = 1000;
const RETRY_MAX_MS = 15000;
/** Press-to-animation latency allowance for Net Swipe; measured by the device spike (milestone 0). */
const METER_LAG_MS = 0;
const GOLD = "#FFC83AFF";
const SOFT = "#A9C2ADFF";
const RED = "#FF7A5CFF";

type Element = Parameters<typeof device.displayDraw>[0]["elements"][number];
type Mode = "ambient" | "rustle" | "intro" | "net" | "stalk" | "verdict" | "result" | "journal";

const errorText = (err: unknown) => (err instanceof Error ? err.message : String(err));
const report = (err: unknown) => console.error(`${APP}: ${errorText(err)}`);
const rng = Math.random;

function main(): void {
  const store = deviceStore();
  const journal = load(store);
  let rate: Rate = "normal";
  let part: DayPart = "day";
  let mode: Mode = "ambient";
  let stopped = false;
  let token = 0; // bumps on every mode change; stale timers do nothing
  let timers: ReturnType<typeof setTimeout>[] = [];
  let arrival: ReturnType<typeof setTimeout> | null = null;
  let stalkTimer: ReturnType<typeof setInterval> | null = null;
  let lastWhistle = -WHISTLE_COOLDOWN_MS;

  let creature: Creature | null = null;
  let attemptsLeft = 0;
  let zone = 0;
  let meterStart: number | null = null;
  let stalk: Stalk | null = null;
  let page = 0;
  let card = 0; // which journal card the page shows (OK steps through them)

  // ---- drawing: send only what changed, one request in flight, redraw everything after a failure (D12) ----
  const queue = createDrawQueue(report);
  const screen = createScreen((ids) => {
    if (ids.indexOf("meter") >= 0) meterStart = Date.now(); // the meter restarts at frame 0 whenever it is drawn
  });
  const io: ScreenIO = {
    draw: (els) => device.displayDraw({ application_name: APP, priority: PRIORITY, elements: els as unknown as Element[] }),
    clear: (ids) => device.displayClear(ids ? { application_name: APP, element_ids: ids } : { application_name: APP }),
  };
  let retry: ReturnType<typeof setTimeout> | null = null;
  let retryMs = RETRY_MIN_MS;
  let failing = false; // log the first failure of a streak and the recovery, not every retry

  function flush(): void {
    queue.send("flush", async () => {
      const ok = await screen.flush(io);
      if (ok) {
        if (failing) report("screen redrawn");
        failing = false;
        retryMs = RETRY_MIN_MS;
        return;
      }
      if (!failing) report(`screen lost (${errorText(screen.lastError)}); redrawing until the bar accepts it`);
      failing = true;
      if (retry || stopped) return;
      retry = setTimeout(() => {
        retry = null;
        if (!stopped) flush();
      }, retryMs);
      retryMs = Math.min(retryMs * 2, RETRY_MAX_MS);
    });
  }

  function checkScreen(): void {
    queue.send("probe", async () => {
      if (!(await screen.probe(io))) flush();
    });
  }

  /** Puts exactly these elements on screen: changed ones are sent, missing ones cleared. */
  function show(els: El[]): void {
    screen.show(els);
    flush();
  }

  /** Sends only these elements (others stay as they are). */
  function patch(els: El[]): void {
    screen.patch(els);
    flush();
  }

  // ---- timers ----
  function later(ms: number, fn: () => void): void {
    const mine = token;
    timers.push(setTimeout(() => {
      if (mine === token && !stopped) fn();
    }, ms));
  }
  function enter(next: Mode): void {
    token++;
    for (const t of timers) clearTimeout(t);
    timers = [];
    if (stalkTimer) clearInterval(stalkTimer);
    stalkTimer = null;
    mode = next;
  }
  function cancelArrival(): void {
    if (arrival) clearTimeout(arrival);
    arrival = null;
  }
  function scheduleArrival(ms: number): void {
    cancelArrival();
    arrival = setTimeout(() => {
      arrival = null;
      if (!stopped && mode === "ambient") rustle();
    }, ms);
  }
  const persist = () => {
    if (!save(store, journal)) report("journal not saved");
  };

  // ---- time of day ----
  function readClock(): void {
    queue.send("time", async () => {
      const info = await device.timeGet();
      const t = parseLocal(info.timestamp);
      if (!t) return;
      const next = dayPart(t.hour);
      if (next !== part) {
        part = next;
        if (mode === "ambient") patch([stage(part, null)]);
      }
    });
  }

  // ---- modes ----
  function ambient(): void {
    enter("ambient");
    creature = null;
    show([stage(part, null)]);
    if (!arrival) scheduleArrival(nextArrivalMs(rate, rng));
  }

  function rustle(): void {
    const pick = pickCreature(CREATURES, part, journal.pity, rng);
    if (!pick) {
      scheduleArrival(nextArrivalMs(rate, rng));
      return;
    }
    enter("rustle");
    creature = pick.creature;
    journal.pity = pick.pity;
    journal.encounters += 1;
    persist();
    show([stage(part, creature.layer)]);
    later(TUNING.rustleWaitS * 1000, ambient); // it gives up and wanders off
  }

  function base(c: Creature): El[] {
    return [stage(part, null), panel(), sprite(c), nameLine(c)];
  }

  function intro(): void {
    const c = creature!;
    enter("intro");
    const isNew = !journal.seen[c.id];
    journal.seen[c.id] = (journal.seen[c.id] || 0) + 1;
    persist();
    const label = (isNew ? "NEW! " : "") + c.rarity.toUpperCase();
    show([...base(c), text("info", label, "tiny", 10, tierColor(c.rarity), true)]);
    attemptsLeft = tune(c.difficulty).attempts;
    later(INTRO_MS, startMechanic);
  }

  function startMechanic(): void {
    if (creature!.mechanic === "net") startNet();
    else beginStalk(0);
  }

  function startNet(): void {
    const c = creature!;
    enter("net");
    zone = Math.floor(rng() * 3) % 3;
    meterStart = null; // set when the meter is drawn (see createScreen above)
    screen.resend("meter"); // always re-send, so the meter restarts at frame 0 and the timing below lines up
    show([...base(c), { id: "meter", type: "animation", path: meterPath(c.difficulty, zone), x: TEXT_X, y: 10,
      loop: true, z_index: 3 }, ...pips(attemptsLeft)]);
  }

  function swipe(): void {
    if (meterStart === null || !screen.onBar("meter")) return; // not on screen (yet, or any more)
    const { judge } = judgeSwipe(creature!.difficulty, zone, Date.now() - meterStart - METER_LAG_MS);
    verdict(judge, judge === "hit" ? "GOT IT!" : judge === "near" ? "SO CLOSE" : "MISSED");
  }

  function beginStalk(progress: number): void {
    const c = creature!;
    enter("stalk");
    stalk = startStalk(c.difficulty, Date.now(), rng, progress);
    show([...base(c), ...stalkBar(stalk.progress, stalk.steps), eye(stalk.phase), ...pips(attemptsLeft)]);
    const mine = token;
    stalkTimer = setInterval(() => {
      if (mine !== token || stopped || !stalk) return;
      if (advance(stalk, Date.now(), rng)) patch([eye(stalk.phase)]);
    }, STALK_TICK_MS);
  }

  function creep(delta: number): void {
    const s = stalk!;
    const ev = turn(s, delta, Date.now());
    if (ev === "spooked") {
      setBack(s);
      verdict("miss", "SPOOKED!");
    } else if (ev !== "none") {
      patch(stalkBar(s.progress, s.steps));
    }
  }

  function pounce(): void {
    const s = stalk!;
    const now = Date.now();
    const seen = watching(s, now);
    const judge = grab(s, now);
    if (judge === "miss") setBack(s);
    verdict(judge, judge === "hit" ? "GOT IT!" : seen ? "IT SAW YOU" : "TOO FAR");
  }

  /** Shows the attempt's verdict for a moment, then resolves it: caught, try again, or it flees. */
  function verdict(judge: Judge, label: string): void {
    const c = creature!;
    const progress = stalk ? stalk.progress : 0;
    enter("verdict");
    const color = judge === "hit" ? GOLD : judge === "near" ? "#FFE08AFF" : RED;
    show([...base(c), text("info", label, "tiny", 10, color), ...pips(attemptsLeft)]);
    later(VERDICT_MS, () => {
      const outcome = resolve(judge, c.difficulty, attemptsLeft, rng);
      if (outcome === "caught") return result(true);
      if (outcome === "fled") return result(false);
      attemptsLeft -= 1;
      if (c.mechanic === "net") startNet();
      else beginStalk(progress);
    });
  }

  function result(caught: boolean): void {
    const c = creature!;
    enter("result");
    stalk = null;
    let line2 = "It slipped away";
    const before = journal.caught[c.id] || 0;
    if (caught) {
      journal.caught[c.id] = before + 1;
      persist();
      line2 = catchLine(c, before, before + 1);
    }
    const head = caught ? (isPhoto(c) ? "PHOTO!" : "CAUGHT!") : "IT FLED"; // short: the panel is 45 px wide
    show([stage(part, null), panel(), sprite(c), text("name", head, "small", 0, caught ? GOLD : RED),
      text("info", line2, "tiny", 10, SOFT, true)]);
    if (caught) later(RESULT_MS, () => patch([text("info", catchFact(c, before, before + 1), "tiny", 10, SOFT, true)]));
    later(caught ? RESULT_MS + FACT_MS : RESULT_MS, ambient);
  }

  function letGo(): void {
    const c = creature;
    enter("result");
    if (!c) return ambient();
    show([stage(part, null), panel(), sprite(c), text("name", "Let it go", "small", 0, SOFT)]);
    later(1500, ambient);
  }

  // ---- journal ----
  function openJournal(): void {
    enter("journal");
    cancelArrival();
    card = 0;
    drawPage();
  }

  function drawPage(): void {
    const c = CREATURES[page];
    const caught = journal.caught[c.id] || 0;
    const seen = journal.seen[c.id] || 0;
    const total = CREATURES.filter((k) => journal.caught[k.id]).length;
    const cards = journalCards(c, { caught, seen, photo: isPhoto(c), total, count: CREATURES.length });
    card = card % cards.length;
    const shown = cards[card];
    const cover = rect("cover", 0, 0, 72, 16, "#000000FF", 2);
    if (shown.wide) {
      // the link card: no sprite, both lines centred across the screen, so a short link fits without scrolling
      show([stage(part, null), cover, wideText("name", shown.title, "small", 0, "#E9F2E2FF"),
        wideText("info", shown.body, "tiny", 10, tierColor(c.rarity))]);
      return;
    }
    show([
      stage(part, null),
      cover,
      sprite(c, caught ? c.xpm : silhouette(c.xpm, seen ? "#4A6A58" : "#26342C")),
      text("name", shown.title, "small", 0, caught ? "#E9F2E2FF" : SOFT, true),
      text("info", shown.body, "tiny", 10, caught ? tierColor(c.rarity) : SOFT, true),
    ]);
  }

  // ---- whistle: call a creature soon (long press in ambient) ----
  function whistle(): void {
    const now = Date.now();
    if (now - lastWhistle < WHISTLE_COOLDOWN_MS) {
      flashNote("Rest a moment...");
      return;
    }
    lastWhistle = now;
    scheduleArrival(5000 + Math.round(rng() * 10000));
    flashNote("You whistle...");
  }

  function flashNote(msg: string): void {
    patch([{ id: "note", type: "text", text: msg, font: "tiny", x: 70, y: 15, align: "bottom_right", color: SOFT, z_index: 3 }]);
    later(1800, () => show([stage(part, null)]));
  }

  // ---- quit ----
  function quit(): void {
    stopped = true;
    enter("ambient");
    cancelArrival();
    clearInterval(clock);
    clearInterval(watch);
    if (retry) clearTimeout(retry);
    queue.stop();
    void device.displayClear({ application_name: APP }).catch(report);
    setTimeout(unbind, 0); // the listener is the last handle: unbind after this callback returns
  }

  // ---- input ----
  const unbind = listen("input", (ev) => {
    if (stopped) return;
    if (ev.key === "encoder") {
      if (mode === "stalk") creep(ev.delta);
      else if (mode === "journal") {
        page = (page + ev.delta + CREATURES.length) % CREATURES.length;
        card = 0;
        drawPage();
      } else if (mode === "ambient") openJournal();
      return;
    }
    const main = ev.key === "start" || ev.key === "ok";
    if (main && ev.action === "press") {
      if (mode === "net") swipe();
      else if (mode === "stalk") pounce();
      return;
    }
    if (main && ev.action === "long") {
      if (mode === "ambient") whistle();
      return;
    }
    if (ev.action !== "short") return;
    if (main) {
      if (mode === "ambient") openJournal();
      else if (mode === "rustle") intro();
      else if (mode === "intro") startMechanic();
      else if (mode === "result") ambient();
      else if (mode === "journal") {
        card += 1; // drawPage wraps it back to the first card
        drawPage();
      }
      return;
    }
    if (ev.key === "back") {
      if (mode === "ambient") quit();
      else if (mode === "rustle" || mode === "result" || mode === "journal") ambient();
      else letGo();
    }
  });

  const clock = setInterval(readClock, CLOCK_REFRESH_MS);
  const watch = setInterval(checkScreen, PROBE_MS);
  readClock();
  ambient();
  void loadSettings(device, APP, SETTINGS_VERSION, { rate: "normal" }, report).then((s) => {
    if (s.rate === "calm" || s.rate === "normal" || s.rate === "busy") rate = s.rate;
    if (!stopped && mode === "ambient") scheduleArrival(nextArrivalMs(rate, rng));
  });
}

main();
