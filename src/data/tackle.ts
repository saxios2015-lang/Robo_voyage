// The tackle and bait shop on every island (stefanos): bait for single casts, gear
// you keep that makes every cast better, and a hammer for patching the hull. Prices are the same on every island.

export interface GearData {
  id: string;
  name: string;
  price: number;
  blurb: string;
  /** Only sold on these islands. */
  onlyAt?: number[];
}

/** Bait comes by the pot: each baited cast that comes up empty gets a second roll. */
export const BAIT_POT = { casts: 5, price: 4 };

/** Dog treats for Penny come by the bag (stefanos). */
export const TREAT_BAG = { treats: 6, price: 3 };

export const GEAR: GearData[] = [
  { id: 'hooks', name: 'Iron hooks', price: 12, blurb: 'Barbed, so fewer bites slip off: some empty casts get another chance at a fish.' },
  { id: 'line', name: 'Tarred hemp line', price: 20, blurb: 'Strong line: more time before a fish breaks it, and you reel in faster.' },
  { id: 'hammer', name: 'Hammer and nails', price: 15, blurb: 'Mend the hull yourself at sea: stop rowing and hold F (or PATCH) for 2 seconds to patch a plank. As often as you need.' },
  { id: 'fishbox', name: 'Fish box', price: 30, blurb: 'A stout lidded box lashed under the thwart: your catch stays aboard when the boat takes a hit at sea.' },
  { id: 'lure', name: 'Feathered lure', price: 35, blurb: 'Out on open water, the big fish come to it: more bass and tuna instead of small fry.' },
  { id: 'harpoon', name: 'Whaler\'s harpoon', price: 40, blurb: 'A barbed iron on a stout line. If a sea serpent rises, row within a long throw and press H to strike it. Three good strikes and the bounty is yours.' },
  { id: 'sword', name: 'Arming sword', price: 80, onlyAt: [8], blurb: 'A straight blade of good steel, with a round shield (hold Q to parry). For what waits in the Devil\'s Crevice: Space (or SWORD) to swing. Steel breaks a skeleton in 2 blows; fists take 4.' },
];

/** Gear no shop sells: only given as a reward. */
export const RARE_GEAR: GearData[] = [
  { id: 'silverlure', name: 'Silver lure', price: 0, blurb: 'A spoon of beaten silver that flashes deep. At sea, crabs and small fry give way to bass and tuna.' },
];

export function gearById(id: string): GearData | undefined {
  return GEAR.find((g) => g.id === id) ?? RARE_GEAR.find((g) => g.id === id);
}

/** What the fishing line needs to know about your kit. */
export interface Kit {
  baited: boolean;
  gear: string[];
  /** Cast under a pod of gulls: the big fish they're following takes the hook. */
  forced?: string;
}
