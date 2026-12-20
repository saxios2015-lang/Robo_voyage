// The tackle and bait shop on every island (stefanos): bait for single casts, gear
// you keep that makes every cast better, and a hammer for patching the hull. Prices are the same on every island.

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
  { id: 'hammer', name: 'Hammer and nails', price: 15, blurb: 'Mend the hull yourself at sea: stop rowing and hold F for 10 seconds to patch a plank. As often as you need.' },
  { id: 'fishbox', name: 'Fish box', price: 30, blurb: 'A stout lidded box lashed under the thwart: your catch stays aboard when the boat takes a hit at sea.' },
  { id: 'lure', name: 'Feathered lure', price: 35, blurb: 'Out on open water, the big fish come to it: more bass and tuna instead of small fry.' },
];

export function gearById(id: string): GearData | undefined {
  return GEAR.find((g) => g.id === id);
}

/** What the fishing line needs to know about your kit. */
export interface Kit {
  baited: boolean;
  gear: string[];
  /** Cast under a pod of gulls: the big fish they're following takes the hook. */
  forced?: string;
}
