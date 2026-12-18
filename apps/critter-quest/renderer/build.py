#!/usr/bin/env python3
"""Render and validate everything the app ships.

    python3 renderer/build.py            (run from apps/critter-quest/)

Outputs
  app/src/animations/<scene>.anim        day/night backdrops and their rustle variants (72x16, 15 fps)
  app/src/animations/meter-d<D>-z<V>.anim Net Swipe meters (44x5, 30 fps)
  app/shared/generated/rainforest.ts     roster (with XPM sprites), tuning, meter timing
  app/src/appmeta/icon_*.png             menu icons
  field-guide/                           the Field Guide page, sprite SVGs and QR codes (renderer/fieldguide.py)

Every .anim is decoded again and compared pixel-for-pixel. The roster is validated first (ids, sizes, lit colors,
tier and mechanic names, ASCII text), and the build fails on any problem.
"""

from __future__ import annotations

import sys
from pathlib import Path

HERE = Path(__file__).resolve().parent
ROOT = HERE.parent
sys.path.insert(0, str(HERE))
sys.path.insert(0, str(HERE.parents[2] / "lib" / "python"))

from busybar.anim import image_to_bgra, read_anim, write_anim  # noqa: E402
from busybar.showbuild import apply_tone, encode_anim, save_icon, tone_lut, tone_rgb, ts_module  # noqa: E402
import scenes  # noqa: E402
import tuning  # noqa: E402
import fieldguide  # noqa: E402
from creatures import ROSTER, Creature  # noqa: E402
from fieldnotes import FIELD_NOTES, notes_problems  # noqa: E402

APP_ID = "io.github.mertzjames.critters"
GAMMA = 0.8  # the collection's approved display tone curve
LUT = tone_lut(GAMMA)

ANIM_DIR = ROOT / "app" / "src" / "animations"
GEN = ROOT / "app" / "shared" / "generated" / "rainforest.ts"
APPMETA = ROOT / "app" / "src" / "appmeta"
GUIDE_DIR = ROOT / "field-guide"

CATEGORIES = {"mammal", "bird", "reptile", "amphibian", "fish", "insect", "invertebrate", "plant", "fungus"}
ACTIVE = {"day", "night", "any"}
MIN_LIT = 60      # brightest channel of every sprite color, after tone mapping
NAME_MAX = 24     # characters; longer names would need a slower scroll


def validate(roster: list[Creature]) -> None:
    problems, ids = [], set()
    for c in roster:
        where = c.id
        if c.id in ids:
            problems.append(f"{where}: duplicate id")
        ids.add(c.id)
        if c.rarity not in tuning.TIERS:
            problems.append(f"{where}: unknown rarity {c.rarity}")
        if c.mechanic not in tuning.MECHANICS:
            problems.append(f"{where}: unknown mechanic {c.mechanic}")
        if c.layer not in scenes.LAYERS:
            problems.append(f"{where}: unknown layer {c.layer}")
        if c.category not in CATEGORIES:
            problems.append(f"{where}: unknown category {c.category}")
        if c.active not in ACTIVE:
            problems.append(f"{where}: unknown active time {c.active}")
        if c.difficulty not in tuning.DIFFICULTY:
            problems.append(f"{where}: difficulty must be 1..5")
        if not c.name.isascii() or not c.name.isprintable():
            problems.append(f"{where}: text must be printable ASCII: {c.name!r}")
        if len(c.name) > NAME_MAX:
            problems.append(f"{where}: name longer than {NAME_MAX}")
        if not (0 < c.sprite.w <= 24 and 0 < c.sprite.h <= 16):
            problems.append(f"{where}: sprite {c.sprite.w}x{c.sprite.h} exceeds 24x16")
        if len(c.sprite.palette) > 31:
            problems.append(f"{where}: more than 31 colors (XPM allows 32 with transparent)")
        for key, rgb in c.sprite.palette.items():
            if max(tone_rgb(rgb, LUT)) < MIN_LIT:
                problems.append(f"{where}: color {key} is too dark to light an LED")
    problems += notes_problems([c.id for c in roster])
    for tier in tuning.TIERS:
        need = tuning.NOTE_STAGES.get(tier)
        if not need or len(need) != 3 or need[0] != 1 or list(need) != sorted(need):
            problems.append(f"NOTE_STAGES[{tier}]: three non-decreasing catch counts starting at 1")
    if problems:
        sys.exit("roster invalid:\n  " + "\n  ".join(problems))


def xpm(c: Creature) -> str:
    """XPM2 source for the sprite, tone-mapped, '.' transparent."""
    s = c.sprite
    keys = list(s.palette)
    lines = ["! XPM2", f"{s.w} {s.h} {len(keys) + 1} 1", ". c none"]
    for k in keys:
        lines.append(f"{k} c #" + "".join(f"{v:02X}" for v in tone_rgb(s.palette[k], LUT)))
    lines += s.frames[0]  # rows of palette keys; '.' is transparent in both formats
    return "\n".join(lines)


def write_meters() -> list[dict]:
    levels = []
    for d in range(1, 6):
        positions = scenes.marker_positions(d)
        zones = []
        for v in range(len(scenes.ZONE_CENTERS)):
            frames = [apply_tone(f.convert("RGB"), LUT) for f in scenes.meter_frames(d, v)]
            bgra = [image_to_bgra(f) for f in frames]
            path = ANIM_DIR / f"{scenes.meter_name(d, v)}.anim"
            write_anim(path, bgra, scenes.METER_W, scenes.METER_H, scenes.METER_FPS)
            back = read_anim(path)
            assert back["frames"] == bgra, f"{path.name}: round-trip mismatch"
            zones.append(list(scenes.zone(d, v)))
        levels.append({"d": d, "positions": positions, "zones": zones})
    return levels


def main() -> None:
    validate(ROSTER)
    ANIM_DIR.mkdir(parents=True, exist_ok=True)
    total = 0
    for name, frames in scenes.all_scenes():
        meta = encode_anim(ANIM_DIR / f"{name}.anim", frames, LUT, fps=15, name=name)
        total += meta["bytes"]
    meters = write_meters()

    creatures = [{
        "id": c.id, "name": c.name, "category": c.category, "layer": c.layer, "active": c.active,
        "rarity": c.rarity, "difficulty": c.difficulty, "mechanic": c.mechanic,
        "notes": FIELD_NOTES[c.id].export(),
        "w": c.sprite.w, "h": c.sprite.h, "xpm": xpm(c),
    } for c in ROSTER]
    tune = {
        "tiers": list(tuning.TIERS),
        "tierWeight": tuning.TIER_WEIGHT,
        "tierColor": {t: "#" + "".join(f"{v:02X}" for v in tone_rgb(
            tuple(int(col[i:i + 2], 16) for i in (1, 3, 5)), LUT)) + "FF" for t, col in tuning.TIER_COLOR.items()},
        "pity": tuning.PITY,
        "photoTiers": list(tuning.PHOTO_TIERS),
        "noteStages": {t: list(v) for t, v in tuning.NOTE_STAGES.items()},
        "difficulty": {str(d): {**v, "stalk": tuning.stalk(d)} for d, v in tuning.DIFFICULTY.items()},
        "nearPx": tuning.NEAR_PX,
        "encounterMin": {k: list(v) for k, v in tuning.ENCOUNTER_MIN.items()},
        "rustleWaitS": tuning.RUSTLE_WAIT_S,
    }
    meter = {"fps": scenes.METER_FPS, "w": scenes.METER_W, "h": scenes.METER_H, "levels": meters}
    patch = {k: list(v) for k, v in scenes.PATCH.items()}

    GEN.parent.mkdir(parents=True, exist_ok=True)
    GEN.write_text(ts_module([
        ("CREATURES", creatures, "Creature[]", 2, False),
        ("TUNING", tune, None, 2, True),
        ("METER", meter, None, None, True),
        ("PATCH", patch, "Record<string, number[]>", None, False),
    ]).replace("/* eslint-disable */\n", "/* eslint-disable */\nimport type { Creature } from \"../types.ts\";\n"))

    # Menu icons: a tiny blue morpho (front, color) and a leaf (back, single grey).
    save_icon(APPMETA / "icon_front_8x8.png", {"E": "#1A3CA8", "M": "#2F8CFF", "m": "#7AD8FF", "B": "#C49A6A"}, """
        EE....EE
        EMM..MME
        EMmMMmME
        .EMBBME.
        ..EBBE..
        .EMBBME.
        EMME.EME
        .EE..EE.
    """)
    save_icon(APPMETA / "icon_back_11x11.png", {"G": "#888888"}, """
        ......GGGG.
        ....GGGGGG.
        ...GGGG.GG.
        ..GGG..GGG.
        ..GG..GGGG.
        .GG..GGGG..
        .G..GGGG...
        .G.GGGG....
        ..GGG......
        .G.........
        G..........
    """)
    guide_files = fieldguide.write(GUIDE_DIR, ROSTER)
    print(f"critter-quest: {len(ROSTER)} creatures, {guide_files} field guide files, 8 backdrops ({total // 1024} KB), "
          f"{sum(len(m['zones']) for m in meters)} meters -> {GEN.relative_to(ROOT)}")


if __name__ == "__main__":
    main()
