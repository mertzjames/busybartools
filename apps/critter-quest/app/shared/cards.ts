// Journal cards: what each OK press shows on a creature's journal page (docs/DECISIONS.md D16, D17). Pure, so the
// tests can cover it. A card is a title (small font, top line) and a body (tiny font, bottom line, scrolls when
// long). A wide card hides the sprite and centres both lines across the whole screen.
//
// Field notes unlock in three stages as a creature is caught again (TUNING.noteStages, per tier):
//   1: species, range, habitat, fact 1, link   2: size, diet, fact 2   3: status, fact 3

import { TUNING } from "./generated/rainforest.ts";
import type { Creature } from "./types.ts";

export interface Card {
  title: string;
  body: string;
  wide?: boolean;
}

export interface PageState {
  caught: number;
  seen: number;
  photo: boolean; // a photo-tier creature: "photo" instead of "caught"
  total: number; // species caught so far
  count: number; // species in the roster
}

export const FULL_STAGE = 3;

/** How much of the field notes a creature's catch count has unlocked: 0 (none) to FULL_STAGE (complete). */
export function notesStage(c: Creature, caught: number): number {
  const need = (TUNING.noteStages as Record<string, readonly number[]>)[c.rarity] || [1, 2, 3];
  let stage = 0;
  for (let i = 0; i < need.length; i++) if (caught >= need[i]) stage = i + 1;
  return stage;
}

/** Every note in journal order, with the stage that unlocks it. */
function notes(c: Creature): { stage: number; card: Card; word: string }[] {
  const n = c.notes;
  const list = [
    { stage: 1, card: { title: "Species", body: n.scientific }, word: "species" },
    { stage: 1, card: { title: "Range", body: n.range }, word: "range" },
    { stage: 1, card: { title: "Habitat", body: n.habitat }, word: "habitat" },
    { stage: 2, card: { title: "Size", body: n.size }, word: "size" },
    { stage: 2, card: { title: "Diet", body: n.diet }, word: "diet" },
    { stage: 3, card: { title: "Status", body: n.status }, word: "status" },
  ];
  n.facts.forEach(function (f, i) {
    list.push({ stage: i + 1, card: { title: "Fact " + (i + 1) + "/" + n.facts.length, body: f }, word: "fact" });
  });
  return list;
}

/** "its size, diet and a fact": what the stages after `from`, up to `to`, unlock. */
function teaser(c: Creature, from: number, to: number): string {
  const words: string[] = [];
  let facts = 0;
  notes(c).forEach(function (k) {
    if (k.stage > from && k.stage <= to) {
      if (k.word === "fact") facts += 1;
      else words.push(k.word);
    }
  });
  if (facts) words.push(facts === 1 ? "a fact" : facts + " facts");
  const last = words.pop();
  return "its " + (words.length ? words.join(", ") + " and " : "") + last;
}

/** The cards for one journal page. Locked notes are left out; a last card says what the next catch reveals. */
export function journalCards(c: Creature, s: PageState): Card[] {
  const known = s.seen > 0 || s.caught > 0;
  const status = s.caught ? (s.photo ? "photo" : "caught") + " x" + s.caught : s.seen ? "seen" : "not yet seen";
  const cards: Card[] = [{ title: known ? c.name : "???", body: status + "   " + s.total + "/" + s.count }];
  if (!s.caught) {
    if (s.seen) cards.push({ title: c.name, body: (s.photo ? "Photograph" : "Catch") + " it to read its field notes" });
    return cards;
  }
  const stage = notesStage(c, s.caught);
  notes(c).forEach(function (k) {
    if (k.stage <= stage) cards.push(k.card);
  });
  cards.push({ title: "Read more at", body: c.notes.link, wide: true });
  if (stage < FULL_STAGE) {
    const next = notesStage(c, s.caught + 1);
    cards.push({ title: "Next " + (s.photo ? "photo" : "catch"), body: "reveals " + teaser(c, stage, next) });
  }
  return cards;
}

/** The result screen's second line after a catch. */
export function catchLine(c: Creature, caughtBefore: number, caughtAfter: number): string {
  if (!caughtBefore) return "New in your journal";
  const before = notesStage(c, caughtBefore);
  const after = notesStage(c, caughtAfter);
  if (after > before) return after >= FULL_STAGE ? "Notes complete!" : "New field notes!";
  return "Logged x" + caughtAfter;
}

/** The fact shown after a catch: the one this catch unlocked, otherwise one of the unlocked facts in turn. */
export function catchFact(c: Creature, caughtBefore: number, caughtAfter: number): string {
  const facts = c.notes.facts;
  const before = notesStage(c, caughtBefore);
  const after = notesStage(c, caughtAfter);
  for (let i = 0; i < facts.length; i++) if (i + 1 > before && i + 1 <= after) return facts[i];
  const open = Math.max(1, Math.min(facts.length, after));
  return facts[(Math.max(1, caughtAfter) - 1) % open];
}
