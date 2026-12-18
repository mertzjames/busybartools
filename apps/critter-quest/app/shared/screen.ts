// What the app wants on screen, against what the bar is believed to hold. Pure: the draw and clear requests are
// passed in, so tests/game.test.mts can make them fail (docs/DECISIONS.md D12).
//
// Each flush sends only what changed. The bar can lose our elements without telling us: a higher-priority app takes
// the screen (our draws get 409, and our elements are gone once it lets go), or a request fails. Whatever the cause,
// the bar may have dropped any of our elements, so any failure marks the screen lost, and the next flush clears
// everything of ours and redraws all that should be there. lastError keeps the bar's reason for the log. probe() is
// a no-op clear (element_ids: []) that the bar refuses when it holds nothing of ours: the app runs it every few
// seconds to notice a takeover that ended while it had nothing new to draw.

import type { El } from "./view.ts";

export interface ScreenIO {
  draw(els: El[]): Promise<unknown>;
  /** Clears these element ids, or every element of the app when ids is omitted. */
  clear(ids?: string[]): Promise<unknown>;
}

export interface Screen {
  /** Wants exactly these elements on screen: changed ones are drawn, the rest cleared. */
  show(els: El[]): void;
  /** Wants these elements as well (the others stay as they are). */
  patch(els: El[]): void;
  /** Sends this element again on the next flush even if it hasn't changed (restarts an animation). */
  resend(id: string): void;
  /** Whether the element is on the bar, as far as the last successful request knows. */
  onBar(id: string): boolean;
  /** Brings the bar in line with what is wanted. Resolves false if a request failed (retry later). */
  flush(io: ScreenIO): Promise<boolean>;
  /** Checks that the bar still holds our elements. Resolves false if they are gone (flush to redraw them). */
  probe(io: ScreenIO): Promise<boolean>;
  /** The error of the last failed request, e.g. the bar's "Not drawn due to low priority". */
  readonly lastError: unknown;
}

export function createScreen(onDrawn: (ids: string[]) => void): Screen {
  const want = new Map<string, { el: El; json: string }>();
  const bar = new Map<string, string>(); // id -> JSON of what we last drew successfully
  let lost = false;
  let lastError: unknown = null;

  function patch(els: El[]): void {
    for (const el of els) want.set(el.id, { el, json: JSON.stringify(el) });
  }

  function markLost(err: unknown): void {
    lastError = err;
    lost = true;
    bar.clear();
  }

  return {
    show(els) {
      const keep = new Set(els.map((e) => e.id));
      for (const id of Array.from(want.keys())) if (!keep.has(id)) want.delete(id);
      patch(els);
    },
    patch,
    resend(id) {
      bar.delete(id);
    },
    onBar(id) {
      return bar.has(id);
    },

    async flush(io) {
      if (lost) {
        lost = false;
        try {
          await io.clear();
        } catch {
          // Expected after a takeover: the bar holds nothing of ours, and says so with an error.
        }
      }
      const gone = Array.from(bar.keys()).filter((id) => !want.has(id));
      if (gone.length) {
        try {
          await io.clear(gone);
        } catch (err) {
          markLost(err);
          return false;
        }
        for (const id of gone) bar.delete(id);
      }
      const send: { el: El; json: string }[] = [];
      for (const w of Array.from(want.values())) if (bar.get(w.el.id) !== w.json) send.push(w);
      if (!send.length) return true;
      try {
        await io.draw(send.map((w) => w.el));
      } catch (err) {
        markLost(err);
        return false;
      }
      // Record what was sent, not what is wanted now: a change made while the request was in flight still differs.
      for (const w of send) bar.set(w.el.id, w.json);
      onDrawn(send.map((w) => w.el.id));
      return true;
    },

    async probe(io) {
      if (lost) return false;
      if (!bar.size) return true;
      try {
        await io.clear([]);
        return true;
      } catch (err) {
        markLost(err);
        return false;
      }
    },

    get lastError() {
      return lastError;
    },
  };
}
