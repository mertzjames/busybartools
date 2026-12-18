"""Rainforest roster: real species, original pixel art (docs/DECISIONS.md D2, D5).

Each creature is a record plus a text-grid sprite (busybar.sprite). Sprites face right, are at most 24x16, and use
only lit colors (a black or near-black pixel is an unlit LED and reads as a hole). build.py validates all of that.

    rarity:     common | uncommon | rare | elusive | legendary
    difficulty: 1..5 (feeds every catch mechanic; app/shared/tuning.ts)
    mechanic:   net (Net Swipe, timing) | stalk (Stealth Stalk, patience)
    layer:      floor | understory | canopy (where it appears; which rustle plays)
    active:     day | night | any
"""

from __future__ import annotations

from dataclasses import dataclass

from busybar.sprite import Sprite


@dataclass(frozen=True)
class Creature:
    id: str
    name: str
    category: str
    layer: str
    active: str
    rarity: str
    difficulty: int
    mechanic: str
    realm: str
    fact: str
    sprite: Sprite


def art(name: str, palette: dict[str, str], rows: str, mirror: bool = False) -> Sprite:
    """A sprite from text rows. Rows are padded to the widest one. With mirror=True each row is a left half whose
    last character is the center column, and the right half is its mirror image (odd width)."""
    lines = [ln.strip() for ln in rows.strip("\n").splitlines() if ln.strip()]
    if mirror:
        lines = [ln + ln[-2::-1] for ln in lines]
    w = max(len(ln) for ln in lines)
    return Sprite(name, palette, "\n".join(ln.ljust(w, ".") for ln in lines))


# --- sprites -------------------------------------------------------------------------------------------------------

GLASSWING = art("glasswing-butterfly", {
    "O": "#D86A2E",   # wing rim
    "g": "#7FB4C4",   # faint glass tint (most of the wing is see-through)
    "w": "#FFF6EA",   # white tip spots
    "B": "#C9A070",   # body
    "A": "#A08060",   # antennae
}, """
    ....A.
    .OO..A
    O.gO.B
    Ow..gB
    O....B
    .O..OB
    .Og.OB
    ..OO..
""", mirror=True)

CANE_TOAD = art("cane-toad", {
    "B": "#8C6C3A",   # warty brown back
    "d": "#C49A56",   # warts
    "c": "#EAD8A6",   # cream throat
    "Y": "#F2C232",   # gold eye
    "e": "#8A4420",   # pupil (lit brown, not black)
    "L": "#6E5530",   # legs
}, """
    .......BBBB..
    .....BBdBBYe.
    ...BBdBBBBBBB
    ..BBBBBdBBBcc
    .BdBBBBBBBccc
    BBBBBdBBBccc.
    BBB.LLB.LLcc.
    .LL.L.L.L.L..
""")

TREE_FROG = art("red-eyed-tree-frog", {
    "R": "#FF2E2E",   # eye
    "p": "#9A1414",   # pupil (lit dark red)
    "G": "#3CDC3C",   # green
    "g": "#20A236",   # shading
    "B": "#3A68FF",   # blue flank
    "Y": "#FFD23C",   # yellow flank bars
    "O": "#FF8A1A",   # orange toes
    "W": "#E8F8C8",   # pale belly
}, """
    .RR...
    RpRR..
    .RRGGG
    .GGGGG
    GGGgGG
    GBGWWW
    .BBGWW
    .OBYG.
    O.O...
""", mirror=True)

RHINO_BEETLE = art("rhinoceros-beetle", {
    "S": "#7E4C24",   # shell
    "s": "#C4864A",   # gloss
    "H": "#A0602C",   # horn
    "L": "#6A4220",   # legs
}, """
    ...........H.
    ..........H..
    ...sSSSS..H..
    ..sSsSSSSHH..
    .SSSSSSSSSHHH
    SSSSSSSSSSHH.
    .L..L..L.L...
    L..L..L..L...
""")

BLUE_MORPHO = art("blue-morpho", {
    "E": "#1A3CA8",   # dark blue rim (lit)
    "M": "#2F8CFF",   # morpho blue
    "m": "#7AD8FF",   # sheen
    "w": "#FFFFFF",   # spot
    "B": "#7A5A40",   # body
    "A": "#9A7A5A",   # antennae
}, """
    .....A..
    EE....A.
    EMEE...B
    EMmME..B
    EMmmMEEB
    EMmmMMEB
    .EMmMMEB
    ..EMMwEB
    ..EMMEE.
    ...EEE..
""", mirror=True)

TREE_BOA = art("emerald-tree-boa", {
    "G": "#22C454",   # emerald
    "g": "#14903C",   # shade
    "w": "#F2FFF2",   # white saddle marks
    "Y": "#FFE060",   # eye
    "K": "#8E5C30",   # branch
    "k": "#6E4422",   # branch shade
}, """
    .............GGG..
    ............GGGYG.
    ..GGGGG...GGG..GG.
    KKKKKKKKKKKKKKKKKKK
    kGwGkGwGkGwGkGkkkkk
    .GGG.GgG.GGG.G.....
    .GgG.GwG.GgG.......
    ..G...G...G........
""")

OCELOT = art("ocelot", {
    "T": "#E2A452",   # tan coat
    "t": "#F4D08C",   # light fur
    "s": "#8A4416",   # rosettes (lit brown)
    "W": "#FFF2DA",   # muzzle
    "Y": "#C8F040",   # eye
    "N": "#E88A8A",   # nose
}, """
    ................T.T..
    ...............TtTtT.
    ..............TTTTYTT
    .TT...........TtTTWWN
    T..TTsTTsTTsTTTTTWWW.
    T..sTTTsTTTsTTTTtW...
    .TTTTsTTTsTTTsTTT....
    ...TtTTTtTTTTtTTT....
    ...TT.T.....TT.T.....
    ...T..T.....T..T.....
    ..tt.tt....tt.tt.....
""")

ATLAS_MOTH = art("atlas-moth", {
    "R": "#B4402A",   # red-brown wing
    "r": "#E27A3A",   # orange band
    "w": "#FFF2DC",   # clear windows
    "y": "#F2D070",   # snake-head wingtip
    "s": "#A83020",   # wingtip eye-spot (lit)
    "B": "#8A4A2A",   # body
    "A": "#C49A6A",   # feathery antennae
}, """
    ......A..
    yy.....AB
    ysyRR...B
    yyRRrRR.B
    .RRwRrRRB
    ..RRrRwRB
    ..RRRrRRB
    ...RwRrRB
    ....RRRR.
    .....RR..
""", mirror=True)

JAGUAR = art("jaguar", {
    "T": "#E8B040",   # gold coat
    "t": "#F8DC90",   # light fur
    "s": "#8A4A14",   # rosettes (lit brown)
    "W": "#FFF0D0",   # muzzle
    "Y": "#B8F040",   # eye
    "N": "#E07A6A",   # nose
}, """
    ..................TT.TT.
    .................TtTTTtT
    ................TTTTTYTT
    ..T.............TTtTTTWN
    .T..TTTTTTTTTTTTTTTTTWWW
    T..TsTTTsTTTsTTTTTTTtWW.
    T..sTsTsTsTsTsTTTTTTT...
    .TTTTTsTTTsTTTsTTTTTT...
    ...TsTTTsTTTsTTTTsTT....
    ...TtTTTTTTTTTTTtTT.....
    ...TTT.TT.....TTT.TT....
    ...TT..TT.....TT..TT....
    ..ttt.ttt....ttt.ttt....
""")

HARPY_EAGLE = art("harpy-eagle", {
    "C": "#8A8A9C",   # crest
    "H": "#B4B4BE",   # grey head
    "Y": "#F4D23C",   # eye
    "b": "#C4A060",   # beak
    "D": "#5C5C70",   # chest band (lit grey)
    "W": "#F6F6F6",   # white belly
    "N": "#74748A",   # wings
    "n": "#9A9AAE",   # wing edge
    "F": "#F2C030",   # feet
    "K": "#8E5C30",   # branch
}, """
    ..C...C....
    ..CC.CC....
    ...HHHHH...
    ..HHHHYHb..
    ..HHHHHHbb.
    .NDDDDDDDN.
    NNnDDDDDnNN
    NNnWWWWWnNN
    NNnWWWWWnNN
    NNnWWWWWnNN
    NNnWWWWWnN.
    .NnnWWWnnN.
    ..N.WWW.N..
    ....F.F....
    KKKKFKFKKKK
    ....F.F....
""")


# --- roster --------------------------------------------------------------------------------------------------------

ROSTER: list[Creature] = [
    Creature("glasswing-butterfly", "Glasswing Butterfly", "insect", "understory", "day", "common", 1, "net",
             "amazon", "Its clear wings make it nearly invisible.", GLASSWING),
    Creature("cane-toad", "Cane Toad", "amphibian", "floor", "any", "common", 1, "stalk",
             "amazon", "Warty glands behind its eyes ooze toxin.", CANE_TOAD),
    Creature("red-eyed-tree-frog", "Red-eyed Tree Frog", "amphibian", "understory", "night", "uncommon", 2, "stalk",
             "amazon", "Flashes red eyes to startle predators.", TREE_FROG),
    Creature("rhinoceros-beetle", "Rhinoceros Beetle", "insect", "floor", "any", "uncommon", 2, "net",
             "seasia", "Can lift many times its own weight.", RHINO_BEETLE),
    Creature("blue-morpho", "Blue Morpho", "insect", "understory", "day", "rare", 3, "net",
             "amazon", "Its blue comes from light, not pigment.", BLUE_MORPHO),
    Creature("emerald-tree-boa", "Emerald Tree Boa", "reptile", "canopy", "night", "rare", 3, "stalk",
             "amazon", "Rests coiled over a branch all day.", TREE_BOA),
    Creature("ocelot", "Ocelot", "mammal", "floor", "night", "elusive", 4, "stalk",
             "amazon", "No two ocelots share the same spots.", OCELOT),
    Creature("atlas-moth", "Atlas Moth", "insect", "canopy", "night", "elusive", 4, "net",
             "seasia", "Its wingtips look like a snake's head.", ATLAS_MOTH),
    Creature("jaguar", "Jaguar", "mammal", "floor", "night", "legendary", 5, "stalk",
             "amazon", "The biggest cat in the Americas.", JAGUAR),
    Creature("harpy-eagle", "Harpy Eagle", "bird", "canopy", "day", "legendary", 5, "stalk",
             "amazon", "Its talons are as long as bear claws.", HARPY_EAGLE),
]
