#!/usr/bin/env python3
"""Live-text parity and fit: what the bar draws must match the renderer, and stay inside its text area.

Runs the app's real TypeScript (renderer/pages_dump.mts: weather.ts slides -> pages.ts layout -> the kit's
textBitmap) for every demo reading, both layouts, both clocks and both unit systems, plus the no-location
rotation. For every line it decodes the XPM bitmap the app would send and compares it pixel-for-pixel with
busybar.font.draw_text drawing the same text in the same tone-mapped spec. It also checks the firmware limits
(<= 32 colors, inside 72x16) and that each bitmap stays inside its layout's text area.

    python3 tests/text_parity.py
"""

from __future__ import annotations

import sys
from pathlib import Path

APP_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(APP_DIR / "renderer"))
sys.path.insert(0, str(APP_DIR.parents[1] / "lib" / "python"))

from busybar.canvas import new  # noqa: E402
from busybar.font import draw_text  # noqa: E402

import build  # noqa: E402  (registers the extra glyphs; the tone-mapped layout)
from review import dump, xpm_pixels  # noqa: E402


def renderer_pixels(text: str, spec: dict, x: int) -> dict:
    img = new()
    draw_text(img, text, x, spec["y"], None, font=spec["font"],
              gradient=(tuple(spec["top"]), tuple(spec["bottom"])), shadow=tuple(spec["shadow"]))
    return {(px, py): img.getpixel((px, py))[:3] for py in range(16) for px in range(72)
            if img.getpixel((px, py))[:3] != (0, 0, 0)}


def colors(data: str) -> int:
    return int(data.split("\n")[1].split()[2])


def main() -> int:
    areas = build.layout()["areas"]
    runs = []
    for clock in ("12h", "24h"):
        for units in ("us", "metric"):
            runs += dump({"demos": list(range(28)), "clock": clock, "units": units, "at": "2026-11-30T12:59:00"})
    runs += dump({"demos": [None], "location": None})
    failures, checked, seen = 0, 0, set()
    for r in runs:
        area = areas[r["layout"]]
        for page in r["pages"]:
            for b in page["bitmaps"]:
                key = (r["layout"], b["text"], b["x"], b["y"], str(b["spec"]))
                if key in seen:
                    continue
                seen.add(key)
                checked += 1
                problems = []
                if xpm_pixels(b["data"], b["x"], b["y"]) != renderer_pixels(b["text"], b["spec"], b["x"]):
                    problems.append("pixels differ from the renderer")
                if colors(b["data"]) > 32:
                    problems.append("more than 32 colors")
                if b["x"] < area["x"] or b["x"] + b["w"] > area["x"] + area["w"] or b["y"] + b["h"] > 16:
                    problems.append(f"outside the {r['layout']} text area (x {b['x']}, w {b['w']})")
                if not b["text"]:
                    problems.append("empty text")
                if problems:
                    failures += 1
                    print(f"  FAIL {r['layout']:4} {b['text']!r}: {'; '.join(problems)}")
    print(f"text parity: {checked} distinct bitmaps, " + ("PASS" if not failures else f"{failures} FAILURE(S)"))
    return 1 if failures else 0


if __name__ == "__main__":
    sys.exit(main())
