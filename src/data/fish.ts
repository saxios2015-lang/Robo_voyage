// Fish types. Each sells for the same price at every island's market (stefanos decided).
// Common fish bite near islands; rarer, pricier fish in open water, storms and later legs.

export interface FishData {
  id: string;
  name: string;
  price: number;
  /** Where it bites: 'island' (dock or beach), 'sea' (open water), or both. */
  where: ('island' | 'sea')[];
  /** First leg it can appear on (islands count as the leg that ended there). */
  minLeg: number;
  /** Relative chance among the fish allowed here. */
  weight: number;
  /** 1 is easy, 3 is hard: the fish darts faster and the green zone is smaller. */
  fight: 1 | 2 | 3;
  /** Only bites during a storm. */
  storm?: boolean;
  colour: string;
}

export const FISH: FishData[] = [
  // What a cast can bring up now (odds are in CATCH_ODDS below).
  { id: 'smallfish', name: 'Small fish', price: 3, where: ['island', 'sea'], minLeg: 1, weight: 0, fight: 1, colour: '#a3a7b0' },
  { id: 'crab', name: 'Crab', price: 5, where: ['island', 'sea'], minLeg: 1, weight: 0, fight: 1, colour: '#c8462e' },
  { id: 'bass', name: 'Striped bass', price: 20, where: ['island', 'sea'], minLeg: 1, weight: 0, fight: 2, colour: '#7d8a6a' },
  // Older catches, kept so the market still buys them from saved holds.
  { id: 'sardine', name: 'Sardine', price: 3, where: ['island', 'sea'], minLeg: 1, weight: 10, fight: 1, colour: '#a3a7b0' },
  { id: 'mackerel', name: 'Mackerel', price: 6, where: ['island', 'sea'], minLeg: 1, weight: 7, fight: 1, colour: '#3f7fae' },
  { id: 'bream', name: 'Sea bream', price: 9, where: ['island'], minLeg: 1, weight: 4, fight: 2, colour: '#e8cf8e' },
  { id: 'snapper', name: 'Red snapper', price: 16, where: ['sea'], minLeg: 1, weight: 5, fight: 2, colour: '#e0413a' },
  { id: 'tuna', name: 'Bluefin tuna', price: 35, where: ['sea'], minLeg: 2, weight: 2, fight: 3, colour: '#1f4a74' },
  { id: 'stormfish', name: 'Storm eel', price: 55, where: ['sea'], minLeg: 2, weight: 3, fight: 3, storm: true, colour: '#d8eef5' },
  { id: 'goldfin', name: 'Goldfin', price: 90, where: ['sea'], minLeg: 3, weight: 0.6, fight: 3, colour: '#ffd34d' },
];

export function fishById(id: string): FishData | undefined {
  return FISH.find((f) => f.id === id);
}

/**
 * What one cast brings up (stefanos's odds): 30% nothing, 20% a small fish,
 * 24% a crab, 20% a striped bass, 5% a big tuna, 1% a shark that hurts you.
 */
export const CATCH_ODDS: { catch: string | null; chance: number }[] = [
  { catch: null, chance: 0.3 },
  { catch: 'smallfish', chance: 0.2 },
  { catch: 'crab', chance: 0.24 },
  { catch: 'bass', chance: 0.2 },
  { catch: 'tuna', chance: 0.05 },
  { catch: 'shark', chance: 0.01 },
];

/**
 * Near an island (on it, or in the shallows around it) crabs, small fish and the
 * odd striped bass bite (stefanos: bass 10% in the shallows); tuna and sharks live
 * out in the open ocean, and their share becomes nothing.
 */
export const SHALLOWS_ODDS: { catch: string | null; chance: number }[] = [
  { catch: null, chance: 0.36 },
  { catch: 'smallfish', chance: 0.25 },
  { catch: 'crab', chance: 0.29 },
  { catch: 'bass', chance: 0.1 },
];

export type Catch = FishData | 'shark' | null;

export function rollCatch(where: 'island' | 'sea' = 'sea', rand: () => number = Math.random, gear: string[] = []): Catch {
  let r = rand();
  let got: Catch = null;
  for (const o of where === 'island' ? SHALLOWS_ODDS : CATCH_ODDS) {
    r -= o.chance;
    if (r < 0) {
      got = o.catch === 'shark' ? 'shark' : o.catch ? fishById(o.catch)! : null;
      break;
    }
  }
  // Iron hooks: a bite that would have slipped off sometimes holds (a second roll on 40% of empties).
  if (got === null && gear.includes('hooks') && rand() < 0.4) return rollCatch(where, rand, gear.filter((g) => g !== 'hooks'));
  // A feathered lure in open water: big fish come to it instead of small fry.
  if (where === 'sea' && gear.includes('lure') && got !== null && got !== 'shark' && got.id === 'smallfish') {
    const u = rand();
    if (u < 0.3) return fishById('bass')!;
    if (u < 0.36) return fishById('tuna')!;
  }
  // A silver lure (a reward for a delivered request): at sea, crabs and small fry give way to big fish.
  if (where === 'sea' && gear.includes('silverlure') && got !== null && got !== 'shark' && (got.id === 'smallfish' || got.id === 'crab')) {
    const u = rand();
    if (u < 0.12) return fishById('tuna')!;
    if (u < 0.4) return fishById('bass')!;
  }
  return got;
}

/** Pick which fish bites (older weighted table, no longer used for casts). `rand` returns 0..1. */
export function rollFish(where: 'island' | 'sea', leg: number, storm: boolean, rand: () => number = Math.random): FishData {
  const pool = FISH.filter((f) => f.where.includes(where) && f.minLeg <= leg && (!f.storm || storm));
  const total = pool.reduce((s, f) => s + f.weight * (storm && f.storm ? 3 : 1), 0);
  let r = rand() * total;
  for (const f of pool) {
    r -= f.weight * (storm && f.storm ? 3 : 1);
    if (r <= 0) return f;
  }
  return pool[0];
}
