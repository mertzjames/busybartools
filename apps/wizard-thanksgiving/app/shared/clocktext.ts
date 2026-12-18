// Clock card text for this app: re-exports the shared render kit (lib/ts/busybar), docs/DECISIONS.md D10, D15.
// Files outside app/src/ are bundled into main.js, so the build still emits a single script.

export { textBitmap, textWidth } from "./vendor/busybar/xpmtext.ts";
export type { Bitmap, Font, TextSpec } from "./vendor/busybar/xpmtext.ts";
export { addSeconds, clockTime, nextMinute, parseLocal, parseWallClock } from "./vendor/busybar/walltime.ts";
export { loadClockSetting } from "./vendor/busybar/settings.ts";
export type { WallClock } from "./vendor/busybar/walltime.ts";
export { createDrawQueue, HELD_RETRY_MS } from "./vendor/busybar/drawqueue.ts";
