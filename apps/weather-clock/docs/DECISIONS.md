# Decision log — Weather Clock

What was decided, why, and what else was considered. Newest at the bottom.

---

## D1 — Weather from Open-Meteo, for the location in the app's settings
*2026-11-30*

**Decision:** One request to Open-Meteo's forecast API (`api.open-meteo.com`, no key) every 15 minutes, for the
coordinates in the app's `geolocation` setting. A picked city always has coordinates; "auto" has them when the bar
knows where it is. Without coordinates the app shows the clock and a `NO LOCATION` / `SETUP` page; there's no
other fallback. Coordinates are rounded to 2 decimals (about 1 km).

**Why:**
- Open-Meteo has every metric the app shows (feels like, humidity, wind and gusts, UV, daily high/low, chance of
  precipitation, sunrise/sunset) in one small response (about 2 KB). It needs no key, and a catalog app (BusyRoad)
  already uses it from the bar.
- BUSY's own weather service (`apps-api.busy.app/weather/v1`, used by the official Weather app) can locate the bar
  by its IP address. But it returns only the temperature, the weather code and day/night (with hourly and daily
  temperatures), and it isn't documented for third-party apps.
- Rounding keeps the location coarse and lets Open-Meteo cache one answer for a whole town.

**Alternatives:**
- BUSY's service for the location (its response carries the coordinates it found), Open-Meteo for the weather.
  Rejected (by the maintainer): two backends, one of them undocumented.
- Geocoding the bar's time-zone name (`TimeTimezoneGet`) with Open-Meteo's geocoding API. Rejected: "Bangalore"
  came back as a town in Pakistan, so it would quietly show the wrong place's weather.
- Estimating a location from the UTC offset (`sun.ts` `locationFromOffset`). Rejected: fine for a sunset to within
  half an hour, useless for weather.

---

## D2 — One show-runner card per scene, re-picked every cycle; no kit change
*2026-11-30*

**Decision:** Each scene is a card for the kit's show runner (`lib/ts/busybar/showrunner.ts`): its backdrop is the
scene's `.anim`, and its pages are the rotation. `steps(t)` returns a single card, picked from the latest reading
and the bar's time at the start of every cycle. Every card shares one page builder (`app/shared/pages.ts`). When a
new reading changes the scene, the show restarts at once; new numbers alone wait for the next cycle.

**Why:** The runner already does exactly this: looping backdrops, live pixel-font text that rolls over with the
minute, one draw request in flight, and Back. A single-card playlist re-picked from the weather needs no change to
`lib/`.

**Alternatives:** Our own draw loop, like the official Weather app. Rejected: it would duplicate the runner's
request queue, fades and minute rollover.

---

## D3 — Two layouts as a setting: a weather window, or the weather full screen
*2026-11-30*

**Decision:** `layout` = `window` (default): the scene in a 26×16 window at the left, and the text centered in the
46 px to its right. `full`: the scene across 72×16, dimmed to 55 % (a little more under the label row), with the
text centered on top. Every scene is drawn by one function at either width and written as both `win_*` and
`full_*` files. The sun and moon sit at the right edge in the full layout, clear of the text. START switches the
layout until the next start.

**Why:**
- The maintainer asked for both.
- The window keeps the text on unlit LEDs, the most readable. Full screen is the more immersive of the two.
- The window started at 28 px. 26 px leaves room for the widest labels (`TUE HVY RAIN`, 45 px plus the shadow
  column), which the text-fit test checks.

---

## D4 — WMO weather codes grouped like the official BUSY Weather app
*2026-11-30*

**Decision:** 13 weather scenes:
- clear, partly cloudy and cloudy, each with a day and a night version;
- fog, drizzle, rain, heavy rain, snow, heavy snow and storm;
- a neutral dusk "sky" for when there's no reading.

The grouping follows the official app's `wmo.ts` (MIT). Partly cloudy and "mainly clear" (1) share a scene, and
unknown codes show as cloudy. Rain, snow and fog look the same by day and by night.

**Why:** It's a tested mapping that matches what BUSY Bar owners already see. Day and night versions only where the
sky itself shows keeps the asset count down.

---

## D5 — The rotation: every metric behind its own switch, the time between pairs
*2026-11-30*

**Decision:**
- The cycle goes: the time, the date, the current conditions and the enabled metrics two at a time with the time
  between each pair, then the 5-day forecast as one block.
- Each metric has a boolean setting (editable on the bar).
- Page lengths: time 5 s, info 3.5 s, forecast day 2.5 s. A full cycle is about 70 s.
- A cycle shorter than 40 s repeats, so the backdrop doesn't restart every few seconds.
- Labels are small (`tiny`) and values big (`big`). Temperatures are tinted cold, mild, warm or hot.
- The text for a page is fixed when the card starts, except the time and date, which follow the minute.

**Why:**
- The time is never more than about 8 s away, while every metric still gets a page.
- The show runner restarts the backdrop at each cycle, so cycles of about a minute keep that rare. A minute is
  also how quickly a new reading or a sunrise stage shows.

**Alternatives:** A tiny clock kept in a corner throughout. Rejected: at 72×16 it would crowd out the values.

---

## D6 — Metric units from the API, converted in the app; US or Metric setting
*2026-11-30*

**Decision:**
- The request asks for Open-Meteo's defaults (°C, km/h), and `weather.ts` converts them for display.
- `units` = `us` (°F, mph; default) or `metric` (°C, km/h).
- Rounding is half up (`Math.floor(v + 0.5)`, never −0), the same as the renderer.

**Why:** One cached reading serves either setting, and the conversions are plain functions under test. The
maintainer asked for a clear choice between metric and US values.

---

## D7 — Review with LED contact sheets made from the real app code; no browser mockup
*2026-11-30*

**Decision:**
- `renderer/review.py` runs the app's TypeScript (`renderer/pages_dump.mts`: `weather.ts` slides through
  `pages.ts`, then the kit's `textBitmap`) for every demo reading. It composites those bitmaps over frames decoded
  from the generated `.anim` files and writes contact sheets to a directory you name, never into the repo.
- `tests/text_parity.py` uses the same dump to check every bitmap:
  - it matches `busybar.font.draw_text`;
  - it has at most 32 colors;
  - it fits its layout's text area.

**Why:** Hundreds of text, scene and layout combinations exist. A sheet from the real code catches overlaps and
contrast problems a browser mockup could miss, without a second implementation of the layout to maintain.

---

## D8 — Sunrise and sunset scenes that change as they happen, and follow the weather
*2026-11-30*

**Decision:**
- **Stages.** Around each sunrise and sunset, the scene moves through three stages, using Open-Meteo's daily
  times and the bar's clock:
  - golden hour (a big low sun);
  - on the horizon (half a red sun);
  - afterglow, or first light before sunrise.

  The windows, in minutes from the event, are sunset −45 / −12 / +8 / +35 and sunrise −35 / −8 / +12 / +45.
- **Weather versions.** Each stage comes in five versions, picked from the current weather code: clear, partly
  cloudy, overcast (also fog and drizzle), rain (also storm) and snow. That's 15 more scenes per layout.
- **Reporting.** While one is happening, the rotation reports it right after the current conditions: `SUNSET IN` /
  `12 MIN`, `SUNSET` / `NOW` (within 2 minutes), `SUNSET` / `18M AGO`. Before the event, the "next sunrise/sunset"
  page is left out, since it would repeat the same event. Both follow the **Sunrise/sunset** switch.
- **Demo.** The encoder demo includes every twilight version.

**Why:** The maintainer asked for sunrise and sunset animations that change gradually and depend on the weather,
reported as they happen. Three stages, re-picked every cycle (about a minute), give a visible progression with a
manageable number of files. Weather sets how much the sky is greyed out, how much sun gets through, and what falls.

**Alternatives:**
- Four or more stages. Rejected: each stage adds 10 files.
- Tinting one scene live from the app. Not possible: `.anim` colors are baked in.

**Size:** 58 `.anim` files, about 4.2 MB, which compress to a 0.9 MB package (the catalog allows 100 MB). These
steps keep it there:
- clouds move in whole pixels;
- fog updates every 3rd frame;
- the full-screen loops are 16 s and the window loops 12 s, so drift speeds match.
