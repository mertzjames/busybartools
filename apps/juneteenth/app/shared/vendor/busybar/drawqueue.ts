// One-request-in-flight draw queue (shared render kit).
//
// Every draw is an HTTP request the bar's web server handles one at a time. Queue work by "slot": a newer job
// for the same slot replaces an unsent one (e.g. three opacity steps of a fade collapse to the latest), and
// jobs for different slots run in order. One failed request is reported and never stops the queue.
//
//   const q = createDrawQueue((err) => console.error(`${APP}: ${err}`), { onHeld: () => retryLater() });
//   q.send("stage", () => device.displayDraw({ application_name: APP, priority: 50, elements: [...] }));
//   q.stop();   // on quit: drop pending work
//
// Held display (docs/DECISIONS.md R16): while a higher-priority app holds the screen, the bar refuses draws and
// clears with 409 and drops the app's elements. With `onHeld`, a refusal is logged once (not once per request),
// the jobs still queued are dropped (they would be refused too), and `onHeld` runs so the app can forget what it
// thinks is on screen and try again in HELD_RETRY_MS by redrawing everything. The first request that succeeds
// afterwards logs that the screen is back. A clear answered "not displaying anything" (the bar already dropped the
// app's elements) did what it was for, so it isn't reported.

export interface DrawQueue {
  send(slot: string, run: () => Promise<unknown>): void;
  stop(): void;
  readonly pending: number;
  /** True from a refusal (409) until a request succeeds again. */
  readonly held: boolean;
}

export interface DrawQueueOptions {
  /** Called after every refusal because a higher-priority app holds the display (see the header). */
  onHeld?: () => void;
}

/** How long an app waits before redrawing after a refusal: one probe request per interval while held. */
export const HELD_RETRY_MS = 3000;

/** True when `err` is the bar refusing a draw or clear because a higher-priority app holds the display. */
export function isHeld(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const e = err as { status?: unknown; message?: unknown };
  if (e.status === 409) return true;
  return typeof e.message === "string" && /low priority|higher-priority/i.test(e.message);
}

/** True when `err` says the app has nothing on screen: a clear that finds its elements already gone. */
export function isNothingShown(err: unknown): boolean {
  if (typeof err !== "object" || err === null) return false;
  const m = (err as { message?: unknown }).message;
  return typeof m === "string" && /not displaying anything/i.test(m);
}

export function createDrawQueue(report: (err: unknown) => void, options: DrawQueueOptions = {}): DrawQueue {
  let busy = false;
  let stopped = false;
  let held = false;
  const queue: { slot: string; run: () => Promise<unknown> }[] = [];

  async function pump(): Promise<void> {
    if (busy) return;
    busy = true;
    while (queue.length && !stopped) {
      const job = queue.shift()!;
      try {
        await job.run();
        if (held) {
          held = false;
          report("the display is free again: redrawing");
        }
      } catch (err) {
        if (options.onHeld && isHeld(err)) {
          if (!held) report("a higher-priority app holds the display: waiting for it");
          held = true;
          queue.length = 0;
          if (!stopped) options.onHeld();
        } else if (!isNothingShown(err)) {
          report(err);
        }
      }
    }
    busy = false;
  }

  return {
    send(slot, run) {
      if (stopped) return;
      const existing = queue.findIndex((q) => q.slot === slot);
      if (existing >= 0) queue.splice(existing, 1);
      queue.push({ slot, run });
      void pump();
    },
    stop() {
      stopped = true;
      queue.length = 0;
    },
    get pending() {
      return queue.length;
    },
    get held() {
      return held;
    },
  };
}
