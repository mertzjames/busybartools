import { createDevice } from "./vendor/busybar/device.ts";

/** The bar this app runs on (busy-lib's BusyBarAppClient; see vendor/busybar/device.ts). */
export const device = createDevice(__BUSY_ADDR__);
