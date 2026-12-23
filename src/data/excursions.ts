import type { Hazard } from './legs';

// Excursions (stefanos): treasure hunts off an island you have reached. You row out
// from its beach into the waters you arrived by, to a small islet somewhere off the
// route, through hazards laid on for the trip, claim what is there, and row back.
//
// - The lighthouse keeper of every island has one mission (their ids still start 'gov',
//   from when he was a governor: saves know them by that): bring back what lies out there and
//   he pays a bounty of twice the coin you hold when you hand it over.
// - On Antillia the clam fisher wants the giant clam from Pearl Key.
//
// Coordinates are map px of the leg that ends at the island (the island's beach is
// at about (island.x + 370, 620), the open sea south of it).

export interface Excursion {
  /** Also the loot id that marks it done. */
  id: string;
  island: number;
  giver: 'keeper' | 'fisher';
  /** Where you are going, for the compass and chart. */
  place: string;
  /** The giver's ask, in their own words. */
  ask: string;
  /** What you find there. */
  prize: string;
  /** The islet: centre and size (px). */
  target: { x: number; y: number; r: number; look: 'palm' | 'pine' | 'bare' };
  /** 'double' = twice the coin you hold when you hand it over (the keepers' bounty). */
  reward: 'double' | number;
  /** Hazards laid on the way for this trip only. */
  hazards: Hazard[];
  /** A sea serpent lairs at the islet and rises when you come within this many px. */
  serpent?: number;
}

/** The smallest a keeper's bounty can be, for a captain with empty pockets. */
export const MIN_BOUNTY = 100;

function rng(seed: number): () => number {
  let st = seed * 9301 + 49297;
  return () => (st = (st * 16807) % 2147483647) / 2147483647;
}

/**
 * Rocks strewn along the way from `a` to `b`, up to `spread` px either side of the
 * line, keeping clear of both ends so you can leave the beach and reach the islet.
 */
function strewn(seed: number, a: { x: number; y: number }, b: { x: number; y: number }, n: number, spread: number, r0 = 12, r1 = 24): Hazard {
  const rnd = rng(seed);
  const len = Math.hypot(b.x - a.x, b.y - a.y);
  const ux = (b.x - a.x) / len;
  const uy = (b.y - a.y) / len;
  const rocks: { x: number; y: number; r: number }[] = [];
  for (let i = 0; i < n; i++) {
    const t = 260 + rnd() * (len - 520);
    const off = (rnd() * 2 - 1) * spread;
    rocks.push({ x: Math.round(a.x + ux * t - uy * off), y: Math.round(a.y + uy * t + ux * off), r: Math.round(r0 + rnd() * (r1 - r0)) });
  }
  return { kind: 'rocks', rocks };
}

/** Roughly where the boat leaves each island's beach (see Game.fishAround). */
function beach(islandX: number): { x: number; y: number } {
  return { x: islandX + 372, y: 640 };
}

const B1 = beach(600);
const B2 = beach(450);
const B3 = beach(680);
const B4 = beach(640);
const B5 = beach(640);
const B6 = beach(540);
const B9 = beach(540);

export const EXCURSIONS: Excursion[] = [
  {
    id: 'gov-1',
    island: 1,
    giver: 'keeper',
    place: "the Wreckers' Teeth",
    ask: 'Wreckers lit a false light and lured a king\'s cog onto the Teeth, south-east of here. Her strongbox is still on the rock. Bring it to me.',
    prize: "the king's strongbox",
    target: { x: 1180, y: 2900, r: 60, look: 'bare' },
    reward: 'double',
    hazards: [
      { ...strewn(11, B1, { x: 1180, y: 2900 }, 26, 260), spiky: true } as Hazard,
      { kind: 'whirlpool', x: 820, y: 1900, radius: 240, core: 16, pull: 110 },
      { kind: 'current', y: 2300, height: 220, dx: -1, dy: 0.1, strength: 40, x0: 500, x1: 1400 },
      { kind: 'pirate', y: 2550, x0: 400, x1: 1300, speed: 70, range: 420 },
    ],
  },
  {
    id: 'gov-2',
    island: 2,
    giver: 'keeper',
    place: "Smugglers' Cay",
    ask: 'Smugglers keep their takings on a cay to the south-east. I watch their lanterns from the gallery at night. Fetch me their chest and I will pay you well.',
    prize: "the smugglers' chest",
    target: { x: 1350, y: 3300, r: 65, look: 'palm' },
    reward: 'double',
    hazards: [
      strewn(21, B2, { x: 1350, y: 3300 }, 24, 280),
      { kind: 'pirate', y: 2400, x0: 300, x1: 1500, speed: 85, range: 460, count: 2 },
      { kind: 'sharks', x: 1100, y: 2900, radius: 320, count: 5 },
    ],
  },
  {
    id: 'gov-3',
    island: 3,
    giver: 'keeper',
    place: "the Sirens' Rest",
    ask: 'My brother sailed for the singing rock in the south-west and never came back, though I kept the light burning. His ring is on that rock. Bring it home to me.',
    prize: "the keeper's brother's ring",
    target: { x: 260, y: 3500, r: 60, look: 'bare' },
    reward: 'double',
    hazards: [
      strewn(31, B3, { x: 260, y: 3500 }, 24, 260),
      { kind: 'siren', x: 420, y: 3150, radius: 380 },
      { kind: 'whale', x: 700, y: 2300, radius: 420, every: [5, 8] },
      { kind: 'sharks', x: 450, y: 2800, radius: 320, count: 5 },
    ],
  },
  {
    id: 'gov-4',
    island: 4,
    giver: 'keeper',
    place: 'Frostfang',
    ask: 'A whaler froze in fast off Frostfang, out east past the ice, just beyond my light. Her owner\'s purse is on the skerry. Bring it to me.',
    prize: "the whaler's purse",
    target: { x: 1450, y: 3500, r: 60, look: 'pine' },
    reward: 'double',
    hazards: [
      strewn(41, B4, { x: 1450, y: 3500 }, 18, 260),
      { kind: 'ice', y0: 2000, y1: 2900, count: 22, drift: 10, seed: 404 },
      { kind: 'kelp', x: 1250, y: 3150, rx: 260, ry: 140 },
      { kind: 'spout', x: 1000, y: 1700, radius: 230, speed: 40, x0: 300, x1: 1500 },
    ],
  },
  {
    id: 'gov-5',
    island: 5,
    giver: 'keeper',
    place: 'Cinder Key',
    ask: 'The mountain spat a rock into the sea last spring and a key grew round it. They say it is studded with gold. Bring me some.',
    prize: 'a sack of gold-studded cinder',
    target: { x: 1500, y: 3400, r: 60, look: 'bare' },
    reward: 'double',
    hazards: [
      strewn(51, B5, { x: 1500, y: 3400 }, 20, 260),
      { kind: 'vent', radius: 90, every: [4, 7], vents: [{ x: 1150, y: 2000 }, { x: 1300, y: 2500, r: 110 }, { x: 1450, y: 2950 }, { x: 1250, y: 3100 }, { x: 1600, y: 3000 }] },
      { kind: 'gust', y0: 1500, y1: 2400, every: [3, 5], strength: 90 },
    ],
  },
  {
    id: 'gov-6',
    island: 6,
    giver: 'keeper',
    place: 'Gallows Rock',
    ask: 'We hanged a pirate captain on Gallows Rock, west of here. Her crew buried her gold under the gibbet. I can see the spot from my lamp room.',
    prize: "the pirate captain's gold",
    target: { x: 250, y: 3600, r: 60, look: 'bare' },
    reward: 'double',
    hazards: [
      strewn(61, B6, { x: 250, y: 3600 }, 24, 280),
      { kind: 'whirlpool', x: 520, y: 2500, radius: 260, core: 17, pull: 150 },
      { kind: 'gust', y0: 2100, y1: 2900, every: [2.2, 3.6], strength: 85, toward: { x: 520, y: 2500 } },
      { kind: 'pirate', y: 3100, x0: 200, x1: 1400, speed: 95, range: 480, count: 2 },
    ],
  },
  {
    id: 'gov-7',
    island: 7,
    giver: 'keeper',
    place: 'the Drowned Abbey',
    ask: 'The old abbey on the islet east of here went into the sea in my grandfather\'s time. Its silver chalice is still on the altar stone.',
    prize: 'the abbey chalice',
    target: { x: 1500, y: 3900, r: 65, look: 'pine' },
    reward: 'double',
    hazards: [
      strewn(71, B6, { x: 1500, y: 3900 }, 22, 280),
      { kind: 'ice', y0: 2300, y1: 3300, count: 6, drift: 7, seed: 707, glacier: true },
      { kind: 'sharks', x: 1300, y: 3600, radius: 320, count: 5 },
      { kind: 'spout', x: 900, y: 1900, radius: 240, speed: -40, x0: 300, x1: 1500 },
    ],
  },
  {
    id: 'gov-8',
    island: 8,
    giver: 'keeper',
    place: "Dead Man's Chest",
    ask: 'Before the mist takes us again: east of here is a rock the pirates call Dead Man\'s Chest. Their great ship guards it. Bring me what they hid.',
    prize: "the pirates' hidden plate",
    target: { x: 1480, y: 3900, r: 60, look: 'bare' },
    reward: 'double',
    hazards: [
      strewn(81, B6, { x: 1480, y: 3900 }, 24, 280),
      { kind: 'pirate', y: 3000, x0: 600, x1: 1650, speed: 90, range: 600, big: true },
      { kind: 'pirate', y: 2300, x0: 400, x1: 1650, speed: 100, range: 500, count: 2 },
      { kind: 'whirlpool', x: 1150, y: 3500, radius: 240, core: 16, pull: 140 },
    ],
  },
  {
    id: 'gov-9',
    island: 9,
    giver: 'keeper',
    place: "the Admiral's Wreck",
    ask: 'An admiral of Lisbon ran aground on the reef to the west, with the fleet\'s pay aboard. The reef keeps it still. Bring the pay chest to me.',
    prize: "the fleet's pay chest",
    target: { x: 260, y: 3800, r: 60, look: 'palm' },
    reward: 'double',
    hazards: [
      strewn(91, B9, { x: 260, y: 3800 }, 26, 280),
      // Much stronger (stefanos: "the whirlpool is so easy").
      { kind: 'whirlpool', x: 450, y: 2900, radius: 380, core: 17, pull: 280 },
      { kind: 'spout', x: 600, y: 2200, radius: 250, speed: 40, x0: 150, x1: 1300, chase: 0.6, tossAt: { x: 450, y: 2900 }, keepOff: 300 },
      // One sloop, slower than leg 9's packs (stefanos: too fast, too many).
      { kind: 'pirate', y: 3400, x0: 150, x1: 1400, speed: 90, range: 520, chaseShare: 0.6 },
    ],
  },
  {
    // The giant clam (stefanos): on a small island, a ton of rocks and swordfish on the
    // way, and a sea serpent guarding it.
    id: 'giant-clam',
    island: 9,
    giver: 'fisher',
    place: 'Pearl Key',
    ask: 'Out on Pearl Key, south-east, lies a clam as big as a cart wheel, and in it a pearl like a hen\'s egg. Swordfish run thick on the way, the rocks are everywhere, and a serpent sleeps by the key. Bring me that clam.',
    prize: 'the giant clam and its pearl',
    target: { x: 1580, y: 3600, r: 55, look: 'palm' },
    reward: 600,
    serpent: 650,
    hazards: [
      // A ton of rocks.
      strewn(95, B9, { x: 1580, y: 3600 }, 60, 380, 12, 30),
      { kind: 'rocks', rocks: [{ x: 1280, y: 3250, r: 90 }, { x: 1720, y: 3150, r: 70 }, { x: 1250, y: 3850, r: 80 }] },
      // Swordfish, a pack of three at a time.
      { kind: 'swordfish', y0: 1500, y1: 3800, every: [2.2, 3.8], pack: 3 },
      { kind: 'sharks', x: 1350, y: 3500, radius: 300, count: 5 },
    ],
  },
  {
    id: 'gov-10',
    island: 10,
    giver: 'keeper',
    place: 'the Frozen Crown',
    ask: 'The Zeno brothers left a coffer of Venetian gold on the Frozen Crown, the skerry west of here, under the hail. Bring it to me.',
    prize: 'the Venetian coffer',
    target: { x: 260, y: 3900, r: 60, look: 'pine' },
    reward: 'double',
    hazards: [
      strewn(101, B9, { x: 260, y: 3900 }, 28, 280, 14, 30),
      { kind: 'hail', x: 450, y: 3300, radius: 600, every: [1.3, 2.3] },
      { kind: 'ice', y0: 2800, y1: 3700, count: 5, drift: 5, seed: 1012, glacier: true, x0: 100, x1: 900 },
      { kind: 'whirlpool', x: 800, y: 2000, radius: 250, core: 17, pull: 250 },
      { kind: 'gust', y0: 1600, y1: 2400, every: [2.2, 3.6], strength: 90, toward: { x: 800, y: 2000 } },
    ],
  },
];

export function excursionById(id: string): Excursion | undefined {
  return EXCURSIONS.find((e) => e.id === id);
}

export function excursionFor(island: number, giver: Excursion['giver']): Excursion | undefined {
  return EXCURSIONS.find((e) => e.island === island && e.giver === giver);
}

/** What the keeper pays for it today: twice the coin you hold (stefanos). */
export function bounty(ex: Excursion, coin: number): number {
  return ex.reward === 'double' ? Math.max(MIN_BOUNTY, Math.round(coin * 2)) : ex.reward;
}
