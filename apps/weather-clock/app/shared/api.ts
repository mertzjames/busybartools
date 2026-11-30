// Weather Clock's network side: fetch the Open-Meteo forecast, retry with backoff, cache the last good reading.
//
// One request at a time. A failure never stops the clock: the show keeps running on the cached reading (or the
// neutral sky) and the feed tries again at 3, 6, 12, 24, 48 and 60 s, then on the normal 15-minute schedule.

import type { GeoPoint } from "./vendor/busybar/sun.ts";
import { forecastUrl, isFresh, parseOpenMeteo, type Weather } from "./weather.ts";

export const REFRESH_MS = 15 * 60 * 1000;
export const RETRY_MS = [3000, 6000, 12000, 24000, 48000, 60000];

const CACHE_KEY = "wxclock.weather";

const placeKey = (at: GeoPoint) => at.lat.toFixed(2) + "," + at.lon.toFixed(2);

export async function fetchWeather(at: GeoPoint): Promise<Weather> {
  const res = await fetch(forecastUrl(at));
  if (!res.ok) throw new Error("open-meteo: HTTP " + res.status);
  return parseOpenMeteo(await res.json(), Date.now());
}

/** The cached reading for this place if it is still fresh; null otherwise (or without localStorage). */
export function loadCache(at: GeoPoint, now: number): Weather | null {
  try {
    const raw = localStorage.getItem(CACHE_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as { place?: string; weather?: Weather };
    if (saved.place !== placeKey(at) || !saved.weather || typeof saved.weather.fetchedAt !== "number") return null;
    return isFresh(saved.weather, now) ? saved.weather : null;
  } catch {
    return null;
  }
}

function saveCache(at: GeoPoint, w: Weather, report: (err: unknown) => void): void {
  try {
    localStorage.setItem(CACHE_KEY, JSON.stringify({ place: placeKey(at), weather: w }));
  } catch (err) {
    report(err);
  }
}

export interface Feed {
  start(): void;
  /** Fetches now (unless a request is already in flight), then resumes the schedule. */
  refresh(): void;
  stop(): void;
}

export function createFeed(at: GeoPoint, onWeather: (w: Weather) => void, report: (err: unknown) => void): Feed {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let busy = false;
  let stopped = false;
  let failures = 0;

  function schedule(ms: number): void {
    if (timer !== undefined) clearTimeout(timer);
    timer = stopped ? undefined : setTimeout(run, ms);
  }

  function run(): void {
    timer = undefined;
    if (busy || stopped) return;
    busy = true;
    fetchWeather(at).then(
      (w) => {
        busy = false;
        if (stopped) return;
        failures = 0;
        saveCache(at, w, report);
        onWeather(w);
        schedule(REFRESH_MS);
      },
      (err: unknown) => {
        busy = false;
        if (stopped) return;
        report(err);
        schedule(failures < RETRY_MS.length ? RETRY_MS[failures++] : REFRESH_MS);
      },
    );
  }

  return {
    start: () => schedule(0),
    refresh: () => {
      if (!busy) schedule(0);
    },
    stop: () => {
      stopped = true;
      if (timer !== undefined) clearTimeout(timer);
      timer = undefined;
    },
  };
}
