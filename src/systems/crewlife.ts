import { crewById } from '../data/crew';
import type { SaveData } from './save';

// Crew are people: each hand has a morale from 0 to 100. Pay, food and an easy
// crossing raise it; lost planks, capsizes and empty bellies wear it down. A sulking
// hand (below SULK) won't pull their weight at sea, a miserable one walks off when
// you land, and if the whole crew is fed up they mutiny and take some of your coin.

export const START_MORALE = 70;
/** Below this a hand sulks at sea and doesn't count for their skill. */
export const SULK = 30;
const DESERT = 12;
const MUTINY = 25;

export function moraleOf(save: SaveData, id: string): number {
  return save.morale[id] ?? START_MORALE;
}

export function adjustMorale(save: SaveData, id: string, by: number): void {
  save.morale[id] = Math.max(0, Math.min(100, moraleOf(save, id) + by));
}

export function adjustAll(save: SaveData, by: number): void {
  for (const id of save.crew) adjustMorale(save, id, by);
}

export function moodWord(m: number): string {
  return m >= 75 ? 'cheerful' : m >= 50 ? 'content' : m >= SULK ? 'grumbling' : m >= DESERT ? 'sulking' : 'mutinous';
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
  // A fed-up crew acts together.
  if (save.crew.length >= 2 && averageMorale(save) < MUTINY) {
    const take = Math.floor(save.coin * 0.25);
    save.coin -= take;
    out.push(`Mutiny! Your crew seized ${take} coin from your purse and walked off together.`);
    for (const id of save.crew) delete save.morale[id];
    save.crew = [];
    return out;
  }
  const gone = save.crew.filter((id) => moraleOf(save, id) < DESERT);
  for (const id of gone) {
    out.push(`${crewById(id)?.name ?? 'A hand'} has had enough and walks off down the beach.`);
    delete save.morale[id];
  }
  save.crew = save.crew.filter((id) => !gone.includes(id));
  const low = save.crew.filter((id) => moraleOf(save, id) < SULK).map((id) => crewById(id)?.name);
  if (low.length) out.push(`${low.join(' and ')} ${low.length > 1 ? 'are' : 'is'} sulking. A round at the tavern would help.`);
  return out;
}
