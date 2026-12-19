// The six ship grades from the spec. Numbers are starting values for playtesting.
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
  /** Texture key used at sea and on the beach. */
  texture: string;
  blurb: string;
}

export const SHIPS: ShipData[] = [
  { grade: 1, name: 'Dinghy', seats: 1, minCrew: 0, speed: 1.0, hull: 4, price: 0, hold: 3, oars: true, sail: false, texture: 'ship-1', blurb: 'Your little boat. One pair of oars.' },
  { grade: 2, name: 'Two-seat rowboat', seats: 2, minCrew: 0, speed: 1.6, hull: 5, price: 120, hold: 6, oars: true, sail: false, texture: 'ship-2', blurb: 'Room for one hired rower.' },
  { grade: 3, name: 'Sail skiff', seats: 3, minCrew: 1, speed: 2.2, hull: 6, price: 400, hold: 10, oars: true, sail: true, texture: 'ship-3', blurb: 'One sail and oars. Needs one hand.' },
  { grade: 4, name: 'Sloop', seats: 5, minCrew: 3, speed: 3.0, hull: 9, price: 1000, hold: 16, oars: false, sail: true, texture: 'ship-4', blurb: 'One mast, a wheel, three hands.' },
  { grade: 5, name: 'Brigantine', seats: 8, minCrew: 5, speed: 4.0, hull: 14, price: 2400, hold: 26, oars: false, sail: true, texture: 'ship-5', blurb: 'Two masts. Five hands to sail her.' },
  { grade: 6, name: 'Galleon', seats: 12, minCrew: 8, speed: 5.5, hull: 20, price: 5000, hold: 40, oars: false, sail: true, texture: 'ship-6', blurb: 'Three masts. A real crew.' },
];

export function shipByGrade(grade: number): ShipData {
  return SHIPS.find((s) => s.grade === grade) ?? SHIPS[0];
}

/** Trade-in: the old ship is worth half of what was paid for it. */
export function tradeInValue(paid: number): number {
  return Math.floor(paid * 0.5);
}
