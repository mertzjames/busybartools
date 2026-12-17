// Turns the rotation (weather.ts slides) into show-runner pages for the active layout: which spec each line uses
// and where it goes. Pure, so the review tool and the tests run exactly what the bar draws.

import { FONTS, SHOW } from "./generated/show.ts";
import { formatDate, type LocalTime } from "./vendor/busybar/walltime.ts";
import type { Line, Page } from "./vendor/busybar/showrunner.ts";
import { textWidth, type TextSpec } from "./vendor/busybar/xpmtext.ts";
import { clockParts, dayMonth, dayName, slideMs, type ClockMode, type Layout, type Slide } from "./weather.ts";

const L = SHOW.layout;

export function width(text: string, spec: TextSpec): number {
  return textWidth(text, FONTS[spec.font]);
}

/** Left x that centers `w` pixels in a layout's text area. */
export function centerX(layout: Layout, w: number): number {
  const area = L.areas[layout];
  return area.x + Math.floor((area.w - w) / 2);
}

function fixed(text: string): (t: LocalTime) => string {
  return function () {
    return text;
  };
}

function line(spec: TextSpec, x: number, text: (t: LocalTime) => string): Line {
  return { spec, x, text };
}

// Lines are built by these helpers with function expressions, never `text: (t) => …` inside a parenthesized
// object literal, which the bar's JavaScript engine fails to parse once minified (docs/DECISIONS.md R13).
function timeLines(layout: Layout, mode: ClockMode, t: LocalTime): Line[] {
  const p = clockParts(t.hour, t.minute, mode);
  const dw = width(p.digits, L.time);
  const aw = p.ampm ? width(p.ampm, L.ampm) + 2 : 0;
  const x = centerX(layout, dw + aw);
  const out = [line(L.time, x, function (tt: LocalTime) {
    return clockParts(tt.hour, tt.minute, mode).digits;
  })];
  if (p.ampm) {
    out.push(line(L.ampm, x + dw + 2, function (tt: LocalTime) {
      return clockParts(tt.hour, tt.minute, mode).ampm;
    }));
  }
  return out;
}

function dateLines(layout: Layout, t: LocalTime): Line[] {
  if (layout === "full") return [line(L.line, centerX(layout, width(formatDate(t), L.line)), formatDate)];
  return [
    line(L.label, centerX(layout, width(dayName(t), L.label)), dayName),
    line(L.value, centerX(layout, width(dayMonth(t), L.value)), dayMonth),
  ];
}

function infoLines(layout: Layout, label: string, value: string, spec: TextSpec): Line[] {
  return [
    line(L.label, centerX(layout, width(label, L.label)), fixed(label)),
    line(spec, centerX(layout, width(value, spec)), fixed(value)),
  ];
}

export function toPage(sl: Slide, layout: Layout, mode: ClockMode, t: LocalTime): Page {
  const ms = slideMs(sl, L.ms);
  if (sl.kind === "time") return { ms, lines: timeLines(layout, mode, t) };
  if (sl.kind === "date") return { ms, lines: dateLines(layout, t) };
  return { ms, lines: infoLines(layout, sl.label, sl.value, L[sl.tint]) };
}

export function toPages(list: Slide[], layout: Layout, mode: ClockMode, t: LocalTime): Page[] {
  const out: Page[] = [];
  for (const sl of list) out.push(toPage(sl, layout, mode, t));
  return out;
}
