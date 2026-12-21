import type { CrewStat } from './crew';

// The ship grades, smallest to largest. Numbers are starting values for playtesting.
// Speed is relative to the dinghy rowed well (1.0).

export interface ShipData {
  grade: number;
  name: string;
  /** Seats include the player, so crew can be at most seats - 1. */
  seats: number;
  minCrew: number;
  /** Top speed multiplier at full rhythm (with a full crew of rowers for oar boats). */
  speed: number;
  hull: number;
  price: number;
  /** Fish the hold can carry. */
  hold: number;
  oars: boolean;
  sail: boolean;
  /**
   * Top speed under sail alone (map px/s) with every sailor she needs. It never depends on
   * the wind: sails down always push her the way she points (stefanos).
   */
  sailSpeed?: number;
  /** Texture key used at sea and on the beach. */
  texture: string;
  blurb: string;
  /** Hands she needs to sail well. Short-handed she is slow, and a missing sailor leaves the sail furled. */
  needs?: Partial<Record<CrewStat, number>>;
  /** Guns along each side (they fire a broadside with G). */
  guns?: number;
}

export const SHIPS: ShipData[] = [
  // Boats someone could really have had around 1400, each bigger than the last (stefanos).
  { grade: 1, name: 'Cock-boat', seats: 1, minCrew: 0, speed: 1.0, hull: 4, price: 0, hold: 3, oars: true, sail: false, texture: 'ship-1', blurb: 'Your ship\'s little boat. One pair of oars.' },
  // With a hired rower (+22%) she goes 1.3x the cock-boat (stefanos); alone, about 1.07x.
  { grade: 2, name: 'Two-seat rowboat', seats: 2, minCrew: 0, speed: 1.13, hull: 5, price: 120, hold: 6, oars: true, sail: false, texture: 'ship-2', blurb: 'Clinker-built, room for one hired rower.' },
  // Grade 3 was the currach, dropped by stefanos. Grades are in saves and sea ratings, so the number stays free.
  { grade: 4, name: 'Sailing coble', seats: 3, minCrew: 0, speed: 2.2, hull: 7, price: 450, hold: 12, oars: true, sail: true, sailSpeed: 34, texture: 'ship-4', blurb: 'A clinker fishing boat with a square sail. She needs a sailor to set it.', needs: { sailing: 1 } },
  { grade: 5, name: 'Balinger', seats: 5, minCrew: 0, speed: 2.6, hull: 8, price: 900, hold: 16, oars: true, sail: true, sailSpeed: 41, texture: 'ship-5', blurb: 'A long oared coaster with a square sail. Two rowers and a sailor at least; a helmsman holds her steady.', needs: { rowing: 2, sailing: 1 } },
  { grade: 6, name: 'Hulk', seats: 7, minCrew: 3, speed: 2.8, hull: 12, price: 1800, hold: 28, oars: false, sail: true, sailSpeed: 62, texture: 'ship-6', blurb: 'Your first real ship: a round green trader with two masts, a wheel and a deep hold. Shrugs off waves.', needs: { sailing: 2, helm: 1 } },
  { grade: 7, name: 'Cog', seats: 9, minCrew: 4, speed: 3.3, hull: 15, price: 3000, hold: 38, oars: false, sail: true, sailSpeed: 70, texture: 'ship-7', blurb: 'A big, broad ship with one towering striped sail, fighting castles fore and aft, and two guns a side.', guns: 2, needs: { sailing: 3, helm: 1, carpenter: 1 } },
  { grade: 8, name: 'Carrack', seats: 12, minCrew: 6, speed: 4.0, hull: 20, price: 5500, hold: 50, oars: false, sail: true, sailSpeed: 82, texture: 'ship-8', blurb: 'The newest kind of ship: three masts, high castles, a gilded stern and four guns a side.', guns: 4, needs: { sailing: 4, helm: 1, carpenter: 1 } },
  { grade: 9, name: 'Royal carrack', seats: 16, minCrew: 10, speed: 4.7, hull: 30, price: 12000, hold: 70, oars: false, sail: true, sailSpeed: 94, texture: 'ship-9', blurb: 'A king\'s warship: four masts, a golden lion at the bow and eight bombards a side.', guns: 8, needs: { sailing: 6, helm: 1, carpenter: 2, gunner: 3 } },
  // The top of the ladder: a royal "great ship" like Henry V's Grace Dieu (1418), about 66 m,
  // clinker-built, with a forecastle some 15 m above the water and a crew of hundreds.
  { grade: 10, name: 'Great ship', seats: 20, minCrew: 12, speed: 5.4, hull: 40, price: 22000, hold: 90, oars: false, sail: true, sailSpeed: 108, texture: 'ship-10', blurb: 'The greatest ship afloat: a floating castle with gilded turrets, purple sails and twelve bombards a side.', guns: 12, needs: { sailing: 8, helm: 1, carpenter: 2, gunner: 5 } },
];

export function shipByGrade(grade: number): ShipData {
  return SHIPS.find((s) => s.grade === grade) ?? SHIPS[0];
}

/** Trade-in: the old ship is worth half of what was paid for it. */
export function tradeInValue(paid: number): number {
  return Math.floor(paid * 0.5);
}

export const STAT_NAME: Record<CrewStat, [string, string]> = {
  rowing: ['rower', 'rowers'],
  sailing: ['sailor', 'sailors'],
  lookout: ['lookout', 'lookouts'],
  helm: ['helmsman', 'helmsmen'],
  carpenter: ['carpenter', 'carpenters'],
  gunner: ['gunner', 'gunners'],
};

/** "2 rowers and 1 sailor" for a ship's needs, or '' if she needs none. */
export function needsText(needs: Partial<Record<CrewStat, number>> | undefined): string {
  const parts = Object.entries(needs ?? {}).map(([k, n]) => `${n} ${STAT_NAME[k as CrewStat][n === 1 ? 0 : 1]}`);
  return parts.length <= 1 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts[parts.length - 1]}`;
}

/** Which of a ship's needs the crew don't cover, as text ('' if she's fully crewed). */
export function shortHanded(ship: ShipData, stats: CrewStat[]): string {
  const missing: Partial<Record<CrewStat, number>> = {};
  for (const [k, n] of Object.entries(ship.needs ?? {})) {
    const have = stats.filter((s) => s === k).length;
    if (have < n) missing[k as CrewStat] = n - have;
  }
  return needsText(missing);
}
