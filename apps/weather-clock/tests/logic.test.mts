// Logic tests for Weather Clock (run by tests/check.sh under Node 24):
//   node --experimental-strip-types --test tests/logic.test.mts
//
// app/shared/weather.ts (settings, the Open-Meteo response, conditions, formatting, the rotation), the Open-Meteo
// request URL, and the generated data: every scene the app can pick exists, and the widest texts fit their areas.
// The sample response below is made up (place, numbers and times), in the shape Open-Meteo documents.
import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { test } from "node:test";

import { FONTS, SHOW } from "../app/shared/generated/show.ts";
import { centerX, width } from "../app/shared/pages.ts";
import { parseLocal, type LocalTime } from "../app/shared/kit.ts";
import {
  DEMO_COUNT, LABELS, MIN_CYCLE_MS, SETTINGS_DEFAULTS, SHORT, STALE_MS, assetFor, cardName, clockParts, clockText,
  compass, conditionOf, demoWeather, sceneFor, sunPhase, sunPhaseTexts, twilightGroup, forecastDays, forecastUrl, formatTemp, infoSlides, isFresh, nextSunEvent,
  parseOpenMeteo, round, settingsFrom, slideMs, slides, tintFor, today, uvText, windTexts, type Settings, type Slide,
  type Weather,
} from "../app/shared/weather.ts";

const APP = new URL("..", import.meta.url);

const t = (iso: string): LocalTime => {
  const v = parseLocal(iso);
  assert.ok(v, iso);
  return v;
};

const SAMPLE = {
  latitude: 40.0, longitude: -100.0,
  current: {
    time: "2026-11-30T16:00", interval: 900, temperature_2m: 3.4, apparent_temperature: -0.6,
    relative_humidity_2m: 71, weather_code: 61, is_day: 1, wind_speed_10m: 19.3, wind_direction_10m: 302,
    wind_gusts_10m: 41.0, uv_index: 1.15,
  },
  daily: {
    time: ["2026-11-30", "2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"],
    weather_code: [61, 3, 2, 71, 0, 95],
    temperature_2m_max: [6.1, 4.0, 7.5, -1.2, 2.0, 19.0],
    temperature_2m_min: [-0.4, -2.1, 0.5, -6.0, -4.4, 9.5],
    precipitation_probability_max: [80, 20, null, 65, 0, 90],
    sunrise: ["2026-11-30T07:31", "2026-12-01T07:32", "2026-12-02T07:33", "2026-12-03T07:34", "2026-12-04T07:35", "2026-12-05T07:36"],
    sunset: ["2026-11-30T17:02", "2026-12-01T17:02", "2026-12-02T17:01", "2026-12-03T17:01", "2026-12-04T17:01", "2026-12-05T17:01"],
  },
};

const NOW = Date.UTC(2026, 10, 30, 22, 5);
const W = parseOpenMeteo(SAMPLE, NOW);
const AT = t("2026-11-30T16:05:00");
const MS = SHOW.layout.ms;

const withSettings = (over: Partial<typeof SETTINGS_DEFAULTS> = {}): Settings =>
  settingsFrom({ ...SETTINGS_DEFAULTS, location: { mode: "fixed", name: "Example", lat: 40, lon: -100 }, ...over });

test("settings: defaults, enums and the location", () => {
  const d = settingsFrom(SETTINGS_DEFAULTS);
  assert.equal(d.layout, "win");
  assert.equal(d.units, "us");
  assert.equal(d.clock, "12h");
  assert.equal(d.location, null);
  assert.ok(Object.values(d.show).every(Boolean));
  const s = settingsFrom({ ...SETTINGS_DEFAULTS, layout: "full", units: "metric", clock: "24h", show_uv: false,
    location: { mode: "fixed", name: "Example", lat: 40.1234, lon: -100.5 } });
  assert.deepEqual([s.layout, s.units, s.clock, s.show.uv, s.show.wind], ["full", "metric", "24h", false, true]);
  assert.deepEqual(s.location, { lat: 40.1234, lon: -100.5 });
  // auto without coordinates, junk and bad enums fall back
  assert.equal(settingsFrom({ ...SETTINGS_DEFAULTS, location: { mode: "auto", name: "Bar location" } }).location, null);
  assert.equal(settingsFrom({ ...SETTINGS_DEFAULTS, layout: "huge", units: "kelvin" }).layout, "win");
  assert.equal(settingsFrom({ ...SETTINGS_DEFAULTS, units: "kelvin" }).units, "us");
});

test("forecast URL: rounded coordinates, metric, the place's own time zone", () => {
  const url = forecastUrl({ lat: 40.12345, lon: -100.98765 });
  assert.match(url, /^https:\/\/api\.open-meteo\.com\/v1\/forecast\?latitude=40\.12&longitude=-100\.99&timezone=auto&forecast_days=6/);
  for (const v of ["temperature_2m", "apparent_temperature", "relative_humidity_2m", "weather_code", "is_day",
    "wind_speed_10m", "wind_direction_10m", "wind_gusts_10m", "uv_index", "temperature_2m_max", "temperature_2m_min",
    "precipitation_probability_max", "sunrise", "sunset"]) assert.ok(url.includes(v), v);
  assert.ok(!/unit=/.test(url), "metric by default; the app converts");
});

test("parse: a full response", () => {
  assert.equal(W.temp, 3.4);
  assert.equal(W.feels, -0.6);
  assert.equal(W.humidity, 71);
  assert.equal(W.code, 61);
  assert.equal(W.isDay, true);
  assert.equal(W.uv, 1.15);
  assert.equal(W.days.length, 6);
  assert.deepEqual(W.days[2], { date: "2026-12-02", code: 2, max: 7.5, min: 0.5, precip: null,
    sunrise: "2026-12-02T07:33", sunset: "2026-12-02T17:01" });
  assert.equal(W.fetchedAt, NOW);
});

test("parse: rejects unusable responses, tolerates missing extras", () => {
  assert.throws(() => parseOpenMeteo(null, NOW));
  assert.throws(() => parseOpenMeteo({}, NOW));
  assert.throws(() => parseOpenMeteo({ current: { temperature_2m: 3 } }, NOW));
  assert.throws(() => parseOpenMeteo({ current: { temperature_2m: "3", weather_code: 1 } }, NOW));
  assert.throws(() => parseOpenMeteo({ error: true, reason: "Latitude must be in range" }, NOW));
  const bare = parseOpenMeteo({ current: { temperature_2m: 10, weather_code: 3, is_day: 0, uv_index: null } }, NOW);
  assert.deepEqual([bare.feels, bare.humidity, bare.wind, bare.uv, bare.isDay, bare.days.length], [10, -1, -1, null, false, 0]);
  // a broken daily row is dropped, the rest kept
  const d = parseOpenMeteo({ ...SAMPLE, daily: { ...SAMPLE.daily, temperature_2m_max: [6, null, 7, 1, 2, 3] } }, NOW);
  assert.deepEqual(d.days.map((x) => x.date), ["2026-11-30", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"]);
});

test("freshness and the card", () => {
  assert.equal(isFresh(W, NOW), true);
  assert.equal(isFresh(W, NOW + STALE_MS - 1), true);
  assert.equal(isFresh(W, NOW + STALE_MS), false);
  assert.equal(isFresh(W, NOW - 60 * 60 * 1000), false, "a reading from the future (clock skew) is not trusted");
  assert.equal(isFresh(null, NOW), false);
  assert.equal(cardName("win", W, NOW, AT), "win_rain");
  assert.equal(cardName("full", W, NOW, AT), "full_rain");
  assert.equal(cardName("win", W, NOW + STALE_MS, AT), "win_sky");
  assert.equal(cardName("full", null, NOW, AT), "full_sky");
  assert.equal(cardName("win", { ...W, code: 0, isDay: false }, NOW, null), "win_clear_night");
});

test("conditions: every WMO code maps, unknown codes are cloudy", () => {
  const expect: Record<number, string> = {
    0: "clear", 1: "pcloudy", 2: "pcloudy", 3: "cloudy", 45: "fog", 48: "fog", 51: "drizzle", 53: "drizzle",
    55: "drizzle", 56: "drizzle", 57: "drizzle", 61: "rain", 63: "rain", 65: "heavy_rain", 66: "rain",
    67: "heavy_rain", 71: "snow", 73: "snow", 75: "heavy_snow", 77: "snow", 80: "rain", 81: "rain", 82: "heavy_rain",
    85: "snow", 86: "heavy_snow", 95: "storm", 96: "storm", 99: "storm", 4: "cloudy", 100: "cloudy", [-1]: "cloudy",
  };
  for (const [code, c] of Object.entries(expect)) assert.equal(conditionOf(Number(code)), c, code);
  assert.equal(assetFor(0, true), "clear_day");
  assert.equal(assetFor(2, false), "pcloudy_night");
  assert.equal(assetFor(3, false), "cloudy_night");
  assert.equal(assetFor(63, false), "rain");
});

test("every scene the app can pick exists, in both layouts", () => {
  const picked = new Set<string>(["sky"]);
  for (let code = -1; code <= 100; code++) {
    for (const d of [true, false]) picked.add(assetFor(code, d));
    for (const stage of ["golden", "horizon", "glow"]) picked.add("tw_" + stage + "_" + twilightGroup(code));
  }
  assert.deepEqual([...picked].sort(), [...SHOW.assets].sort());
  for (const lay of ["win", "full"]) {
    for (const a of SHOW.assets) assert.ok(existsSync(new URL(`app/src/animations/${lay}_${a}.anim`, APP)), `${lay}_${a}`);
  }
});

test("formatting: rounding, units, wind, UV, clock", () => {
  assert.equal(round(-0.4), 0);
  assert.ok(!Object.is(round(-0.4), -0));
  assert.equal(round(32.5), 33);
  assert.equal(round(-2.5), -2); // half up, like Math.round and the renderer
  assert.equal(formatTemp(0, "us", true), "32°F");
  assert.equal(formatTemp(-40, "us", true), "-40°F");
  assert.equal(formatTemp(-40, "metric", true), "-40°C");
  assert.equal(formatTemp(3.4, "us"), "38°");
  assert.equal(formatTemp(-0.2, "metric"), "0°");
  assert.deepEqual([tintFor(-5), tintFor(1.9), tintFor(2), tintFor(17.9), tintFor(18), tintFor(28)],
    ["cold", "cold", "mild", "mild", "warm", "hot"]);
  assert.deepEqual([compass(0), compass(22), compass(23), compass(302), compass(359), compass(-45), compass(720)],
    ["N", "N", "NE", "NW", "N", "NW", "N"]);
  assert.deepEqual(windTexts(W, "us"), ["WIND NW G25", "12 MPH"]);
  assert.deepEqual(windTexts(W, "metric"), ["WIND NW G41", "19 KMH"]);
  assert.deepEqual(windTexts({ ...W, gusts: 25 }, "metric"), ["WIND NW", "19 KMH"]);
  assert.deepEqual(windTexts({ ...W, wind: 0.4 }, "metric"), ["WIND", "CALM"]);
  assert.deepEqual([uvText(0), uvText(2.4), uvText(3), uvText(6), uvText(8), uvText(11.2)],
    ["0 LOW", "2 LOW", "3 MOD", "6 HIGH", "8 V HI", "11 EXTR"]);
  assert.deepEqual(clockParts(0, 5, "12h"), { digits: "12:05", ampm: "AM" });
  assert.deepEqual(clockParts(12, 0, "12h"), { digits: "12:00", ampm: "PM" });
  assert.deepEqual(clockParts(13, 9, "12h"), { digits: "1:09", ampm: "PM" });
  assert.deepEqual(clockParts(7, 3, "24h"), { digits: "07:03", ampm: "" });
  assert.equal(clockText(17, 2, "12h"), "5:02 PM");
  assert.equal(clockText(17, 2, "24h"), "17:02");
});

test("sun: the next sunrise or sunset", () => {
  assert.deepEqual(nextSunEvent(W, t("2026-11-30T05:00:00")), { kind: "SUNRISE", hour: 7, minute: 31 });
  assert.deepEqual(nextSunEvent(W, t("2026-11-30T07:31:00")), { kind: "SUNSET", hour: 17, minute: 2 });
  assert.deepEqual(nextSunEvent(W, t("2026-11-30T17:02:00")), { kind: "SUNRISE", hour: 7, minute: 32 });
  assert.deepEqual(nextSunEvent(W, t("2026-11-30T23:59:00")), { kind: "SUNRISE", hour: 7, minute: 32 });
  assert.equal(nextSunEvent(W, t("2026-12-09T00:00:00")), null);
  const polar = { ...W, days: W.days.map((d) => ({ ...d, sunrise: null, sunset: null })) };
  assert.equal(nextSunEvent(polar, AT), null);
});

test("today and the 5-day forecast follow the bar's date", () => {
  assert.equal(today(W, AT)?.date, "2026-11-30");
  assert.equal(today(W, t("2026-12-02T09:00:00"))?.date, "2026-12-02");
  assert.equal(today(W, t("2027-01-01T09:00:00"))?.date, "2026-11-30", "falls back to the first day");
  assert.deepEqual(forecastDays(W, AT).map((d) => d.date), ["2026-12-01", "2026-12-02", "2026-12-03", "2026-12-04", "2026-12-05"]);
  assert.equal(forecastDays(W, t("2026-12-03T09:00:00")).length, 2);
});

const texts = (list: Slide[]) => list.map((s) => (s.kind === "info" ? s.label + "|" + s.value : s.kind));

test("info pages: every metric, in order, honoring the switches", () => {
  const { pages, forecast } = infoSlides(W, withSettings(), AT);
  assert.deepEqual(texts(pages), [
    "RAIN|38°F", "FEELS LIKE|31°", "HUMIDITY|71%", "WIND NW G25|12 MPH", "TODAY|43°/31°", "PRECIP|80%",
    "SUNSET|5:02 PM", "UV INDEX|1 LOW",
  ]);
  assert.deepEqual(texts(forecast), [
    "TUE CLOUDY|39°/28°", "WED PT CLDY|46°/33°", "THU SNOW|30°/21°", "FRI CLEAR|36°/24°", "SAT STORM|66°/49°",
  ]);
  assert.ok(forecast.every((s) => s.kind === "info" && s.ms === "day"));
  const off = withSettings({ show_feels: false, show_humidity: false, show_wind: false, show_highlow: false,
    show_precip: false, show_sun: false, show_uv: false, show_forecast: false });
  const none = infoSlides(W, off, AT);
  assert.deepEqual(texts(none.pages), ["RAIN|38°F"], "the current temperature always shows");
  assert.deepEqual(none.forecast, []);
  // UV only by day; no precip page without a chance; metric units
  assert.ok(!texts(infoSlides({ ...W, isDay: false }, withSettings(), AT).pages).some((x) => x.startsWith("UV")));
  assert.ok(!texts(infoSlides(W, withSettings(), t("2026-12-02T09:00:00")).pages).some((x) => x.startsWith("PRECIP")));
  assert.deepEqual(texts(infoSlides(W, withSettings({ units: "metric", clock: "24h" }), AT).pages).slice(0, 7),
    ["RAIN|3°C", "FEELS LIKE|-1°", "HUMIDITY|71%", "WIND NW G41|19 KMH", "TODAY|6°/0°", "PRECIP|80%", "SUNSET|17:02"]);
});

test("rotation: time between pairs, forecast last, at least MIN_CYCLE_MS", () => {
  const s = withSettings();
  const list = slides(W, s, AT, NOW, MS);
  assert.deepEqual(texts(list.slice(0, 7)), ["time", "date", "RAIN|38°F", "time", "FEELS LIKE|31°", "HUMIDITY|71%", "time"]);
  // never more than two info pages without the time, except the forecast block
  let run = 0;
  for (const x of list) {
    if (x.kind === "time") run = 0;
    else if (!(x.kind === "info" && x.ms === "day")) assert.ok(++run <= 2, "time shows between pairs");
  }
  const total = list.reduce((a, x) => a + slideMs(x, MS), 0);
  assert.ok(total >= MIN_CYCLE_MS, `cycle ${total} ms`);
  assert.ok(total < 120000, `cycle ${total} ms`);
  // no weather yet: time and date, repeated to fill a cycle
  const bare = slides(null, s, AT, NOW, MS);
  assert.ok(bare.every((x) => x.kind === "time" || x.kind === "date"));
  assert.ok(bare.reduce((a, x) => a + slideMs(x, MS), 0) >= MIN_CYCLE_MS);
  // stale reading: the same
  assert.deepEqual(slides(W, s, AT, NOW + STALE_MS, MS), bare);
  // no location and no reading: a setup page
  const nl = slides(null, settingsFrom(SETTINGS_DEFAULTS), AT, NOW, MS);
  assert.ok(texts(nl).includes("NO LOCATION|SETUP"));
  assert.ok(!texts(nl).some((x) => x.startsWith("RAIN")));
  // the demo's reading shows its pages even without a location (found on the bar)
  const demo = texts(slides(demoWeather(8, AT, NOW), settingsFrom(SETTINGS_DEFAULTS), AT, NOW, MS));
  assert.ok(demo.includes("RAIN|54°F") && !demo.includes("NO LOCATION|SETUP"));
});

test("demo: every scene, plausible readings", () => {
  const assets = new Set<string>();
  for (let i = 0; i < DEMO_COUNT; i++) {
    const w: Weather = demoWeather(i, AT, NOW);
    assert.ok(isFresh(w, NOW));
    assert.equal(w.days.length, 6);
    assert.equal(w.days[0].date, "2026-11-30");
    assets.add(sceneFor(w, AT));
  }
  assert.deepEqual([...assets].sort(), SHOW.assets.filter((a) => a !== "sky").sort(), "the demo covers every scene");
  assert.equal(demoWeather(-1, AT, NOW).code, demoWeather(DEMO_COUNT - 1, AT, NOW).code);
});

test("the widest texts fit both text areas, with glyphs the fonts have", () => {
  const L = SHOW.layout;
  const labels = ["SUNRISE IN", "SUNSET IN", "FEELS LIKE", "HUMIDITY", "WIND NW G105", "TODAY", "PRECIP", "SUNRISE", "SUNSET", "UV INDEX",
    "NO LOCATION", "WEDNESDAY", ...Object.values(LABELS), ...["SUN", "MON", "TUE", "WED", "THU", "FRI", "SAT"].flatMap(
      (d) => Object.values(SHORT).map((c) => d + " " + c))];
  const values = ["45M AGO", "45 MIN", "NOW", "-40°F", "-40°C", "120°F", "100%", "105 KMH", "65 MPH", "CALM", "12:59 PM", "23:59", "11 EXTR",
    "-40°/-40°", "120°/100°", "SETUP", "30 NOV", "30 SEP"];
  const glyphs = (text: string, font: string) => [...text].every((ch) => ch in FONTS[font].glyphs);
  for (const lay of ["win", "full"] as const) {
    const area = L.areas[lay];
    for (const [list, spec] of [[labels, L.label], [values, L.value]] as const) {
      for (const text of list) {
        assert.ok(glyphs(text, spec.font), `${text}: missing glyph in ${spec.font}`);
        const w = width(text, spec) + 1; // + shadow column
        const x = centerX(lay, w - 1);
        assert.ok(x >= area.x && x + w <= area.x + area.w, `${lay}: ${text} (${w} px) doesn't fit ${area.w} px`);
      }
    }
    // the time with AM/PM
    const tw = width("12:59", L.time) + 2 + width("PM", L.ampm) + 1;
    assert.ok(tw <= area.w, `${lay}: time ${tw} px`);
  }
  assert.ok(width("WED 30 SEP", L.line) + 1 <= 72, "the one-line date fits the full layout");
});

test("sunrise and sunset: stages as they happen", () => {
  // sunset 17:02 (minutes from the event -> stage)
  const at = (hhmm: string) => sunPhase(W, t("2026-11-30T" + hhmm + ":00"));
  assert.equal(at("16:16"), null);
  assert.deepEqual(at("16:17"), { kind: "SUNSET", stage: "golden", minutes: -45 });
  assert.equal(at("16:49")?.stage, "golden");
  assert.deepEqual(at("16:50"), { kind: "SUNSET", stage: "horizon", minutes: -12 });
  assert.equal(at("17:09")?.stage, "horizon");
  assert.deepEqual(at("17:10"), { kind: "SUNSET", stage: "glow", minutes: 8 });
  assert.equal(at("17:36")?.stage, "glow");
  assert.equal(at("17:37"), null);
  // sunrise 07:31: first light, the sun on the horizon, then golden hour
  assert.equal(at("06:55"), null);
  assert.deepEqual(at("06:56"), { kind: "SUNRISE", stage: "glow", minutes: -35 });
  assert.equal(at("07:23")?.stage, "horizon");
  assert.equal(at("07:43")?.stage, "golden");
  assert.equal(at("08:16"), null);
  // a sunset that crosses midnight in the bar's local time still counts (tomorrow's sunrise row)
  assert.equal(sunPhase(W, t("2026-12-01T07:20:00"))?.kind, "SUNRISE");
});

test("sunrise and sunset: the scene follows the weather", () => {
  const golden = t("2026-11-30T16:30:00");
  assert.deepEqual([0, 1, 2, 3, 45, 53, 61, 65, 95, 71, 86].map(twilightGroup),
    ["clear", "pcloudy", "pcloudy", "cloudy", "cloudy", "cloudy", "rain", "rain", "rain", "snow", "snow"]);
  assert.equal(sceneFor(W, golden), "tw_golden_rain");
  assert.equal(sceneFor({ ...W, code: 0 }, t("2026-11-30T17:05:00")), "tw_horizon_clear");
  assert.equal(sceneFor({ ...W, code: 73 }, t("2026-11-30T17:20:00")), "tw_glow_snow");
  assert.equal(sceneFor(W, AT), "rain");
  assert.equal(sceneFor(W, null), "rain");
  assert.equal(cardName("full", W, NOW, golden), "full_tw_golden_rain");
  assert.equal(cardName("full", W, NOW + STALE_MS, golden), "full_sky", "no stale data, even at sunset");
});

test("sunrise and sunset: reported in the rotation", () => {
  assert.deepEqual(sunPhaseTexts({ kind: "SUNSET", stage: "golden", minutes: -30 }), ["SUNSET IN", "30 MIN"]);
  assert.deepEqual(sunPhaseTexts({ kind: "SUNSET", stage: "horizon", minutes: -2 }), ["SUNSET", "NOW"]);
  assert.deepEqual(sunPhaseTexts({ kind: "SUNRISE", stage: "horizon", minutes: 2 }), ["SUNRISE", "NOW"]);
  assert.deepEqual(sunPhaseTexts({ kind: "SUNRISE", stage: "golden", minutes: 20 }), ["SUNRISE", "20M AGO"]);
  const before = texts(infoSlides(W, withSettings(), t("2026-11-30T16:32:00")).pages);
  assert.deepEqual(before.slice(0, 2), ["RAIN|38°F", "SUNSET IN|30 MIN"], "right after the current conditions");
  assert.ok(!before.includes("SUNSET|5:02 PM"), "not reported twice");
  const after = texts(infoSlides(W, withSettings(), t("2026-11-30T17:20:00")).pages);
  assert.equal(after[1], "SUNSET|18M AGO");
  assert.ok(after.includes("SUNRISE|7:32 AM"), "then the next event");
  const off = texts(infoSlides(W, withSettings({ show_sun: false }), t("2026-11-30T16:32:00")).pages);
  assert.ok(!off.some((x) => x.startsWith("SUN")), "the Sunrise/sunset switch turns both off");
});
