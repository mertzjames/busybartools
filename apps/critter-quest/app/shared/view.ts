// Screen layout for the 72x16 front display. Pure: returns plain element objects that main.ts sends.
//
//   x 0..25   the creature, placed by its layer (floor bottom, canopy top, understory middle)
//   x 26..71  the black panel: name (small font) on top, then the mechanic's UI or a status line

import { TUNING } from "./generated/rainforest.ts";
import type { Creature } from "./types.ts";

export const PANEL_X = 26;
export const PANEL_W = 72 - PANEL_X;
export const TEXT_X = PANEL_X + 1;

export type El = { id: string; type: string; [key: string]: unknown };

export function backdropPath(part: string, layer: string | null): string {
  return `animations/${part}${layer ? "-" + layer : ""}.anim`;
}

export function stage(part: string, layer: string | null): El {
  return { id: "stage", type: "animation", path: backdropPath(part, layer), x: 0, y: 0, loop: true, z_index: 1 };
}

/** A solid rectangle. The firmware's default border is 1 px white, so it is always turned off here. */
export function rect(id: string, x: number, y: number, width: number, height: number, color: string, z: number): El {
  return { id, type: "rectangle", x, y, width, height, fill: "solid", fill_colors: [color], border_width: 0, z_index: z };
}

export function panel(): El {
  return rect("panel", PANEL_X, 0, PANEL_W, 16, "#000000FF", 2);
}

/** Where the creature's sprite sits in the left area. */
export function spritePos(c: Creature): { x: number; y: number } {
  const x = Math.max(0, Math.floor((PANEL_X - c.w) / 2));
  const y = c.layer === "floor" ? 16 - c.h : c.layer === "canopy" ? 0 : Math.floor((16 - c.h) / 2);
  return { x, y };
}

export function sprite(c: Creature, data?: string): El {
  const p = spritePos(c);
  return { id: "sprite", type: "xpmbitmap", data: data || c.xpm, x: p.x, y: p.y, z_index: 3 };
}

/** The same sprite with every color replaced by one dim grey-green: a creature seen but not yet caught. */
export function silhouette(xpm: string, color = "#3C5A48"): string {
  const lines = xpm.split("\n");
  const ncolors = parseInt(lines[1].split(" ")[2], 10);
  for (let i = 2; i < 2 + ncolors; i++) {
    const parts = lines[i].split(" ");
    if (parts[2] !== "none") lines[i] = parts[0] + " c " + color;
  }
  return lines.join("\n");
}

export function text(id: string, value: string, font: string, y: number, color: string, scroll = false): El {
  const el: El = { id, type: "text", text: value, font, x: TEXT_X, y, color, align: "top_left", z_index: 3 };
  if (scroll) {
    el.width = PANEL_W - 2;
    el.scroll_rate = 900;
    el.scroll_start_delay = 800;
    el.scroll_repeat_delay = 1500;
  }
  return el;
}

/** A line centred across the whole screen (no sprite beside it). */
export function wideText(id: string, value: string, font: string, y: number, color: string): El {
  return { id, type: "text", text: value, font, x: 36, y, color, align: "top_mid", z_index: 3 };
}

export function nameLine(c: Creature): El {
  return text("name", c.name, "small", 0, "#E9F2E2FF", true);
}

export function tierColor(rarity: string): string {
  return (TUNING.tierColor as Record<string, string>)[rarity] || "#FFFFFFFF";
}

export function isPhoto(c: Creature): boolean {
  return (TUNING.photoTiers as readonly string[]).indexOf(c.rarity) >= 0;
}

/** Remaining attempts as small pips along the bottom row. */
export function pips(left: number): El[] {
  const out: El[] = [];
  for (let i = 0; i < 3; i++) {
    out.push(rect("pip" + i, TEXT_X + i * 3, 15, 2, 1, i < left ? "#FFC83AFF" : "#2A3A30FF", 3));
  }
  return out;
}

// --- Stealth Stalk UI ---------------------------------------------------------------------------------------------

export const BAR_X = TEXT_X;
export const BAR_W = 36;

export function stalkBar(progress: number, steps: number): El[] {
  const fill = Math.round((BAR_W * Math.min(progress, steps)) / steps);
  const ready = progress >= steps;
  return [
    rect("bar", BAR_X, 11, BAR_W, 2, "#24402EFF", 3),
    rect("fill", BAR_X, 11, Math.max(1, fill), 2, fill === 0 ? "#24402EFF" : ready ? "#FFC83AFF" : "#4CD964FF", 4),
  ];
}

const EYES: Record<string, string> = {
  away: "! XPM2\n7 5 2 1\n. c none\nG c #3E9A52\n.......\n.......\nGGGGGGG\n.GGGGG.\n.......",
  warn: "! XPM2\n7 5 3 1\n. c none\nA c #FFB43A\nW c #FFF4D0\n.......\n.AAAAA.\nAAWWWAA\n.AAAAA.\n.......",
  watch: "! XPM2\n7 5 4 1\n. c none\nR c #FF5A3C\nW c #FFFFFF\nP c #C83C1E\n.RRRRR.\nRWWWWWR\nRWWPWWR\nRWWWWWR\n.RRRRR.",
};

/** The creature's gaze: eyes shut (safe), half open (about to look), wide open (freeze). */
export function eye(phase: string): El {
  return { id: "eye", type: "xpmbitmap", data: EYES[phase] || EYES.away, x: 72 - 8, y: 9, z_index: 3 };
}
