// The device client every app uses (shared render kit; docs/DECISIONS.md R14).
//
//   // app/shared/device.ts
//   import { createDevice } from "./vendor/busybar/device.ts";
//   export const device = createDevice(__BUSY_ADDR__);
//
// busy-lib's BusyBarAppClient is its client for apps running on the bar: no /version round trip, no auth headers
// and no abort pipeline per request, so the display responds faster. Errors are a FetchError carrying the bar's own
// message (e.g. "Not drawn due to low priority"), and the firmware fails a request that gets no data for too long.
// Only the four requests the apps make are wrapped, so the bundle includes nothing else. The object matches the
// structural interfaces in showrunner.ts and settings.ts, which keep the rest of the kit free of npm imports so
// lib/tests can run it with fakes.
//
// This is the one kit file that imports busy-lib: each app that vendors the kit already depends on it.

import {
  appsSettingsGet, BusyBarAppClient, displayClear, displayDraw, timeGet,
  type AppSettingsDocument, type AppsSettingsGetParams, type DisplayClearParams, type DisplayDrawParams,
  type TimestampInfo,
} from "@busy-app/busy-lib";

export interface Device {
  displayDraw(params: DisplayDrawParams): Promise<unknown>;
  displayClear(params?: DisplayClearParams): Promise<unknown>;
  timeGet(): Promise<TimestampInfo>;
  appsSettingsGet(params: AppsSettingsGetParams): Promise<AppSettingsDocument>;
}

/** A client for the bar at addr (`localhost`, the bar the app runs on, unless the build sets another). */
export function createDevice(addr: string): Device {
  const client = new BusyBarAppClient({ addr });
  return {
    displayDraw: (params) => displayDraw(client, params),
    displayClear: (params) => displayClear(client, params),
    timeGet: () => timeGet(client),
    appsSettingsGet: (params) => appsSettingsGet(client, params),
  };
}
