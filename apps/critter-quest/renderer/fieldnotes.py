"""Field notes: what the journal teaches about each creature (docs/DECISIONS.md D9, D16).

Every line shown on the bar carries the URL of a source that supports it, and the build rejects a line without one.
Only the text ships to the bar; the sources go into the Field Guide (field-guide/README.md).

Lines are plain ASCII (the bar's built-in fonts) and short enough to scroll past in a few seconds. Keep any "up to"
or "about" a source uses. The short link is Wikimedia's own shortener (w.wiki) for the Wikipedia article: request
one at https://meta.wikimedia.org/wiki/Special:UrlShortener (the same article always gets the same link).
"""

from __future__ import annotations

import re
from dataclasses import dataclass

LINE_MAX = 64      # characters in one scrolling line on the bar
FACTS = (2, 3)     # facts per creature, inclusive
IUCN = {"Least Concern", "Near Threatened", "Vulnerable", "Endangered", "Critically Endangered",
        "Extinct in the Wild", "Data Deficient", "Not evaluated"}
SHORT_LINK = re.compile(r"^https://w\.wiki/[A-Za-z0-9_~-]+$")
WIKI = re.compile(r"^https://en\.wikipedia\.org/wiki/[A-Za-z0-9_%()-]+$")


@dataclass(frozen=True)
class Line:
    text: str
    source: str  # URL of a page that supports the text


@dataclass(frozen=True)
class Notes:
    scientific: str
    range: Line
    habitat: Line
    size: Line
    diet: Line
    status: Line  # IUCN Red List category
    facts: tuple[Line, ...]
    wiki: str     # English Wikipedia article
    short: str    # w.wiki short link to the same article, shown on the bar

    def lines(self) -> list[Line]:
        return [self.range, self.habitat, self.size, self.diet, self.status, *self.facts]

    def export(self) -> dict:
        """What the app needs: the text, without sources."""
        return {
            "scientific": self.scientific, "range": self.range.text, "habitat": self.habitat.text,
            "size": self.size.text, "diet": self.diet.text, "status": self.status.text,
            "facts": [f.text for f in self.facts], "link": self.short.removeprefix("https://"),
        }


def notes_problems(ids: list[str]) -> list[str]:
    problems = [f"{i}: no field notes" for i in ids if i not in FIELD_NOTES]
    problems += [f"{i}: field notes for a creature not in the roster" for i in FIELD_NOTES if i not in ids]
    for cid, n in FIELD_NOTES.items():
        texts = [n.scientific] + [ln.text for ln in n.lines()]
        for t in texts:
            if not t or not t.isascii() or not t.isprintable():
                problems.append(f"{cid}: text must be printable ASCII: {t!r}")
            if len(t) > LINE_MAX:
                problems.append(f"{cid}: longer than {LINE_MAX} characters: {t!r}")
        for ln in n.lines():
            if not ln.source.startswith("https://"):
                problems.append(f"{cid}: unsourced line {ln.text!r}")
        if not FACTS[0] <= len(n.facts) <= FACTS[1]:
            problems.append(f"{cid}: needs {FACTS[0]} to {FACTS[1]} facts")
        if n.status.text not in IUCN:
            problems.append(f"{cid}: unknown IUCN category {n.status.text!r}")
        if not WIKI.match(n.wiki):
            problems.append(f"{cid}: not an English Wikipedia article URL: {n.wiki}")
        if not SHORT_LINK.match(n.short):
            problems.append(f"{cid}: not a w.wiki short link: {n.short}")
    return problems


def _l(text: str, source: str) -> Line:
    return Line(text, source)


FIELD_NOTES: dict[str, Notes] = {
    "glasswing-butterfly": Notes(
        scientific="Greta oto",
        range=_l("Mexico to northern South America", "https://en.wikipedia.org/wiki/Greta_oto"),
        habitat=_l("Tropical rainforests", "https://en.wikipedia.org/wiki/Greta_oto"),
        size=_l("Wingspan up to 6.1 cm (2.4 in)", "https://en.wikipedia.org/wiki/Greta_oto"),
        diet=_l("Nectar, mainly Lantana flowers", "https://en.wikipedia.org/wiki/Greta_oto"),
        status=_l("Not evaluated", "https://api.gbif.org/v1/species/1895190/iucnRedListCategory"),
        facts=(
            _l("Its see-through wings make it hard for birds to follow.",
               "https://www.pbs.org/wnet/nature/blog/inside-nature-featured-creature-glass-wing-butterfly/"),
            _l("It stores plant toxins that make birds feel sick.",
               "https://www.pbs.org/wnet/nature/blog/inside-nature-featured-creature-glass-wing-butterfly/"),
            _l("Spanish speakers may call it espejitos: little mirrors.", "https://en.wikipedia.org/wiki/Greta_oto"),
        ),
        wiki="https://en.wikipedia.org/wiki/Greta_oto",
        short="https://w.wiki/Csw9",
    ),
    "cane-toad": Notes(
        scientific="Rhinella marina",
        range=_l("South Texas to central Amazon", "https://en.wikipedia.org/wiki/Cane_toad"),
        habitat=_l("Forests with water nearby", "https://animaldiversity.org/accounts/Rhinella_marina/"),
        size=_l("Usually 10-15 cm (4-6 in) long", "https://en.wikipedia.org/wiki/Cane_toad"),
        diet=_l("Bugs, rodents, even pet food", "https://en.wikipedia.org/wiki/Cane_toad"),
        status=_l("Least Concern", "https://en.wikipedia.org/wiki/Cane_toad"),
        facts=(
            _l("Big glands behind its eyes ooze a milky toxin.", "https://en.wikipedia.org/wiki/Cane_toad"),
            _l("It puffs itself up to look bigger to predators.", "https://en.wikipedia.org/wiki/Cane_toad"),
            _l("People brought it to Australia in 1935; now it is a pest.", "https://en.wikipedia.org/wiki/Cane_toad"),
        ),
        wiki="https://en.wikipedia.org/wiki/Cane_toad",
        short="https://w.wiki/Au6G",
    ),
    "red-eyed-tree-frog": Notes(
        scientific="Agalychnis callidryas",
        range=_l("Honduras to northern Colombia", "https://en.wikipedia.org/wiki/Agalychnis_callidryas"),
        habitat=_l("Humid rainforest near ponds", "https://animaldiversity.org/accounts/Agalychnis_callidryas/"),
        size=_l("4-7 cm (1.6-2.8 in) long", "https://animaldiversity.org/accounts/Agalychnis_callidryas/"),
        diet=_l("Moths, crickets, other insects", "https://en.wikipedia.org/wiki/Agalychnis_callidryas"),
        status=_l("Least Concern", "https://en.wikipedia.org/wiki/Agalychnis_callidryas"),
        facts=(
            _l("It flashes its bright red eyes to startle predators.",
               "https://en.wikipedia.org/wiki/Agalychnis_callidryas"),
            _l("Its eggs can hatch early to escape a predator.", "https://en.wikipedia.org/wiki/Agalychnis_callidryas"),
            _l("Suction-cup feet help it cling under leaves.", "https://en.wikipedia.org/wiki/Agalychnis_callidryas"),
        ),
        wiki="https://en.wikipedia.org/wiki/Agalychnis_callidryas",
        short="https://w.wiki/3KmX2",
    ),
    "rhinoceros-beetle": Notes(
        scientific="Xylotrupes gideon",
        range=_l("India and Southeast Asia", "https://en.wikipedia.org/wiki/Xylotrupes_gideon"),
        habitat=_l("Rotting logs and plant matter", "https://en.wikipedia.org/wiki/Xylotrupes_gideon"),
        size=_l("3.5-7 cm (1.4-2.8 in) long", "https://en.wikipedia.org/wiki/Xylotrupes_gideon"),
        diet=_l("Adults: fruit and tree bark",
                "https://business.qld.gov.au/industries/farms-fishing-forestry/agriculture/biosecurity/plants/"
                "insects/horticultural/elephant-beetle"),
        status=_l("Not evaluated", "https://api.gbif.org/v1/species/1076376/iucnRedListCategory"),
        facts=(
            _l("It hisses by rubbing its tail end on its wing cases.",
               "https://en.wikipedia.org/wiki/Xylotrupes_gideon"),
            _l("Males use two forked horns to fight rivals.", "https://en.wikipedia.org/wiki/Xylotrupes_gideon"),
        ),
        wiki="https://en.wikipedia.org/wiki/Xylotrupes_gideon",
        short="https://w.wiki/3KmX4",
    ),
    "blue-morpho": Notes(
        scientific="Morpho peleides",
        range=_l("Mexico to Paraguay", "https://ask.ifas.ufl.edu/publication/IN1101"),
        habitat=_l("Forest edges, paths and rivers", "https://ask.ifas.ufl.edu/publication/IN1101"),
        size=_l("Wingspan 13-17 cm (5-6.5 in)", "https://www.floridamuseum.ufl.edu/exhibits/butterflies/blue-morpho/"),
        diet=_l("Rotting fruit and tree sap", "https://ask.ifas.ufl.edu/publication/IN1101"),
        status=_l("Not evaluated", "https://api.gbif.org/v1/species/5133433/iucnRedListCategory"),
        facts=(
            _l("Its blue comes from light, not pigment.", "https://en.wikipedia.org/wiki/Morpho"),
            _l("Unlike most butterflies, it does not drink nectar.", "https://ask.ifas.ufl.edu/publication/IN1101"),
            _l("Eyespots under its wings can startle predators.", "https://ask.ifas.ufl.edu/publication/IN1101"),
        ),
        wiki="https://en.wikipedia.org/wiki/Morpho_peleides",
        short="https://w.wiki/3KmX5",
    ),
    "emerald-tree-boa": Notes(
        scientific="Corallus caninus",
        range=_l("Northern South America", "https://en.wikipedia.org/wiki/Emerald_tree_boa"),
        habitat=_l("Lowland rainforest canopy", "https://animaldiversity.org/accounts/Corallus_caninus/"),
        size=_l("About 1.8 m (6 ft) long", "https://en.wikipedia.org/wiki/Emerald_tree_boa"),
        diet=_l("Mostly small mammals", "https://en.wikipedia.org/wiki/Emerald_tree_boa"),
        status=_l("Least Concern", "https://en.wikipedia.org/wiki/Emerald_tree_boa"),
        facts=(
            _l("Babies are born orange or red, then turn green.", "https://en.wikipedia.org/wiki/Emerald_tree_boa"),
            _l("Heat pits on its lips help it find prey at night.",
               "https://animaldiversity.org/accounts/Corallus_caninus/"),
            _l("It may go several months between meals.", "https://en.wikipedia.org/wiki/Emerald_tree_boa"),
        ),
        wiki="https://en.wikipedia.org/wiki/Emerald_tree_boa",
        short="https://w.wiki/3KmX6",
    ),
    "ocelot": Notes(
        scientific="Leopardus pardalis",
        range=_l("Southwest US to northern Argentina", "https://en.wikipedia.org/wiki/Ocelot"),
        habitat=_l("Forests, mangrove swamps, savannas", "https://en.wikipedia.org/wiki/Ocelot"),
        size=_l("Body 55-100 cm (22-39 in)", "https://en.wikipedia.org/wiki/Ocelot"),
        diet=_l("Small mammals like opossums", "https://en.wikipedia.org/wiki/Ocelot"),
        status=_l("Least Concern", "https://en.wikipedia.org/wiki/Ocelot"),
        facts=(
            _l("Every ocelot has its own coat pattern.", "https://en.wikipedia.org/wiki/Ocelot"),
            _l("Its brown eyes reflect gold when light hits them.", "https://en.wikipedia.org/wiki/Ocelot"),
            _l("It is good at climbing, leaping and swimming.", "https://en.wikipedia.org/wiki/Ocelot"),
        ),
        wiki="https://en.wikipedia.org/wiki/Ocelot",
        short="https://w.wiki/3q4M",
    ),
    "atlas-moth": Notes(
        scientific="Attacus atlas",
        range=_l("South, East and Southeast Asia", "https://en.wikipedia.org/wiki/Attacus_atlas"),
        habitat=_l("Tropical, subtropical rainforest", "https://animaldiversity.org/accounts/Attacus_atlas/"),
        size=_l("Often 25-30 cm (10-12 in) wide", "https://en.wikipedia.org/wiki/Attacus_atlas"),
        diet=_l("Leaves (caterpillars only)", "https://animaldiversity.org/accounts/Attacus_atlas/"),
        status=_l("Not evaluated", "https://en.wikipedia.org/wiki/Attacus_atlas"),
        facts=(
            _l("Its wingtips look like a snake's head.", "https://en.wikipedia.org/wiki/Attacus_atlas"),
            _l("Adults have no working mouth, so they never eat.", "https://en.wikipedia.org/wiki/Attacus_atlas"),
            _l("Males sniff out females from several km away.", "https://en.wikipedia.org/wiki/Attacus_atlas"),
        ),
        wiki="https://en.wikipedia.org/wiki/Attacus_atlas",
        short="https://w.wiki/A2Dh",
    ),
    "jaguar": Notes(
        scientific="Panthera onca",
        range=_l("Southwest US to northern Argentina", "https://en.wikipedia.org/wiki/Jaguar"),
        habitat=_l("Moist forests, wetlands, woodlands", "https://en.wikipedia.org/wiki/Jaguar"),
        size=_l("Body up to 1.85 m (6 ft 1 in)", "https://en.wikipedia.org/wiki/Jaguar"),
        diet=_l("Meat only, such as capybaras", "https://en.wikipedia.org/wiki/Jaguar"),
        status=_l("Near Threatened", "https://en.wikipedia.org/wiki/Jaguar"),
        facts=(
            _l("It is the biggest cat in the Americas.", "https://en.wikipedia.org/wiki/Jaguar"),
            _l("Its bite can pierce a turtle's shell.", "https://en.wikipedia.org/wiki/Jaguar"),
            _l("Jaguars swim well and even hunt in the water.", "https://en.wikipedia.org/wiki/Jaguar"),
        ),
        wiki="https://en.wikipedia.org/wiki/Jaguar",
        short="https://w.wiki/3jN7",
    ),
    "harpy-eagle": Notes(
        scientific="Harpia harpyja",
        range=_l("Southern Mexico to Argentina", "https://en.wikipedia.org/wiki/Harpy_eagle"),
        habitat=_l("Lowland rainforest canopy", "https://en.wikipedia.org/wiki/Harpy_eagle"),
        size=_l("Wingspan up to 2.24 m (88 in)", "https://en.wikipedia.org/wiki/Harpy_eagle"),
        diet=_l("Mostly sloths and monkeys", "https://en.wikipedia.org/wiki/Harpy_eagle"),
        status=_l("Vulnerable", "https://peregrinefund.org/explore-raptors-species/eagles/harpy-eagle"),
        facts=(
            _l("It has the largest talons of any living eagle.", "https://en.wikipedia.org/wiki/Harpy_eagle"),
            _l("It snatches live sloths right off tree branches.", "https://en.wikipedia.org/wiki/Harpy_eagle"),
            _l("Its face feathers may focus sound, like an owl's.", "https://animals.sandiegozoo.org/animals/harpy-eagle"),
        ),
        wiki="https://en.wikipedia.org/wiki/Harpy_eagle",
        short="https://w.wiki/3p55",
    ),
}
