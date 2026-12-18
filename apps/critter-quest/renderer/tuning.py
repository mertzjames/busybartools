"""Game tuning: one source for the app (exported to app/shared/generated/) and the review page (docs/DECISIONS.md D4)."""

from __future__ import annotations

TIERS = ("common", "uncommon", "rare", "elusive", "legendary")

# Spawn weight per tier, in percent of encounters. When a tier has nobody active at this time of day, its weight
# falls through to the next tier down (legendary -> elusive -> ... -> common).
TIER_WEIGHT = {"common": 55.0, "uncommon": 27.0, "rare": 13.0, "elusive": 4.5, "legendary": 0.5}
TIER_COLOR = {"common": "#4CD964", "uncommon": "#3A9BFF", "rare": "#B06CFF", "elusive": "#FFC83A",
              "legendary": "#FFFFFF"}
PITY = 15  # a Rare or better is guaranteed after this many encounters without one

# Field-journal framing: these tiers are photographed rather than caught (same mechanics, different verb).
PHOTO_TIERS = ("elusive", "legendary")

# Field notes unlock in three stages (docs/DECISIONS.md D17): the catches needed to reach stage 1, 2 and 3.
#   1: species, range, habitat, fact 1, link   2: size, diet, fact 2   3: status, fact 3 (notes complete)
# Rarer creatures turn up far less often, so they reveal faster; a photo tier reveals everything at once.
NOTE_STAGES = {"common": (1, 2, 3), "uncommon": (1, 2, 3), "rare": (1, 2, 2), "elusive": (1, 1, 1),
               "legendary": (1, 1, 1)}

# Per difficulty: tries before it flees, flee chance after each miss, catch chance on a near miss.
DIFFICULTY = {
    1: {"attempts": 3, "flee": 0.10, "near": 0.50},
    2: {"attempts": 3, "flee": 0.20, "near": 0.42},
    3: {"attempts": 2, "flee": 0.30, "near": 0.34},
    4: {"attempts": 2, "flee": 0.40, "near": 0.26},
    5: {"attempts": 2, "flee": 0.50, "near": 0.18},
}
NEAR_PX = 3  # Net Swipe: a press this many pixels outside the zone is a near miss


def stalk(d: int) -> dict:
    """Stealth Stalk timings for difficulty d (milliseconds)."""
    return {
        "steps": 10 + 3 * d,                       # encoder clicks to get close enough
        "away": [2600 - 300 * d, 4200 - 400 * d],  # how long it looks away (random in range)
        "warn": 700 - 100 * d,                     # the "?" tell before it turns to look
        "watch": [1200, 2200],                     # how long it watches
        "grace": 250,                              # input latency allowance after it turns
    }


# Minutes between creatures, per Encounter rate setting; a rustling creature waits this long before leaving.
ENCOUNTER_MIN = {"calm": (8, 20), "normal": (3, 9), "busy": (1, 3)}
RUSTLE_WAIT_S = 60

MECHANICS = {
    "net": {
        "name": "Net Swipe",
        "skill": "timing",
        "how": "A marker sweeps back and forth under the creature. Press the main button while it is inside the "
               "gold-capped zone. Faster sweeps and narrower zones at higher difficulty.",
    },
    "stalk": {
        "name": "Stealth Stalk",
        "skill": "patience",
        "how": "Turn the encoder clockwise to creep closer while the creature looks away. A '?' warns that it is "
               "about to look; stop turning while it watches. When the bar is full, press the main button.",
    },
}

CONTROLS = [
    ("Main button (Start; OK mirrors it)", "Engage a rustle, swipe the net, grab after a stalk"),
    ("Encoder, clockwise / counter", "Creep forward / back off (Stalk); browse the journal"),
    ("Main button, long press (ambient)", "Whistle: call a creature within 5 to 15 s (2 min cooldown)"),
    ("Back", "Let the creature go; leave the journal; quit from ambient"),
]
