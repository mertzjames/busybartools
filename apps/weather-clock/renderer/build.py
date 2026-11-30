#!/usr/bin/env python3
"""Render every weather scene and write all outputs.

    python3 renderer/build.py [--no-gif] [--only win_rain,full_fog,...]     (run from apps/weather-clock/)

Outputs
  app/src/animations/<layout>_<asset>.anim   firmware-played backdrops, one per layout (win, full) and asset
  app/shared/generated/show.ts               assets, loop lengths, fonts and the live-text layout for the JS app
  app/src/appmeta/icon_*.png                 menu icons
  previews/<name>.gif                        LED-style GIF previews (git-ignored)

Every .anim is decoded again and compared pixel-for-pixel with the rendered frames (busybar.showbuild).
"""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parents[2] / "lib" / "python"))  # shared busybar package

from busybar import font  # noqa: E402
from busybar.canvas import FPS  # noqa: E402
from busybar.showbuild import FONT_TS_TYPE, apply_tone, build_scenes, save_icon, tone_lut, tone_rgb, ts_module  # noqa: E402

import scenes  # noqa: E402

APP_ID = "io.github.mertzjames.wxclock"

# The display tone curve the repo's apps share (approved on hardware for Wizarding Thanksgiving).
GAMMA = 0.8
LUT = tone_lut(GAMMA)

# Glyphs the kit fonts lack, for values like 41°F, 62% and 48°/31°.
EXTRA_BIG = {
    "°": [".#.", "#.#", ".#.", "...", "...", "...", "..."],
    "%": ["##..#", "##..#", "...#.", "..#..", ".#...", "#..##", "#..##"],
    "/": ["...#", "...#", "..#.", "..#.", ".#..", ".#..", "#..."],
}
font.register_font("big", EXTRA_BIG, 7, extend=True)
LIVE_FONTS = ("big", "tiny", "clock")

# Live-text layout (colors before tone mapping). Text areas: the weather window leaves x 26..71 for text.
LAYOUT = {
    "areas": {"win": {"x": scenes.WINDOW_W, "w": 72 - scenes.WINDOW_W}, "full": {"x": 0, "w": 72}},
    "ms": {"time": 5000, "info": 3500, "day": 2500},
    "time": {"font": "clock", "y": 2, "top": (255, 250, 236), "bottom": (196, 210, 255), "shadow": (24, 26, 60)},
    "ampm": {"font": "tiny", "y": 9, "top": (255, 250, 236), "bottom": (196, 210, 255), "shadow": (24, 26, 60)},
    "label": {"font": "tiny", "y": 1, "top": (196, 224, 255), "bottom": (140, 182, 250), "shadow": (8, 10, 32)},
    "value": {"font": "big", "y": 8, "top": (255, 255, 255), "bottom": (200, 210, 232), "shadow": (20, 24, 52)},
    "line": {"font": "big", "y": 4, "top": (255, 255, 255), "bottom": (200, 210, 232), "shadow": (20, 24, 52)},
    "cold": {"font": "big", "y": 8, "top": (176, 220, 255), "bottom": (96, 156, 255), "shadow": (14, 20, 56)},
    "mild": {"font": "big", "y": 8, "top": (226, 255, 226), "bottom": (130, 222, 160), "shadow": (12, 36, 28)},
    "warm": {"font": "big", "y": 8, "top": (255, 238, 156), "bottom": (255, 182, 64), "shadow": (52, 30, 10)},
    "hot": {"font": "big", "y": 8, "top": (255, 176, 116), "bottom": (255, 84, 52), "shadow": (56, 14, 10)},
}
STYLES = ("time", "ampm", "label", "value", "line", "cold", "mild", "warm", "hot")

ANIM_DIR = ROOT / "app" / "src" / "animations"
GEN_DIR = ROOT / "app" / "shared" / "generated"  # under shared/: bundled into main.js (src/*.ts become separate entries)
PREVIEWS = ROOT / "previews"
META = ROOT / "app" / "src" / "appmeta"

ICON_FRONT = """
.Y..Y...
..YYY...
YYYYY.W.
.YYYWWWW
..YWWWWW
.WWWWWWW
..WWWWW.
........
"""  # 8x8 sun peeking out from behind a cloud, full color
ICON_BACK = """
...........
..#..#.....
...###.....
.######....
..###.###..
.##.######.
.#.########
###########
.#########.
...........
...........
"""  # 11x11 the same, single grey #888888


def tone(img):
    """Tone-map one frame (used by tests and review helpers)."""
    return apply_tone(img, LUT)


def layout() -> dict:
    """LAYOUT with every live-text color tone-mapped, as the app uses it."""
    lay = json.loads(json.dumps(LAYOUT))
    for key in STYLES:
        for part in ("top", "bottom", "shadow"):
            lay[key][part] = tone_rgb(lay[key][part], LUT)
    return lay


def write_icons() -> None:
    save_icon(META / "icon_front_8x8.png", {"Y": "#FFD046", "W": "#DCE4F2"}, ICON_FRONT)
    save_icon(META / "icon_back_11x11.png", {"#": "#888888"}, ICON_BACK)


def write_ts() -> None:
    GEN_DIR.mkdir(parents=True, exist_ok=True)
    show = {
        "fps": FPS,
        "assets": list(scenes.ASSETS),
        "ms": {lay: s * 1000 for lay, s in scenes.SECONDS.items()},
        "layout": layout(),
    }
    (GEN_DIR / "show.ts").write_text(ts_module([
        ("SHOW", show, None, 2, True),
        ("FONTS", font.export_json(LIVE_FONTS), FONT_TS_TYPE, None, False),
    ]))


def main() -> None:
    ap = argparse.ArgumentParser()
    ap.add_argument("--no-gif", action="store_true")
    ap.add_argument("--only", default="")
    args = ap.parse_args()
    only = {s for s in args.only.split(",") if s}

    build_scenes(scenes.modules(), ANIM_DIR, LUT, None if args.no_gif else PREVIEWS, only=only)
    if only:
        print("  --only: skipped show.ts and icons")
        return
    write_ts()
    write_icons()
    print(f"  wrote {GEN_DIR / 'show.ts'} and icons")


if __name__ == "__main__":
    main()
