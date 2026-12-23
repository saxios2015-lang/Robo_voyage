// Island pastimes and side quests (stefanos): dice, arm wrestling, a fishing contest,
// crab races, the hermit's charms, Ricky's tavern tab, and the serving wenches.
import { fishById } from './fish';

// ---------------------------------------------------------------- hazard (dice)

/**
 * Hazard, the dice game of the 1400s, played with the main called at seven: on the
 * first throw 7 or 11 is a nick (you win), 2, 3 or 12 is out (you lose); anything else
 * is your chance, and you throw until the chance comes again (win) or a 7 (lose).
 */
export function playHazard(rand = Math.random): { throws: [number, number][]; win: boolean } {
  const die = () => 1 + Math.floor(rand() * 6);
  const throws: [number, number][] = [];
  const t = (): number => {
    const a: [number, number] = [die(), die()];
    throws.push(a);
    return a[0] + a[1];
  };
  const first = t();
  if (first === 7 || first === 11) return { throws, win: true };
  if (first === 2 || first === 3 || first === 12) return { throws, win: false };
  for (let i = 0; i < 40; i++) {
    const n = t();
    if (n === first) return { throws, win: true };
    if (n === 7) return { throws, win: false };
  }
  return { throws, win: false };
}

const FACES = ['⚀', '⚁', '⚂', '⚃', '⚄', '⚅'];
export function diceText(throws: [number, number][]): string {
  return throws.map(([a, b]) => `${FACES[a - 1]}${FACES[b - 1]} ${a + b}`).join(' · ');
}

export const HAZARD_BETS = [1, 5, 10];

// ---------------------------------------------------------------- arm wrestling

export const WRESTLERS = ['Big Osbert', 'Hilde the smith\'s wife', 'One-eyed Godric', 'Bartholomew the bull', 'Wulfstan', 'Iron Joan'];
export const WRESTLE_STAKE = 3;
/** Crew morale for a win. */
export const WRESTLE_MORALE = 12;

// ---------------------------------------------------------------- fishing contest

export const CONTEST_FEE = 3;
export const CONTEST_PRIZE = 40;
/** The local champion's catch, by island: the fish you must beat (by its price). */
export const CONTEST_RIVALS: { name: string; fish: string }[] = [
  { name: 'Old Tam', fish: 'crab' },
  { name: 'Wenna', fish: 'smallfish' },
  { name: 'Little Hob', fish: 'crab' },
  { name: 'Sigurd', fish: 'bass' },
  { name: 'Cinder Kate', fish: 'crab' },
  { name: 'Gale-eyed Robin', fish: 'bass' },
  { name: 'Brother Ciaran', fish: 'bass' },
  { name: 'Niamh', fish: 'bass' },
  { name: 'Dom Afonso', fish: 'tuna' },
];

export interface Contest {
  island: number;
  /** When it ends (Date.now() ms): at dusk. */
  endsAt: number;
  /** Your best catch so far (fish id). */
  best: string | null;
}

// ---------------------------------------------------------------- crab races

export const CRABS: { name: string; odds: number; colour: string }[] = [
  { name: 'Old Snapper', odds: 2, colour: '#c8462e' },
  { name: 'Pinchy', odds: 3, colour: '#d9772f' },
  { name: 'Sir Scuttle', odds: 4, colour: '#a83a5a' },
  { name: 'Lady Claw', odds: 6, colour: '#7a4a9a' },
];
export const CRAB_BET = 3;

/** Pick the winner: each crab's chance is a little under fair for its odds (the house keeps a bit). */
export function crabWinner(rand = Math.random): number {
  const w = CRABS.map((c) => 1 / c.odds);
  const total = w.reduce((a, b) => a + b, 0);
  let r = rand() * total;
  for (let i = 0; i < w.length; i++) {
    r -= w[i];
    if (r <= 0) return i;
  }
  return 0;
}

// ---------------------------------------------------------------- the hermit

export interface Charm {
  id: string;
  name: string;
  price: number;
  blurb: string;
}

export const CHARMS: Charm[] = [
  { id: 'rogueward', name: 'Drowned man\'s knot', price: 25, blurb: 'Tied from a hanged sailor\'s rope. The next rogue wave that hits you passes under the boat as if it were glass.' },
  { id: 'stormward', name: 'Thunderstone', price: 15, blurb: 'A stone that fell with the lightning. The next bolt that would strike your boat goes into the sea instead.' },
  { id: 'krakentooth', name: 'Kraken\'s tooth', price: 30, blurb: 'Pulled from something with too many arms. The next giant squid that grabs you lets go at once.' },
];

export const HERMIT_LINES = [
  'Hm? A visitor. The sea sends me so few. Most of them drowned.',
  'I see the wave before it comes. I tie it into knots. Buy a knot.',
  'Don\'t touch the jar. That one is still alive.',
  'Forty years on this rock. The gulls know my name. I don\'t.',
];

// ---------------------------------------------------------------- Ricky's tab

export const RICKY_TAB = 30;
export const RICKY_SECRET = 'ricky-secret';
export const RICKY_SECRET_TEXT =
  'Ricky leans in, ale on his breath. “Since you paid... On Ben\'s Island, by the lone tree south of the old ruin, there\'s a pirate\'s purse buried two spades down. I was going to dig it. Never got round to it. Bad knees.”';

// ---------------------------------------------------------------- serving wenches

export const WENCH_NAMES = ['Mags', 'Bess', 'Molly', 'Alys', 'Joan', 'Kat', 'Tilda', 'Nell', 'Rose', 'Agnes', 'Peg', 'Isolde', 'Cass', 'Edie', 'Wyn', 'Elspeth'];
export const DINNER_PRICE = 4;

export const COMPLIMENTS = [
  'You\'ve the look of a real captain about you. The sea suits you.',
  'Finest pair of rowing arms I\'ve seen this side of the ocean.',
  'You\'re the only sailor in here who says please. Your mother raised you well.',
  'I\'ll tell the cook to give you the good bread next time. Don\'t tell the others.',
  'They say you came across the open sea in that little boat? You\'re braver than the lot of them put together.',
  'You\'ve kind eyes, for a castaway. And you smell less of fish than most.',
  'Half this tavern owes me coin. You\'re a gentleman. Or a fool. A handsome one.',
  'If the sea doesn\'t want you, I reckon someone on this island will.',
];

export const WENCH_GOSSIP = [
  'The barkeep waters the ale when the fleet\'s in. Don\'t tell her I said.',
  'Ricky\'s run up a tab you could sink a cog with.',
  'The old hermit up the hill sells charms. My cousin swears by them. My other cousin drowned.',
  'There\'s a sailor in the corner who\'s been "leaving tomorrow" for three years.',
  'Whoever wins the arm wrestling buys the next round. That\'s the rule. I made it.',
  'A ship of light passed the harbour mouth last new moon. Nobody aboard. Nobody living, anyway.',
];

// ---------------------------------------------------------------- contest helpers


/** Is a contest running right now? */
export function contestLive(c: Contest | null | undefined, now = Date.now()): boolean {
  return !!c && now < c.endsAt;
}

/** A fish landed while a contest runs counts if it's your biggest yet (by its price). */
export function contestCatch(c: Contest | null | undefined, fishId: string, now = Date.now()): boolean {
  if (!c || !contestLive(c, now)) return false;
  const f = fishById(fishId);
  if (!f) return false;
  const best = c.best ? fishById(c.best) : null;
  if (best && best.price >= f.price) return false;
  c.best = fishId;
  return true;
}

/** Did you beat the island's champion? */
export function contestWon(c: Contest): boolean {
  const rival = fishById(CONTEST_RIVALS[(c.island - 1) % CONTEST_RIVALS.length].fish);
  const best = c.best ? fishById(c.best) : null;
  return !!best && best.price > (rival?.price ?? 0);
}

/** Real seconds until the next dusk (timeOfDay ~0.8), at least a minute away. */
export function secondsToDusk(f: number, daySeconds: number): number {
  let s = (((0.8 - f) % 1) + 1) % 1 * daySeconds;
  if (s < 60) s += daySeconds;
  return s;
}
