// Weather lore (stefanos): an old sailor in every tavern reads the sky and the swell
// and, for a few coins, tells you what the next crossing holds. What he says comes
// straight from the crossing itself, so it's always right, and he also foresees this
// crossing's chance things (a sea serpent, a ghost ship), which are then fixed.
import type { LegData } from './legs';

/** What a crossing's chance encounters will be, rolled once (by the forecaster or at the oars). */
export interface Omens {
  leg: number;
  serpent: boolean;
  ghost: boolean;
}

export const FORECAST_PRICE = 5;

/** Coin in the chest a ghost ship leads you to, least and most. Every line that names the prize reads it from here. */
export const GHOST_CHEST = { min: 60, max: 140 };
export const GHOST_PRIZE = `${GHOST_CHEST.min} to ${GHOST_CHEST.max} coin`;

/** The forecasters, one per island by id. */
export const WEATHER_WISE: Record<number, string> = {
  1: 'Old Tobias',
  2: 'Granny Wenna',
  3: 'Blind Hob',
  4: 'Old Sigrun',
  5: 'Cinder Jack',
  6: 'Mad Meg',
  7: 'Brother Fintan',
  8: 'Old Cormac',
  9: 'Mother Inês',
  10: 'Old Ragna',
  11: 'Old Ulf',
  12: 'Mother Ailbhe',
  13: 'Old Zubiri',
};

/** Chance of a sea serpent on a crossing (legs 3 and on). */
export function serpentChance(leg: LegData): number {
  // No serpent on leg 9 (stefanos).
  return leg.id >= 3 && leg.id !== 9 ? 0.3 : 0;
}

/** Chance that a crossing's night brings a ghost ship. */
export function ghostChance(leg: LegData): number {
  return leg.id >= 2 ? (leg.fog ? 0.55 : 0.3) : 0;
}

export function rollOmens(leg: LegData, rand = Math.random): Omens {
  return { leg: leg.id, serpent: rand() < serpentChance(leg), ghost: rand() < ghostChance(leg) };
}

/** The forecast, in the old sailor's words. */
export function forecast(leg: LegData, omens: Omens): string {
  const h = leg.hazards;
  const has = (k: string) => h.some((x) => x.kind === k);
  const lines: string[] = [];
  const cells = h.filter((x) => x.kind === 'stormcell').length;
  if (leg.weather === 'storm') lines.push('A storm sits right over the crossing. You\'ll row through it.');
  if (cells) lines.push(leg.randomStorms ? `${cells === 1 ? 'A squall' : `${cells} squalls`} wander about out there, and no telling where. Watch the sky.` : `${cells === 1 ? 'A squall' : `${cells} squalls`} drift across your path.`);
  const sets = h.filter((x) => x.kind === 'wave' && (x.count ?? 1) > 1).length;
  const rogues = h.filter((x) => x.kind === 'wave' && (x.strength ?? 1) > 1.2).length;
  if (sets) lines.push(`The swell comes in sets: ${sets} times you'll see three or four in a row. Bow to them, every one.`);
  if (rogues || leg.waves?.rogueShare) lines.push(`Rogue waves${rogues ? `, ${rogues} at least,` : ''} tall as a church. Take one side-on in a small boat and you're done.`);
  else if (leg.waves && leg.waves.height > 1.5) lines.push('Big seas. Keep her bow to them.');
  const pirates = h.filter((x) => x.kind === 'pirate');
  if (pirates.length) {
    const ships = pirates.reduce((n, p) => n + (p.kind === 'pirate' ? (p.count ?? 1) : 0), 0);
    const great = pirates.reduce((n, p) => n + (p.kind === 'pirate' && p.big ? (p.count ?? 1) : 0), 0);
    lines.push(`${ships} pirate sail${ships > 1 ? 's' : ''} hunt those waters${great ? `, and ${great > 1 ? `${great} are great warships` : 'one is a great warship'}` : ''}. Once they've seen you they don't let go.`);
  }
  if (leg.fog) lines.push('A fog bank lies across the middle. Steer by the gulls and the surf.');
  if (has('ice')) lines.push(h.some((x) => x.kind === 'ice' && x.glacier) ? 'Moving glaciers, mountains of ice. They close the gaps.' : 'Ice adrift. It\'s harder than rock.');
  if (has('gust')) lines.push('Dark air on the water: gusts that shove a boat about.');
  if (has('spout')) lines.push('Waterspouts walk the sea out there.');
  if (has('whirlpool')) lines.push(`${h.filter((x) => x.kind === 'whirlpool').length} whirlpool${h.filter((x) => x.kind === 'whirlpool').length > 1 ? 's' : ''}. Give them room.`);
  if (has('roughsea')) lines.push('A stretch of rough water no small boat should ride.');
  if (has('vent') || has('bombs')) lines.push('The mountain is restless: boiling water, and stones falling from the sky.');
  if (has('kelp')) lines.push('Kelp beds that foul your oars.');
  if (has('sharks')) lines.push('Sharks. Keep your catch close or throw them one.');
  if (has('siren')) lines.push('And sirens. Don\'t listen.');
  if (has('whale')) lines.push('Whales breach out there. Watch for the bubbles.');
  if (leg.squidPass?.attack || has('squid')) lines.push('Something huge with arms lives down there.');
  // New dangers first: they're what a sailor most needs to hear about.
  if (has('swordfish')) lines.unshift('Swordfish out there, big as a man, and they charge boats. When you see the fin, turn off your line.');
  if (h.some((x) => x.kind === 'kelp' && x.weed)) lines.splice(lines.indexOf('Kelp beds that foul your oars.'), 1, 'The weed sea: miles of golden weed that grips your oars.');
  if (h.some((x) => x.kind === 'whirlpool' && x.radius >= 400)) lines.unshift('And the Maelstrom: a whirlpool wider than any harbour. Go round it, far round.');
  // He tells the worst of it, not every ripple.
  lines.splice(5);
  if (lines.length > 4) lines[4] = `${lines[4]} And more besides.`;
  lines.push(omens.serpent ? 'And I see a serpent rising. Bring a harpoon if you want the bounty, or row like the devil.' : 'No serpent in the bones this time.');
  lines.push(omens.ghost ? `The dead are sailing tonight. If a ghost ship passes, follow her, but not too close: where she goes down there's a chest of ${GHOST_PRIZE}.` : 'The dead stay in their graves this crossing.');
  if (lines.length === 2) lines.unshift('Fair weather, mostly. A gentle crossing.');
  return lines.join(' ');
}
