import { crewById, temperOf } from '../data/crew';
import type { SaveData } from './save';

// Crew are people: each hand has a morale from 0 to 100. Pay, food and an easy
// crossing raise it; lost planks, capsizes and empty bellies wear it down. How much of
// each a hand feels, and how low they go before they sulk, is their own temper (see
// TEMPERS in data/crew.ts). A sulking hand won't pull their weight at sea. Nobody leaves over morale
// (stefanos): the only way to lose a hand is not having the coin for their wages
// when you land (see payWages in island.ts).

export const START_MORALE = 70;

export function moraleOf(save: SaveData, id: string): number {
  return save.morale[id] ?? START_MORALE;
}

/** A sulking hand sits there at sea and doesn't count for their skill. */
export function isSulking(save: SaveData, id: string): boolean {
  return moraleOf(save, id) < temperOf(id).sulk;
}

/** Lift or knock a hand's morale, by as much of it as their temper lets through. */
export function adjustMorale(save: SaveData, id: string, by: number): void {
  const t = temperOf(id);
  const d = by * (by < 0 ? t.loss : t.gain);
  save.morale[id] = Math.max(0, Math.min(100, moraleOf(save, id) + d));
}

export function adjustAll(save: SaveData, by: number): void {
  for (const id of save.crew) adjustMorale(save, id, by);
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
