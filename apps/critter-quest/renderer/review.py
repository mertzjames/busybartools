#!/usr/bin/env python3
"""Builds the art-and-rules review page (a self-contained HTML file) from the same data the app uses.

    python3 renderer/review.py [out.html]          (run from apps/critter-quest/; default previews/review.html)

Frames are tone-mapped exactly as build.py writes them, packed as PNG sprite sheets, and drawn as LED dots in the
browser. The page records approvals and notes (published as an Artifact with the db capability).
"""

from __future__ import annotations

import base64
import io
import json
import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parents[2] / "lib" / "python"))

from PIL import Image  # noqa: E402

from busybar.canvas import H, W  # noqa: E402
from busybar.showbuild import apply_tone, tone_lut  # noqa: E402
import scenes  # noqa: E402
import tuning  # noqa: E402
from creatures import ROSTER  # noqa: E402
from fieldnotes import FIELD_NOTES  # noqa: E402

GAMMA = 0.8  # the collection's approved display tone curve (see build.py)
LUT = tone_lut(GAMMA)


def b64png(img: Image.Image) -> str:
    buf = io.BytesIO()
    img.save(buf, "PNG", optimize=True)
    return base64.b64encode(buf.getvalue()).decode()


def sheet(frames, w: int, h: int) -> str:
    out = Image.new("RGB", (w, h * len(frames)))
    for i, f in enumerate(frames):
        out.paste(apply_tone(f.convert("RGB"), LUT), (0, i * h))
    return b64png(out)


def toned_sprite(img: Image.Image) -> Image.Image:
    r, g, b, a = img.split()
    return Image.merge("RGBA", (r.point(LUT), g.point(LUT), b.point(LUT), a))


def spawn_odds(time: str) -> dict[str, float]:
    """Chance (percent) that one encounter is each creature, at 'day' or 'night', before the pity rule."""
    active = [c for c in ROSTER if c.active in (time, "any")]
    by_tier = {t: [c for c in active if c.rarity == t] for t in tuning.TIERS}
    weight = dict(tuning.TIER_WEIGHT)
    for i in range(len(tuning.TIERS) - 1, 0, -1):  # empty tiers fall through to the next one down
        t = tuning.TIERS[i]
        if not by_tier[t]:
            weight[tuning.TIERS[i - 1]] += weight[t]
            weight[t] = 0.0
    return {c.id: weight[t] / len(cs) for t, cs in by_tier.items() for c in cs}


def data() -> dict:
    day, night = spawn_odds("day"), spawn_odds("night")
    creatures = []
    for c in ROSTER:
        img = c.sprite.img()
        creatures.append({
            "id": c.id, "name": c.name, "category": c.category, "layer": c.layer, "active": c.active,
            "rarity": c.rarity, "difficulty": c.difficulty, "mechanic": c.mechanic, "realm": c.realm,
            "fact": FIELD_NOTES[c.id].facts[0].text, "w": c.sprite.w, "h": c.sprite.h,
            "palette": ["#%02X%02X%02X" % tuple(LUT[v] for v in rgb) for rgb in c.sprite.palette.values()],
            "png": b64png(toned_sprite(img)),
            "odds": {"day": round(day.get(c.id, 0.0), 2), "night": round(night.get(c.id, 0.0), 2)},
        })
    scene_list = [{"name": name, "fps": 15, "frames": len(fr), "png": sheet(fr, W, H)}
                  for name, fr in scenes.all_scenes()]
    meters = []
    for d in range(1, 6):
        fr = scenes.meter_frames(d, 1)
        meters.append({"d": d, "fps": scenes.METER_FPS, "frames": len(fr), "png": sheet(fr, scenes.METER_W, scenes.METER_H),
                       "zone": scenes.ZONE_W[d], "sweepMs": round(scenes.TRAVERSE[d] * 1000 / scenes.METER_FPS)})
    return {
        "creatures": creatures,
        "scenes": scene_list,
        "meters": meters,
        "meterW": scenes.METER_W, "meterH": scenes.METER_H,
        "patch": scenes.PATCH,
        "tiers": [{"tier": t, "weight": tuning.TIER_WEIGHT[t], "color": tuning.TIER_COLOR[t],
                   "count": sum(c.rarity == t for c in ROSTER)} for t in tuning.TIERS],
        "difficulty": [{"d": d, **v, "stalk": tuning.stalk(d), "zone": scenes.ZONE_W[d],
                        "sweepMs": round(scenes.TRAVERSE[d] * 1000 / scenes.METER_FPS)}
                       for d, v in tuning.DIFFICULTY.items()],
        "mechanics": tuning.MECHANICS,
        "controls": tuning.CONTROLS,
        "pity": tuning.PITY,
        "photoTiers": list(tuning.PHOTO_TIERS),
        "encounter": tuning.ENCOUNTER_MIN,
        "rustleWait": tuning.RUSTLE_WAIT_S,
    }


def main() -> None:
    out = Path(sys.argv[1]) if len(sys.argv) > 1 else ROOT / "previews" / "review.html"
    out.parent.mkdir(parents=True, exist_ok=True)
    payload = json.dumps(data(), separators=(",", ":")).replace("<", "\\u003c")
    html = (HERE / "review_template.html").read_text().replace("/*__REVIEW_DATA__*/null", payload)
    out.write_text(html)
    print(f"wrote {out} ({len(html) // 1024} KB)")


if __name__ == "__main__":
    main()
