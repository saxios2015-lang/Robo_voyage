import { fishById } from '../data/fish';
// The save game lives in localStorage. Landing on an island saves silently.
// New fields get defaults when an older save is loaded, so saves from the first slice still work.

const KEY = 'rowboat-voyage-save-v1';

export interface SaveData {
  /** Last island reached; 0 means still at the starting harbour. */
  islandReached: number;
  coin: number;
  dug: string[];
  capsizes: number;
  /** Current ship grade (1 = dinghy) and what was paid for it, for trade-in. */
  shipGrade: number;
  shipPaid: number;
  /** Hired crew ids (see data/crew.ts). */
  crew: string[];
  /** Fish ids in the hold. A capsize loses the whole hold. */
  hold: string[];
  /** Loot islets already looted, by id. */
  loot: string[];
  /** Torn map pieces found in bottles, by id; each one reveals a dig spot on a later island. */
  maps: string[];
  /** Baited hooks left: a baited cast that would come up empty gets a second roll. */
  bait: number;
  /** Planks left in your boat's hull: damage carries from leg to leg until you mend it (stefanos). Absent = sound. */
  hull?: number;
  /** Fishing gear bought at the tackle shop, kept for good (see data/tackle.ts). */
  gear: string[];
  /** Each hired hand's morale, 0..100 (see systems/crewlife.ts). */
  morale: Record<string, number>;
  /** Food and ale laid in for the crossing under way. */
  provisioned: boolean;
  /** Planks lost on the crossing under way: a rough one sours the crew. */
  crossingHits: number;
  stats: { clams: number; fish: number; coinEarned: number };
}

export function freshSave(): SaveData {
  return {
    islandReached: 0,
    coin: 0,
    dug: [],
    capsizes: 0,
    shipGrade: 1,
    shipPaid: 0,
    crew: [],
    hold: [],
    loot: [],
    maps: [],
    bait: 0,
    gear: [],
    morale: {},
    provisioned: false,
    crossingHits: 0,
    stats: { clams: 0, fish: 0, coinEarned: 0 },
  };
}

export function loadSave(): SaveData | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as Partial<SaveData>;
    const fresh = freshSave();
    return { ...fresh, ...data, stats: { ...fresh.stats, ...(data.stats ?? {}) } };
  } catch {
    return null;
  }
}

export function writeSave(data: SaveData): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // Private mode or storage full: the game still plays, it just won't remember.
  }
}

/** Add earned coin and count it toward the voyage stats. */
/** Throw the cheapest catch in the hold back into the sea. Returns its name, or null if the hold is empty. */
export function throwBackCheapest(data: SaveData): string | null {
  if (data.hold.length === 0) return null;
  let best = 0;
  for (let i = 1; i < data.hold.length; i++) {
    if ((fishById(data.hold[i])?.price ?? 0) < (fishById(data.hold[best])?.price ?? 0)) best = i;
  }
  const [id] = data.hold.splice(best, 1);
  writeSave(data);
  return fishById(id)?.name ?? 'fish';
}

export function earn(data: SaveData, amount: number): void {
  data.coin += amount;
  data.stats.coinEarned += amount;
}

export function clearSave(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
