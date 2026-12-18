// Weather Clock's pure logic: settings, the Open-Meteo response, conditions, formatting and the page rotation.
// No device or network calls here, so tests/logic.test.mts can run all of it under Node.
//
// Temperatures are °C and wind km/h internally (what Open-Meteo returns by default); the display converts them.

import { DAYS, MONTHS, addSeconds, pad2, weekday, type LocalTime } from "./vendor/busybar/walltime.ts";
import { enumValue, readGeolocation } from "./vendor/busybar/settings.ts";
import type { GeoPoint } from "./vendor/busybar/sun.ts";

// --- settings ------------------------------------------------------------------------------------------------

export type Layout = "win" | "full";
export type Units = "us" | "metric";
export type ClockMode = "24h" | "12h";

/** Must match "version" in app/src/appmeta/settings.json. */
export const SETTINGS_VERSION = 1;

/** Must mirror the defaults in app/src/appmeta/settings.json (null: any stored value goes to readGeolocation). */
export const SETTINGS_DEFAULTS = {
  layout: "window",
  units: "us",
  clock: "24h",
  location: null as unknown,
  show_feels: true,
  show_humidity: true,
  show_wind: true,
  show_highlow: true,
  show_precip: true,
  show_sun: true,
  show_uv: true,
  show_forecast: true,
};

export type Metric = "feels" | "humidity" | "wind" | "highlow" | "precip" | "sun" | "uv" | "forecast";

export interface Settings {
  layout: Layout;
  units: Units;
  clock: ClockMode;
  location: GeoPoint | null;
  show: Record<Metric, boolean>;
}

export function settingsFrom(v: typeof SETTINGS_DEFAULTS): Settings {
  const geo = readGeolocation(v.location);
  return {
    layout: enumValue(v.layout, ["window", "full"] as const, "window") === "full" ? "full" : "win",
    units: enumValue(v.units, ["us", "metric"] as const, "us"),
    clock: enumValue(v.clock, ["24h", "12h"] as const, "24h"), // R18
    location: geo ? { lat: geo.lat, lon: geo.lon } : null,
    show: {
      feels: v.show_feels !== false,
      humidity: v.show_humidity !== false,
      wind: v.show_wind !== false,
      highlow: v.show_highlow !== false,
      precip: v.show_precip !== false,
      sun: v.show_sun !== false,
      uv: v.show_uv !== false,
      forecast: v.show_forecast !== false,
    },
  };
}

// --- the Open-Meteo response -----------------------------------------------------------------------------------

export interface Day {
  /** "2026-11-30", the place's local date. */
  date: string;
  code: number;
  max: number;
  min: number;
  /** Chance of precipitation, %; null when the model has none. */
  precip: number | null;
  /** "2026-11-30T07:12" local time, or null (polar day or night). */
  sunrise: string | null;
  sunset: string | null;
}

export interface Weather {
  /** Date.now() when it was fetched. */
  fetchedAt: number;
  temp: number;
  feels: number;
  humidity: number;
  code: number;
  isDay: boolean;
  wind: number;
  windDir: number;
  gusts: number;
  uv: number | null;
  days: Day[];
}

/** The forecast request for a place: metric units, the place's own time zone, today plus 5 days. */
export function forecastUrl(at: GeoPoint): string {
  // ~1 km: enough for weather, and the same URL for every bar in a town (Open-Meteo caches it)
  const r = (v: number) => String(Math.round(v * 100) / 100);
  return "https://api.open-meteo.com/v1/forecast?latitude=" + r(at.lat) + "&longitude=" + r(at.lon) +
    "&timezone=auto&forecast_days=6" +
    "&current=temperature_2m,apparent_temperature,relative_humidity_2m,weather_code,is_day," +
    "wind_speed_10m,wind_direction_10m,wind_gusts_10m,uv_index" +
    "&daily=weather_code,temperature_2m_max,temperature_2m_min,precipitation_probability_max,sunrise,sunset";
}

const num = (v: unknown): v is number => typeof v === "number" && isFinite(v);

/** Validates an Open-Meteo forecast and keeps what the app shows. Throws on anything unusable. */
export function parseOpenMeteo(json: unknown, fetchedAt: number): Weather {
  const o = json as { current?: Record<string, unknown>; daily?: Record<string, unknown> } | null;
  const c = o && typeof o === "object" ? o.current : undefined;
  if (!c || typeof c !== "object") throw new Error("open-meteo: no current conditions");
  const need = ["temperature_2m", "weather_code"] as const;
  for (const k of need) if (!num(c[k])) throw new Error("open-meteo: current." + k + " missing");
  const opt = (k: string, fallback: number) => (num(c[k]) ? (c[k] as number) : fallback);
  const temp = c.temperature_2m as number;

  const days: Day[] = [];
  const d = o && o.daily;
  if (d && typeof d === "object" && Array.isArray(d.time)) {
    const col = (k: string): unknown[] => (Array.isArray(d[k]) ? (d[k] as unknown[]) : []);
    const codes = col("weather_code"), maxs = col("temperature_2m_max"), mins = col("temperature_2m_min");
    const precip = col("precipitation_probability_max"), rise = col("sunrise"), set = col("sunset");
    const str = (v: unknown) => (typeof v === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}/.test(v) ? v.slice(0, 16) : null);
    d.time.forEach((date, i) => {
      if (typeof date !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return;
      if (!num(codes[i]) || !num(maxs[i]) || !num(mins[i])) return;
      days.push({
        date, code: codes[i] as number, max: maxs[i] as number, min: mins[i] as number,
        precip: num(precip[i]) ? (precip[i] as number) : null, sunrise: str(rise[i]), sunset: str(set[i]),
      });
    });
  }

  return {
    fetchedAt,
    temp,
    feels: opt("apparent_temperature", temp),
    humidity: opt("relative_humidity_2m", -1),
    code: c.weather_code as number,
    isDay: c.is_day === 1 || c.is_day === true,
    wind: opt("wind_speed_10m", -1),
    windDir: opt("wind_direction_10m", 0),
    gusts: opt("wind_gusts_10m", -1),
    uv: num(c.uv_index) ? (c.uv_index as number) : null,
    days,
  };
}

/** A reading older than this is not shown (the scene goes back to the neutral sky). */
export const STALE_MS = 3 * 60 * 60 * 1000;

export function isFresh(w: Weather | null, now: number): w is Weather {
  return !!w && now - w.fetchedAt < STALE_MS && w.fetchedAt - now < 30 * 60 * 1000;
}

// --- conditions (WMO weather codes; grouped like the official BUSY Weather app) --------------------------------

export type Condition = "clear" | "pcloudy" | "cloudy" | "fog" | "drizzle" | "rain" | "heavy_rain" | "snow"
  | "heavy_snow" | "storm";

export function conditionOf(code: number): Condition {
  switch (code) {
    case 0: return "clear";
    case 1: case 2: return "pcloudy";
    case 45: case 48: return "fog";
    case 51: case 53: case 55: case 56: case 57: return "drizzle";
    case 61: case 63: case 66: case 80: case 81: return "rain";
    case 65: case 67: case 82: return "heavy_rain";
    case 71: case 73: case 77: case 85: return "snow";
    case 75: case 86: return "heavy_snow";
    case 95: case 96: case 99: return "storm";
    default: return "cloudy"; // 3 and anything unknown
  }
}

const DIURNAL: Condition[] = ["clear", "pcloudy", "cloudy"];

/** The scene asset for a code: clear, partly cloudy and cloudy have day and night versions. */
export function assetFor(code: number, isDay: boolean): string {
  const c = conditionOf(code);
  return DIURNAL.indexOf(c) >= 0 ? c + (isDay ? "_day" : "_night") : c;
}

export const LABELS: Record<Condition, string> = {
  clear: "CLEAR", pcloudy: "PT CLOUDY", cloudy: "CLOUDY", fog: "FOG", drizzle: "DRIZZLE", rain: "RAIN",
  heavy_rain: "HVY RAIN", snow: "SNOW", heavy_snow: "HVY SNOW", storm: "STORM",
};
/** Shorter labels for the forecast pages, where the day name shares the line. */
export const SHORT: Record<Condition, string> = { ...LABELS, pcloudy: "PT CLDY" };

/** The backdrop card for this moment: "<layout>_<scene>", or the neutral sky without fresh data. */
export function cardName(layout: Layout, w: Weather | null, now: number, t: LocalTime | null): string {
  return layout + "_" + (isFresh(w, now) ? sceneFor(w, t) : "sky");
}

// --- sunrise and sunset (docs/DECISIONS.md D8) ------------------------------------------------------------------

export type Stage = "golden" | "horizon" | "glow";
export type TwilightGroup = "clear" | "pcloudy" | "cloudy" | "rain" | "snow";

/** Which weather version of the sunrise or sunset scene to show. */
export function twilightGroup(code: number): TwilightGroup {
  const c = conditionOf(code);
  if (c === "clear" || c === "pcloudy") return c;
  if (c === "rain" || c === "heavy_rain" || c === "storm") return "rain";
  if (c === "snow" || c === "heavy_snow") return "snow";
  return "cloudy"; // cloudy, fog, drizzle
}

/**
 * Stage windows, in minutes from the event (negative: before it). Sunset goes golden -> horizon -> glow
 * (afterglow); sunrise the other way (first light -> horizon -> golden).
 */
const WINDOWS: Record<"SUNRISE" | "SUNSET", [number, Stage | null][]> = {
  SUNSET: [[-45, "golden"], [-12, "horizon"], [8, "glow"], [35, null]],
  SUNRISE: [[-35, "glow"], [-8, "horizon"], [12, "golden"], [45, null]],
};

export interface SunPhase {
  kind: "SUNRISE" | "SUNSET";
  stage: Stage;
  /** Minutes from the event to now: negative before it, positive after. */
  minutes: number;
}

const minutesOf = (iso: string) =>
  Date.UTC(Number(iso.slice(0, 4)), Number(iso.slice(5, 7)) - 1, Number(iso.slice(8, 10)), Number(iso.slice(11, 13)),
    Number(iso.slice(14, 16))) / 60000;

/** The sunrise or sunset happening around t, with its stage; null outside every window. */
export function sunPhase(w: Weather, t: LocalTime): SunPhase | null {
  const now = minutesOf(isoMinute(t));
  for (const d of w.days) {
    const events: [string | null, "SUNRISE" | "SUNSET"][] = [[d.sunrise, "SUNRISE"], [d.sunset, "SUNSET"]];
    for (const [at, kind] of events) {
      if (!at) continue;
      const m = now - minutesOf(at);
      const win = WINDOWS[kind];
      for (let i = 0; i < win.length - 1; i++) {
        const stage = win[i][1];
        if (stage && m >= win[i][0] && m < win[i + 1][0]) return { kind, stage, minutes: m };
      }
    }
  }
  return null;
}

/** The scene for a reading at t: a sunrise or sunset stage while one is happening, else the weather's own. */
export function sceneFor(w: Weather, t: LocalTime | null): string {
  const ph = t ? sunPhase(w, t) : null;
  return ph ? "tw_" + ph.stage + "_" + twilightGroup(w.code) : assetFor(w.code, w.isDay);
}

/** [label, value] reporting a sunrise or sunset as it happens: "SUNSET IN"/"12 MIN", "SUNSET"/"NOW", "SUNSET"/"12M AGO". */
export function sunPhaseTexts(ph: SunPhase): [string, string] {
  if (Math.abs(ph.minutes) <= 2) return [ph.kind, "NOW"];
  if (ph.minutes < 0) return [ph.kind + " IN", -ph.minutes + " MIN"];
  return [ph.kind, ph.minutes + "M AGO"];
}

// --- formatting ----------------------------------------------------------------------------------------------

/** Rounds half up like the renderer (Math.floor(v + 0.5)) and never returns -0. */
export function round(v: number): number {
  return Math.floor(v + 0.5) || 0;
}

export function toUnits(c: number, units: Units): number {
  return units === "us" ? c * 9 / 5 + 32 : c;
}

/** "41°F" (withUnit) or "41°". */
export function formatTemp(c: number, units: Units, withUnit = false): string {
  return round(toUnits(c, units)) + "°" + (withUnit ? (units === "us" ? "F" : "C") : "");
}

export type Tint = "cold" | "mild" | "warm" | "hot";

/** The value color for a temperature (°C). */
export function tintFor(c: number): Tint {
  return c < 2 ? "cold" : c < 18 ? "mild" : c < 28 ? "warm" : "hot";
}

const COMPASS = ["N", "NE", "E", "SE", "S", "SW", "W", "NW"];

export function compass(deg: number): string {
  return COMPASS[Math.floor((((deg % 360) + 360) % 360) / 45 + 0.5) % 8];
}

/** Wind speed in the display unit (mph for US, km/h for metric). */
export function windIn(kmh: number, units: Units): number {
  return units === "us" ? kmh / 1.609344 : kmh;
}

/** [label, value] for the wind page: ["WIND NW G25", "12 MPH"], or ["WIND", "CALM"]. */
export function windTexts(w: Weather, units: Units): [string, string] {
  const speed = round(windIn(w.wind, units));
  if (speed < 1) return ["WIND", "CALM"];
  const gust = round(windIn(w.gusts, units));
  const label = "WIND " + compass(w.windDir) + (gust - speed >= 10 ? " G" + gust : "");
  return [label, speed + (units === "us" ? " MPH" : " KMH")];
}

export function uvText(uv: number): string {
  const i = round(uv);
  const level = i < 3 ? "LOW" : i < 6 ? "MOD" : i < 8 ? "HIGH" : i < 11 ? "V HI" : "EXTR";
  return i + " " + level;
}

/** The clock's digits and, for a 12-hour clock, "AM"/"PM". */
export function clockParts(hour: number, minute: number, mode: ClockMode): { digits: string; ampm: string } {
  if (mode === "24h") return { digits: pad2(hour) + ":" + pad2(minute), ampm: "" };
  return { digits: (hour % 12 || 12) + ":" + pad2(minute), ampm: hour < 12 ? "AM" : "PM" };
}

/** "4:28 PM" or "16:28". */
export function clockText(hour: number, minute: number, mode: ClockMode): string {
  const p = clockParts(hour, minute, mode);
  return p.ampm ? p.digits + " " + p.ampm : p.digits;
}

const FULL_DAYS = ["SUNDAY", "MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY"];

export function dayName(t: LocalTime): string {
  return FULL_DAYS[weekday(t.year, t.month, t.day)];
}

/** "30 NOV" */
export function dayMonth(t: LocalTime): string {
  return t.day + " " + MONTHS[t.month - 1];
}

const isoDate = (t: LocalTime) => t.year + "-" + pad2(t.month) + "-" + pad2(t.day);
const isoMinute = (t: LocalTime) => isoDate(t) + "T" + pad2(t.hour) + ":" + pad2(t.minute);

/** The next sunrise or sunset after t (same time zone as the place), or null. */
export function nextSunEvent(w: Weather, t: LocalTime): { kind: "SUNRISE" | "SUNSET"; hour: number; minute: number } | null {
  const now = isoMinute(t);
  for (const d of w.days) {
    const events: [string | null, "SUNRISE" | "SUNSET"][] = [[d.sunrise, "SUNRISE"], [d.sunset, "SUNSET"]];
    for (const [at, kind] of events) {
      if (at && at > now) return { kind, hour: Number(at.slice(11, 13)), minute: Number(at.slice(14, 16)) };
    }
  }
  return null;
}

/** Today's entry (by the bar's date), else the first day. */
export function today(w: Weather, t: LocalTime): Day | null {
  const date = isoDate(t);
  for (const d of w.days) if (d.date === date) return d;
  return w.days.length ? w.days[0] : null;
}

/** Up to five days after the bar's date. */
export function forecastDays(w: Weather, t: LocalTime): Day[] {
  const date = isoDate(t);
  return w.days.filter((d) => d.date > date).slice(0, 5);
}

// --- the rotation ----------------------------------------------------------------------------------------------

/** One page of the rotation; main.ts lays it out for the active layout. */
export type Slide =
  | { kind: "time" }
  | { kind: "date" }
  | { kind: "info"; label: string; value: string; tint: Tint | "value"; ms: "info" | "day" };

const info = (label: string, value: string, tint: Tint | "value" = "value", ms: "info" | "day" = "info"): Slide =>
  ({ kind: "info", label, value, tint, ms });

/** The info pages for a reading, in rotation order, honoring the metric switches. */
export function infoSlides(w: Weather, s: Settings, t: LocalTime): { pages: Slide[]; forecast: Slide[] } {
  const pages: Slide[] = [info(LABELS[conditionOf(w.code)], formatTemp(w.temp, s.units, true), tintFor(w.temp))];
  const u = s.units;
  if (s.show.feels) pages.push(info("FEELS LIKE", formatTemp(w.feels, u), tintFor(w.feels)));
  if (s.show.humidity && w.humidity >= 0) pages.push(info("HUMIDITY", round(w.humidity) + "%"));
  if (s.show.wind && w.wind >= 0) {
    const [label, value] = windTexts(w, u);
    pages.push(info(label, value));
  }
  const day = today(w, t);
  if (s.show.highlow && day) pages.push(info("TODAY", formatTemp(day.max, u) + "/" + formatTemp(day.min, u), tintFor(day.max)));
  if (s.show.precip && day && day.precip !== null) pages.push(info("PRECIP", round(day.precip) + "%"));
  if (s.show.sun) {
    const ph = sunPhase(w, t);
    // a sunrise or sunset in progress is reported right after the current conditions
    if (ph) {
      const [label, value] = sunPhaseTexts(ph);
      pages.splice(1, 0, info(label, value, "warm"));
    }
    const ev = nextSunEvent(w, t);
    // before the event, the next one is the same event: already reported
    if (ev && !(ph && ph.minutes < 0)) pages.push(info(ev.kind, clockText(ev.hour, ev.minute, s.clock)));
  }
  if (s.show.uv && w.isDay && w.uv !== null) pages.push(info("UV INDEX", uvText(w.uv)));
  const forecast: Slide[] = [];
  if (s.show.forecast) {
    for (const d of forecastDays(w, t)) {
      const wd = weekday(Number(d.date.slice(0, 4)), Number(d.date.slice(5, 7)), Number(d.date.slice(8, 10)));
      forecast.push(info(DAYS[wd] + " " + SHORT[conditionOf(d.code)], formatTemp(d.max, u) + "/" + formatTemp(d.min, u),
        tintFor(d.max), "day"));
    }
  }
  return { pages, forecast };
}

/** A cycle shorter than this repeats, so the backdrop isn't restarted every few seconds. */
export const MIN_CYCLE_MS = 40000;

export interface SlideTiming {
  time: number;
  info: number;
  day: number;
}

export function slideMs(sl: Slide, ms: SlideTiming): number {
  return sl.kind === "time" ? ms.time : sl.kind === "date" ? ms.info : ms[sl.ms];
}

/**
 * The whole cycle: the time, then the date and info pages in pairs with the time between them, then the
 * forecast block. Without fresh data, just the time and date, plus a "NO LOCATION / SETUP" page if there's no
 * location to fetch for.
 */
export function slides(w: Weather | null, s: Settings, t: LocalTime, now: number, ms: SlideTiming): Slide[] {
  const rest: Slide[] = [{ kind: "date" }];
  let forecast: Slide[] = [];
  if (isFresh(w, now)) {
    // a reading (live, which needs a location, or the demo's, which doesn't)
    const got = infoSlides(w, s, t);
    for (const p of got.pages) rest.push(p);
    forecast = got.forecast;
  } else if (!s.location) {
    rest.push(info("NO LOCATION", "SETUP"));
  }
  const once: Slide[] = [];
  for (let i = 0; i < rest.length; i += 2) {
    once.push({ kind: "time" }, ...rest.slice(i, i + 2));
  }
  if (forecast.length) once.push({ kind: "time" }, ...forecast);
  const total = once.reduce((a, sl) => a + slideMs(sl, ms), 0);
  const out: Slide[] = [];
  for (let k = 0; k < Math.max(1, Math.ceil(MIN_CYCLE_MS / Math.max(1, total))); k++) out.push(...once);
  return out;
}

// --- demo (encoder): every scene with a plausible reading, for review and screenshots ------------------------

interface DemoStep {
  code: number;
  isDay: boolean;
  temp: number;
  /** A sunrise or sunset `minutes` before now (negative: still to come). */
  sun?: ["SUNRISE" | "SUNSET", number];
}

const TW_CODES: [number, number][] = [[0, 16], [2, 12], [3, 8], [63, 9], [73, -1]]; // a code and temp per group
const DEMO: DemoStep[] = [];
for (const d of [[0, true, 24], [0, false, 12], [2, true, 18], [2, false, 9], [3, true, 11], [3, false, 6],
  [45, true, 7], [53, true, 9], [63, true, 12], [65, true, 14], [73, true, -2], [75, true, -6], [95, true, 22],
] as [number, boolean, number][]) DEMO.push({ code: d[0], isDay: d[1], temp: d[2] });
// every sunrise/sunset scene: golden hour and the sun on the horizon at sunset, first light before sunrise
for (const sun of [["SUNSET", -30], ["SUNSET", -1], ["SUNRISE", -20]] as ["SUNRISE" | "SUNSET", number][]) {
  for (const c of TW_CODES) DEMO.push({ code: c[0], isDay: sun[0] === "SUNSET", temp: c[1], sun });
}
export const DEMO_COUNT = DEMO.length;

/** A made-up reading for demo step i, six days long, starting on the bar's date. */
export function demoWeather(i: number, t: LocalTime, now: number): Weather {
  const step = ((i % DEMO.length) + DEMO.length) % DEMO.length;
  const { code, isDay, temp, sun } = DEMO[step];
  // today's sunrise and sunset: far from now, unless this step shows one happening
  const at = (minutes: number) => isoMinute(addSeconds(t, minutes * 60));
  let rise = at(-300), set = at(300);
  if (sun && sun[0] === "SUNSET") {
    set = at(-sun[1]);
    rise = at(-sun[1] - 600);
  } else if (sun) {
    rise = at(-sun[1]);
    set = at(-sun[1] + 600);
  }
  const days: Day[] = [];
  for (let k = 0; k < 6; k++) {
    const ms = Date.UTC(t.year, t.month - 1, t.day + k);
    const dt = new Date(ms);
    const date = dt.getUTCFullYear() + "-" + pad2(dt.getUTCMonth() + 1) + "-" + pad2(dt.getUTCDate());
    const shift = (iso: string) => date + iso.slice(10);
    days.push({
      date, code: DEMO[(step + k) % DEMO.length].code, max: temp + 3 - k % 3, min: temp - 6 + k % 2,
      precip: (k * 20) % 90, sunrise: k ? shift(rise) : rise, sunset: k ? shift(set) : set,
    });
  }
  return { fetchedAt: now, temp, feels: temp - 3, humidity: 64, code, isDay, wind: 18, windDir: 315, gusts: 40, uv: 3, days };
}
