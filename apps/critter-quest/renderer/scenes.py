"""Rainforest backdrops and the Net Swipe meters (docs/DECISIONS.md D6, D7).

Backdrops are full-screen 72x16 loops at 15 fps. One layout serves day and night. Every rustle variant is the same
backdrop with one patch shaking, so switching from ambient to rustle never jumps. Creatures appear where their layer
rustled: floor = the bush bottom-left, understory = the big leaves mid-left, canopy = the leaf crown top-left.

Meters are small opaque 44x5 loops at 30 fps: a track, a gold-capped sweet zone and a white marker that sweeps back
and forth. The marker's x for every frame is exported, so the app judges a press against exactly what was drawn.
"""

from __future__ import annotations

import random

from PIL import Image

from busybar.canvas import H, W, mix, new, put, rect, vgradient

LOOP = 60            # frames per backdrop loop (4 s at 15 fps)
LAYERS = ("floor", "understory", "canopy")

# Where each layer's patch sits, and so where its creature appears (x, y, w, h).
PATCH = {
    "floor": (1, 10, 14, 6),
    "understory": (2, 4, 13, 6),
    "canopy": (0, 0, 20, 4),
}


def _night(c):
    """Night recolor: darker, cooler."""
    r, g, b = c
    return (int(r * 0.32), int(g * 0.42 + 2), int(b * 0.55 + 6))


def _forest(night: bool, f: int, shake: str | None) -> Image.Image:
    tint = _night if night else (lambda c: c)
    img = vgradient(tint((14, 46, 26)), tint((8, 28, 16)))
    rng = random.Random(7)

    # Light shafts (day only): faint diagonal bands.
    if not night:
        for x0 in (28, 44):
            for y in range(H):
                for dx in range(3):
                    put(img, x0 + y // 2 + dx, y, (40, 96, 52), 0.35)

    # Trunks with bark highlights.
    for x0, w, col in ((22, 3, (78, 52, 32)), (60, 3, (66, 44, 26))):
        rect(img, x0, 0, w, H, tint(col))
        for y in range(0, H, 3):
            put(img, x0 + (y // 3) % w, y, tint((110, 78, 48)))

    # Vines.
    for x, length in ((33, 9), (49, 6), (68, 11)):
        for y in range(length):
            put(img, x + (1 if (y // 3) % 2 else 0), y, tint((46, 138, 58)))
        put(img, x + 1, length, tint((80, 180, 80)))

    # Canopy crown across the top.
    greens = [(30, 106, 42), (46, 138, 58), (72, 168, 72), (24, 88, 36)]
    for x in range(W):
        depth = 2 + (rng.random() < 0.4)
        for y in range(depth):
            put(img, x, y, tint(rng.choice(greens)))

    # Leaf litter and ferns along the floor.
    for x in range(W):
        put(img, x, 15, tint(rng.choice([(92, 58, 26), (106, 74, 34), (70, 46, 22)])))
        if rng.random() < 0.35:
            put(img, x, 14, tint(rng.choice([(46, 122, 46), (58, 140, 52)])))

    # The three patches where creatures hide. The shaking one moves 1 px in short bursts.
    def jiggle(layer: str) -> int:
        if shake != layer:
            return 0
        burst = f % 20
        return (0, 1, 0, -1)[burst % 4] if burst < 10 else 0

    x0, y0, w, h = PATCH["floor"]
    dx = jiggle("floor")
    bush = random.Random(11)
    for y in range(h):
        span = min(w, 4 + y * 3)
        left = x0 + (w - span) // 2
        for x in range(left, left + span):
            put(img, x + dx * (y < 3), y0 + y, tint(bush.choice([(34, 120, 46), (52, 150, 60), (28, 98, 40)])))

    x0, y0, w, h = PATCH["understory"]
    dx = jiggle("understory")
    for k, (lx, ly) in enumerate(((0, 1), (5, 0), (8, 2))):
        for i in range(5):
            put(img, x0 + lx + i + dx, y0 + ly + i // 2, tint((58, 156, 70)))
            put(img, x0 + lx + i + dx, y0 + ly + i // 2 + 1, tint((38, 120, 52)))

    x0, y0, w, h = PATCH["canopy"]
    dx = jiggle("canopy")
    crown = random.Random(5)
    for x in range(x0, x0 + w):
        for y in range(y0, y0 + h - (x % 3 == 0)):
            put(img, x + dx, y, tint(crown.choice([(52, 150, 60), (80, 176, 76), (36, 116, 46)])))

    if shake:
        # Flicked leaf bits fly off the shaking patch during a burst.
        px, py, pw, ph = PATCH[shake]
        burst = f % 20
        if burst < 10:
            for k in range(2):
                put(img, px + pw + burst // 2 + k * 2, py + 1 + k * 2 - burst // 4, tint((120, 200, 96)))
        if night:
            # Two eyes glint in the dark patch.
            ex, ey = px + pw // 2, py + ph // 2
            for e in (0, 2):
                put(img, ex + e, ey, (220, 220, 120))

    # Moving parts: drips by day, fireflies by night.
    if night:
        flies = random.Random(3)
        for k in range(7):
            fx, fy, ph = flies.randrange(24, 70), flies.randrange(4, 13), flies.randrange(LOOP)
            glow = max(0.0, 1.0 - abs(((f + ph) % LOOP) - 8) / 8)
            if glow > 0:
                put(img, fx, fy, mix((40, 60, 20), (210, 250, 90), glow))
    else:
        drips = random.Random(9)
        for k in range(6):
            dxp, dy0 = drips.randrange(26, 70), drips.randrange(16)
            y = (dy0 + (f * 32) // LOOP) % 16
            put(img, dxp, y, (122, 176, 192), 0.8)
    return img


def backdrop(night: bool, shake: str | None = None) -> list[Image.Image]:
    return [_forest(night, f, shake) for f in range(LOOP)]


def scene_name(night: bool, shake: str | None) -> str:
    return ("night" if night else "day") + (f"-{shake}" if shake else "")


def all_scenes():
    """(name, frames) for every backdrop: day and night, plain and with each layer rustling."""
    for night in (False, True):
        for shake in (None, *LAYERS):
            yield scene_name(night, shake), backdrop(night, shake)


# --- Net Swipe meters ------------------------------------------------------------------------------------------------

METER_W, METER_H, METER_FPS = 44, 5, 30
TRAVERSE = {1: 42, 2: 34, 3: 28, 4: 23, 5: 18}     # frames for one sweep (1.4 s .. 0.6 s)
ZONE_W = {1: 12, 2: 10, 3: 8, 4: 6, 5: 5}           # sweet-zone width in pixels
ZONE_CENTERS = (0.3, 0.55, 0.8)                     # three placements per difficulty, picked at random


def marker_positions(d: int) -> list[int]:
    """Marker x for every frame of a ping-pong sweep (floor(v + 0.5), matching JS Math.round)."""
    n, last = TRAVERSE[d], METER_W - 1
    out = []
    for f in range(2 * n):
        t = f / n if f <= n else (2 * n - f) / n
        out.append(int(last * t + 0.5))
    return out


def zone(d: int, v: int) -> tuple[int, int]:
    w = ZONE_W[d]
    x0 = int(ZONE_CENTERS[v] * (METER_W - 1) - w / 2 + 0.5)
    return x0, x0 + w - 1


def meter_frames(d: int, v: int) -> list[Image.Image]:
    z0, z1 = zone(d, v)
    frames = []
    for x in marker_positions(d):
        img = new()
        rect(img, 0, 2, METER_W, 1, (46, 74, 58))
        rect(img, z0, 2, z1 - z0 + 1, 1, (70, 190, 100))
        rect(img, z0, 0, z1 - z0 + 1, 1, (255, 200, 58))
        rect(img, z0, 4, z1 - z0 + 1, 1, (255, 200, 58))
        hit = z0 <= x <= z1
        rect(img, x, 1, 1, 3, (255, 255, 255) if not hit else (255, 250, 180))
        frames.append(img.crop((0, 0, METER_W, METER_H)))
    return frames


def meter_name(d: int, v: int) -> str:
    return f"meter-d{d}-z{v}"
