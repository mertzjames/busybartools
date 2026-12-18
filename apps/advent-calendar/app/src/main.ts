// Advent Calendar: every pass opens today's door, plays today's vignette, then shows a live countdown card and a
// clock card.
//
// Vignettes are full-screen .anim files the firmware plays by itself, so the app sends one draw per scene plus a
// few xpmbitmap text draws per card (docs/DECISIONS.md D3, D4). The bar's /api/time decides the day and the
// countdown; what to show is computed by the pure functions in @shared/advent.
//
// Buttons: encoder = browse the days already opened, OK = back to today, Back = quit.

import { device } from "@shared/device";
import {
  browse, cardLines, clockLines, clockMode, cycleSteps, dateLabel, msUntilCardChange, msUntilClockChange,
  SETTINGS_DEFAULTS, SETTINGS_VERSION, type ClockMode, type Line, type Step,
} from "@shared/advent";
import {
  addSeconds, createDrawQueue, HELD_RETRY_MS, loadSettings, parseLocal, textBitmap, type Font, type LocalTime,
} from "@shared/kit";
import { FONTS, SHOW } from "@shared/generated/show";
import manifest from "./appmeta/manifest.json";

const APP = manifest.id;
const PRIORITY = 50;
const FADE_STEPS = [34, 67, 100];
const FADE_STEP_MS = 150;
const TEXT_IDS = ["t0", "t1"];

type Element = Parameters<typeof device.displayDraw>[0]["elements"][number];

const report = (err: unknown) => console.error(`${APP}: ${err instanceof Error ? err.message : String(err)}`);

function main(): void {
  let stopped = false;
  let token = 0; // bumps on every restart, so stale timers and responses do nothing
  let timers: ReturnType<typeof setTimeout>[] = [];
  // text ids drawn and not yet cleared: firmware 1.6.2 rejects a whole clear if any id it names isn't on screen
  let textIds: string[] = [];
  let view: number | null = null; // browsed day, or null to follow today
  let now: LocalTime | null = null; // the last time read from the bar
  let mode: ClockMode = "24h"; // the Clock setting (R18), read once at start
  let staged = ""; // the looping backdrop on screen, so the clock card keeps the countdown card's running

  const queue = createDrawQueue(report, { onHeld });
  const draw = (slot: string, elements: Element[]) =>
    queue.send(slot, () => device.displayDraw({ application_name: APP, priority: PRIORITY, elements }));

  function later(ms: number, fn: () => void): void {
    const mine = token;
    timers.push(
      setTimeout(() => {
        if (mine === token && !stopped) fn();
      }, ms),
    );
  }
  function clearTimers(): void {
    for (const t of timers) clearTimeout(t);
    timers = [];
  }

  /** Reads the bar's local time, then runs `fn` with it unless the show moved on meanwhile. */
  function withTime(fn: (t: LocalTime) => void): void {
    const mine = token;
    queue.send("time", async () => {
      const info = await device.timeGet();
      if (mine !== token || stopped) return;
      const t = parseLocal(info.timestamp);
      if (!t) throw new Error(`unexpected timestamp ${info.timestamp}`);
      now = t;
      fn(t);
    });
  }

  // A higher-priority app holds the display (R16): the bar refused a request and dropped our elements. Forget
  // them and replay the loop from today's door later; while the display is still held, that replay is refused and lands here
  // again, so this costs one request every HELD_RETRY_MS.
  function onHeld(): void {
    if (stopped) return;
    token++;
    clearTimers();
    textIds = [];
    staged = "";
    later(HELD_RETRY_MS, restart);
  }

  function stage(path: string, loop: boolean): void {
    if (loop && path === staged) return;
    staged = loop ? path : "";
    draw("stage", [{ id: "stage", type: "animation", path, x: 0, y: 0, loop, z_index: 1 }]);
  }

  function clearText(): void {
    if (!textIds.length) return;
    const ids = textIds;
    queue.send("clear-text", () => device.displayClear({ application_name: APP, element_ids: ids }));
    textIds = [];
  }

  /** Draws up to two lines of live text, fading in with three opacity steps. */
  function showLines(lines: Line[], fade: boolean): void {
    const bitmaps = lines.map((line) => {
      const spec = SHOW.styles[line.style];
      return textBitmap(line.text, FONTS[spec.font] as Font, spec);
    });
    const steps = fade ? FADE_STEPS : [100];
    steps.forEach((opacity, k) => {
      later(k * FADE_STEP_MS, () => {
        draw("text", bitmaps.map((b, i) => ({
          id: TEXT_IDS[i], type: "xpmbitmap", data: b.data, x: b.x, y: b.y, opacity, z_index: 2,
        }) as Element));
        // record ids as they are queued (a restart can cancel a pending fade step); a redraw with fewer lines
        // leaves the old ones up, so keep every id drawn since the last clear
        for (const id of TEXT_IDS.slice(0, bitmaps.length)) if (textIds.indexOf(id) < 0) textIds.push(id);
      });
    });
  }

  function playStep(steps: Step[], i: number): void {
    if (i >= steps.length) {
      cycle();
      return;
    }
    const step = steps[i];
    const next = () => playStep(steps, i + 1);
    if (step.kind === "door") {
      clearText();
      stage(SHOW.door.path, false);
      later(SHOW.door.text_ms, () => showLines([{ text: dateLabel(step.day), style: "date" }], true));
      later(SHOW.door.ms, next);
    } else if (step.kind === "scene") {
      const scene = step.day === 0 ? SHOW.winter : SHOW.days[step.day - 1];
      stage(scene.path, false);
      clearText();
      later(scene.ms, next);
    } else if (step.kind === "clock") {
      stage(SHOW.clock.path, true);
      withTime((t) => {
        showLines(clockLines(t, mode), true);
        // the minute can turn while the clock is up: redraw it in place
        const change = msUntilClockChange(t);
        if (change < SHOW.clock.ms) {
          later(change, () => showLines(clockLines(addSeconds(t, change / 1000), mode), false));
        }
      });
      later(SHOW.clock.ms, next);
    } else {
      stage(SHOW.card.path, true);
      withTime((t) => {
        showLines(cardLines(t), true);
        // the countdown ticks over while the card is up (a minute on Christmas Eve): redraw it in place
        const change = msUntilCardChange(t);
        if (change < SHOW.card.ms) later(change, () => showLines(cardLines(addSeconds(t, change / 1000)), false));
      });
      later(SHOW.card.ms, next);
    }
  }

  /** One pass of the show, planned from a fresh reading of the bar's clock. */
  function cycle(): void {
    withTime((t) => playStep(cycleSteps(t, view), 0));
  }

  function restart(): void {
    token++;
    clearTimers();
    cycle();
  }

  void loadSettings(device, APP, SETTINGS_VERSION, SETTINGS_DEFAULTS, report).then((values) => {
    if (stopped) return;
    mode = clockMode(values.clock);
    restart();
  });

  const unbind = listen("input", (event) => {
    if (stopped) return;
    if (event.key === "encoder") {
      if (!now) return;
      const next = browse(now, view, event.delta);
      if (next === view) return;
      view = next;
      restart();
      return;
    }
    if (event.action !== "short") return;
    if (event.key === "ok") {
      view = null;
      restart();
      return;
    }
    if (event.key !== "back") return;

    stopped = true;
    token++;
    clearTimers();
    queue.stop();
    void device.displayClear({ application_name: APP }).catch(report);
    // The listener is the last handle: unbind after this callback returns.
    setTimeout(unbind, 0);
  });
}

main();
