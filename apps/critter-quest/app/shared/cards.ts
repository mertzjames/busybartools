// Journal cards: what each OK press shows on a creature's journal page (docs/DECISIONS.md D16). Pure, so the tests
// can cover it. A card is a title (small font, top line) and a body (tiny font, bottom line, scrolls when long).

import type { Creature } from "./types.ts";

export interface Card {
  title: string;
  body: string;
}

export interface PageState {
  caught: number;
  seen: number;
  photo: boolean; // a photo-tier creature: "photo" instead of "caught"
  total: number; // species caught so far
  count: number; // species in the roster
}

/** The cards for one journal page. A creature's field notes unlock when it is first caught or photographed. */
export function journalCards(c: Creature, s: PageState): Card[] {
  const known = s.seen > 0 || s.caught > 0;
  const status = s.caught ? (s.photo ? "photo" : "caught") + " x" + s.caught : s.seen ? "seen" : "not yet seen";
  const cards: Card[] = [{ title: known ? c.name : "???", body: status + "   " + s.total + "/" + s.count }];
  if (!s.caught) {
    if (s.seen) cards.push({ title: c.name, body: (s.photo ? "Photograph" : "Catch") + " it to read its field notes" });
    return cards;
  }
  const n = c.notes;
  cards.push(
    { title: "Species", body: n.scientific },
    { title: "Range", body: n.range },
    { title: "Habitat", body: n.habitat },
    { title: "Size", body: n.size },
    { title: "Diet", body: n.diet },
    { title: "Status", body: n.status },
  );
  n.facts.forEach(function (f, i) {
    cards.push({ title: "Fact " + (i + 1) + "/" + n.facts.length, body: f });
  });
  cards.push({ title: "Read more", body: n.link });
  return cards;
}

/** The fact shown after a catch: it changes with each catch, so repeat catches teach something new. */
export function catchFact(c: Creature, timesCaught: number): string {
  const facts = c.notes.facts;
  return facts[(Math.max(1, timesCaught) - 1) % facts.length];
}
