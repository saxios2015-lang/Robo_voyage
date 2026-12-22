import { CREW, type CrewStat } from '../data/crew';
import { fishById } from '../data/fish';
import { ISLANDS } from '../data/islands';
import { shipByGrade } from '../data/ships';
import type { Escort } from '../data/escorts';
import type { FishRequest } from '../data/requests';
import type { Omens } from '../data/forecast';
import type { Contest } from '../data/pastimes';
import { freshJournal, type Journal } from './journal';
// The save game lives in localStorage. Landing on an island saves silently.
// New fields get defaults when an older save is loaded, so saves from the first slice still work.

const KEY = 'rowboat-voyage-save-v1';

/** Where a save made on the water puts you back. */
export interface SeaSpot {
  leg: number;
  x: number;
  y: number;
  heading: number;
  sails: boolean;
  /** Rowed out from the leg's island rather than crossing to it: to fish, on the treasure quest, or on an excursion. */
  outing?: 'fish' | 'quest' | 'trip';
  /** The excursion's id. */
  trip?: string;
  /** Quest or excursion: heading home again. */
  home?: boolean;
  /** Chance encounters still to come on this crossing. */
  omens?: Omens;
  /** A letter in a bottle still adrift. */
  letter?: { x: number; y: number };
  /** Where each escort ship was, in the order of SaveData.escorts, leaving out any that are lost. */
  escorts?: { x: number; y: number }[];
}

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
  /** Every boat you own, by grade (stefanos: choose which of your boats to sail). Absent = just shipGrade. */
  owned?: number[];
  /** Planks left in each boat laid up on the beach, by grade (absent = sound). */
  hulls?: Record<number, number>;
  /** Up to two armed ships that sail with you (see data/escorts.ts). Absent = none. */
  escorts?: Escort[];
  /** Dog treats for Penny (tackle shop; T gives her one). Absent = the 3 every voyage starts with. */
  treats?: number;
  /** Fishing gear bought at the tackle shop, kept for good (see data/tackle.ts). */
  gear: string[];
  /** Each hired hand's morale, 0..100 (see systems/crewlife.ts). */
  morale: Record<string, number>;
  /** Food and ale laid in for the crossing under way. */
  provisioned: boolean;
  /** Planks lost on the crossing under way: a rough one sours the crew. */
  crossingHits: number;
  stats: { clams: number; fish: number; coinEarned: number };
  /** The captain's log: catches, close calls and other deeds (see systems/journal.ts). */
  journal: Journal;
  /** Requests from island folk found in bottles, waiting to be delivered (see data/requests.ts). */
  requests: FishRequest[];
  /** The next crossing's chance encounters, if the tavern forecaster has foretold them. */
  omens?: Omens;
  /** The hermit's charms, by id: how many of each you carry. */
  charms?: Record<string, number>;
  /** Excursions (data/excursions.ts): 'got' = the prize is in the boat, 'done' = handed over and paid. */
  trips?: Record<string, 'got' | 'done'>;
  /** A fishing contest under way. */
  contest?: Contest | null;
  /** Climbed the lighthouse here: the chart shows more of this leg's crossing. */
  lighthouse?: number;
  /** Paid off Ricky's tavern tab. */
  rickyTab?: boolean;
  /** Coin given to Ricky the beggar, for his complaints to keep count. */
  rickyGiven?: number;
  /** Saved at sea: Continue goes back here instead of to the island. Gone once you land or sink. */
  sea?: SeaSpot;
  /** Set once the hands lost to the old morale walk-offs have been given back (see restoreLostCrew). */
  crewRestored?: boolean;
  /** One-time coin gifts already paid into this save (see COIN_GRANTS). */
  grants?: string[];
}

/** One-time coin gifts stefanos asked for, paid once into an existing save on load. */
const COIN_GRANTS: { id: string; coin: number }[] = [
  { id: 'gift-500-dec20', coin: 500 },
  // stefanos then asked for 600 in all: the 100 more on top.
  { id: 'gift-100-dec20', coin: 100 },
  { id: 'gift-500-dec21', coin: 500 },
];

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
    treats: 3,
    gear: [],
    morale: {},
    provisioned: false,
    crossingHits: 0,
    stats: { clams: 0, fish: 0, coinEarned: 0 },
    crewRestored: true,
    grants: [...COIN_GRANTS.map((g) => g.id), ...HAND_GRANTS.map(([id]) => id), STARTER_GRANT, HULK_DOWN],
    journal: freshJournal(),
    requests: [],
  };
}

export function loadSave(): SaveData | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as Partial<SaveData>;
    const fresh = freshSave();
    const save: SaveData = { ...fresh, ...data, crewRestored: data.crewRestored ?? false, stats: { ...fresh.stats, ...(data.stats ?? {}) }, journal: { ...fresh.journal, ...(data.journal ?? {}) } };
    tradeCurrach(save);
    if (!save.grants?.includes(HULK_DOWN)) {
      moveHulkDown(save);
      save.grants = [...(save.grants ?? []), HULK_DOWN];
      store(save);
    }
    if (!save.owned?.includes(save.shipGrade)) save.owned = [...(save.owned ?? []), save.shipGrade];
    // Boats bought before boat ownership (PR 40) replaced the old one: give the starter
    // cock-boat back once, so it shows under "Your boats" (stefanos).
    if (!save.grants?.includes(STARTER_GRANT)) {
      if (!save.owned!.includes(1)) save.owned = [1, ...save.owned!];
      save.grants = [...(save.grants ?? []), STARTER_GRANT];
      store(save);
    }
    if (!save.crewRestored) {
      restoreLostCrew(save);
      store(save);
    }
    const given = save.grants ?? [];
    const due = COIN_GRANTS.filter((g) => !given.includes(g.id));
    if (due.length) {
      for (const g of due) save.coin += g.coin;
      save.grants = [...given, ...due.map((g) => g.id)];
      store(save);
    }
    // stefanos asked for his rower and then his sailor back (Dec 20). Each stays pending until a seat is free.
    for (const [id, stat] of HAND_GRANTS) {
      if (!save.grants?.includes(id) && giveHand(save, stat)) {
        save.grants = [...(save.grants ?? []), id];
        store(save);
      }
    }
    return save;
  } catch {
    return null;
  }
}

/** The currach (grade 3) is gone: whoever had one gets a sailing coble, or her price if they own a coble too. */
function tradeCurrach(save: SaveData): void {
  if (save.shipGrade !== 3 && !save.owned?.includes(3)) return;
  const { [3]: planks, ...hulls } = save.hulls ?? {};
  const hasCoble = !!save.owned?.includes(4);
  if (hasCoble) save.coin += 260;
  // Damage carries over: she is as many planks short as the currach was.
  else if (save.shipGrade !== 3 && planks !== undefined) hulls[4] = planks + 1;
  if (save.shipGrade === 3) {
    if (hasCoble) save.hull = hulls[4];
    else if (save.hull !== undefined) save.hull += 1;
    delete hulls[4];
    save.shipGrade = 4;
  }
  save.hulls = hulls;
  save.owned = [...new Set((save.owned ?? []).map((g) => (g === 3 ? 4 : g)))];
  store(save);
}

const HULK_DOWN = 'hulk-below-cog-dec21';

/**
 * The Hulk was too good (stefanos), so she and the Cog traded places: Hulk is grade 6 now and Cog
 * grade 7. Everyone keeps the ship they own by name. The whole crew stays aboard even if she has
 * fewer berths than before; no new hand can sign on until there is a free one.
 */
function moveHulkDown(save: SaveData): void {
  const moved = (g: number) => (g === 6 ? 7 : g === 7 ? 6 : g);
  // A sound ship stays sound. The Hulk has 3 planks fewer than she had, the Cog 3 more.
  const planks = (was: number, left: number) => {
    const max = shipByGrade(moved(was)).hull;
    return Math.min(max, left + Math.max(0, max - shipByGrade(was).hull));
  };
  if (moved(save.shipGrade) !== save.shipGrade) {
    if (save.hull !== undefined) save.hull = planks(save.shipGrade, save.hull);
    save.shipGrade = moved(save.shipGrade);
    save.shipPaid = shipByGrade(save.shipGrade).price;
  }
  if (save.owned) save.owned = save.owned.map(moved);
  if (save.hulls) save.hulls = Object.fromEntries(Object.entries(save.hulls).map(([g, left]) => [moved(+g), moved(+g) === +g ? left : planks(+g, left)]));
}

const STARTER_GRANT = 'starter-boat-dec20';

const HAND_GRANTS: [string, CrewStat][] = [
  ['rower-dec20', 'rowing'],
  ['sailor-dec20', 'sailing'],
];

/** Seat the best hand of this kind from the taverns already reached, free. False if no seat or no such hand. */
function giveHand(save: SaveData, stat: CrewStat): boolean {
  const seats = Math.max(0, (shipByGrade(save.shipGrade)?.seats ?? 1) - 1);
  // Already has one (rehired or given back): nothing to give, mark it done.
  if (save.crew.some((id) => CREW.find((c) => c.id === id)?.stat === stat)) return true;
  if (save.crew.length >= seats) return false;
  const reached = ISLANDS.filter((i) => i.id <= save.islandReached).flatMap((i) => i.tavern);
  const pick = CREW.filter((c) => c.stat === stat && reached.includes(c.id) && !save.crew.includes(c.id)).sort((a, b) => b.fee - a.fee)[0];
  if (!pick) return false;
  save.crew.push(pick.id);
  return true;
}

/**
 * One-time fix for saves from before crew stopped walking off over morale
 * (stefanos lost a sailor and a rower to it). The old code kept no record of who
 * left, so give back a sailor and a rower if the crew has none: the best hand of
 * each from the taverns of islands already reached, free, as far as the boat seats.
 */
function restoreLostCrew(save: SaveData): void {
  save.crewRestored = true;
  if (save.islandReached < 2) return;
  const seats = Math.max(0, (shipByGrade(save.shipGrade)?.seats ?? 1) - 1);
  const reached = ISLANDS.filter((i) => i.id <= save.islandReached).flatMap((i) => i.tavern);
  for (const stat of ['sailing', 'rowing'] as CrewStat[]) {
    if (save.crew.length >= seats) break;
    if (save.crew.some((id) => CREW.find((c) => c.id === id)?.stat === stat)) continue;
    const pick = CREW.filter((c) => c.stat === stat && reached.includes(c.id) && !save.crew.includes(c.id)).sort((a, b) => b.fee - a.fee)[0];
    if (pick) save.crew.push(pick.id);
  }
}

/** Put the save in the browser. True if that changed anything. */
function store(data: SaveData): boolean {
  try {
    const raw = JSON.stringify(data);
    if (raw === localStorage.getItem(KEY)) return false;
    localStorage.setItem(KEY, raw);
    return true;
  } catch {
    // Private mode or storage full: the game still plays, it just won't remember.
    return false;
  }
}

let saved: () => void = () => {};
/** Called whenever play changes the save (not for the upgrades loadSave makes to an old one). */
export function onSaved(fn: () => void): void {
  saved = fn;
}

export function writeSave(data: SaveData): void {
  if (store(data)) saved();
}

/** Swap in a save from elsewhere (see systems/cloud.ts). */
export function replaceSave(data: SaveData): void {
  store(data);
}

/** The save exactly as stored, or null. */
export function rawSave(): string | null {
  try {
    return localStorage.getItem(KEY);
  } catch {
    return null;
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
