"""Weather scenes for Weather Clock: one seamless loop per condition, drawn at any width.

Every scene is drawn by `render(asset, width)` onto a `width`x16 canvas, so the same art serves both layouts:

  window  26 px wide, placed at the left of a 72x16 frame; the rest stays unlit for the text (docs/DECISIONS.md D3)
  full    72 px wide, then dimmed so the live text reads on top

Loops are periodic in their frame count N: drifting things move a whole number of wraps per loop, twinkles and
flashes use sin(2*pi*k*f/N). Everything is seeded, so a rebuild writes byte-identical .anim files.
"""

from __future__ import annotations

import math
import random
from types import SimpleNamespace

from PIL import Image

from busybar.canvas import FPS, H, W, add, mix, put, scale
from busybar.fx import puff

WINDOW_W = 26  # the weather window; the text area is x 26..71 (46 px)
FULL_DIM = 0.55  # full-screen backdrops are dimmed to this so the text reads on top
SECONDS = {"win": 12, "full": 16}  # longer loop for the wider canvas keeps drift speeds similar

# Sunrise and sunset (docs/DECISIONS.md D8): three stages, each in five weather groups, picked by
# app/shared/weather.ts sunPhase/twilightGroup. Sunrise plays the stages in reverse.
TW_STAGES = ("golden", "horizon", "glow")  # sun low in the sky; sun on the horizon; afterglow (or first light)
TW_GROUPS = ("clear", "pcloudy", "cloudy", "rain", "snow")

# Assets the app can pick (app/shared/weather.ts assetFor, twilightAsset) plus "sky" (no data yet).
ASSETS = ("clear_day", "clear_night", "pcloudy_day", "pcloudy_night", "cloudy_day", "cloudy_night", "fog",
          "drizzle", "rain", "heavy_rain", "snow", "heavy_snow", "storm", "sky") + tuple(
    f"tw_{stage}_{group}" for stage in TW_STAGES for group in TW_GROUPS)

TAU = 2 * math.pi

# Palette. Bright LEDs: skies stay fairly deep; small features use lit colors (black is an unlit LED).
DAY_TOP, DAY_BOTTOM = (18, 64, 168), (70, 140, 220)
NIGHT_TOP, NIGHT_BOTTOM = (4, 6, 26), (16, 22, 60)
GREY_TOP, GREY_BOTTOM = (30, 36, 54), (62, 70, 90)
STORM_TOP, STORM_BOTTOM = (22, 22, 36), (48, 50, 66)
GRASS = (34, 112, 46)
GRASS_NIGHT = (16, 40, 44)
SNOW_GROUND = (196, 206, 228)
SUN, SUN_GLOW = (255, 214, 70), (255, 150, 30)
MOON = (240, 236, 200)
CLOUD, CLOUD_DARK = (226, 232, 242), (110, 118, 138)
RAIN, SNOWFLAKE = (120, 170, 255), (236, 242, 255)
BOLT = (255, 250, 190)


# --- primitives (all clip to the canvas, which is `width` wide) ----------------------------------------------

def canvas(w: int) -> Image.Image:
    return Image.new("RGBA", (w, H), (0, 0, 0, 255))


def sky(img, top, bottom) -> None:
    for y in range(H):
        c = mix(top, bottom, y / (H - 1))
        for x in range(img.width):
            put(img, x, y, c)


def ground(img, seed: int, base: float, amp: float, color, freq: float = 0.22) -> list[int]:
    """Rolling ground from y~base to the bottom; returns the surface y per column."""
    rng = random.Random(seed)
    p1, p2 = rng.random() * TAU, rng.random() * TAU
    tops = []
    for x in range(img.width):
        h = int(round(base - amp * (0.6 * math.sin(x * freq + p1) + 0.4 * math.sin(x * freq * 2.3 + p2))))
        tops.append(h)
        for y in range(h, H):
            put(img, x, y, color)
    return tops


def wrap(x0: float, f: int, n: int, span: float, laps: int, margin: float) -> float:
    """Position of something drifting right `laps` times across `span` in n frames (seamless)."""
    return (x0 + f * laps * span / n) % span - margin


def cloud(img, cx: float, cy: float, r: float, color, a: float = 1.0) -> None:
    """A cumulus: three overlapping soft puffs."""
    puff(img, cx - r * 0.95, cy + r * 0.35, r * 0.7, color, a)
    puff(img, cx + r * 0.95, cy + r * 0.3, r * 0.75, color, a)
    puff(img, cx, cy, r, color, a)


def clouds(img, f: int, n: int, seed: int, count: int, ys, rs, color, a: float = 1.0) -> None:
    """`count` clouds drifting right, spread across the width, each wrapping seamlessly."""
    w = img.width
    margin = max(rs) * 2.2
    span = w + 2 * margin
    rng = random.Random(seed)
    for i in range(count):
        x0 = span * (i + rng.uniform(0.1, 0.6)) / count
        # whole-pixel steps: a cloud only changes when it moves a pixel (smaller .anim files)
        cloud(img, round(wrap(x0, f, n, span, 1, margin)), rng.uniform(*ys), rng.uniform(*rs), color, a)


def sun(img, cx: float, cy: float, f: int, n: int, r: float = 2.6) -> None:
    for yy in range(int(cy - r - 3), int(cy + r + 4)):
        for xx in range(int(cx - r - 3), int(cx + r + 4)):
            d = math.hypot(xx - cx, yy - cy)
            if d <= r:
                put(img, xx, yy, mix(SUN, (255, 246, 190), max(0.0, 1 - d / r) * 0.6))
            elif d <= r + 2.2:
                add(img, xx, yy, SUN_GLOW, 0.35 * (1 - (d - r) / 2.2))
    # eight rays, rotating one ray-gap (45 degrees) per loop: seamless by symmetry
    rot = TAU / 8 * f / n
    for k in range(8):
        ang = rot + k * TAU / 8
        pulse = 0.55 + 0.45 * math.sin(TAU * 2 * f / n + k)
        for dist in (r + 2.2, r + 3.2):
            add(img, cx + dist * math.cos(ang), cy + dist * math.sin(ang), SUN, 0.45 * pulse)


def moon(img, cx: float, cy: float, r: float = 2.6, glow: float = 1.0) -> None:
    """A crescent: a disc with an offset disc taken out, and a faint halo."""
    for yy in range(int(cy - r - 3), int(cy + r + 4)):
        for xx in range(int(cx - r - 3), int(cx + r + 4)):
            d = math.hypot(xx - cx, yy - cy)
            cut = math.hypot(xx - (cx + r * 0.75), yy - (cy - r * 0.35))
            if d <= r and cut > r * 0.85:
                put(img, xx, yy, MOON)
            elif d <= r + 2:
                add(img, xx, yy, (90, 100, 150), 0.18 * glow * (1 - max(0.0, d - r) / 2))


def stars(img, f: int, n: int, seed: int, count: int, ymax: int) -> None:
    rng = random.Random(seed)
    for _ in range(count):
        x, y = rng.randrange(img.width), rng.randrange(ymax)
        speed, ph = rng.choice((1, 2, 3)), rng.random()
        k = 0.5 + 0.5 * math.sin(TAU * (speed * f / n + ph))
        put(img, x, y, (220, 226, 255), 0.18 + 0.7 * k ** 3)


class Precip:
    """Falling rain streaks or snowflakes, periodic in n frames."""

    def __init__(self, seed: int, w: int, n: int, count: int, top: int, laps, length: int, color, alpha,
                 slant: float = 0.0, sway: float = 0.0):
        rng = random.Random(seed)
        self.span = H - top + length
        self.top, self.length, self.n, self.w = top, length, n, w
        self.color, self.slant, self.sway = color, slant, sway
        self.items = [(rng.uniform(0, w), rng.uniform(0, self.span), rng.choice(laps), rng.uniform(0, TAU),
                       rng.uniform(*alpha)) for _ in range(count)]

    def draw(self, img, f: int, floor=None) -> None:
        for x0, y0, laps, ph, a in self.items:
            dy = (y0 + f * laps * self.span / self.n) % self.span
            y = self.top + dy - self.length
            x = x0 + self.slant * dy + self.sway * math.sin(TAU * f / self.n * 2 + ph)
            for k in range(max(1, self.length)):
                yy = y - k
                if yy < self.top or (floor and yy >= floor[int(x) % self.w]):
                    continue
                put(img, x % self.w, yy, self.color, a * (1 - 0.55 * k / max(1, self.length)))


def orb_x(img, window_frac: float) -> float:
    """Sun or moon x: inside the window at `window_frac`; on the full-width canvas, the right edge, away from the
    centered text."""
    return img.width * window_frac if img.width < 40 else img.width - 7.5


# --- scenes -------------------------------------------------------------------------------------------------

def _clear_day(img, f, n):
    sky(img, DAY_TOP, DAY_BOTTOM)
    sun(img, orb_x(img, 0.3), 5.5, f, n)
    ground(img, 3, 13.5, 1.2, GRASS)


def _clear_night(img, f, n):
    sky(img, NIGHT_TOP, NIGHT_BOTTOM)
    w = img.width
    stars(img, f, n, 11, max(6, w // 3), 12)
    moon(img, orb_x(img, 0.68), 5.0)
    ground(img, 3, 13.5, 1.2, GRASS_NIGHT)


def _pcloudy_day(img, f, n):
    sky(img, DAY_TOP, DAY_BOTTOM)
    w = img.width
    sun(img, orb_x(img, 0.28), 5.0, f, n)
    clouds(img, f, n, 21, max(2, w // 22), (6.5, 8.5), (2.4, 3.2), CLOUD)
    ground(img, 3, 13.5, 1.2, GRASS)


def _pcloudy_night(img, f, n):
    sky(img, NIGHT_TOP, NIGHT_BOTTOM)
    w = img.width
    stars(img, f, n, 11, max(5, w // 4), 11)
    moon(img, orb_x(img, 0.6), 4.5)
    clouds(img, f, n, 21, max(2, w // 22), (6.5, 8.5), (2.4, 3.2), (96, 104, 136))
    ground(img, 3, 13.5, 1.2, GRASS_NIGHT)


def _cloudy_day(img, f, n):
    sky(img, GREY_TOP, GREY_BOTTOM)
    w = img.width
    clouds(img, f, n, 31, max(2, w // 16), (2.0, 4.0), (2.6, 3.4), CLOUD_DARK)
    clouds(img, f, n, 32, max(2, w // 18), (5.5, 8.0), (2.6, 3.4), (186, 192, 206))
    ground(img, 3, 13.5, 1.2, (40, 92, 50))


def _cloudy_night(img, f, n):
    sky(img, NIGHT_TOP, (24, 28, 54))
    w = img.width
    moon(img, orb_x(img, 0.6), 4.5, glow=1.6)
    clouds(img, f, n, 31, max(2, w // 16), (2.0, 4.0), (2.6, 3.4), (60, 64, 92))
    clouds(img, f, n, 32, max(2, w // 18), (5.5, 8.0), (2.6, 3.4), (82, 88, 118))
    ground(img, 3, 13.5, 1.2, GRASS_NIGHT)


def _fog(img, f, n):
    sky(img, (34, 40, 52), (62, 68, 80))
    w = img.width
    ground(img, 5, 12.5, 2.0, (44, 70, 60))
    # slow horizontal mist bands, swaying and breathing (periodic in n), updated every 3rd frame
    f = f - f % 3
    for y in range(H):
        for x in range(w):
            band = math.sin(y * 1.25 + 1.1 * math.sin(x * 0.13 + TAU * f / n))
            k = max(0.0, band) ** 2 * (0.6 + 0.4 * math.sin(x * 0.21 - TAU * 2 * f / n + y))
            put(img, x, y, (176, 182, 194), 0.12 + 0.6 * k)


def _rainy(img, f, n, seed, count, laps, length, slant, cloud_color, sky_colors, alpha):
    sky(img, *sky_colors)
    w = img.width
    tops = ground(img, 3, 14.2, 0.8, (30, 70, 52))
    Precip(seed, w, n, count, 3, laps, length, RAIN, alpha, slant=slant).draw(img, f, tops)
    clouds(img, f, n, seed + 1, max(2, w // 10), (0.5, 2.5), (2.6, 3.6), cloud_color)
    return tops


def _drizzle(img, f, n):
    _rainy(img, f, n, 41, max(6, img.width // 3), (3, 4), 1, 0.0, (150, 158, 178), (GREY_TOP, GREY_BOTTOM),
           (0.6, 0.95))


def _rain(img, f, n):
    _rainy(img, f, n, 51, max(10, img.width // 2), (6, 7, 8), 2, 0.0, (128, 136, 158), (GREY_TOP, GREY_BOTTOM),
           (0.55, 0.95))


def _heavy_rain(img, f, n):
    _rainy(img, f, n, 61, max(18, img.width), (9, 10, 11), 3, -0.35, (96, 102, 124),
           ((20, 24, 38), (46, 52, 68)), (0.6, 1.0))


def _snowy(img, f, n, seed, count, laps, slant, sway, sky_colors):
    sky(img, *sky_colors)
    w = img.width
    tops = ground(img, 7, 13.8, 0.9, SNOW_GROUND)
    clouds(img, f, n, seed + 1, max(2, w // 10), (0.5, 2.5), (2.6, 3.6), (150, 156, 176))
    Precip(seed, w, n, count, 3, laps, 1, SNOWFLAKE, (0.55, 1.0), slant=slant, sway=sway).draw(img, f, tops)


def _snow(img, f, n):
    _snowy(img, f, n, 71, max(8, img.width // 2), (1, 2), 0.0, 0.8, ((28, 34, 56), (58, 66, 90)))


def _heavy_snow(img, f, n):
    _snowy(img, f, n, 81, max(16, img.width), (2, 3), 0.9, 0.5, ((36, 40, 60), (76, 82, 102)))


def _storm(img, f, n):
    # two flashes per loop; the first a double strike
    def flash_at(fr):
        k = 0.0
        for start, strength in ((int(n * 0.30), 1.0), (int(n * 0.30) + 4, 0.7), (int(n * 0.78), 0.8)):
            d = (fr - start) % n
            if d < 3:
                k = max(k, strength * (1 - d / 3))
        return k

    k = flash_at(f)
    top = mix(STORM_TOP, (120, 120, 150), k)
    bottom = mix(STORM_BOTTOM, (140, 140, 165), k)
    w = img.width
    tops = _rainy(img, f, n, 91, max(16, w), (9, 10), 3, -0.3, mix((70, 72, 90), (190, 190, 210), k),
                  (top, bottom), (0.55, 0.95))
    if k > 0.5:
        rng = random.Random(f // 20)
        x = w * rng.uniform(0.35, 0.75)
        y = 3.0
        while y < tops[int(x) % w]:
            put(img, x, y, BOLT)
            add(img, x + 1, y, BOLT, 0.3)
            x += rng.choice((-1, 0, 1))
            y += 1


def _sky(img, f, n):
    """No data yet: a calm dusk with slow stars, neither day nor night."""
    sky(img, (12, 18, 54), (60, 40, 90))
    stars(img, f, n, 5, max(4, img.width // 5), 9)
    ground(img, 3, 14.0, 1.0, (24, 34, 58))


# --- sunrise and sunset ----------------------------------------------------------------------------------------

# Sky stops (top, middle at y=8, bottom) per stage, before the weather mutes them.
TW_SKY = {
    "golden": ((34, 74, 168), (150, 130, 150), (255, 176, 84)),
    "horizon": ((26, 30, 104), (190, 80, 104), (255, 124, 36)),
    "glow": ((8, 10, 44), (64, 34, 92), (206, 78, 52)),
}
TW_SUN = {"golden": (255, 206, 90), "horizon": (255, 126, 44)}
# Cloud colors per stage: lit from below at sunset, greying as it fades.
TW_CLOUD = {"golden": (255, 196, 150), "horizon": (236, 120, 120), "glow": (104, 66, 116)}
# How much each weather group greys the sky out, and how much sun gets through.
TW_MUTE = {"clear": (0.0, 1.0), "pcloudy": (0.1, 0.9), "cloudy": (0.55, 0.3), "rain": (0.65, 0.18), "snow": (0.6, 0.22)}
OVERCAST = (70, 68, 86)


def sky3(img, top, mid, bottom) -> None:
    for y in range(H):
        c = mix(top, mid, y / 8) if y <= 8 else mix(mid, bottom, (y - 8) / (H - 1 - 8))
        for x in range(img.width):
            put(img, x, y, c)


def low_sun(img, cx: float, cy: float, color, f: int, n: int, a: float) -> None:
    """A big, soft sun near the horizon: a disc with a wide glow that breathes slowly."""
    r = 3.2
    breathe = 0.85 + 0.15 * math.sin(TAU * f / n)
    for yy in range(int(cy - r - 5), int(cy + r + 6)):
        for xx in range(int(cx - r - 6), int(cx + r + 7)):
            d = math.hypot(xx - cx, (yy - cy) * 1.2)
            if d <= r:
                put(img, xx, yy, mix(color, (255, 240, 200), max(0.0, 1 - d / r) * 0.5), a)
            elif d <= r + 5:
                add(img, xx, yy, color, 0.3 * a * breathe * (1 - (d - r) / 5) ** 2)


def _twilight(stage: str, group: str):
    def draw(img, f, n):
        w = img.width
        grey, sun_a = TW_MUTE[group]
        top, mid, bottom = (mix(c, scale(OVERCAST, 0.6 if stage == "glow" else 1.0), grey) for c in TW_SKY[stage])
        sky3(img, top, mid, bottom)
        sx = orb_x(img, 0.55)
        if stage == "glow":
            stars(img, f, n, 13, max(3, w // 6) if group in ("clear", "pcloudy") else 0, 6)
            for x in range(w):  # the glow left on the horizon
                k = max(0.0, 1 - abs(x - sx) / (w * 0.6 + 8))
                for y in range(10, H):
                    add(img, x, y, (255, 90, 40), 0.22 * k * (1 - grey * 0.6) * (y - 9) / 6)
        else:
            low_sun(img, sx, 9.5 if stage == "golden" else 13.5, TW_SUN[stage], f, n, sun_a)
        cloud_c = mix(TW_CLOUD[stage], OVERCAST, grey * 0.7)
        if group == "pcloudy":
            clouds(img, f, n, 101, max(2, w // 20), (3.5, 6.5), (2.2, 3.0), cloud_c)
        elif group != "clear":
            clouds(img, f, n, 102, max(2, w // 12), (0.5, 3.0), (2.6, 3.6), scale(cloud_c, 0.8))
        snowy = group == "snow"
        land = (126, 110, 146) if snowy else (40, 26, 46)
        tops = ground(img, 3, 13.5, 1.2, scale(land, 0.6) if stage == "glow" else land)
        if group == "rain":
            Precip(111, w, n, max(10, w // 2), 3, (6, 7, 8), 2, mix((190, 196, 255), TW_CLOUD[stage], 0.25),
                   (0.6, 1.0)).draw(img, f, tops)
        elif snowy:
            Precip(112, w, n, max(8, w // 2), 3, (1, 2), 1, (240, 228, 236), (0.5, 0.95), sway=0.8).draw(img, f, tops)
    return draw


DRAW = {
    "clear_day": _clear_day, "clear_night": _clear_night, "pcloudy_day": _pcloudy_day,
    "pcloudy_night": _pcloudy_night, "cloudy_day": _cloudy_day, "cloudy_night": _cloudy_night, "fog": _fog,
    "drizzle": _drizzle, "rain": _rain, "heavy_rain": _heavy_rain, "snow": _snow, "heavy_snow": _heavy_snow,
    "storm": _storm, "sky": _sky,
}
for _stage in TW_STAGES:
    for _group in TW_GROUPS:
        DRAW[f"tw_{_stage}_{_group}"] = _twilight(_stage, _group)
assert set(DRAW) == set(ASSETS)


def render(asset: str, layout: str) -> list[Image.Image]:
    """72x16 RGBA frames for one asset in one layout ("win" or "full")."""
    n = SECONDS[layout] * FPS
    width = WINDOW_W if layout == "win" else W
    out = []
    for f in range(n):
        img = canvas(width)
        DRAW[asset](img, f, n)
        if layout == "full":
            px = img.load()
            for y in range(H):
                k = FULL_DIM * (0.8 + 0.2 * min(1.0, y / 7))  # a little darker under the labels (rows 0-6)
                for x in range(W):
                    px[x, y] = scale(px[x, y], k) + (255,)
            out.append(img)
        else:
            frame = Image.new("RGBA", (W, H), (0, 0, 0, 255))
            frame.paste(img, (0, 0))
            out.append(frame)
    return out


def modules() -> list[SimpleNamespace]:
    """Scene "modules" in the shape busybar.showbuild.build_scenes expects, one per (layout, asset)."""
    mods = []
    for layout in ("win", "full"):
        for asset in ASSETS:
            mods.append(SimpleNamespace(
                NAME=f"{layout}_{asset}", TITLE=f"{asset} ({layout})", SECONDS=SECONDS[layout], KEYFRAMES=[],
                render=(lambda a=asset, lay=layout: render(a, lay)),
            ))
    return mods
