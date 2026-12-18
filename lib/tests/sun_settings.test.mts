// Tests for lib/ts/busybar/sun.ts and settings.ts. Run by lib/tests/check.sh under Node 24.
import assert from "node:assert/strict";
import { test } from "node:test";

import { hhmmFromMinutes, locationFromOffset, offsetMinutes, sunTimes, usDst } from "../ts/busybar/sun.ts";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import {
  CLOCK_DEFAULTS, enumValue, loadClockSetting, loadSettings, readGeolocation, type SettingsDevice,
} from "../ts/busybar/settings.ts";
import { clockMode, clockTime, setClockMode } from "../ts/busybar/walltime.ts";

const near = (actual: number | null, expected: string, tol: number, label: string) => {
  assert.ok(actual !== null, label);
  const [h, m] = expected.split(":").map(Number);
  assert.ok(Math.abs(actual - (h * 60 + m)) <= tol, `${label}: got ${hhmmFromMinutes(actual)}, expected ${expected}`);
};

test("UTC offsets from timestamps", () => {
  assert.equal(offsetMinutes("2026-12-04T16:59:00-05:00"), -300);
  assert.equal(offsetMinutes("2026-12-04T16:59:00+05:30"), 330);
  assert.equal(offsetMinutes("2026-12-04T16:59:00Z"), 0);
  assert.equal(offsetMinutes("2026-12-04T16:59:00"), null);
});

test("sunset at known places (published almanac times, within 3 minutes)", () => {
  near(sunTimes(2026, 12, 4, { lat: 40.7128, lon: -74.006 }, -300).sunset, "16:28", 3, "New York, Dec 4");
  near(sunTimes(2026, 12, 4, { lat: 41.8781, lon: -87.6298 }, -360).sunset, "16:19", 3, "Chicago, Dec 4");
  near(sunTimes(2026, 12, 4, { lat: 34.0522, lon: -118.2437 }, -480).sunset, "16:44", 3, "Los Angeles, Dec 4");
  near(sunTimes(2026, 6, 21, { lat: 40.7128, lon: -74.006 }, -240).sunset, "20:31", 3, "New York, Jun 21 (EDT)");
  near(sunTimes(2026, 6, 21, { lat: 40.7128, lon: -74.006 }, -240).sunrise, "05:25", 3, "New York sunrise, Jun 21");
  const polar = sunTimes(2026, 12, 21, { lat: 78, lon: 15 }, 60);
  assert.deepEqual(polar, { sunrise: null, sunset: null });
});

test("location estimated from the time zone lands within about half an hour", () => {
  const eastern = sunTimes(2026, 12, 4, locationFromOffset(-300), -300).sunset!;
  const central = sunTimes(2026, 12, 4, locationFromOffset(-360), -360).sunset!;
  const pacific = sunTimes(2026, 12, 4, locationFromOffset(-480), -480).sunset!;
  near(eastern, "16:28", 30, "Eastern estimate vs New York");
  near(central, "16:19", 30, "Central estimate vs Chicago");
  near(pacific, "16:44", 30, "Pacific estimate vs Los Angeles");
  // daylight time: the offset is an hour ahead, so the estimate must undo it
  assert.deepEqual(locationFromOffset(-240, true), locationFromOffset(-300, false));
  assert.equal(usDst(2026, 3, 7), false);
  assert.equal(usDst(2026, 3, 8), true); // second Sunday of March 2026
  assert.equal(usDst(2026, 10, 31), true);
  assert.equal(usDst(2026, 11, 1), false); // first Sunday of November 2026
  assert.equal(usDst(2026, 12, 4), false);
});

function device(doc: unknown, fail = false): SettingsDevice {
  return {
    async appsSettingsGet() {
      if (fail) throw new Error("offline");
      return doc as { version: number; values: Record<string, unknown> };
    },
  };
}

test("loadSettings: stored values, wrong types, old versions and failures fall back to defaults", async () => {
  const defaults = { sundown: "auto", showFinale: true, minutes: 5, location: null as unknown };
  const stored = { version: 2, values: { sundown: "17:00", showFinale: "yes", minutes: 10, location: { mode: "fixed", name: "Home", lat: 40.7, lon: -74 } } };
  const s = await loadSettings(device(stored), "app", 2, defaults);
  assert.equal(s.sundown, "17:00");
  assert.equal(s.showFinale, true); // a string where a boolean belongs is ignored
  assert.equal(s.minutes, 10);
  assert.deepEqual(readGeolocation(s.location), { lat: 40.7, lon: -74, name: "Home" });
  assert.deepEqual(await loadSettings(device(stored), "app", 3, defaults), defaults); // schema version changed
  let reported = 0;
  assert.deepEqual(await loadSettings(device(null, true), "app", 2, defaults, () => reported++), defaults);
  assert.equal(reported, 1);
});

test("enum and geolocation readers", () => {
  assert.equal(enumValue("center", ["official", "center"] as const, "official"), "center");
  assert.equal(enumValue("bogus", ["official", "center"] as const, "official"), "official");
  assert.equal(readGeolocation({ mode: "auto", name: "Bar" }), null);
  assert.equal(readGeolocation({ mode: "fixed", name: "x", lat: 0, lon: 0 }), null);
  assert.equal(readGeolocation({ lat: 95, lon: 0 }), null);
  assert.deepEqual(readGeolocation({ mode: "auto", name: "Bar", lat: 41.9, lon: -87.6 }), { lat: 41.9, lon: -87.6, name: "Bar" });
});

test("clock time: 24-hour by default, 12-hour from the Clock setting (R18)", async () => {
  const at = (hour: number, minute: number) => ({ hour, minute });
  assert.equal(clockTime(at(7, 5), "24h"), "07:05");
  assert.equal(clockTime(at(19, 5), "24h"), "19:05");
  assert.equal(clockTime(at(0, 0), "24h"), "00:00");
  assert.equal(clockTime(at(7, 5), "12h"), "7:05");
  assert.equal(clockTime(at(19, 5), "12h"), "7:05");
  assert.equal(clockTime(at(0, 30), "12h"), "12:30");
  assert.equal(clockTime(at(12, 0), "12h"), "12:00");
  assert.equal(clockMode("12h"), "12h");
  assert.equal(clockMode("24h"), "24h");
  assert.equal(clockMode("bogus"), "24h");
  assert.equal(clockMode(undefined), "24h");

  assert.equal(clockTime(at(19, 5)), "19:05"); // the default mode
  assert.equal(await loadClockSetting(device({ version: 1, values: { clock: "12h" } }), "app", 1), "12h");
  assert.equal(clockTime(at(19, 5)), "7:05");
  assert.equal(await loadClockSetting(device(null, true), "app", 1, () => undefined), "24h"); // failure: 24-hour
  assert.equal(clockTime(at(19, 5)), "19:05");
  setClockMode("24h");
});

test("every app that shows the time offers the same Clock setting and applies it (R18)", () => {
  const apps = new URL("../../apps/", import.meta.url);
  const field = JSON.stringify({
    type: "enum", label: "Clock", description: "How the time is shown: 24-hour (07:05, 19:05) or 12-hour (7:05).",
    default: "24h", options: [{ value: "24h", label: "24-hour" }, { value: "12h", label: "12-hour" }],
  });
  let checked = 0;
  for (const app of readdirSync(apps)) {
    const dir = new URL(`${app}/app/`, apps);
    if (!existsSync(new URL("src/main.ts", dir))) continue;
    const shared = existsSync(new URL("shared/", dir)) ? readdirSync(new URL("shared/", dir)) : [];
    const code = ["src/main.ts", ...shared.filter((f) => f.endsWith(".ts")).map((f) => `shared/${f}`)]
      .map((f) => readFileSync(new URL(f, dir), "utf8")).join("\n");
    // the app applies the setting: through the kit (loadClockSetting, setClockMode) or its own settings parser
    if (!/loadClockSetting|setClockMode|clockMode\(|\bv\.clock\b/.test(code)) {
      assert.ok(!/pad2\(t\.hour\)\s*\+\s*":"/.test(code), `${app}: draws the time without the Clock setting`);
      continue;
    }
    const settings = JSON.parse(readFileSync(new URL("src/appmeta/settings.json", dir), "utf8"));
    assert.equal(JSON.stringify(settings.fields.clock), field, `${app}: settings.json "clock"`);
    assert.equal(settings.fields.clock.default, CLOCK_DEFAULTS.clock);
    checked++;
  }
  assert.ok(checked >= 21, `only ${checked} apps checked`);
});
