// The tackle and bait shop on every island (stefanos): bait for single casts, and
// gear you keep that makes every cast better. Prices are the same on every island.

export interface GearData {
  id: string;
  name: string;
  price: number;
  blurb: string;
}

/** Bait comes by the pot: each baited cast that comes up empty gets a second roll. */
export const BAIT_POT = { casts: 5, price: 4 };

export const GEAR: GearData[] = [
  { id: 'hooks', name: 'Iron hooks', price: 12, blurb: 'Barbed, so fewer bites slip off: some empty casts get another chance at a fish.' },
  { id: 'line', name: 'Tarred hemp line', price: 20, blurb: 'Strong line: more time before a fish breaks it, and you reel in faster.' },
  { id: 'lure', name: 'Feathered lure', price: 35, blurb: 'Out on open water, the big fish come to it: more bass and tuna instead of small fry.' },
];

export function gearById(id: string): GearData | undefined {
  return GEAR.find((g) => g.id === id);
}

/** What the fishing line needs to know about your kit. */
export interface Kit {
  baited: boolean;
  gear: string[];
}
