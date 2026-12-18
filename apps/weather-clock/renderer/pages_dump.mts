// Prints, as JSON, exactly what the app would draw for sample readings: the card (backdrop) and, for every page,
// the XPM bitmaps of its lines with their positions. Used by renderer/review.py (contact sheets) and
// tests/text_parity.py. Runs the app's real TypeScript under Node 24:
//
//   node --experimental-strip-types --no-warnings renderer/pages_dump.mts '<json args>'
//
// args: { at: "2026-11-30T16:05:00", demos: [0, 1, ...], layouts: ["win", "full"], clock: "12h", units: "us" }

import { FONTS } from "../app/shared/generated/show.ts";
import { toPages } from "../app/shared/pages.ts";
import { parseLocal, textBitmap } from "../app/shared/kit.ts";
import {
  SETTINGS_DEFAULTS, cardName, demoWeather, settingsFrom, slides, type Layout, type Weather,
} from "../app/shared/weather.ts";
import { SHOW } from "../app/shared/generated/show.ts";

const args = JSON.parse(process.argv[2] ?? "{}");
const t = parseLocal(args.at ?? "2026-11-30T16:05:00");
if (!t) throw new Error("bad at");
const now = Date.UTC(t.year, t.month - 1, t.day, t.hour, t.minute);
const settings = settingsFrom({
  ...SETTINGS_DEFAULTS, clock: args.clock ?? "12h", units: args.units ?? "us",
  location: args.location === null ? null : { mode: "fixed", name: "Example", lat: 40, lon: -100 },
});

const out = [];
for (const layout of (args.layouts ?? ["win", "full"]) as Layout[]) {
  const demos: (number | null)[] = args.demos ?? [null];
  for (const d of demos) {
    const w: Weather | null = d === null ? null : demoWeather(d, t, now);
    const pages = toPages(slides(w, settings, t, now, SHOW.layout.ms), layout, settings.clock, t).map((p) => ({
      ms: p.ms,
      bitmaps: p.lines.map((ln) => {
        const text = ln.text(t);
        const b = textBitmap(text, FONTS[ln.spec.font], ln.spec, ln.x);
        return { text, spec: ln.spec, data: b.data, x: b.x, y: b.y, w: b.width, h: b.height };
      }),
    }));
    out.push({ layout, demo: d, card: cardName(layout, w, now, t), pages });
  }
}
console.log(JSON.stringify(out));
