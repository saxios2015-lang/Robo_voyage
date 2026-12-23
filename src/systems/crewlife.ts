import { crewById, temperOf } from '../data/crew';
import { STAT_NAME } from '../data/ships';
import type { SaveData } from './save';

// Crew are people: each hand has a morale from 0 to 100. Pay, food and an easy
// crossing raise it; lost planks and empty bellies wear it down. Sinking undoes the trip, mood and all. How much of
// each a hand feels, and how low they go before they sulk, is their own temper (see
// TEMPERS in data/crew.ts). A sulking hand won't pull their weight at sea. Nobody leaves over morale
// (stefanos): the only way to lose a hand is not having the coin for their wages
// when you land (see payWages in island.ts).

export const START_MORALE = 70;
/** Ale for one hand: what it costs and how much it lifts them, whether bought singly or as a round for all. */
export const DRINK_COST = 2;
export const DRINK_LIFT = 15;

export function moraleOf(save: SaveData, id: string): number {
  return save.morale[id] ?? START_MORALE;
}

/** A sulking hand sits there at sea and doesn't count for their skill. */
export function isSulking(save: SaveData, id: string): boolean {
  return moraleOf(save, id) < temperOf(id).sulk;
}

/** "Sergio the helmsman is sulking and won't work", or '' if every one of these hands is willing. */
export function sulkText(save: SaveData, ids: string[]): string {
  const who = ids
    .filter((id) => isSulking(save, id))
    .map((id) => crewById(id))
    .filter((c) => !!c)
    .map((c) => `${c.name} the ${STAT_NAME[c.stat][0]}`);
  if (!who.length) return '';
  const list = who.length > 1 ? `${who.slice(0, -1).join(', ')} and ${who[who.length - 1]}` : who[0];
  return `${list} ${who.length > 1 ? 'are' : 'is'} sulking and won't work`;
}

/** Lift or knock a hand's morale, by as much of it as their temper lets through. */
export function adjustMorale(save: SaveData, id: string, by: number): void {
  const t = temperOf(id);
  const d = by * (by < 0 ? t.loss : t.gain);
  save.morale[id] = Math.max(0, Math.min(100, moraleOf(save, id) + d));
}

/** Stand one hand a drink (stefanos). Changes `save` in place and returns what to tell the player, or null if the coin isn't there. */
export function buyDrink(save: SaveData, id: string): string | null {
  const c = crewById(id);
  if (!c || save.coin < DRINK_COST) return null;
  const sulked = isSulking(save, id);
  save.coin -= DRINK_COST;
  adjustMorale(save, id, DRINK_LIFT);
  if (isSulking(save, id)) return `${c.name} drinks up, but is still sulking. Another might do it.`;
  return sulked ? `${c.name} cheers up and is ready to work again.` : `${c.name} raises the cup to you.`;
}

export function adjustAll(save: SaveData, by: number): void {
  for (const id of save.crew) adjustMorale(save, id, by);
}

/** Remember the crew's mood as a trip sets out. Changes `save` in place. */
export function noteMood(save: SaveData): void {
  save.setOut = { morale: { ...save.morale }, hits: save.crossingHits };
}

/**
 * The trip is undone, by sinking or turning back: the crew feel as they did when it set out, and
 * its lost planks don't count against you (stefanos). Moods from a save without a note stay as they are.
 */
export function resetMood(save: SaveData): void {
  if (!save.setOut) return;
  save.morale = { ...save.setOut.morale };
  save.crossingHits = save.setOut.hits;
}

export function moodWord(save: SaveData, id: string): string {
  const m = moraleOf(save, id);
  const { sulk } = temperOf(id);
  return m >= 75 ? 'cheerful' : m >= 50 ? 'content' : m >= sulk ? 'grumbling' : m >= sulk * 0.4 ? 'sulking' : 'miserable';
}

export function averageMorale(save: SaveData): number {
  if (save.crew.length === 0) return 100;
  return save.crew.reduce((s, id) => s + moraleOf(save, id), 0) / save.crew.length;
}

/**
 * The crew's mood after a crossing, once wages are paid. Returns what happened,
 * one sentence per event, for the landing message. Changes `save` in place.
 */
export function crewLanding(save: SaveData): string[] {
  const out: string[] = [];
  if (save.crew.length === 0) {
    save.provisioned = false;
    save.crossingHits = 0;
    return out;
  }
  if (save.provisioned) adjustAll(save, 4);
  else {
    adjustAll(save, -12);
    out.push('The crew went hungry on the crossing. Buy provisions at the tavern before you sail.');
  }
  if (save.crossingHits === 0) adjustAll(save, 6);
  save.provisioned = false;
  save.crossingHits = 0;
  const low = save.crew.filter((id) => isSulking(save, id)).map((id) => crewById(id)?.name);
  if (low.length) out.push(`${low.join(' and ')} ${low.length > 1 ? 'are' : 'is'} sulking. A round at the tavern would help.`);
  return out;
}
