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

/** Pick which fish bites. `rand` returns 0..1. */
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
