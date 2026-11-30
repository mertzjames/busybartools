#!/usr/bin/env python3
"""LED contact sheets of what the bar shows, for review (writes only to OUT_DIR, never into the repo).

    python3 renderer/review.py OUT_DIR [CELL]          (run from apps/weather-clock/ after renderer/build.py)

Runs the app's real TypeScript (renderer/pages_dump.mts) for every demo reading, decodes the XPM bitmaps it
would send, and composites them over frames decoded from the generated .anim files:

  scenes_<layout>.png   every scene with its time page, its "now" page and the page after (sunrise/sunset report)
  pages_<layout>.png    every page of one full rotation (rain demo), in order
  nolocation_<layout>.png  the rotation without a location
"""

from __future__ import annotations

import json
import subprocess
import sys
from pathlib import Path

from PIL import Image

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE.parents[2] / "lib" / "python"))

from busybar.anim import read_anim  # noqa: E402
from busybar.preview import led  # noqa: E402

ANIM_DIR = ROOT / "app" / "src" / "animations"


def node() -> list[str]:
    local = subprocess.run(["node", "-v"], capture_output=True, text=True).stdout.startswith("v24.")
    return ["node"] if local else ["npx", "-y", "-p", "node@24", "node"]


def dump(args: dict) -> list:
    out = subprocess.run(node() + ["--experimental-strip-types", "--no-warnings", str(HERE / "pages_dump.mts"),
                                   json.dumps(args)], capture_output=True, text=True, check=True, cwd=ROOT)
    return json.loads(out.stdout)


def xpm_pixels(data: str, x0: int, y0: int) -> dict:
    lines = data.split("\n")
    w, h, n, _ = map(int, lines[1].split())
    pal = {}
    for ln in lines[2:2 + n]:
        ch, _, val = ln.split(" ")
        pal[ch] = None if val == "none" else tuple(int(val[i:i + 2], 16) for i in (1, 3, 5))
    rows = lines[2 + n:2 + n + h]
    return {(x0 + x, y0 + y): pal[c] for y, r in enumerate(rows) for x, c in enumerate(r) if pal[c]}


_frames: dict[str, list] = {}


def frame(card: str, i: int) -> Image.Image:
    if card not in _frames:
        a = read_anim(ANIM_DIR / f"{card}.anim")
        _frames[card] = [Image.frombytes("RGBA", (a["width"], a["height"]), bytes(f), "raw", "BGRA") for f in a["frames"]]
    fr = _frames[card]
    return fr[i % len(fr)].convert("RGB")


def compose(card: str, page: dict, i: int) -> Image.Image:
    img = frame(card, i)
    for b in page["bitmaps"]:
        for (x, y), c in xpm_pixels(b["data"], b["x"], b["y"]).items():
            if 0 <= x < 72 and 0 <= y < 16:
                img.putpixel((x, y), c)
    return img


def sheet(tiles: list[Image.Image], cols: int, cell: int) -> Image.Image:
    leds = [led(t, cell=cell, gap=max(1, cell // 5)) for t in tiles]
    tw, th = leds[0].size
    rows = (len(leds) + cols - 1) // cols
    out = Image.new("RGB", (cols * (tw + 8) + 8, rows * (th + 8) + 8), (40, 40, 48))
    for k, t in enumerate(leds):
        out.paste(t, (8 + (k % cols) * (tw + 8), 8 + (k // cols) * (th + 8)))
    return out


def main() -> int:
    out_dir = Path(sys.argv[1])
    cell = int(float(sys.argv[2]) * 4) if len(sys.argv) > 2 else 6
    out_dir.mkdir(parents=True, exist_ok=True)
    demos = list(range(28))
    for layout in ("win", "full"):
        res = dump({"demos": demos, "layouts": [layout]})
        tiles = []
        for r in res:
            tiles.append(compose(r["card"], r["pages"][0], 20))          # time
            tiles.append(compose(r["card"], r["pages"][2], 50))          # now
            tiles.append(compose(r["card"], r["pages"][4], 80))          # sunrise/sunset report, or feels like
        sheet(tiles, 3, cell).save(out_dir / f"scenes_{layout}.png")
        rain = next(r for r in res if r["demo"] == 8)
        seen, tiles = set(), []
        for k, p in enumerate(rain["pages"]):
            key = json.dumps([b["text"] for b in p["bitmaps"]])
            if key in seen:
                continue
            seen.add(key)
            tiles.append(compose(rain["card"], p, k * 11))
        sheet(tiles, 3, cell).save(out_dir / f"pages_{layout}.png")
        nl = dump({"demos": [None], "layouts": [layout], "location": None})[0]
        sheet([compose(nl["card"], p, k * 9) for k, p in enumerate(nl["pages"][:3])], 3, cell).save(
            out_dir / f"nolocation_{layout}.png")
        print(f"  {layout}: {len(res)} scenes, {len(tiles)} distinct pages -> {out_dir}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
