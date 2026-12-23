import type { CrewStat } from '../data/crew';
import type { ShipData } from '../data/ships';

/** With one sailor of the many she needs, this share of her sail speed; it climbs to all of it with a full crew. */
const ONE_HAND = 0.4;
/** With the sails down, each pull on the oars counts this much; with them up it counts whole. */
export const OARS_UNDER_SAIL = 0.5;

export interface Drive {
  /** Hands short of what she needs. */
  missing: number;
  /** Multiplies every pull on the oars, before the hired rowers' share. */
  speedMul: number;
  /** Multiplies every pull on the oars: the hired rowers pull with you. */
  rowMul: number;
  /** Speed under sail (px/s); 0 with no sailor to work the sails. */
  sail: number;
}

/** What drives a ship with these hands working (not the ones sulking or in the water). */
export function driveOf(ship: ShipData, working: CrewStat[]): Drive {
  const count = (k: string) => working.filter((x) => x === k).length;
  // Every hand short of what she needs makes her slower and slower to answer the oars.
  const missing = Object.entries(ship.needs ?? {}).reduce((n, [k, want]) => n + Math.max(0, want - count(k)), 0);
  const sailors = count('sailing');
  const wantSailors = ship.needs?.sailing ?? 1;
  return {
    missing,
    // 10% slower for each missing hand (stefanos).
    speedMul: (1 + (ship.speed - 1) * 0.5) * Math.pow(0.9, missing),
    // Oars count for less on a big ship (the ones with a wheel, not the oared boats).
    rowMul: 1 + (ship.oars ? 0.22 : 0.1) * count('rowing'),
    // It takes a sailor to work the sails at all, and all the sailors she needs to get the most
    // from them. Other missing hands slow her as they do under oars.
    sail: sailors > 0 ? (ship.sailSpeed ?? 0) * (ONE_HAND + (1 - ONE_HAND) * Math.min(1, sailors / wantSailors)) * Math.pow(0.9, missing - Math.max(0, wantSailors - sailors)) : 0,
  };
}

/** Top speed (px/s) without a burst. `oars`: the speed of the cock-boat, rowed as well as can be. */
function topSpeed(d: Drive, oars: number): number {
  const row = oars * d.speedMul * d.rowMul;
  return d.sail > 0 ? Math.max(row, d.sail + row * OARS_UNDER_SAIL) : row;
}

/**
 * The top speed she can reach now, as a percent of what she could do with every hand she needs
 * and everyone you've hired at work (stefanos). Currents, kelp and bursts don't come into it.
 */
export function topSpeedPercent(ship: ShipData, hired: CrewStat[], working: CrewStat[], oars: number): number {
  const needed = Object.entries(ship.needs ?? {}).flatMap(([k, n]) => Array<CrewStat>(n).fill(k as CrewStat));
  const best = Math.max(topSpeed(driveOf(ship, needed), oars), topSpeed(driveOf(ship, hired), oars));
  return Math.round((100 * topSpeed(driveOf(ship, working), oars)) / best);
}
