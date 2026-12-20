// Message trades (stefanos): some bottles hold a request from island folk, "bring
// me a tuna" and the like. Deliver the fish to the fishmonger on that island and
// you're paid well, or now and then given a rare lure.
import { fishById } from './fish';
import { ISLANDS } from './islands';

export interface FishRequest {
  id: string;
  /** Who wrote it. */
  from: string;
  island: number;
  fish: string;
  coin: number;
  /** Pays in a rare silver lure instead of coin. */
  lure?: boolean;
}

const WRITERS = [
  'Brother Colm',
  'Old Maud the net-mender',
  'Widow Agatha',
  'Hamo the cooper',
  'Mother Ysolde',
  'Gilbert the reeve',
  'Little Petronella',
  'Father Anselm',
  'Edith of the salt pans',
  'Roger Longbeard',
];

const WANTS: { fish: string; pay: number; why: string }[] = [
  { fish: 'crab', pay: 18, why: 'for a crab pottage' },
  { fish: 'smallfish', pay: 12, why: 'to bait my lines' },
  { fish: 'bass', pay: 55, why: 'for my daughter\'s wedding feast' },
  { fish: 'tuna', pay: 110, why: 'for the abbot\'s table on the feast day' },
];

/** Write a new request from someone on an island at or just beyond `near`. */
export function newRequest(near: number, rand = Math.random): FishRequest {
  const ids = ISLANDS.map((i) => i.id).filter((id) => id >= near && id <= near + 2);
  const island = ids[Math.floor(rand() * ids.length)] ?? near;
  const r = rand();
  const want = r < 0.25 ? WANTS[0] : r < 0.45 ? WANTS[1] : r < 0.8 ? WANTS[2] : WANTS[3];
  return {
    id: `req-${Date.now().toString(36)}-${Math.floor(rand() * 1e6).toString(36)}`,
    from: WRITERS[Math.floor(rand() * WRITERS.length)],
    island,
    fish: want.fish,
    coin: want.pay,
    lure: want.fish !== 'smallfish' && want.fish !== 'crab' && rand() < 0.35,
  };
}

/** The note as written, for the banner and the log. */
export function requestText(q: FishRequest): string {
  const isle = ISLANDS.find((i) => i.id === q.island)?.name ?? 'an island';
  const fish = (fishById(q.fish)?.name ?? q.fish).toLowerCase();
  const why = WANTS.find((w) => w.fish === q.fish)?.why ?? '';
  const pay = q.lure ? 'a silver lure' : `${q.coin} coin`;
  return `${q.from} of ${isle} wants a ${fish} ${why}. Pays ${pay}.`;
}

/** Most requests you can carry at once; more bottles just hold old letters. */
export const MAX_REQUESTS = 3;
