import { crewById } from '../data/crew';
import { shipByGrade, type ShipData } from '../data/ships';
import { isSulking } from './crewlife';
import type { SaveData } from './save';

// Changing boats (stefanos: it must always work). A smaller boat has fewer berths, so the hands
// who don't fit wait ashore with your other boats, unpaid, and come back when there is room.

export function berths(ship: ShipData): number {
  return ship.seats - 1;
}

/** Split everyone who works for you into those this ship takes and those who wait ashore. */
function seat(save: SaveData, ship: ShipData): { aboard: string[]; waiting: string[] } {
  const all = [...new Set([...save.crew, ...(save.waiting ?? [])])];
  const picked = new Set<string>();
  const willing = [...all].sort((a, b) => Number(isSulking(save, a)) - Number(isSulking(save, b)));
  const take = (ids: string[], n: number) => {
    for (const id of ids.filter((i) => !picked.has(i)).slice(0, Math.max(0, Math.min(n, berths(ship) - picked.size)))) picked.add(id);
  };
  // The trades she needs come first; a plain rowboat wants a rower.
  for (const [stat, n] of Object.entries(ship.needs ?? { rowing: 1 })) take(willing.filter((id) => crewById(id)?.stat === stat), n);
  take(willing, berths(ship));
  return { aboard: all.filter((id) => picked.has(id)), waiting: all.filter((id) => !picked.has(id)) };
}

/** Sail this boat from now on. Returns the hands who stepped off and those who came back. Changes `save` in place. */
export function takeBoat(save: SaveData, grade: number): { off: string[]; back: string[] } {
  const ship = shipByGrade(grade);
  const { aboard, waiting } = seat(save, ship);
  const off = save.crew.filter((id) => waiting.includes(id));
  const back = aboard.filter((id) => !save.crew.includes(id));
  save.shipGrade = grade;
  save.shipPaid = ship.price;
  save.crew = aboard;
  save.waiting = waiting;
  return { off, back };
}
