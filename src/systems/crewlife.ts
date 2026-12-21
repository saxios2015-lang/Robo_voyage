import { crewById } from '../data/crew';
import type { SaveData } from './save';

// Crew are people: each hand has a morale from 0 to 100. Pay, food and an easy
// crossing raise it; lost planks, capsizes and empty bellies wear it down. A sulking
// hand (below SULK) won't pull their weight at sea. Nobody leaves over morale
// (stefanos): the only way to lose a hand is not having the coin for their wages
// when you land (see payWages in island.ts).

export const START_MORALE = 70;
/** Below this a hand sulks at sea and doesn't count for their skill. */
export const SULK = 30;
const MISERABLE = 12;

export function moraleOf(save: SaveData, id: string): number {
  return save.morale[id] ?? START_MORALE;
}

/** Every knock to morale lands at half strength, so the crew sour twice as slowly (stefanos). */
const LOSS_RATE = 0.5;

export function adjustMorale(save: SaveData, id: string, by: number): void {
  const d = by < 0 ? by * LOSS_RATE : by;
  save.morale[id] = Math.max(0, Math.min(100, moraleOf(save, id) + d));
}

export function adjustAll(save: SaveData, by: number): void {
  for (const id of save.crew) adjustMorale(save, id, by);
}

export function moodWord(m: number): string {
  return m >= 75 ? 'cheerful' : m >= 50 ? 'content' : m >= SULK ? 'grumbling' : m >= MISERABLE ? 'sulking' : 'miserable';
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
  const low = save.crew.filter((id) => moraleOf(save, id) < SULK).map((id) => crewById(id)?.name);
  if (low.length) out.push(`${low.join(' and ')} ${low.length > 1 ? 'are' : 'is'} sulking. A round at the tavern would help.`);
  return out;
}
