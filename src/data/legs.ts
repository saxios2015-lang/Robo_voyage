// Sea legs are data: a world size, a start point, the island to reach,
// and a hand-placed set piece of hazards. Coordinates are world pixels, y grows south.

export interface CurrentBand {
  kind: 'current';
  y: number; // top edge
  height: number;
  /** Flow direction (unit-ish vector) and how fast the water moves, in px/s. */
  dx: number;
  dy: number;
  strength: number;
  /** Optional east-west extent; without it the band spans the whole sea. */
  x0?: number;
  x1?: number;
  /** Bend the band into a gentle S: its centre line moves `amp` px north and south over every `len` px east-west. */
  bend?: { amp: number; len: number; phase?: number };
  /** The crevice's own tide: the one current that still runs inside the Devil's Crevice. */
  gorgeTide?: boolean;
  /**
   * A tide race (leg 12 on): the band runs one way, slackens, and turns to run the other
   * way, over and over, `period` s for the whole round. `dx`/`dy` is the first way it runs.
   */
  tide?: { period: number; phase?: number };
}

/** How far north (-) or south (+) a curved current's band is shifted at this x. */
export function currentOffset(h: CurrentBand, x: number): number {
  if (!h.bend) return 0;
  return h.bend.amp * Math.sin((x / h.bend.len) * Math.PI * 2 + (h.bend.phase ?? 0));
}

/**
 * Which way the water runs at this x. dx is along the band and dy across it, so
 * on a curved band a current running along it follows the bend, and one running
 * across it pushes square to the band.
 */
export function currentFlow(h: CurrentBand, x: number): { fx: number; fy: number } {
  if (!h.bend) return { fx: h.dx, fy: h.dy };
  const slope = h.bend.amp * Math.cos((x / h.bend.len) * Math.PI * 2 + (h.bend.phase ?? 0)) * ((Math.PI * 2) / h.bend.len);
  const n = Math.hypot(1, slope);
  // Tangent (1, slope) and normal (-slope, 1), both unit length.
  return { fx: (h.dx - h.dy * slope) / n, fy: (h.dx * slope + h.dy) / n };
}

export interface Whirlpool {
  kind: 'whirlpool';
  x: number;
  y: number;
  radius: number; // the rim of the foam; the pull reaches a little past it (see WHIRL_PULL)
  core: number; // capsize radius
  pull: number; // how strong it is overall; WHIRL_PULL says how that changes with distance
  /** Past the rim the pull fades as it does round a whirlpool of this radius (default its own), so a big one need not reach far. */
  reach?: number;
  /** Its own table of pull by distance, in place of WHIRL_PULL. */
  pulls?: PullTable;
  /** A wandering whirlpool (leg 10 on): its eye swings east and west by `range` px, there and back every `period` s. */
  wander?: { range: number; period: number; phase?: number };
}

/** Fathoms from the eye and the pull there, nearest first. */
type PullTable = readonly (readonly [fathoms: number, pull: number])[];

/**
 * How hard a whirlpool pulls, by fathoms from its eye: stefanos's own figures, given for leg 10's
 * whirlpools (WHIRL_RIM fathoms from eye to rim). Other sizes stretch or shrink the table to fit.
 */
const WHIRL_PULL: PullTable = [
  [7, 8],
  [35, 6],
  [55, 6],
  [80, 5],
  [110, 4],
  [135, 2],
  [165, 2],
  [175, 1], // eased in over a few fathoms, here and at the outer edge, so nothing jerks
  [200, 1],
  [215, 0],
];
/**
 * On the way to Frisland (stefanos): 3 at the rim, then a bit harder toward the eye, so a Hulk
 * giving it a full burst gets out from 80 fathoms about one time in two, and seldom from deeper.
 */
const FRISLAND_PULL: PullTable = [
  [7, 4.6],
  [55, 4.2],
  [80, 3.8],
  [110, 3],
  [135, 2],
  [165, 2],
  [175, 1],
  [200, 1],
  [215, 0],
];
/** The two giants there: wider, so the burst has further to last, and the same odds take a gentler climb. */
const GIANT_PULL: PullTable = [[7, 4.1], ...FRISLAND_PULL.slice(3)];
const WHIRL_RIM = 109.3;

/** A whirlpool's pull at this distance (px) from its eye, on the scale of WHIRL_PULL. */
export function whirlPull(h: Whirlpool, distance: number): number {
  const past = Math.max(0, distance - h.radius);
  const d = (Math.min(distance, h.radius) / h.radius + past / (h.reach ?? h.radius)) * WHIRL_RIM;
  const table = h.pulls ?? WHIRL_PULL;
  let [d0, p0] = table[0];
  if (d <= d0) return p0;
  for (const [d1, p1] of table) {
    if (d < d1) return p0 + ((p1 - p0) * (d - d0)) / (d1 - d0);
    [d0, p0] = [d1, p1];
  }
  return 0;
}

export interface WaveTrigger {
  kind: 'wave';
  /** Fires when the boat first rows north of this y. */
  triggerY: number;
  /** Direction the wave travels: 'west' means it rolls in from the east. */
  from: 'east' | 'west' | 'north';
  speed: number;
  /** Size of the wave (default 1). A rogue wave is 1.5: half as big again as any before it. */
  strength?: number;
  /** A set: this many waves in succession from the same side (default 1). */
  count?: number;
  /** Seconds between the waves of a set (default 3.5). */
  gap?: number;
  /** Forms this far off (px) instead of just out of sight, so you watch it build on the horizon. */
  far?: number;
  /** Planks it stoves in if it catches you side-on (bow-on it still costs one). */
  planks?: number;
}

export interface RockField {
  kind: 'rocks';
  rocks: { x: number; y: number; r: number }[];
  /** Jagged spikes instead of round boulders. */
  spiky?: boolean;
}

/**
 * A sheer cliff along the east edge of the sea. Its face stops the boat (and
 * hurts the hull), and an item is wedged at its foot, worth a risky detour.
 */
export interface Cliff {
  kind: 'cliff';
  /** x of the cliff face; the rock fills everything east of it. */
  x: number;
  y0: number;
  y1: number;
  loot: { id: string; x: number; y: number };
}

/** A giant squid lurking under a dark patch. It grabs boats that come too close. */
export interface Squid {
  kind: 'squid';
  x: number;
  y: number;
  /** Grab radius. */
  radius: number;
}

/**
 * A storm cell: a dark cloud with its own rain curtain that drifts east-west
 * across the sea, bouncing off the edges. Inside it the swells come thick and
 * lightning can strike the boat.
 */
export interface StormCell {
  kind: 'stormcell';
  x: number;
  y: number;
  radius: number;
  /** Drift speed in px/s; negative starts it moving west. */
  speed: number;
}

/**
 * A pod of whales. Now and then one breaches somewhere inside the radius, often
 * close to the boat: rings of bubbles warn where it will come up, and a boat on
 * top of it when it breaks the surface is thrown about and loses a plank.
 */
export interface WhalePod {
  kind: 'whale';
  x: number;
  y: number;
  radius: number;
  /** Seconds between breaches while the boat is near. */
  every: [number, number];
}

/** Sirens on a rock. Inside the radius their song drags the bow toward the rock. */
export interface Siren {
  kind: 'siren';
  x: number;
  y: number;
  radius: number;
}

/** A hostile ship sailing back and forth across the route, firing its cannon at boats in range. */
export interface Pirate {
  kind: 'pirate';
  y: number;
  x0: number;
  x1: number;
  /** px/s along its beat. */
  speed: number;
  /** Cannon range in px. */
  range: number;
  /** Sloops hunting together on this beat (default 1), spread a little north and south. */
  count?: number;
  /** A much bigger pirate ship: two masts, a broadside of three shots, and a wide ram. */
  big?: boolean;
  /** Chasing speed as a share of the player's (default 0.7). */
  chaseShare?: number;
  /** How far off she spots you and gives chase, as a multiple of the usual distance. */
  sight?: number;
  /** She lets a ship that carries no guns sail by, unless it runs into her. */
  sparesUnarmed?: boolean;
}

/**
 * Sharks circling in open water. They close in on a boat that rows through, and
 * if there are fish in the hold they ram it. Throwing a fish back (X) distracts them.
 */
export interface Sharks {
  kind: 'sharks';
  x: number;
  y: number;
  radius: number;
  count: number;
}

/**
 * Heavy seas: a stretch where huge swells roll in from ahead every few seconds and
 * the whole sea heaves. A boat of `rating` grade or better rides them out; a smaller
 * one ships water and can lose a plank even meeting them head-on.
 */
export interface RoughSea {
  kind: 'roughsea';
  y0: number;
  y1: number;
  /** Seconds between big swells while inside. */
  every: [number, number];
  /** Ship grade that rides these seas without shipping water. */
  rating: number;
}

/**
 * Drifting ice: a stretch of cold sea strewn with icebergs and growlers that drift
 * slowly east or west. Ice is as hard as rock and it moves, so a gap can close.
 */
export interface IceField {
  kind: 'ice';
  y0: number;
  y1: number;
  /** How many pieces of ice; about a third are big bergs, the rest growlers. */
  count: number;
  /** East-west drift in px/s (negative drifts west). Ice that leaves the sea comes back on the other side. */
  drift: number;
  /** Fixed seed so the ice lies the same way every crossing. */
  seed: number;
  /** Great slabs of glacier ice instead of bergs and growlers: every piece is huge. */
  glacier?: boolean;
  /** Glacier size as a multiple of the usual (default 1). */
  size?: number;
  /** Keep the ice between these x (it drifts back and forth inside them) instead of across the whole sea. */
  x0?: number;
  x1?: number;
}

/**
 * A waterspout: a twisting column of water under a squall cloud that wanders back
 * and forth across the route. Near it the boat is spun and dragged in; caught in its
 * foot, the boat is lifted, flung out and loses a plank.
 */
export interface Waterspout {
  kind: 'spout';
  x: number;
  y: number;
  /** Pull radius. */
  radius: number;
  /** px/s along its beat between x0 and x1. */
  speed: number;
  x0: number;
  x1: number;
  /**
   * A hunting spout (stefanos): once the boat is within radius + 800 it wanders toward
   * it at this share of the boat's speed, and a fling throws the boat toward `tossAt`
   * (a whirlpool's eye), keeping `keepOff` px clear of that point itself.
   */
  chase?: number;
  tossAt?: { x: number; y: number };
  keepOff?: number;
}

/** A kelp bed (an ellipse): the oars foul in the weed, so every stroke pulls weakly and the boat drags. */
export interface KelpBed {
  kind: 'kelp';
  x: number;
  y: number;
  rx: number;
  ry: number;
  /** Sargasso weed (leg 9): golden floating weed instead of olive kelp. Same drag. */
  weed?: boolean;
}

/**
 * A swordfish run (leg 9): between y0 and y1 a swordfish charges the boat every few
 * seconds, fin up and a white wake behind it, then leaps where it thinks you'll be.
 * Turn or sprint off your line; a bill through the hull costs a plank.
 */
export interface Swordfish {
  kind: 'swordfish';
  y0: number;
  y1: number;
  every: [number, number];
  /** How many can be charging at once (default 1). */
  pack?: number;
}

/**
 * Steam vents on the sea bed (leg 5). Each one bubbles for a couple of seconds
 * (the warning) and then blows a column of scalding steam: a plank if you're on it.
 */
export interface VentField {
  kind: 'vent';
  /** Default radius in px for vents that don't set their own. */
  radius: number;
  /** Seconds of quiet between blows. */
  every: [number, number];
  vents: { x: number; y: number; r?: number }[];
  /** Geysers (leg 10): the same blow from the sea bed, in cold water. */
  geyser?: boolean;
}

/**
 * Within range of the island's volcano it lobs burning rocks at boats. Each is
 * marked by a red boil on the water a couple of seconds before it lands.
 */
export interface VolcanoBombs {
  kind: 'bombs';
  y0: number;
  y1: number;
  every: [number, number];
}

/**
 * A squally stretch of sea: every so often a gust comes down out of nowhere and
 * shoves the boat sideways for a few seconds. You see it coming as a dark patch of
 * ruffled water racing across the sea toward you, and hear it whistle.
 */
export interface GustZone {
  kind: 'gust';
  y0: number;
  y1: number;
  /** Seconds between gusts. */
  every: [number, number];
  /** How hard a gust shoves the boat at its peak, px/s. */
  strength: number;
  /** If set, gusts blow toward this point (a whirlpool's eye) instead of across the route. */
  toward?: { x: number; y: number };
}

/**
 * The Devil's Crevice (stefanos): a deep, winding channel between two cliffs down the
 * side of a crossing, 1000 fathoms long, ending at a cave where treasure is hidden.
 * Rowed from its north mouth (y0) south to the cave at y1. The rock west of it runs
 * to the edge of the sea; the east wall is WALL px thick.
 */
export interface Gorge {
  kind: 'gorge';
  y0: number;
  y1: number;
  /** Channel centre (x) and half-width; both wander by `wiggle` px down its length. */
  x: number;
  half: number;
  wiggle: number;
}

export const GORGE_WALL = 150;

/** The channel's centre x at this y. */
export function gorgeCentre(h: Gorge, y: number): number {
  return h.x + Math.sin((y - h.y0) / 420) * h.wiggle + Math.sin((y - h.y0) / 167 + 1.3) * h.wiggle * 0.25;
}

/** The channel's half-width at this y: narrowest in the deep middle. */
export function gorgeHalf(h: Gorge, y: number): number {
  return h.half * (0.75 + 0.25 * Math.cos((y - h.y0) / 290));
}

/** Where the cave mouth opens, at the south end. */
export function gorgeCave(h: Gorge): { x: number; y: number } {
  return { x: gorgeCentre(h, h.y1), y: h.y1 };
}

/**
 * A small island out at sea (an excursion's goal, see data/excursions.ts): sand, rock
 * and a tree or two. Solid like rock, but it doesn't hurt to bump.
 */
export interface Islet {
  kind: 'islet';
  x: number;
  y: number;
  r: number;
  look: 'palm' | 'pine' | 'bare';
}

/**
 * A hailstorm (leg 10): a black cloud over a patch of sea. Inside it, ice balls the
 * size of a fist come down round the boat; each shows as a dark ring on the water a
 * moment before it lands. Three hits crack a plank. Big enough to hurt, small enough
 * to row round.
 */
export interface HailStorm {
  kind: 'hail';
  x: number;
  y: number;
  radius: number;
  /** Seconds between hailstones aimed at the boat while inside. */
  every: [number, number];
}

/**
 * A pod of dolphins (leg 10): while you are between y0 and y1, one pod gathers off your
 * beam, then streams across your bow at where you'll be. Hold course and speed and the
 * pod slams into the hull for a plank; check, sprint or turn to let it by. It makes
 * `passes` runs (default 1: stefanos wants a single try), then heads off.
 */
export interface DolphinPod {
  kind: 'dolphins';
  y0: number;
  y1: number;
  passes?: number;
}

/**
 * A pod of great whales cruising just under the surface (leg 10). They swim slowly back
 * and forth between x0 and x1 along y, wandering `drift` px north and south, and never
 * come for you; run into one and it costs a plank.
 */
export interface WhalePodDeep {
  kind: 'whalepod';
  y: number;
  x0: number;
  x1: number;
  /** px/s. */
  speed: number;
  drift?: number;
  count?: number;
}

export type Hazard = WhalePodDeep | DolphinPod | Islet | HailStorm | Swordfish | Gorge | GustZone | VentField | VolcanoBombs | IceField | Waterspout | KelpBed | RoughSea | CurrentBand | Whirlpool | WaveTrigger | RockField | Squid | Cliff | StormCell | WhalePod | Siren | Pirate | Sharks;

export interface Pickup {
  id: string;
  /** keg: looks like a barrel but is a powder keg that blows a plank out. wreck: a drifting hulk to salvage. */
  kind: 'crate' | 'barrel' | 'bottle' | 'keg' | 'wreck';
  x: number;
  y: number;
  /** For a bottle: the torn map piece inside. */
  map?: string;
  /** For a bottle: a letter asking for a fish (message trades), made up when it's opened. */
  letter?: boolean;
}

export interface LegData {
  id: number;
  width: number;
  height: number;
  start: { x: number; y: number };
  islandId: number;
  /** World position of the island's top-left corner (island art is 240 x 136 at sea). */
  island: { x: number; y: number };
  hazards: Hazard[];
  /** A storm darkens the sky, brings rain and lightning, and sends swells more often. */
  weather?: 'clear' | 'storm';
  /** Where this crossing starts, for the HUD. */
  from: string;
  /** The ship going down where the voyage begins (leg 1 only). */
  wreck?: { x: number; y: number };
  /** A fog bank across the route between y0 and y1 (map px): the chart blurs and gulls and surf guide you. */
  fog?: { y0: number; y1: number };
  /** Things adrift to row up to and grab: wreckage from your ship, and a message in a bottle. */
  pickups?: Pickup[];
  /** One line for the boat menu on the island this leg sets off from. */
  brief?: string;
  /** Past this y (map px), a giant squid glides by under the boat, once per crossing. */
  squidPass?: { y: number; /** It doesn't just pass: it lashes the boat and grabs hold until you row free. */ attack?: boolean };
  /** Scenery: two pirate ships fighting it out in the distance, at this point (map px, may lie off the chart). */
  battle?: { x: number; y: number };
  /** Cold northern water: a grey-blue sea, a paler sky, and breath you can see. */
  cold?: boolean;
  /** Waves on this leg: crest height and planks lost per hit, as multiples of the usual. */
  waves?: {
    height: number;
    damage: number;
    /** Share of random swells that come as full-size waves. */
    bigShare?: number;
    /** Share of those full-size swells that come as rogue waves, 1.5x the size. */
    rogueShare?: number;
    /** How big those rogue waves are (default 1.5x a full-size wave). */
    rogueSize?: number;
    /** Share of random swells that come as a set of 3 or 4 in quick succession. */
    setShare?: number;
    /** Waves in such a set (default 3 or 4). */
    setSize?: [number, number];
  };
  /** Storm cells land somewhere new, at a new size and drift, on every crossing. */
  randomStorms?: boolean;
  /** Volcanic ash: a brown haze and ash falling out of the sky. */
  ash?: boolean;
  /** Warm southern water: a hot sun, a bright blue-green sea. */
  warm?: boolean;
  /** Seconds between random swells; 0 turns them off. */
  randomWaveEvery: [number, number];
}

// Wreckage from your own ship, drifted on ahead of you past the storm.
const PICKUPS_1: Pickup[] = [
  { id: 'l1-crate-a', kind: 'crate', x: 520, y: 1880 },
  { id: 'l1-barrel-a', kind: 'barrel', x: 930, y: 1760 },
  { id: 'l1-crate-b', kind: 'crate', x: 760, y: 1620 },
  { id: 'l1-barrel-b', kind: 'barrel', x: 820, y: 3260 },
  { id: 'l1-crate-c', kind: 'crate', x: 600, y: 3740 },
  { id: 'l1-bottle', kind: 'bottle', x: 600, y: 1250, map: 'map-1' },
];

const PICKUPS_3: Pickup[] = [
  { id: 'l3-crate-a', kind: 'crate', x: 620, y: 7000 },
  { id: 'l3-barrel-a', kind: 'barrel', x: 1180, y: 5200 },
  { id: 'l3-crate-b', kind: 'crate', x: 760, y: 4650 },
  { id: 'l3-barrel-b', kind: 'barrel', x: 400, y: 3300 },
  { id: 'l3-crate-c', kind: 'crate', x: 1000, y: 1700 },
];

const PICKUPS_2: Pickup[] = [
  { id: 'l2-crate-a', kind: 'crate', x: 700, y: 2050 },
  { id: 'l2-crate-needles', kind: 'crate', x: 1350, y: 5230 },
  { id: 'l2-barrel-a', kind: 'barrel', x: 360, y: 1700 },
  { id: 'l2-crate-b', kind: 'crate', x: 880, y: 1520 },
  { id: 'l2-barrel-b', kind: 'barrel', x: 560, y: 1300 },
];

const PICKUPS_4: Pickup[] = [
  { id: 'l4-crate-a', kind: 'crate', x: 1260, y: 8100 },
  { id: 'l4-barrel-a', kind: 'barrel', x: 520, y: 6300 },
  { id: 'l4-crate-b', kind: 'crate', x: 1100, y: 5200 },
  { id: 'l4-barrel-b', kind: 'barrel', x: 700, y: 3000 },
  { id: 'l4-crate-c', kind: 'crate', x: 360, y: 1900 },
  // Another torn map: it marks a hoard on Skerry Holm.
  { id: 'l4-bottle', kind: 'bottle', x: 1380, y: 4650, map: 'map-4' },
];

const PICKUPS_5: Pickup[] = [
  { id: 'l5-crate-a', kind: 'crate', x: 1300, y: 9000 },
  { id: 'l5-barrel-a', kind: 'barrel', x: 420, y: 7600 },
  { id: 'l5-crate-b', kind: 'crate', x: 1450, y: 6200 },
  { id: 'l5-barrel-b', kind: 'barrel', x: 560, y: 4300 },
  { id: 'l5-crate-c', kind: 'crate', x: 1200, y: 2500 },
  // A torn map in the ash-grey water: it marks a hoard on Brimstone Isle.
  { id: 'l5-bottle', kind: 'bottle', x: 260, y: 5300, map: 'map-5' },
];

const PICKUPS_6: Pickup[] = [
  { id: 'l6-crate-a', kind: 'crate', x: 500, y: 9800 },
  { id: 'l6-barrel-a', kind: 'barrel', x: 1350, y: 8600 },
  { id: 'l6-crate-b', kind: 'crate', x: 300, y: 6500 },
  { id: 'l6-barrel-b', kind: 'barrel', x: 1250, y: 4700 },
  { id: 'l6-crate-c', kind: 'crate', x: 700, y: 2700 },
  // Blown out to sea from Gale Head: a torn map of the headland.
  { id: 'l6-bottle', kind: 'bottle', x: 1550, y: 5900, map: 'map-6' },
];

const PICKUPS_7: Pickup[] = [
  { id: 'l7-crate-a', kind: 'crate', x: 1300, y: 13200 },
  { id: 'l7-barrel-a', kind: 'barrel', x: 400, y: 10000 },
  { id: 'l7-crate-b', kind: 'crate', x: 1450, y: 7400 },
  { id: 'l7-barrel-b', kind: 'barrel', x: 700, y: 5200 },
  { id: 'l7-crate-c', kind: 'crate', x: 1100, y: 2400 },
  // Frozen into a floe: a map of Saint Brendan's Isle.
  { id: 'l7-bottle', kind: 'bottle', x: 250, y: 6100, map: 'map-7' },
];

const PICKUPS_8: Pickup[] = [
  { id: 'l8-crate-a', kind: 'crate', x: 600, y: 17000 },
  { id: 'l8-barrel-a', kind: 'barrel', x: 1400, y: 13000 },
  { id: 'l8-crate-b', kind: 'crate', x: 300, y: 10000 },
  { id: 'l8-barrel-b', kind: 'barrel', x: 1300, y: 6000 },
  { id: 'l8-crate-c', kind: 'crate', x: 800, y: 2900 },
  // A map of Ben's Island, the island that shows itself one day in seven.
  { id: 'l8-bottle', kind: 'bottle', x: 1550, y: 8600, map: 'map-8' },
];

/** Rocks scattered across a band of sea (deterministic, so every crossing is the same). */
function scatter(seed: number, y0: number, y1: number, n: number, r0 = 11, r1 = 22, x0 = 80, x1 = 1720): { x: number; y: number; r: number }[] {
  let st = seed * 9301 + 49297;
  const rnd = () => (st = (st * 16807) % 2147483647) / 2147483647;
  const out: { x: number; y: number; r: number }[] = [];
  for (let i = 0; i < n; i++) out.push({ x: Math.round(x0 + rnd() * (x1 - x0)), y: Math.round(y0 + rnd() * (y1 - y0)), r: Math.round(r0 + rnd() * (r1 - r0)) });
  return out;
}

/**
 * Extra rocks for legs 1-5 (stefanos, Dec 21: rockier, big ones too): a scatter that
 * keeps clear of anything you must reach or that must stay open, so there is always
 * a way through.
 */
function rocky(seed: number, y0: number, y1: number, n: number, r0: number, r1: number, avoid: { x: number; y: number; r: number }[], x0 = 100, x1 = 1500): { x: number; y: number; r: number }[] {
  return scatter(seed, y0, y1, n, r0, r1, x0, x1).filter((k) => avoid.every((a) => Math.hypot(k.x - a.x, k.y - a.y) > k.r + a.r + 40));
}

/** Pickups to keep clear of rocks. */
const clearOf = (ps: Pickup[]) => ps.map((p) => ({ x: p.x, y: p.y, r: 30 }));

/** Rocks round a siren's rock: a broken ring of reef, open on one side (leg 3). */
function sirenReef(x: number, y: number, ring: number, gapAt: number): { x: number; y: number; r: number }[] {
  const out: { x: number; y: number; r: number }[] = [];
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    if (Math.abs(Math.atan2(Math.sin(a - gapAt), Math.cos(a - gapAt))) < 0.8) continue;
    out.push({ x: Math.round(x + Math.cos(a) * ring), y: Math.round(y + Math.sin(a) * ring), r: 12 + (i % 3) * 5 });
  }
  return out;
}

/** Golden Sargasso weed laid in mats across a band, with gaps to row through. */
function weedSea(seed: number, y0: number, y1: number): KelpBed[] {
  let st = seed * 7919 + 13;
  const rnd = () => (st = (st * 16807) % 2147483647) / 2147483647;
  const out: KelpBed[] = [];
  for (let y = y0 + 180; y < y1 - 120; y += 330 + rnd() * 120) {
    // Two or three mats across the sea at this line, leaving a gap somewhere.
    const gap = 200 + rnd() * 1400;
    for (let x = 150; x < 1700; x += 420 + rnd() * 160) {
      if (Math.abs(x - gap) < 260) continue;
      out.push({ kind: 'kelp', weed: true, x: Math.round(x), y: Math.round(y + (rnd() - 0.5) * 80), rx: Math.round(200 + rnd() * 90), ry: Math.round(120 + rnd() * 60) });
    }
  }
  return out;
}

const PICKUPS_9: Pickup[] = [
  { id: 'l9-crate-a', kind: 'crate', x: 1300, y: 20800 },
  // The flotsam field (stefanos): a merchantman's cargo, barrels everywhere, and a few of
  // them are powder kegs that look just the same.
  ...[[300, 18000], [470, 18150], [650, 17950], [820, 18250], [990, 18050], [1160, 18200], [1330, 17980], [1500, 18300], [380, 18420], [740, 18480], [1080, 18440], [1420, 18520], [560, 18320], [1250, 18380]].map(
    ([x, y], i): Pickup => ({ id: `l9-flot-${i}`, kind: 'barrel', x, y }),
  ),
  ...[[560, 18070], [900, 18140], [1240, 18090], [640, 18500], [1040, 18300], [1380, 18180]].map(([x, y], i): Pickup => ({ id: `l9-keg-${i}`, kind: 'keg', x, y })),
  // A drifting wreck with her hold still full; the pirates nearby want it too.
  { id: 'l9-wreck', kind: 'wreck', x: 1250, y: 13750 },
  { id: 'l9-barrel-a', kind: 'barrel', x: 500, y: 17000 },
  { id: 'l9-crate-b', kind: 'crate', x: 1400, y: 13000 },
  { id: 'l9-barrel-b', kind: 'barrel', x: 300, y: 9900 },
  { id: 'l9-crate-c', kind: 'crate', x: 1200, y: 5600 },
  { id: 'l9-barrel-c', kind: 'barrel', x: 600, y: 2600 },
  // Tangled in the weed: a map of Antillia, the island of the seven cities.
  { id: 'l9-bottle', kind: 'bottle', x: 900, y: 19400, map: 'map-9' },
];

const PICKUPS_10: Pickup[] = [
  { id: 'l10-crate-a', kind: 'crate', x: 1300, y: 22800 },
  { id: 'l10-barrel-a', kind: 'barrel', x: 400, y: 18800 },
  { id: 'l10-crate-b', kind: 'crate', x: 1450, y: 15800 },
  { id: 'l10-barrel-b', kind: 'barrel', x: 250, y: 12200 },
  { id: 'l10-crate-c', kind: 'crate', x: 900, y: 7900 },
  { id: 'l10-barrel-c', kind: 'barrel', x: 1200, y: 3000 },
];

// Legs 11 to 13: the shared ring of rocks round each island, the way in from the south.
const ISLE_RING = [{ x: 1451, y: 417, r: 15 }, { x: 1409, y: 538, r: 18 }, { x: 1335, y: 645, r: 14 }, { x: 1232, y: 733, r: 20 }, { x: 1108, y: 794, r: 18 }, { x: 692, y: 794, r: 18 }, { x: 568, y: 733, r: 17 }, { x: 465, y: 645, r: 15 }, { x: 391, y: 538, r: 16 }, { x: 349, y: 417, r: 14 }];

const PICKUPS_11: Pickup[] = [
  { id: 'l11-crate-a', kind: 'crate', x: 1250, y: 25800 },
  { id: 'l11-barrel-a', kind: 'barrel', x: 450, y: 21000 },
  { id: 'l11-crate-b', kind: 'crate', x: 1400, y: 16900 },
  { id: 'l11-keg-a', kind: 'keg', x: 700, y: 14000 },
  { id: 'l11-barrel-b', kind: 'barrel', x: 1200, y: 10500 },
  { id: 'l11-crate-c', kind: 'crate', x: 500, y: 4900 },
];
const PICKUPS_12: Pickup[] = [
  { id: 'l12-crate-a', kind: 'crate', x: 500, y: 27400 },
  { id: 'l12-barrel-a', kind: 'barrel', x: 1350, y: 22400 },
  { id: 'l12-keg-a', kind: 'keg', x: 800, y: 18200 },
  { id: 'l12-crate-b', kind: 'crate', x: 450, y: 14800 },
  { id: 'l12-barrel-b', kind: 'barrel', x: 1250, y: 9600 },
  { id: 'l12-crate-c', kind: 'crate', x: 900, y: 3300 },
];
const PICKUPS_13: Pickup[] = [
  { id: 'l13-crate-a', kind: 'crate', x: 1300, y: 29400 },
  { id: 'l13-keg-a', kind: 'keg', x: 600, y: 25800 },
  { id: 'l13-barrel-a', kind: 'barrel', x: 450, y: 19600 },
  { id: 'l13-crate-b', kind: 'crate', x: 1350, y: 14600 },
  { id: 'l13-keg-b', kind: 'keg', x: 900, y: 11600 },
  { id: 'l13-barrel-b', kind: 'barrel', x: 500, y: 8800 },
  { id: 'l13-crate-c', kind: 'crate', x: 1200, y: 3000 },
];

// Wandering whirlpools: their gusts blow toward the eye wherever it has got to, so each
// gust zone is handed the whirlpool itself as its `toward`.
// Leg 10's drift too (stefanos), less far and more slowly than the later ones.
// The first two are a pair of giants (stefanos), one on either side with a comfortable way between.
// They swing together, so that way moves but never narrows, and their pull reaches less far past the
// rim than the others' does, so the middle of it is quiet.
const WH10A: Whirlpool = { kind: 'whirlpool', x: 255, y: 22200, radius: 500, core: 23, pull: 310, pulls: GIANT_PULL, reach: 250, wander: { range: 55, period: 64 } };
const WH10A2: Whirlpool = { kind: 'whirlpool', x: 1545, y: 22200, radius: 500, core: 23, pull: 310, pulls: GIANT_PULL, reach: 250, wander: { range: 55, period: 64 } };
const WH10B: Whirlpool = { kind: 'whirlpool', x: 1350, y: 20400, radius: 400, core: 18, pull: 310, pulls: FRISLAND_PULL, wander: { range: 300, period: 60, phase: Math.PI } };
const WH10C: Whirlpool = { kind: 'whirlpool', x: 700, y: 18300, radius: 400, core: 18, pull: 310, pulls: FRISLAND_PULL, wander: { range: 300, period: 66, phase: 1 } };
const WH10D: Whirlpool = { kind: 'whirlpool', x: 1250, y: 16200, radius: 400, core: 18, pull: 310, pulls: FRISLAND_PULL, wander: { range: 300, period: 58, phase: Math.PI + 1 } };
const WH10E: Whirlpool = { kind: 'whirlpool', x: 450, y: 9000, radius: 400, core: 18, pull: 310, pulls: FRISLAND_PULL, wander: { range: 300, period: 62, phase: 2 } };
const WH10F: Whirlpool = { kind: 'whirlpool', x: 1350, y: 7600, radius: 400, core: 18, pull: 310, pulls: FRISLAND_PULL, wander: { range: 300, period: 56, phase: Math.PI + 2 } };
const WH10G: Whirlpool = { kind: 'whirlpool', x: 600, y: 5200, radius: 400, core: 18, pull: 310, pulls: FRISLAND_PULL, wander: { range: 300, period: 64, phase: 0.5 } };
const WH10H: Whirlpool = { kind: 'whirlpool', x: 1300, y: 3400, radius: 400, core: 18, pull: 310, pulls: FRISLAND_PULL, wander: { range: 300, period: 58, phase: Math.PI } };
const WH11A: Whirlpool = { kind: 'whirlpool', x: 900, y: 24300, radius: 400, core: 18, pull: 315, wander: { range: 480, period: 60 } };
const WH11B: Whirlpool = { kind: 'whirlpool', x: 900, y: 19000, radius: 400, core: 18, pull: 315, wander: { range: 500, period: 52, phase: Math.PI } };
const WH11C: Whirlpool = { kind: 'whirlpool', x: 600, y: 13400, radius: 380, core: 17, pull: 310, wander: { range: 320, period: 44 } };
const WH11D: Whirlpool = { kind: 'whirlpool', x: 1200, y: 12300, radius: 380, core: 17, pull: 310, wander: { range: 320, period: 40, phase: 2 } };
const WH11E: Whirlpool = { kind: 'whirlpool', x: 900, y: 6000, radius: 420, core: 19, pull: 320, wander: { range: 600, period: 48 } };
const WH12A: Whirlpool = { kind: 'whirlpool', x: 1200, y: 18600, radius: 400, core: 18, pull: 320, wander: { range: 400, period: 55 } };
const WH13A: Whirlpool = { kind: 'whirlpool', x: 700, y: 22200, radius: 410, core: 19, pull: 325, wander: { range: 420, period: 50 } };
const WH13B: Whirlpool = { kind: 'whirlpool', x: 1100, y: 20800, radius: 410, core: 19, pull: 325, wander: { range: 420, period: 46, phase: Math.PI } };
const WH13C: Whirlpool = { kind: 'whirlpool', x: 900, y: 5300, radius: 430, core: 20, pull: 330, wander: { range: 600, period: 44, phase: 1 } };

/** The Narrows (leg 12): two rows of huge rocks across the sea with a gap between, the tide pouring through. */
const NARROWS = [
  { x: 120, y: 14200, r: 110 }, { x: 330, y: 14150, r: 105 }, { x: 540, y: 14200, r: 100 },
  { x: 1060, y: 14200, r: 100 }, { x: 1270, y: 14150, r: 105 }, { x: 1480, y: 14200, r: 110 }, { x: 1690, y: 14150, r: 105 },
];

/** Where legs 1 and 2 must stay open: what you row for, the whirlpools and squid, and the ways round. */
const KEEP_1 = [...clearOf(PICKUPS_1), { x: 760, y: 2690, r: 215 }, { x: 1200, y: 2350, r: 170 }, { x: 1284, y: 3200, r: 150 }, { x: 1180, y: 2900, r: 60 }, { x: 790, y: 3726, r: 110 }, { x: 300, y: 3300, r: 280 }, { x: 1080, y: 2700, r: 60 }, { x: 972, y: 640, r: 160 }];
const KEEP_2 = [...clearOf(PICKUPS_2), { x: 520, y: 4050, r: 200 }, { x: 1100, y: 3800, r: 200 }, { x: 860, y: 5350, r: 130 }, { x: 720, y: 3250, r: 140 }, { x: 1350, y: 3300, r: 70 }, { x: 1330, y: 5230, r: 170 }];

export const LEGS: LegData[] = [
  {
    id: 1,
    width: 1400,
    // 950 fathoms to the beach (stefanos): short, with something always coming up.
    height: 4186,
    start: { x: 700, y: 3986 },
    islandId: 1,
    island: { x: 600, y: 160 },
    squidPass: { y: 1100 },
    fog: { y0: 1180, y1: 1850 },
    pickups: PICKUPS_1,
    from: 'The wreck',
    wreck: { x: 790, y: 3726 },
    hazards: [
      // Rocks strewn across the approach to the island: weave through them to land.
      { kind: 'rocks', rocks: [{ x: 560, y: 360, r: 10 }, { x: 880, y: 350, r: 11 }, { x: 470, y: 440, r: 9 }, { x: 980, y: 460, r: 10 }, { x: 640, y: 520, r: 8 }, { x: 820, y: 560, r: 9 }, { x: 380, y: 600, r: 10 }, { x: 1080, y: 620, r: 9 }, { x: 700, y: 680, r: 11 }, { x: 520, y: 740, r: 9 }, { x: 930, y: 760, r: 10 }, { x: 300, y: 500, r: 8 }, { x: 1150, y: 420, r: 9 }, { x: 760, y: 420, r: 7 }] },
      // 0. A wave early on (stefanos), slow enough to learn to turn into it.
      { kind: 'wave', triggerY: 3800, from: 'west', speed: 55 },
      // 1. A side current: cut across it at an angle.
      { kind: 'current', y: 3370, height: 220, dx: -1, dy: 0.15, strength: 48 },
      // Off to the right: a cliff with something glinting at its foot, behind spikes.
      { kind: 'cliff', x: 1300, y0: 2980, y1: 3480, loot: { id: 'l1-cliff', x: 1284, y: 3200 } },
      {
        kind: 'rocks',
        spiky: true,
        rocks: [
          { x: 1180, y: 3050, r: 9 }, { x: 1235, y: 3100, r: 8 }, { x: 1150, y: 3160, r: 8 },
          { x: 1210, y: 3240, r: 9 }, { x: 1265, y: 3290, r: 8 }, { x: 1160, y: 3320, r: 9 },
          { x: 1240, y: 3390, r: 8 }, { x: 1275, y: 3120, r: 7 }, { x: 1120, y: 3240, r: 7 },
        ],
      },
      // 2. The next big wave, alone and in clear view: turn the bow into it.
      { kind: 'wave', triggerY: 3120, from: 'east', speed: 62 },
      // 3. A whirlpool on the direct route, ringed by rocks.
      { kind: 'whirlpool', x: 760, y: 2690, radius: 190, core: 16, pull: 75 },
      {
        kind: 'rocks',
        rocks: [
          { x: 520, y: 2570, r: 11 },
          { x: 990, y: 2810, r: 12 },
          { x: 600, y: 2910, r: 9 },
          { x: 930, y: 2500, r: 10 },
        ],
      },
      // Reefs scattered under the storm: hard to see in the rain, so pick your line early.
      {
        kind: 'rocks',
        rocks: [
          { x: 180, y: 2420, r: 10 }, { x: 470, y: 2380, r: 11 }, { x: 800, y: 2470, r: 10 }, { x: 1000, y: 2450, r: 9 },
          { x: 260, y: 2760, r: 9 }, { x: 960, y: 2540, r: 11 }, { x: 180, y: 2620, r: 10 }, { x: 300, y: 2930, r: 10 },
          { x: 730, y: 2970, r: 11 }, { x: 1040, y: 2980, r: 10 }, { x: 120, y: 2840, r: 8 },
        ],
      },
      // More rocks all down the crossing, big ones off to the sides (stefanos). Kept clear of the
      // whirlpool, the way round the head current's east end, where the side current drops you, the cliff chest and the beach.
      { kind: 'rocks', rocks: [...rocky(11, 2560, 3640, 16, 11, 22, KEEP_1, 100, 1240), ...rocky(12, 850, 2120, 18, 11, 26, KEEP_1, 100, 1300), { x: 80, y: 2560, r: 55 }, { x: 1270, y: 1950, r: 60 }, { x: 150, y: 1300, r: 50 }] },
      // A storm that stands still over the west side (stefanos): row through it, or pass it to the
      // east, where there is also a way round the head current.
      { kind: 'stormcell', x: 150, y: 2520, radius: 780, speed: 0 },
      // 4. A current pushing straight back, faster than you row: burst through or go round its east end.
      { kind: 'current', y: 2150, height: 260, dx: 0, dy: 1, strength: 27, x0: 0, x1: 1060 },
      // 5. A last wave from the other side.
      { kind: 'wave', triggerY: 1500, from: 'west', speed: 70 },
    ],
    randomWaveEvery: [28, 45],
  },
  {
    id: 2,
    width: 1600,
    height: 6630,
    start: { x: 800, y: 6430 },
    islandId: 2,
    island: { x: 450, y: 160 },
    squidPass: { y: 1100, attack: true },
    fog: { y0: 1180, y1: 1800 },
    pickups: PICKUPS_2,
    battle: { x: -60, y: 5450 },
    from: 'Gull Rock',
    weather: 'storm',
    hazards: [
      // Rocks strewn across the approach to the island: weave through them to land.
      // A reef in two arms funnels you into a channel up to the island.
      { kind: 'rocks', rocks: [{ x: 200, y: 820, r: 12 }, { x: 960, y: 860, r: 11 }, { x: 221, y: 748, r: 11 }, { x: 910, y: 785, r: 10 }, { x: 243, y: 676, r: 10 }, { x: 860, y: 710, r: 9 }, { x: 265, y: 605, r: 12 }, { x: 810, y: 635, r: 11 }, { x: 286, y: 533, r: 11 }, { x: 760, y: 560, r: 10 }, { x: 308, y: 461, r: 10 }, { x: 710, y: 485, r: 9 }, { x: 330, y: 390, r: 12 }, { x: 660, y: 410, r: 11 }] },
      // 1. Off Gull Rock, a current shoves you east.
      { kind: 'current', y: 5750, height: 250, dx: 1, dy: 0.1, strength: 32, bend: { amp: 160, len: 1500 } },
      // Off to the right: the Needles, tall sea stacks with wreck salvage caught among them.
      {
        kind: 'rocks',
        rocks: [
          { x: 1300, y: 5050, r: 34 }, { x: 1420, y: 5170, r: 40 }, { x: 1250, y: 5270, r: 28 },
          { x: 1390, y: 5390, r: 36 }, { x: 1500, y: 5310, r: 26 }, { x: 1180, y: 5130, r: 22 },
        ],
      },
      // Two pirate sloops work this stretch: one past the Needles, one before the heavy seas.
      { kind: 'pirate', y: 4550, x0: 200, x1: 1400, speed: 36, range: 320 },
      { kind: 'pirate', y: 2000, x0: 250, x1: 1350, speed: 40, range: 340 },
      // 2. The first squid, just off the direct line.
      { kind: 'squid', x: 860, y: 5350, radius: 110 },
      // 3. A big wave from the west while you steer around it.
      { kind: 'wave', triggerY: 4950, from: 'west', speed: 70 },
      // 4. Twin whirlpools with rocks between: thread the gap or go wide.
      { kind: 'whirlpool', x: 520, y: 4050, radius: 180, core: 16, pull: 80 },
      { kind: 'whirlpool', x: 1100, y: 3800, radius: 180, core: 16, pull: 80 },
      {
        kind: 'rocks',
        rocks: [
          { x: 800, y: 4130, r: 12 },
          { x: 760, y: 3770, r: 10 },
          { x: 880, y: 3650, r: 11 },
          { x: 300, y: 3700, r: 9 },
          { x: 1350, y: 4150, r: 10 },
        ],
      },
      // Heavy seas: a cock-boat barely survives them; a coble or bigger rides them out.
      { kind: 'roughsea', y0: 2500, y1: 3250, every: [4, 6], rating: 3 },
      // A storm cell inside the storm: blacker cloud, lightning that can hit you.
      { kind: 'stormcell', x: 1500, y: 3000, radius: 900, speed: -10 },
      // 5. A second squid where the boat comes out of the gap.
      { kind: 'squid', x: 720, y: 3250, radius: 120 },
      // 6. A head current: dig in and row.
      { kind: 'current', y: 2450, height: 300, dx: 0, dy: 1, strength: 30, x0: 0, x1: 1220, bend: { amp: 120, len: 1300, phase: 1.2 } },
      // More rocks (stefanos): the long open run to the island, with a few big ones off to the sides.
      { kind: 'rocks', rocks: [...rocky(21, 1050, 2400, 14, 12, 30, [...clearOf(PICKUPS_2), { x: 720, y: 3250, r: 120 }]), { x: 220, y: 1700, r: 60 }, { x: 1380, y: 2250, r: 70 }, { x: 1300, y: 4450, r: 55 }, { x: 250, y: 4950, r: 65 }] },
      // And more again (stefanos), from Gull Rock's current to the heavy seas.
      { kind: 'rocks', rocks: [...rocky(22, 3420, 5700, 26, 12, 28, KEEP_2), ...rocky(23, 2480, 3180, 7, 12, 24, KEEP_2), { x: 200, y: 5650, r: 60 }, { x: 1450, y: 3500, r: 65 }, { x: 180, y: 3350, r: 55 }] },
      // 7. Two last waves from opposite sides.
      { kind: 'wave', triggerY: 1900, from: 'east', speed: 75 },
      { kind: 'wave', triggerY: 1350, from: 'north', speed: 62 },
    ],
    randomWaveEvery: [9, 15],
    // Storm seas: higher swells, and a third of the random ones are full-size waves.
    waves: { height: 1.5, damage: 1, bigShare: 0.35 },
    randomStorms: true,
  },
  {
    id: 3,
    width: 1600,
    height: 8400,
    start: { x: 800, y: 8200 },
    islandId: 3,
    island: { x: 680, y: 160 },
    from: 'Saltmarsh Key',
    brief: 'Sailors talk of sharks, whales, sirens and a pirate sloop on this crossing.',
    fog: { y0: 4250, y1: 4950 },
    pickups: PICKUPS_3,
    hazards: [
      // Rocks strewn across the approach to the island.
      { kind: 'rocks', rocks: [{ x: 640, y: 360, r: 10 }, { x: 960, y: 350, r: 11 }, { x: 550, y: 440, r: 9 }, { x: 1060, y: 460, r: 10 }, { x: 720, y: 520, r: 8 }, { x: 900, y: 560, r: 9 }, { x: 460, y: 600, r: 10 }, { x: 1160, y: 620, r: 9 }, { x: 780, y: 680, r: 11 }, { x: 600, y: 740, r: 9 }, { x: 1010, y: 760, r: 10 }, { x: 380, y: 500, r: 8 }, { x: 1230, y: 420, r: 9 }, { x: 840, y: 420, r: 7 }] },
      // 1. Sharks circle off Saltmarsh Key. Empty hold, and they only look.
      { kind: 'sharks', x: 800, y: 7450, radius: 380, count: 5 },
      // 2. A pod of whales: watch for the rings of bubbles.
      { kind: 'whale', x: 700, y: 6650, radius: 430, every: [5, 9] },
      { kind: 'wave', triggerY: 6100, from: 'east', speed: 66 },
      // 3. A pirate sloop beating back and forth across the route.
      { kind: 'pirate', y: 5650, x0: 180, x1: 1420, speed: 38, range: 340 },
      // 4. In the fog, two siren rocks sing you toward them.
      { kind: 'siren', x: 560, y: 4620, radius: 330 },
      { kind: 'siren', x: 1120, y: 4480, radius: 300 },
      // Reefs round the siren rocks (stefanos: rockier): let them pull you in and you hit them.
      { kind: 'rocks', rocks: [...sirenReef(560, 4620, 150, 0), ...sirenReef(1120, 4480, 140, Math.PI)] },
      // The empty first half, rockier now, with big stacks off to the sides.
      { kind: 'rocks', rocks: [...rocky(31, 5300, 7100, 16, 12, 30, [...clearOf(PICKUPS_3), { x: 800, y: 7450, r: 60 }]), ...rocky(32, 1650, 2650, 8, 12, 28, clearOf(PICKUPS_3)), { x: 230, y: 6300, r: 65 }, { x: 1380, y: 5400, r: 75 }, { x: 260, y: 3000, r: 60 }] },
      // 5. A whirlpool with spikes on its east side.
      { kind: 'whirlpool', x: 900, y: 3650, radius: 190, core: 16, pull: 82 },
      { kind: 'rocks', spiky: true, rocks: [{ x: 1120, y: 3600, r: 9 }, { x: 1170, y: 3660, r: 8 }, { x: 1100, y: 3720, r: 8 }, { x: 1190, y: 3560, r: 7 }] },
      // Heavy seas past the whirlpool: only a coble or bigger rides them out.
      { kind: 'roughsea', y0: 2700, y1: 3450, every: [3.5, 5.5], rating: 4 },
      // 6. A storm cell drifting across the middle.
      { kind: 'stormcell', x: 1400, y: 3000, radius: 950, speed: -9 },
      // 7. More sharks, and a second pod nearer the island.
      { kind: 'sharks', x: 520, y: 2350, radius: 330, count: 4 },
      { kind: 'whale', x: 1120, y: 2050, radius: 380, every: [6, 10] },
      { kind: 'wave', triggerY: 2700, from: 'west', speed: 70 },
      // 8. A head current to finish: row hard or go round its east end.
      { kind: 'current', y: 1350, height: 260, dx: 0, dy: 1, strength: 28, x0: 0, x1: 1260, bend: { amp: 140, len: 1400, phase: 2.5 } },
    ],
    randomWaveEvery: [9, 14],
    // Open-ocean swell: twice as high, often full-size, and a side-on hit costs two planks.
    waves: { height: 2, damage: 2, bigShare: 0.5 },
    randomStorms: true,
  },
  {
    id: 4,
    width: 1700,
    height: 9200,
    start: { x: 850, y: 9000 },
    islandId: 4,
    island: { x: 640, y: 160 },
    from: 'Whalebone Cay',
    brief: 'North into cold water: kelp, waterspouts, and drifting ice in the fog.',
    cold: true,
    // Northern swells: the biggest yet, and twice as damaging (stefanos).
    waves: { height: 2.6, damage: 2, bigShare: 0.6 },
    randomStorms: true,
    fog: { y0: 3500, y1: 4300 },
    pickups: PICKUPS_4,
    hazards: [
      // Rocks and weed on the approach to Skerry Holm.
      { kind: 'rocks', rocks: [{ x: 600, y: 360, r: 10 }, { x: 920, y: 350, r: 11 }, { x: 510, y: 440, r: 9 }, { x: 1020, y: 460, r: 10 }, { x: 680, y: 520, r: 8 }, { x: 860, y: 560, r: 9 }, { x: 420, y: 600, r: 10 }, { x: 1120, y: 620, r: 9 }, { x: 740, y: 680, r: 11 }, { x: 560, y: 740, r: 9 }, { x: 970, y: 760, r: 10 }, { x: 340, y: 500, r: 8 }, { x: 1190, y: 420, r: 9 }, { x: 800, y: 420, r: 7 }] },
      { kind: 'kelp', x: 420, y: 980, rx: 260, ry: 160 },
      { kind: 'kelp', x: 1240, y: 1040, rx: 240, ry: 150 },
      // 1. Kelp beds off Whalebone Cay with a channel of clear water between.
      { kind: 'kelp', x: 470, y: 8150, rx: 330, ry: 230 },
      { kind: 'kelp', x: 1280, y: 7950, rx: 320, ry: 240 },
      { kind: 'wave', triggerY: 7500, from: 'west', speed: 66 },
      // 2. A squall line throws down two waterspouts that wander across the way.
      { kind: 'spout', x: 500, y: 6900, radius: 210, speed: 26, x0: 220, x1: 1480 },
      { kind: 'spout', x: 1300, y: 6450, radius: 190, speed: -30, x0: 220, x1: 1480 },
      // 3. The first ice: growlers and bergs drifting west.
      { kind: 'ice', y0: 5150, y1: 6000, count: 26, drift: -7, seed: 11 },
      // Heavy seas past the ice: a coble or bigger rides them.
      { kind: 'roughsea', y0: 4450, y1: 4950, every: [3.5, 5.5], rating: 4 },
      // 4. Ice in the fog, drifting the other way: bergs loom out of the murk.
      { kind: 'ice', y0: 3500, y1: 4300, count: 22, drift: 6, seed: 23 },
      // Rocks hidden in the ice fog, and more on the long empty run before it (stefanos: rockier).
      { kind: 'rocks', rocks: [...rocky(41, 3550, 4250, 10, 12, 26, clearOf(PICKUPS_4), 150, 1550), ...rocky(42, 6100, 7900, 16, 13, 30, clearOf(PICKUPS_4), 150, 1550), ...rocky(43, 1750, 2850, 8, 12, 28, clearOf(PICKUPS_4), 150, 1550), { x: 260, y: 7300, r: 70 }, { x: 1470, y: 6200, r: 80 }, { x: 1450, y: 5000, r: 70 }, { x: 280, y: 2500, r: 65 }] },
      // 5. Whales feeding in the cold water past the fog.
      { kind: 'whale', x: 1100, y: 2950, radius: 420, every: [5, 9] },
      { kind: 'wave', triggerY: 3200, from: 'east', speed: 70 },
      // A storm cell somewhere on the way (it moves and resizes every crossing).
      { kind: 'stormcell', x: 300, y: 5000, radius: 900, speed: 9 },
      // 6. A last waterspout, and a head current to finish.
      { kind: 'spout', x: 800, y: 2250, radius: 220, speed: 34, x0: 200, x1: 1500 },
      { kind: 'current', y: 1450, height: 260, dx: 0, dy: 1, strength: 28, x0: 380, x1: 1700, bend: { amp: 150, len: 1600, phase: 0.6 } },
    ],
    randomWaveEvery: [8, 12],
  },
  {
    id: 5,
    width: 1800,
    height: 10600,
    start: { x: 900, y: 10400 },
    islandId: 5,
    island: { x: 640, y: 160 },
    from: 'Skerry Holm',
    brief: 'South to the burning isle: boiling vents, a volcano that throws rock, and pirate sloops and two great pirate ships working the ash.',
    ash: true,
    // A modest step up from leg 4 (stefanos): bigger, more frequent swells.
    waves: { height: 2.9, damage: 2, bigShare: 0.68 },
    randomStorms: true,
    fog: { y0: 3900, y1: 4700 },
    pickups: PICKUPS_5,
    hazards: [
      // Black lava rocks strewn round the approach to Brimstone Isle; the way in is from the south.
      { kind: 'rocks', rocks: [{ x: 1302, y: 464, r: 10 }, { x: 1253, y: 558, r: 15 }, { x: 1176, y: 640, r: 14 }, { x: 1076, y: 706, r: 13 }, { x: 957, y: 753, r: 12 }, { x: 562, y: 753, r: 15 }, { x: 443, y: 706, r: 14 }, { x: 343, y: 640, r: 13 }, { x: 266, y: 558, r: 12 }, { x: 217, y: 464, r: 11 }] },
      // 1. Out of Skerry Holm's calm water a warm current sweeps east.
      { kind: 'current', y: 9050, height: 240, dx: 1, dy: 0.12, strength: 36, bend: { amp: 170, len: 1700, phase: 0.9 } },
      { kind: 'wave', triggerY: 8800, from: 'west', speed: 70 },
      // Black lava rocks and spires out of Skerry Holm's calm (stefanos: rockier, big ones too).
      { kind: 'rocks', rocks: [...rocky(51, 7900, 9300, 14, 13, 30, clearOf(PICKUPS_5), 150, 1650), { x: 300, y: 8700, r: 70 }, { x: 1500, y: 8000, r: 85 }, { x: 1550, y: 3300, r: 70 }] },
      // 2. The first pirate sloop works the open water.
      { kind: 'pirate', y: 8400, x0: 200, x1: 1600, speed: 40, range: 340 },
      // Behind her, the first great pirate ship (stefanos: this level was too easy).
      { kind: 'pirate', y: 7600, x0: 300, x1: 1500, speed: 60, range: 540, big: true },
      // 3. The first vents: the sea bubbles, then blows steam. Watch for the boil.
      { kind: 'vent', radius: 85, every: [5, 9], vents: [{ x: 420, y: 7750 }, { x: 900, y: 7600, r: 110 }, { x: 1350, y: 7800 }, { x: 650, y: 7300 }, { x: 1150, y: 7200, r: 95 }, { x: 260, y: 7150 }] },
      { kind: 'sharks', x: 1450, y: 7350, radius: 340, count: 4 },
      // Heavy seas: only a balinger or bigger rides them.
      { kind: 'roughsea', y0: 6450, y1: 7000, every: [3, 5], rating: 5 },
      { kind: 'wave', triggerY: 6300, from: 'east', speed: 74 },
      // 4. A lava causeway runs right across the sea: three gaps to find.
      { kind: 'rocks', rocks: [{ x: 60, y: 5986, r: 13 }, { x: 117, y: 6004, r: 20 }, { x: 175, y: 5959, r: 18 }, { x: 233, y: 5978, r: 16 }, { x: 291, y: 5933, r: 14 }, { x: 349, y: 5952, r: 21 }, { x: 523, y: 5881, r: 15 }, { x: 581, y: 5900, r: 13 }, { x: 639, y: 5854, r: 20 }, { x: 697, y: 5873, r: 18 }, { x: 755, y: 5828, r: 16 }, { x: 813, y: 5847, r: 14 }, { x: 871, y: 5802, r: 21 }, { x: 1044, y: 5795, r: 15 }, { x: 1102, y: 5750, r: 13 }, { x: 1160, y: 5769, r: 20 }, { x: 1218, y: 5723, r: 18 }, { x: 1276, y: 5742, r: 16 }, { x: 1334, y: 5697, r: 14 }, { x: 1392, y: 5716, r: 21 }, { x: 1566, y: 5645, r: 15 }, { x: 1624, y: 5664, r: 13 }, { x: 1682, y: 5619, r: 20 }, { x: 1740, y: 5638, r: 18 }] },
      // 5. The second sloop, beyond the causeway.
      { kind: 'pirate', y: 5050, x0: 250, x1: 1550, speed: 44, range: 360 },
      // And the second great ship, met in clear water before the fog.
      { kind: 'pirate', y: 5200, x0: 300, x1: 1500, speed: 60, range: 540, big: true },
      { kind: 'whirlpool', x: 1250, y: 4500, radius: 200, core: 16, pull: 84 },
      // 6. Vents in the fog: you hear the boil before you see it.
      { kind: 'vent', radius: 90, every: [4.5, 8], vents: [{ x: 500, y: 4550 }, { x: 820, y: 4250 }, { x: 380, y: 4000 }, { x: 980, y: 3950, r: 110 }] },
      { kind: 'whale', x: 600, y: 3350, radius: 420, every: [5, 9] },
      { kind: 'wave', triggerY: 3500, from: 'north', speed: 70 },
      // A storm cell somewhere on the way (it moves and resizes every crossing).
      { kind: 'stormcell', x: 1400, y: 6000, radius: 900, speed: -10 },
      // 7. A head current under the volcano.
      { kind: 'current', y: 2850, height: 260, dx: 0, dy: 1, strength: 30, x0: 0, x1: 1350, bend: { amp: 150, len: 1500, phase: 2.1 } },
      // 8. In range of the volcano: burning rocks fall where you're heading, and the last vents boil.
      { kind: 'bombs', y0: 300, y1: 2700, every: [2.8, 4.4] },
      { kind: 'vent', radius: 80, every: [5, 8.5], vents: [{ x: 420, y: 1900 }, { x: 1150, y: 2100 }, { x: 800, y: 1450 }, { x: 1350, y: 1200 }] },
    ],
    randomWaveEvery: [7, 10.5],
  },
  {
    id: 6,
    width: 1800,
    height: 11400,
    start: { x: 900, y: 11200 },
    islandId: 6,
    island: { x: 540, y: 160 },
    from: 'Brimstone Isle',
    brief: 'North to Gale Head: squalls that throw you onto the rocks, waterspouts, and pirates hunting in packs, with two great ships among them.',
    // Another modest step up from leg 5 in swell size and frequency.
    waves: { height: 3.1, damage: 2, bigShare: 0.72 },
    randomStorms: true,
    fog: { y0: 4300, y1: 5000 },
    pickups: PICKUPS_6,
    hazards: [
      // Rocks round Gale Head; the way in is from the south.
      { kind: 'rocks', rocks: [{ x: 1451, y: 417, r: 17 }, { x: 1409, y: 538, r: 11 }, { x: 1335, y: 645, r: 13 }, { x: 1232, y: 733, r: 12 }, { x: 1108, y: 794, r: 14 }, { x: 692, y: 794, r: 18 }, { x: 568, y: 733, r: 18 }, { x: 465, y: 645, r: 12 }, { x: 391, y: 538, r: 15 }, { x: 349, y: 417, r: 11 }] },
      // Rocks scattered all down the crossing (stefanos wanted more).
      { kind: 'rocks', rocks: [{ x: 1109, y: 9249, r: 11 }, { x: 380, y: 9574, r: 19 }, { x: 745, y: 8863, r: 22 }, { x: 895, y: 9475, r: 14 }, { x: 520, y: 8688, r: 17 }, { x: 101, y: 8789, r: 19 }, { x: 1013, y: 8571, r: 13 }, { x: 1429, y: 9160, r: 16 }, { x: 399, y: 5095, r: 13 }, { x: 699, y: 5304, r: 21 }, { x: 110, y: 5974, r: 18 }, { x: 1498, y: 5825, r: 18 }, { x: 559, y: 5815, r: 15 }, { x: 1139, y: 5686, r: 14 }, { x: 1191, y: 5252, r: 21 }, { x: 155, y: 5245, r: 21 }, { x: 145, y: 2413, r: 18 }, { x: 1647, y: 1386, r: 12 }, { x: 552, y: 2081, r: 16 }, { x: 1104, y: 1534, r: 18 }, { x: 706, y: 2479, r: 16 }, { x: 698, y: 1617, r: 15 }, { x: 1546, y: 1964, r: 11 }, { x: 478, y: 1329, r: 18 }, { x: 965, y: 1779, r: 21 }, { x: 1682, y: 2552, r: 21 }] },
      // 1. Out of the calm water, a current curling west.
      { kind: 'current', y: 9950, height: 250, dx: -1, dy: 0.1, strength: 38, bend: { amp: 180, len: 1600, phase: 0.4 } },
      { kind: 'wave', triggerY: 9650, from: 'east', speed: 72 },
      // 2. The first pirate pack: three sloops on one beat, and they hunt together.
      { kind: 'pirate', y: 9000, x0: 150, x1: 1650, speed: 42, range: 440, count: 3 },
      // A great pirate ship sails with them (stefanos: this level was too easy).
      { kind: 'pirate', y: 8700, x0: 300, x1: 1500, speed: 60, range: 700, big: true },
      // 3. Two waterspouts wander across the way.
      { kind: 'spout', x: 500, y: 8250, radius: 230, speed: 36, x0: 150, x1: 1000 },
      { kind: 'spout', x: 1300, y: 7950, radius: 210, speed: 30, x0: 850, x1: 1650 },
      // 4. The first squalls: gusts shove you sideways among the rocks.
      { kind: 'gust', y0: 6900, y1: 7700, every: [4, 7], strength: 72 },
      { kind: 'rocks', rocks: [{ x: 1286, y: 6945, r: 21 }, { x: 792, y: 7180, r: 18 }, { x: 858, y: 7031, r: 13 }, { x: 1154, y: 6915, r: 16 }, { x: 229, y: 7331, r: 12 }, { x: 892, y: 7304, r: 11 }, { x: 1001, y: 7015, r: 17 }, { x: 779, y: 7412, r: 22 }, { x: 209, y: 7187, r: 12 }, { x: 1371, y: 7160, r: 15 }, { x: 1612, y: 7160, r: 14 }, { x: 816, y: 6919, r: 11 }, { x: 1486, y: 7264, r: 22 }, { x: 82, y: 6946, r: 15 }, { x: 631, y: 6955, r: 17 }, { x: 1533, y: 7513, r: 11 }, { x: 308, y: 7513, r: 14 }, { x: 87, y: 7698, r: 22 }, { x: 604, y: 7213, r: 18 }, { x: 944, y: 7466, r: 16 }, { x: 1165, y: 7431, r: 22 }, { x: 185, y: 7058, r: 18 }] },
      { kind: 'wave', triggerY: 7450, from: 'west', speed: 76 },
      // Heavy seas: only a hulk or bigger rides them.
      { kind: 'roughsea', y0: 6300, y1: 6750, every: [3, 5], rating: 6 },
      // 5. The second pack.
      { kind: 'pirate', y: 5650, x0: 200, x1: 1600, speed: 44, range: 460, count: 3 },
      // Another great ship just behind.
      { kind: 'pirate', y: 5400, x0: 300, x1: 1500, speed: 60, range: 700, big: true },
      { kind: 'sharks', x: 420, y: 5250, radius: 340, count: 5 },
      // Two whirlpools either side of the way, between the pack and the fog.
      { kind: 'whirlpool', x: 1350, y: 5150, radius: 200, core: 16, pull: 84 },
      { kind: 'whirlpool', x: 650, y: 4800, radius: 190, core: 15, pull: 80 },
      // 6. In the fog a siren sings, and you hear the gulls of Gale Head far off.
      { kind: 'siren', x: 1320, y: 4650, radius: 320 },
      { kind: 'wave', triggerY: 4900, from: 'north', speed: 72 },
      // 7. The Teeth: harder squalls through a thick field of rocks.
      { kind: 'gust', y0: 3300, y1: 4250, every: [3.5, 6], strength: 88 },
      { kind: 'rocks', rocks: [{ x: 1704, y: 3716, r: 14 }, { x: 930, y: 3398, r: 20 }, { x: 905, y: 3690, r: 12 }, { x: 1270, y: 3871, r: 11 }, { x: 1392, y: 3559, r: 22 }, { x: 1299, y: 3999, r: 17 }, { x: 1136, y: 3809, r: 17 }, { x: 1473, y: 3968, r: 21 }, { x: 571, y: 3342, r: 17 }, { x: 526, y: 3822, r: 11 }, { x: 1345, y: 4145, r: 20 }, { x: 1209, y: 3561, r: 18 }, { x: 544, y: 3660, r: 14 }, { x: 1113, y: 3949, r: 21 }, { x: 1695, y: 3918, r: 11 }, { x: 1587, y: 3418, r: 11 }, { x: 406, y: 3950, r: 18 }, { x: 1710, y: 4112, r: 14 }, { x: 597, y: 3484, r: 15 }, { x: 234, y: 4063, r: 18 }, { x: 742, y: 3508, r: 12 }, { x: 944, y: 4187, r: 16 }, { x: 1394, y: 3725, r: 22 }, { x: 853, y: 3587, r: 18 }, { x: 773, y: 4125, r: 20 }, { x: 992, y: 4026, r: 19 }] },
      { kind: 'spout', x: 900, y: 2950, radius: 240, speed: 40, x0: 200, x1: 1600 },
      // A storm cell somewhere on the way (it moves and resizes every crossing).
      { kind: 'stormcell', x: 500, y: 6000, radius: 900, speed: 10 },
      // 8. The last pack guards the way in.
      { kind: 'pirate', y: 2300, x0: 200, x1: 1600, speed: 46, range: 460, count: 3 },
      { kind: 'wave', triggerY: 2600, from: 'east', speed: 78 },
      { kind: 'whirlpool', x: 1300, y: 1800, radius: 210, core: 16, pull: 86 },
      // 9. A head current off the point.
      { kind: 'current', y: 1250, height: 240, dx: 0, dy: 1, strength: 30, x0: 300, x1: 1700, bend: { amp: 140, len: 1500, phase: 1.3 } },
    ],
    randomWaveEvery: [6.5, 10],
  },
  {
    id: 7,
    width: 1800,
    height: 15360,
    start: { x: 900, y: 15160 },
    islandId: 7,
    island: { x: 540, y: 160 },
    from: 'Gale Head',
    brief: 'The long haul north to Saint Brendan\'s Isle: rogue waves, moving glaciers, faster pirates and a great pirate ship.',
    cold: true,
    // At the end of the journey a giant squid rises and attacks the boat (stefanos).
    squidPass: { y: 1500, attack: true },
    // The biggest waves yet: rogue waves half as big again as anything before (stefanos).
    waves: { height: 3.1, damage: 2, bigShare: 0.74, rogueShare: 0.2 },
    randomStorms: true,
    fog: { y0: 5800, y1: 6600 },
    pickups: PICKUPS_7,
    hazards: [
      // Rocks round Saint Brendan's Isle; the way in is from the south.
      { kind: 'rocks', rocks: [{ x: 1451, y: 417, r: 12 }, { x: 1409, y: 538, r: 16 }, { x: 1335, y: 645, r: 11 }, { x: 1232, y: 733, r: 18 }, { x: 1108, y: 794, r: 17 }, { x: 692, y: 794, r: 18 }, { x: 568, y: 733, r: 18 }, { x: 465, y: 645, r: 17 }, { x: 391, y: 538, r: 18 }, { x: 349, y: 417, r: 14 }] },
      // Rocks all down the crossing (stefanos wanted more).
      { kind: 'rocks', rocks: [{ x: 109, y: 13533, r: 16 }, { x: 924, y: 13433, r: 21 }, { x: 83, y: 13785, r: 19 }, { x: 1499, y: 13498, r: 15 }, { x: 1156, y: 13344, r: 19 }, { x: 1667, y: 13269, r: 15 }, { x: 891, y: 13000, r: 20 }, { x: 1438, y: 12982, r: 18 }, { x: 374, y: 13354, r: 21 }, { x: 631, y: 13501, r: 11 }, { x: 650, y: 9971, r: 17 }, { x: 176, y: 9975, r: 13 }, { x: 959, y: 9950, r: 19 }, { x: 1180, y: 10106, r: 22 }, { x: 461, y: 10078, r: 16 }, { x: 1691, y: 10006, r: 14 }, { x: 1148, y: 7490, r: 19 }, { x: 965, y: 7296, r: 20 }, { x: 674, y: 7553, r: 20 }, { x: 241, y: 7583, r: 19 }, { x: 1585, y: 7341, r: 12 }, { x: 1434, y: 7524, r: 17 }, { x: 121, y: 7331, r: 20 }, { x: 1309, y: 7267, r: 20 }, { x: 1398, y: 5810, r: 18 }, { x: 165, y: 6409, r: 16 }, { x: 931, y: 6386, r: 16 }, { x: 1624, y: 6211, r: 14 }, { x: 1314, y: 6138, r: 20 }, { x: 791, y: 5803, r: 18 }, { x: 922, y: 6138, r: 13 }, { x: 905, y: 6664, r: 12 }, { x: 493, y: 6445, r: 17 }, { x: 1704, y: 6486, r: 18 }, { x: 1069, y: 3379, r: 22 }, { x: 1059, y: 3076, r: 19 }, { x: 1621, y: 2896, r: 16 }, { x: 215, y: 2856, r: 21 }, { x: 1323, y: 4322, r: 18 }, { x: 1699, y: 4372, r: 15 }, { x: 777, y: 3472, r: 21 }, { x: 809, y: 2313, r: 18 }, { x: 637, y: 2536, r: 18 }, { x: 372, y: 2524, r: 19 }, { x: 428, y: 2251, r: 12 }, { x: 1344, y: 2402, r: 21 }, { x: 537, y: 3222, r: 12 }, { x: 1064, y: 4163, r: 19 }] },
      // 1. Out of the calm water, a current setting east.
      { kind: 'current', y: 13700, height: 260, dx: 1, dy: 0.1, strength: 40, bend: { amp: 190, len: 1700, phase: 0.2 } },
      { kind: 'wave', triggerY: 13400, from: 'west', speed: 74 },
      // 2. The first pack: faster sloops than any before.
      { kind: 'pirate', y: 12600, x0: 150, x1: 1650, speed: 80, range: 480, count: 3 },
      // 3. Moving glaciers: whole slabs of ice drifting across the way, then a field of bergs.
      { kind: 'ice', y0: 10800, y1: 11900, count: 9, drift: 9, seed: 71, glacier: true },
      { kind: 'wave', triggerY: 11200, from: 'east', speed: 80, strength: 1.5 },
      { kind: 'ice', y0: 10200, y1: 10700, count: 18, drift: -7, seed: 72 },
      { kind: 'spout', x: 1200, y: 9900, radius: 230, speed: 36, x0: 300, x1: 1600 },
      // 4. Squalls among rocks.
      { kind: 'gust', y0: 9000, y1: 9700, every: [4, 6.5], strength: 80 },
      { kind: 'rocks', rocks: [{ x: 462, y: 9114, r: 15 }, { x: 944, y: 9295, r: 20 }, { x: 627, y: 9470, r: 14 }, { x: 1013, y: 9457, r: 21 }, { x: 1575, y: 9046, r: 15 }, { x: 428, y: 9581, r: 21 }, { x: 208, y: 9324, r: 17 }, { x: 1712, y: 9348, r: 18 }, { x: 1165, y: 9170, r: 12 }, { x: 371, y: 9226, r: 21 }, { x: 698, y: 9122, r: 22 }, { x: 1370, y: 9427, r: 16 }, { x: 1146, y: 9647, r: 18 }, { x: 105, y: 9505, r: 16 }, { x: 619, y: 9293, r: 17 }, { x: 1091, y: 9298, r: 12 }, { x: 789, y: 9310, r: 21 }, { x: 1336, y: 9299, r: 21 }, { x: 1654, y: 9497, r: 15 }, { x: 1696, y: 9691, r: 15 }, { x: 1253, y: 9004, r: 14 }, { x: 1289, y: 9673, r: 19 }] },
      // 5. Two sloops and a great pirate ship: two masts, three guns a broadside.
      { kind: 'pirate', y: 8300, x0: 200, x1: 1600, speed: 82, range: 500, count: 2 },
      { kind: 'pirate', y: 8550, x0: 300, x1: 1500, speed: 66, range: 580, big: true },
      // Heavy seas: only a cog or bigger rides them.
      { kind: 'roughsea', y0: 7700, y1: 8100, every: [3, 4.5], rating: 7 },
      { kind: 'wave', triggerY: 7600, from: 'north', speed: 82, strength: 1.5 },
      { kind: 'whirlpool', x: 450, y: 7050, radius: 210, core: 16, pull: 86 },
      { kind: 'whirlpool', x: 1350, y: 6900, radius: 200, core: 16, pull: 84 },
      // 6. In the fog: sharks and a siren.
      { kind: 'sharks', x: 1300, y: 6250, radius: 340, count: 5 },
      { kind: 'siren', x: 500, y: 6200, radius: 320 },
      // 7. A second glacier field, drifting the other way.
      { kind: 'ice', y0: 4800, y1: 5600, count: 8, drift: -11, seed: 73, glacier: true },
      { kind: 'whale', x: 900, y: 4500, radius: 420, every: [5, 8] },
      { kind: 'wave', triggerY: 4200, from: 'west', speed: 82, strength: 1.5 },
      // 8. The last pack.
      { kind: 'pirate', y: 3600, x0: 150, x1: 1650, speed: 84, range: 500, count: 3 },
      // Storm cells somewhere on the way (they move and resize every crossing).
      { kind: 'stormcell', x: 400, y: 9000, radius: 900, speed: 10 },
      { kind: 'stormcell', x: 1400, y: 4000, radius: 850, speed: -9 },
      { kind: 'spout', x: 700, y: 2700, radius: 240, speed: 40, x0: 200, x1: 1600 },
      { kind: 'wave', triggerY: 1800, from: 'east', speed: 84, strength: 1.5 },
      // 9. A head current off the isle.
      { kind: 'current', y: 1250, height: 240, dx: 0, dy: 1, strength: 32, x0: 200, x1: 1600, bend: { amp: 150, len: 1500, phase: 2.4 } },
    ],
    randomWaveEvery: [6, 9.5],
  },
  {
    id: 8,
    width: 1800,
    height: 19020,
    start: { x: 900, y: 18820 },
    islandId: 8,
    island: { x: 540, y: 160 },
    from: "Saint Brendan's Isle",
    brief: 'West to Ben\'s Island, 5000 fathoms: waves in sets, squalls, the biggest glaciers yet, and the fastest pirates.',
    cold: true,
    // Waves come in sets of three or more (stefanos), with the odd rogue among them.
    waves: { height: 3.1, damage: 2, bigShare: 0.74, rogueShare: 0.2, rogueSize: 1.8, setShare: 0.3 },
    randomStorms: true,
    fog: { y0: 8200, y1: 9000 },
    pickups: PICKUPS_8,
    hazards: [
      // Rocks round Ben's Island; the way in is from the south.
      { kind: 'rocks', rocks: [{ x: 1451, y: 417, r: 11 }, { x: 1409, y: 538, r: 13 }, { x: 1335, y: 645, r: 13 }, { x: 1232, y: 733, r: 18 }, { x: 1108, y: 794, r: 17 }, { x: 692, y: 794, r: 14 }, { x: 568, y: 733, r: 14 }, { x: 465, y: 645, r: 12 }, { x: 391, y: 538, r: 13 }, { x: 349, y: 417, r: 12 }] },
      { kind: 'rocks', rocks: [{ x: 678, y: 17250, r: 22 }, { x: 292, y: 17360, r: 14 }, { x: 1520, y: 16988, r: 14 }, { x: 1432, y: 17229, r: 13 }, { x: 99, y: 16668, r: 16 }, { x: 933, y: 17529, r: 21 }, { x: 1391, y: 17485, r: 13 }, { x: 921, y: 17013, r: 20 }, { x: 775, y: 16794, r: 19 }, { x: 452, y: 16808, r: 22 }, { x: 1380, y: 12909, r: 20 }, { x: 630, y: 12636, r: 20 }, { x: 700, y: 12890, r: 22 }, { x: 958, y: 12764, r: 15 }, { x: 283, y: 13010, r: 22 }, { x: 245, y: 12503, r: 18 }, { x: 1275, y: 9735, r: 22 }, { x: 667, y: 9874, r: 19 }, { x: 1713, y: 9006, r: 20 }, { x: 233, y: 9658, r: 20 }, { x: 1249, y: 10173, r: 21 }, { x: 1672, y: 9486, r: 20 }, { x: 869, y: 10164, r: 14 }, { x: 911, y: 9281, r: 14 }, { x: 266, y: 10059, r: 11 }, { x: 949, y: 9537, r: 22 }, { x: 971, y: 5828, r: 15 }, { x: 1103, y: 5624, r: 12 }, { x: 392, y: 5480, r: 14 }, { x: 1447, y: 5522, r: 13 }, { x: 514, y: 5010, r: 15 }, { x: 541, y: 5974, r: 19 }, { x: 700, y: 5352, r: 15 }, { x: 1065, y: 5362, r: 21 }, { x: 1296, y: 2861, r: 21 }, { x: 1466, y: 3183, r: 14 }, { x: 412, y: 1855, r: 11 }, { x: 807, y: 2002, r: 15 }, { x: 515, y: 2612, r: 22 }, { x: 1050, y: 2194, r: 22 }, { x: 665, y: 3252, r: 17 }, { x: 465, y: 2231, r: 15 }, { x: 161, y: 2796, r: 17 }, { x: 716, y: 1751, r: 13 }, { x: 1004, y: 3133, r: 16 }, { x: 159, y: 1829, r: 11 }] },
      // 1. Out of the calm water: a current, then the first set of waves.
      { kind: 'current', y: 17400, height: 260, dx: -1, dy: 0.1, strength: 40, bend: { amp: 190, len: 1700, phase: 0.7 } },
      { kind: 'wave', triggerY: 17100, from: 'west', speed: 74, count: 3 },
      { kind: 'wave', triggerY: 16000, from: 'east', speed: 80, strength: 1.8 },
      // Now and then a huge rock, a stack of black stone the size of a church (stefanos).
      { kind: 'rocks', rocks: [{ x: 1180, y: 16450, r: 85 }, { x: 1500, y: 12300, r: 95 }, { x: 300, y: 10450, r: 75 }, { x: 1450, y: 8800, r: 110 }, { x: 1300, y: 5100, r: 90 }, { x: 600, y: 3000, r: 100 }, { x: 1500, y: 1500, r: 70 }] },
      // 2. The first pack: the fastest sloops yet.
      { kind: 'pirate', y: 16400, x0: 150, x1: 1650, speed: 96, range: 520, count: 3 },
      // 3. Dark air: squalls among rocks.
      { kind: 'gust', y0: 14800, y1: 15600, every: [3.5, 6], strength: 88 },
      { kind: 'rocks', rocks: [{ x: 313, y: 14948, r: 13 }, { x: 1590, y: 15084, r: 14 }, { x: 1630, y: 15270, r: 12 }, { x: 430, y: 15364, r: 11 }, { x: 1272, y: 14985, r: 20 }, { x: 1545, y: 14812, r: 16 }, { x: 977, y: 15284, r: 21 }, { x: 1042, y: 14989, r: 12 }, { x: 616, y: 15417, r: 17 }, { x: 796, y: 14828, r: 19 }, { x: 151, y: 15119, r: 16 }, { x: 80, y: 15348, r: 16 }, { x: 1311, y: 15196, r: 20 }, { x: 1073, y: 15107, r: 20 }, { x: 204, y: 15288, r: 12 }, { x: 1384, y: 15372, r: 16 }, { x: 974, y: 14873, r: 21 }, { x: 1122, y: 15491, r: 16 }, { x: 1398, y: 14817, r: 14 }, { x: 571, y: 14869, r: 22 }] },
      { kind: 'wave', triggerY: 14500, from: 'north', speed: 78, count: 4, gap: 3.2 },
      { kind: 'wave', triggerY: 12500, from: 'west', speed: 82, strength: 1.8 },
      // 4. The biggest glaciers yet, drifting east.
      { kind: 'ice', y0: 13300, y1: 14300, count: 6, drift: 10, seed: 81, glacier: true, size: 1.6 },
      { kind: 'spout', x: 1200, y: 12800, radius: 240, speed: 40, x0: 300, x1: 1600 },
      // 5. More dark air.
      { kind: 'gust', y0: 11300, y1: 12000, every: [3.5, 6], strength: 92 },
      { kind: 'rocks', rocks: [{ x: 1502, y: 11639, r: 13 }, { x: 1271, y: 11492, r: 21 }, { x: 145, y: 11440, r: 21 }, { x: 1048, y: 11777, r: 15 }, { x: 1555, y: 11313, r: 12 }, { x: 279, y: 11642, r: 20 }, { x: 407, y: 11745, r: 14 }, { x: 1324, y: 11858, r: 16 }, { x: 1248, y: 11959, r: 18 }, { x: 1648, y: 11412, r: 16 }, { x: 572, y: 11879, r: 19 }, { x: 1122, y: 11961, r: 20 }, { x: 1599, y: 11961, r: 18 }, { x: 334, y: 11474, r: 12 }, { x: 1024, y: 11491, r: 14 }, { x: 1416, y: 11550, r: 12 }, { x: 232, y: 11919, r: 19 }, { x: 765, y: 11391, r: 14 }] },
      // 6. Two sloops and the great pirate ship again, faster this time.
      { kind: 'pirate', y: 11000, x0: 200, x1: 1600, speed: 98, range: 520, count: 2 },
      { kind: 'pirate', y: 10750, x0: 300, x1: 1500, speed: 78, range: 600, big: true },
      { kind: 'wave', triggerY: 10600, from: 'east', speed: 80, count: 3 },
      { kind: 'wave', triggerY: 8400, from: 'north', speed: 84, strength: 1.8 },
      // Heavy seas: only a cog or bigger rides them.
      { kind: 'roughsea', y0: 9800, y1: 10300, every: [3, 4.5], rating: 7 },
      { kind: 'whirlpool', x: 450, y: 9300, radius: 210, core: 16, pull: 88 },
      { kind: 'whirlpool', x: 1350, y: 9150, radius: 200, core: 16, pull: 86 },
      // 7. Fog: a siren and sharks.
      { kind: 'siren', x: 1250, y: 8500, radius: 330 },
      { kind: 'sharks', x: 500, y: 8600, radius: 340, count: 5 },
      // 8. Dark air in the lee of the fog.
      { kind: 'gust', y0: 7400, y1: 7900, every: [3.5, 5.5], strength: 92 },
      { kind: 'rocks', rocks: [{ x: 871, y: 7778, r: 11 }, { x: 701, y: 7526, r: 17 }, { x: 265, y: 7460, r: 14 }, { x: 462, y: 7490, r: 16 }, { x: 989, y: 7862, r: 11 }, { x: 503, y: 7895, r: 17 }, { x: 1513, y: 7460, r: 22 }, { x: 1485, y: 7674, r: 11 }, { x: 797, y: 7409, r: 20 }, { x: 1349, y: 7425, r: 22 }, { x: 977, y: 7523, r: 16 }, { x: 1622, y: 7592, r: 15 }] },
      // 9. A second field of huge glaciers, drifting west.
      { kind: 'ice', y0: 6650, y1: 7550, count: 6, drift: -12, seed: 82, glacier: true, size: 1.7 },
      { kind: 'wave', triggerY: 5800, from: 'west', speed: 82, count: 4, gap: 3, strength: 1.2 },
      { kind: 'wave', triggerY: 4700, from: 'east', speed: 84, strength: 1.8 },
      // 10. The last pack.
      { kind: 'pirate', y: 4800, x0: 150, x1: 1650, speed: 100, range: 540, count: 3 },
      // 11. The last of the dark air.
      { kind: 'gust', y0: 3600, y1: 4300, every: [3, 5], strength: 96 },
      { kind: 'rocks', rocks: [{ x: 341, y: 3953, r: 18 }, { x: 1702, y: 3604, r: 12 }, { x: 126, y: 4025, r: 17 }, { x: 609, y: 3721, r: 19 }, { x: 1635, y: 3773, r: 16 }, { x: 413, y: 4102, r: 22 }, { x: 1077, y: 4224, r: 12 }, { x: 1207, y: 3820, r: 22 }, { x: 602, y: 3967, r: 12 }, { x: 850, y: 3934, r: 15 }, { x: 241, y: 4188, r: 16 }, { x: 1334, y: 4228, r: 20 }, { x: 321, y: 3653, r: 14 }, { x: 227, y: 3852, r: 15 }, { x: 1508, y: 4203, r: 14 }, { x: 1494, y: 3819, r: 12 }] },
      { kind: 'whale', x: 900, y: 3300, radius: 420, every: [5, 8] },
      { kind: 'wave', triggerY: 2600, from: 'north', speed: 82, count: 3 },
      { kind: 'wave', triggerY: 1700, from: 'west', speed: 86, strength: 1.8 },
      // The Devil's Crevice: 1000 fathoms of channel between two cliffs down the west side, to the treasure cave.
      { kind: 'gorge', y0: 2600, y1: 6260, x: 200, half: 80, wiggle: 60 },
      // Its tide runs out against you all the way down.
      { kind: 'current', y: 2700, height: 3500, dx: 0, dy: -1, strength: 8, x0: 20, x1: 380, gorgeTide: true },
      { kind: 'spout', x: 700, y: 2200, radius: 240, speed: 42, x0: 200, x1: 1600 },
      // Storm cells somewhere on the way (they move and resize every crossing).
      { kind: 'stormcell', x: 400, y: 12000, radius: 900, speed: 10 },
      { kind: 'stormcell', x: 1400, y: 5000, radius: 850, speed: -9 },
      // 12. A head current off Ben's Island.
      { kind: 'current', y: 1250, height: 240, dx: 0, dy: 1, strength: 32, x0: 200, x1: 1600, bend: { amp: 150, len: 1500, phase: 1.9 } },
    ],
    randomWaveEvery: [6, 9],
  },
  {
    id: 9,
    width: 1800,
    height: 22700,
    start: { x: 900, y: 22500 },
    islandId: 9,
    island: { x: 540, y: 160 },
    from: 'Ben\'s Island',
    brief: 'South-west to Antillia, 6000 fathoms of warm sea: the weed sea, swordfish that charge the boat, the Maelstrom, and the fastest pirates yet.',
    warm: true,
    // Bigger rogues again, and more sets.
    waves: { height: 3.3, damage: 2, bigShare: 0.76, rogueShare: 0.22, rogueSize: 2.0, setShare: 0.35, setSize: [2, 3] },
    randomStorms: true,
    fog: { y0: 9600, y1: 10400 },
    pickups: PICKUPS_9,
    hazards: [
      // Rocks round Antillia; the way in is from the south.
      { kind: 'rocks', rocks: [{ x: 1451, y: 417, r: 13 }, { x: 1409, y: 538, r: 15 }, { x: 1335, y: 645, r: 12 }, { x: 1232, y: 733, r: 17 }, { x: 1108, y: 794, r: 16 }, { x: 692, y: 794, r: 16 }, { x: 568, y: 733, r: 15 }, { x: 465, y: 645, r: 13 }, { x: 391, y: 538, r: 14 }, { x: 349, y: 417, r: 12 }] },
      { kind: 'rocks', rocks: [...scatter(91, 20900, 21400, 10), ...scatter(92, 17300, 17900, 10), ...scatter(93, 11600, 12400, 10), ...scatter(94, 6400, 7000, 10), ...scatter(95, 1900, 2400, 10)] },
      // Huge rocks now and then.
      { kind: 'rocks', rocks: [{ x: 300, y: 21000, r: 90 }, { x: 1450, y: 17300, r: 105 }, { x: 350, y: 13600, r: 95 }, { x: 1500, y: 11400, r: 110 }, { x: 250, y: 7000, r: 85 }, { x: 1450, y: 4200, r: 100 }] },
      // 1. Out of the calm water: a warm current setting east, then a set of waves.
      { kind: 'current', y: 21300, height: 260, dx: 1, dy: 0.1, strength: 42, bend: { amp: 200, len: 1700, phase: 1.1 } },
      // More in the first half (stefanos: too much open water there).
      { kind: 'rocks', rocks: [...scatter(101, 19800, 20600, 14), ...scatter(102, 16900, 17300, 12), ...scatter(103, 12600, 13300, 12)] },
      { kind: 'sharks', x: 600, y: 19300, radius: 340, count: 5 },
      { kind: 'whirlpool', x: 1450, y: 18900, radius: 230, core: 16, pull: 125 },
      { kind: 'whale', x: 1150, y: 18100, radius: 420, every: [5, 8] },
      { kind: 'spout', x: 600, y: 17000, radius: 240, speed: 40, x0: 200, x1: 1600 },
      { kind: 'sharks', x: 1250, y: 13100, radius: 340, count: 5 },
      { kind: 'spout', x: 1200, y: 12300, radius: 240, speed: -42, x0: 200, x1: 1600 },
      // 2. The weed sea, and swordfish hunting in it.
      ...weedSea(96, 18700, 20700),
      { kind: 'swordfish', y0: 18500, y1: 20700, every: [4.5, 7.5] },
      // More weed at the start (stefanos).
      ...weedSea(104, 20750, 21450),
      // Pirates circling the drifting wreck (see PICKUPS_9), after its cargo too.
      { kind: 'pirate', y: 13550, x0: 900, x1: 1650, speed: 110, range: 520, count: 2, chaseShare: 0.8, sight: 1.6 },
      // 3. The first pack: faster than anything before.
      { kind: 'pirate', y: 17600, x0: 150, x1: 1650, speed: 110, range: 540, count: 1, chaseShare: 0.8, sight: 1.6 },
      // 4. The Maelstrom: a whirlpool wider than a harbour, right across the way. Go round it, far round.
      { kind: 'whirlpool', x: 900, y: 15900, radius: 700, core: 32, pull: 194 },
      // A waterspout hunts the approach to the Maelstrom and throws you into it (stefanos).
      { kind: 'spout', x: 900, y: 16750, radius: 260, speed: 30, x0: 150, x1: 1650, chase: 0.6, tossAt: { x: 900, y: 15900 }, keepOff: 780 },
      // The wind round the Maelstrom blows into it (stefanos): row hard to fight free.
      { kind: 'gust', y0: 14900, y1: 16900, every: [2, 3.5], strength: 85, toward: { x: 900, y: 15900 } },
      // 5. Dark air among rocks.
      { kind: 'gust', y0: 14100, y1: 14900, every: [3.2, 5.5], strength: 98 },
      { kind: 'rocks', rocks: scatter(97, 14100, 14900, 20) },
      // 6. A swordfish run: two at a time now.
      { kind: 'swordfish', y0: 12500, y1: 14000, every: [3.5, 6], pack: 2 },
      // Heavy seas: only a carrack or bigger rides them.
      { kind: 'roughsea', y0: 11900, y1: 12300, every: [2.8, 4.2], rating: 8 },
      // 7. Two sloops and the great pirate ship, faster again.
      { kind: 'pirate', y: 11200, x0: 200, x1: 1600, speed: 112, range: 540, count: 2, chaseShare: 0.8, sight: 1.6 },
      { kind: 'pirate', y: 10950, x0: 300, x1: 1500, speed: 92, range: 620, big: true, chaseShare: 0.8, sight: 1.6 },
      { kind: 'wave', triggerY: 10800, from: 'west', speed: 86, strength: 2.0 },
      // 8. Fog: a siren and sharks.
      { kind: 'siren', x: 500, y: 10000, radius: 340 },
      { kind: 'sharks', x: 1300, y: 9900, radius: 360, count: 6 },
      // 9. The weed sea again, thicker, with swordfish in it.
      ...weedSea(98, 7600, 9300),
      { kind: 'swordfish', y0: 7400, y1: 9400, every: [3.5, 6], pack: 2 },
      { kind: 'wave', triggerY: 8200, from: 'east', speed: 84, count: 3 },
      // 10. Waterspouts walk the warm sea.
      { kind: 'spout', x: 500, y: 6800, radius: 250, speed: 44, x0: 200, x1: 1600 },
      { kind: 'spout', x: 1300, y: 6000, radius: 250, speed: -44, x0: 200, x1: 1600 },
      // 11. Twin whirlpools, the Maelstrom's children (stronger than any before, per stefanos).
      { kind: 'whirlpool', x: 450, y: 5200, radius: 420, core: 19, pull: 240 },
      { kind: 'whirlpool', x: 1350, y: 5050, radius: 410, core: 19, pull: 235 },
      // A drawing wind between the twins, toward the west one.
      { kind: 'gust', y0: 4650, y1: 5550, every: [2, 3.5], strength: 85, toward: { x: 450, y: 5200 } },
      { kind: 'wave', triggerY: 5600, from: 'north', speed: 86, strength: 2.0 },
      // 12. The last pack.
      { kind: 'pirate', y: 4400, x0: 150, x1: 1650, speed: 115, range: 560, count: 3, chaseShare: 0.8, sight: 1.6 },
      // 13. Dark air, then the last swordfish run before the island.
      { kind: 'gust', y0: 3200, y1: 3900, every: [3, 5], strength: 100 },
      { kind: 'rocks', rocks: scatter(99, 3200, 3900, 16) },
      { kind: 'swordfish', y0: 1800, y1: 3000, every: [3, 5], pack: 2 },
      { kind: 'whale', x: 900, y: 2700, radius: 420, every: [5, 8] },
      { kind: 'wave', triggerY: 2200, from: 'west', speed: 86, count: 4, gap: 2.8 },
      // Storm cells somewhere on the way (they move and resize every crossing).
      { kind: 'stormcell', x: 400, y: 13000, radius: 900, speed: 10 },
      { kind: 'stormcell', x: 1400, y: 6000, radius: 850, speed: -9 },
      // 14. A head current off Antillia.
      { kind: 'current', y: 1250, height: 240, dx: 0, dy: 1, strength: 34, x0: 200, x1: 1600, bend: { amp: 150, len: 1500, phase: 0.6 } },
    ],
    randomWaveEvery: [5.5, 8.5],
  },
  {
    id: 10,
    width: 1800,
    height: 24970,
    start: { x: 900, y: 24770 },
    islandId: 10,
    island: { x: 540, y: 160 },
    from: 'Antillia',
    brief: 'North-east to Frisland, 6600 fathoms of cold sea: two giant whirlpools with a way between them, more that drift with the wind blowing into them, three monstrous rogue waves, a hailstorm among glaciers, a wild pod of dolphins, great whales under the water, and the great pirate ships.',
    cold: true,
    // Only the three set-piece rogues (stefanos): the random swells never come as rogues here.
    waves: { height: 3.4, damage: 2, bigShare: 0.78, rogueShare: 0, setShare: 0.35, setSize: [2, 3] },
    randomStorms: true,
    fog: { y0: 8200, y1: 9000 },
    pickups: PICKUPS_10,
    hazards: [
      // Rocks round Frisland; the way in is from the south.
      { kind: 'rocks', rocks: [{ x: 1451, y: 417, r: 15 }, { x: 1409, y: 538, r: 18 }, { x: 1335, y: 645, r: 14 }, { x: 1232, y: 733, r: 20 }, { x: 1108, y: 794, r: 18 }, { x: 692, y: 794, r: 18 }, { x: 568, y: 733, r: 17 }, { x: 465, y: 645, r: 15 }, { x: 391, y: 538, r: 16 }, { x: 349, y: 417, r: 14 }] },
      // More rocks, and bigger, the whole way (stefanos).
      { kind: 'rocks', rocks: [...scatter(201, 23200, 23700, 12, 16, 34), ...scatter(202, 19000, 20000, 18, 16, 34), ...scatter(203, 16800, 17000, 6, 16, 34), ...scatter(204, 13800, 14600, 18, 16, 34), ...scatter(205, 10400, 11400, 18, 16, 34), ...scatter(206, 6000, 7000, 18, 16, 34), ...scatter(207, 1900, 2800, 16, 16, 34)] },
      // Huge rocks, bigger than leg 9's.
      { kind: 'rocks', rocks: [{ x: 250, y: 23350, r: 120 }, { x: 1550, y: 23400, r: 140 }, { x: 300, y: 19300, r: 130 }, { x: 1550, y: 14300, r: 150 }, { x: 300, y: 11000, r: 125 }, { x: 1500, y: 6300, r: 140 }, { x: 250, y: 2300, r: 120 }, { x: 1550, y: 1900, r: 110 }] },
      // 1. Out of the calm: a cold current setting west.
      { kind: 'current', y: 23500, height: 260, dx: -1, dy: 0.1, strength: 44, bend: { amp: 200, len: 1700, phase: 0.3 } },
      // A long head current (stefanos: "a decent stretch of current"): 1600 px of sea running
      // back south against you, leaning east, between the hail and the southern whirlpools.
      { kind: 'current', y: 13800, height: 1600, dx: 0.35, dy: 1, strength: 24, bend: { amp: 180, len: 1900, phase: 0.8 } },
      // A pod of great whales cruising under the water in the head current (stefanos): steer round them.
      { kind: 'whalepod', y: 14300, x0: 250, x1: 1550, speed: 22, drift: 220, count: 5 },
      // Whirlpools, 400 px across the pull, each drifting east and west with the wind blowing into it.
      // Their pull is FRISLAND_PULL, set by how far in a Hulk can still fight its way out (stefanos).
      // The pair first, with no wind: gusts toward an eye would throw a Hulk out of the way between them.
      WH10A,
      WH10A2,
      WH10B,
      { kind: 'gust', y0: 19800, y1: 21000, every: [2.2, 3.6], strength: 75, toward: WH10B },
      WH10C,
      { kind: 'gust', y0: 17700, y1: 18900, every: [2.2, 3.6], strength: 75, toward: WH10C },
      WH10D,
      { kind: 'gust', y0: 15600, y1: 16800, every: [2.2, 3.6], strength: 75, toward: WH10D },
      WH10E,
      { kind: 'gust', y0: 8400, y1: 9600, every: [2.2, 3.6], strength: 75, toward: WH10E },
      WH10F,
      { kind: 'gust', y0: 7000, y1: 8200, every: [2.2, 3.6], strength: 75, toward: WH10F },
      WH10G,
      { kind: 'gust', y0: 4600, y1: 5800, every: [2.2, 3.6], strength: 75, toward: WH10G },
      WH10H,
      { kind: 'gust', y0: 2800, y1: 4000, every: [2.2, 3.6], strength: 75, toward: WH10H },
      // Three rogue waves in the whole crossing (stefanos): you see each building far off,
      // twice the height of leg 9's, and side-on one stoves in 3 planks.
      { kind: 'wave', triggerY: 19600, from: 'west', speed: 95, strength: 4, far: 1500, planks: 3 },
      { kind: 'wave', triggerY: 14700, from: 'east', speed: 95, strength: 4, far: 1500, planks: 3 },
      { kind: 'wave', triggerY: 6700, from: 'north', speed: 95, strength: 4, far: 1500, planks: 3 },
      // 2. Bergs and growlers drifting.
      { kind: 'ice', y0: 17000, y1: 17900, count: 26, drift: -9, seed: 1010 },
      { kind: 'spout', x: 900, y: 17400, radius: 250, speed: 40, x0: 200, x1: 1600 },
      // 3. The great pirate ships: every pirate on this crossing is a big one (stefanos).
      // They leave a ship without guns alone, so a Hulk has a fair chance (stefanos).
      { kind: 'pirate', y: 21000, x0: 200, x1: 1600, speed: 96, range: 620, big: true, chaseShare: 0.8, sight: 1.6, sparesUnarmed: true },
      { kind: 'pirate', y: 15200, x0: 150, x1: 1650, speed: 96, range: 620, count: 2, big: true, chaseShare: 0.8, sight: 1.6, sparesUnarmed: true },
      { kind: 'pirate', y: 10100, x0: 200, x1: 1600, speed: 98, range: 640, big: true, chaseShare: 0.8, sight: 1.6, sparesUnarmed: true },
      { kind: 'pirate', y: 4300, x0: 150, x1: 1650, speed: 98, range: 640, count: 2, big: true, chaseShare: 0.8, sight: 1.6, sparesUnarmed: true },
      // 4. The hailstorm: a black cloud east of the route, glaciers inside it. Row round it west, or through.
      { kind: 'hail', x: 1050, y: 12500, radius: 760, every: [1.3, 2.3] },
      { kind: 'ice', y0: 11850, y1: 13150, count: 7, drift: 6, seed: 1011, glacier: true, size: 1.2, x0: 420, x1: 1750 },
      // 5. Heavy seas: only a carrack or bigger rides them.
      { kind: 'roughsea', y0: 13300, y1: 13700, every: [2.8, 4.2], rating: 8 },
      // A single pod of dolphins that tries once (stefanos), past the geysers and before the fog.
      { kind: 'dolphins', y0: 9700, y1: 10500, passes: 1 },
      // 6. Fog with sharks in it, and whales after.
      { kind: 'sharks', x: 1200, y: 8600, radius: 360, count: 6 },
      { kind: 'whale', x: 800, y: 7000, radius: 420, every: [5, 8] },
      { kind: 'spout', x: 1100, y: 5900, radius: 250, speed: -44, x0: 200, x1: 1600 },
      // Geysers in the latter half (stefanos): the sea bed boils up, then blows.
      { kind: 'vent', geyser: true, radius: 95, every: [4.5, 8], vents: [{ x: 400, y: 11200 }, { x: 800, y: 11050, r: 120 }, { x: 1250, y: 11300 }, { x: 600, y: 10700 }, { x: 1000, y: 10600, r: 110 }, { x: 1450, y: 10800 }] },
      { kind: 'vent', geyser: true, radius: 95, every: [4, 7], vents: [{ x: 350, y: 6300 }, { x: 750, y: 6150 }, { x: 1150, y: 6350, r: 120 }, { x: 900, y: 5850 }, { x: 1450, y: 6000 }] },
      { kind: 'vent', geyser: true, radius: 100, every: [4, 7], vents: [{ x: 600, y: 2300 }, { x: 1000, y: 2150, r: 120 }, { x: 1300, y: 2450 }] },
      // 7. Dark air among rocks.
      { kind: 'gust', y0: 1900, y1: 2800, every: [3, 5], strength: 100 },
      // Storm cells somewhere on the way (they move and resize every crossing).
      { kind: 'stormcell', x: 400, y: 18000, radius: 900, speed: 10 },
      { kind: 'stormcell', x: 1400, y: 5500, radius: 850, speed: -9 },
      // 8. A head current off Frisland.
      { kind: 'current', y: 1250, height: 240, dx: 0, dy: 1, strength: 34, x0: 200, x1: 1600, bend: { amp: 150, len: 1500, phase: 1.4 } },
    ],
    randomWaveEvery: [5.5, 8.5],
  },
  // Leg 11 (stefanos: harder each leg, and something new each). Whirlpools that wander far
  // east and west, with the wind still blowing you into them, two of them hidden in the fog
  // round a siren's reef. Swordfish among the ice, and the great pirate ships faster again.
  {
    id: 11,
    width: 1800,
    height: 28000,
    start: { x: 900, y: 27800 },
    islandId: 11,
    island: { x: 540, y: 160 },
    from: 'Frisland',
    brief: 'West to Icaria, 7400 fathoms: whirlpools that will not keep still, two of them lost in a fog round a siren\'s reef, swordfish under the ice, whales in a head current, and the great pirate ships faster than ever.',
    cold: true,
    waves: { height: 3.6, damage: 2, bigShare: 0.8, rogueShare: 0, setShare: 0.4, setSize: [2, 3] },
    randomStorms: true,
    fog: { y0: 12000, y1: 13800 },
    pickups: PICKUPS_11,
    hazards: [
      { kind: 'rocks', rocks: ISLE_RING },
      { kind: 'rocks', rocks: [...rocky(301, 24800, 26200, 31, 16, 36, clearOf(PICKUPS_11)), ...rocky(302, 20400, 22000, 31, 16, 36, clearOf(PICKUPS_11)), ...rocky(303, 15600, 17200, 31, 16, 36, clearOf(PICKUPS_11)), ...rocky(304, 9000, 11000, 34, 16, 36, clearOf(PICKUPS_11)), ...rocky(305, 2000, 3600, 29, 16, 36, clearOf(PICKUPS_11))] },
      { kind: 'rocks', rocks: [{ x: 1500, y: 25600, r: 130 }, { x: 280, y: 22600, r: 140 }, { x: 1530, y: 19000, r: 120 }, { x: 260, y: 16400, r: 150 }, { x: 1520, y: 10200, r: 135 }, { x: 300, y: 7600, r: 125 }, { x: 1500, y: 2900, r: 120 }] },
      // Out of the calm, a current setting east.
      { kind: 'current', y: 26200, height: 280, dx: 1, dy: 0.1, strength: 46, bend: { amp: 200, len: 1600, phase: 1.1 } },
      // 1. The first wandering whirlpool, the wind behind you blowing into it.
      WH11A,
      { kind: 'gust', y0: 23600, y1: 25000, every: [2.2, 3.4], strength: 108, toward: WH11A },
      { kind: 'pirate', y: 23000, x0: 200, x1: 1600, speed: 100, range: 640, big: true, chaseShare: 0.85, sight: 1.6 },
      { kind: 'wave', triggerY: 22200, from: 'west', speed: 98, strength: 4.2, far: 1500, planks: 3 },
      // 2. Swordfish under drifting bergs.
      { kind: 'ice', y0: 20400, y1: 21600, count: 30, drift: 10, seed: 1101 },
      { kind: 'swordfish', y0: 19400, y1: 22000, every: [3.5, 6], pack: 2 },
      // 3. A second wanderer, swinging the other way.
      WH11B,
      { kind: 'gust', y0: 18300, y1: 19700, every: [2.2, 3.4], strength: 108, toward: WH11B },
      // 4. Whales in a head current.
      { kind: 'current', y: 16600, height: 1400, dx: -0.3, dy: 1, strength: 26, bend: { amp: 180, len: 1800, phase: 0.4 } },
      { kind: 'whalepod', y: 17200, x0: 250, x1: 1550, speed: 24, drift: 240, count: 6 },
      { kind: 'wave', triggerY: 16400, from: 'east', speed: 98, strength: 4.2, far: 1500, planks: 3 },
      { kind: 'pirate', y: 15400, x0: 150, x1: 1650, speed: 100, range: 640, count: 2, big: true, chaseShare: 0.85, sight: 1.6 },
      { kind: 'roughsea', y0: 14200, y1: 14800, every: [2.6, 4], rating: 8 },
      // 5. The fog: a siren on her reef, two whirlpools wandering round it, and sharks.
      { kind: 'siren', x: 900, y: 12900, radius: 340 },
      { kind: 'rocks', rocks: sirenReef(900, 12900, 170, Math.PI / 2) },
      WH11C,
      { kind: 'gust', y0: 12800, y1: 13800, every: [2.4, 3.8], strength: 100, toward: WH11C },
      WH11D,
      { kind: 'gust', y0: 12000, y1: 12800, every: [2.4, 3.8], strength: 100, toward: WH11D },
      { kind: 'sharks', x: 900, y: 12400, radius: 380, count: 7 },
      { kind: 'pirate', y: 11000, x0: 200, x1: 1600, speed: 102, range: 660, big: true, chaseShare: 0.85, sight: 1.6 },
      // 6. Hail over glaciers.
      { kind: 'hail', x: 700, y: 9300, radius: 700, every: [1.2, 2.1] },
      { kind: 'ice', y0: 8700, y1: 9900, count: 7, drift: -6, seed: 1102, glacier: true, size: 1.25, x0: 150, x1: 1400 },
      { kind: 'whale', x: 1150, y: 7900, radius: 420, every: [4.5, 7.5] },
      { kind: 'wave', triggerY: 7000, from: 'north', speed: 98, strength: 4.2, far: 1500, planks: 3 },
      // 7. The last wanderer, the widest swing of all.
      WH11E,
      { kind: 'gust', y0: 5300, y1: 6700, every: [2.2, 3.4], strength: 110, toward: WH11E },
      { kind: 'pirate', y: 4500, x0: 150, x1: 1650, speed: 102, range: 660, count: 2, big: true, chaseShare: 0.85, sight: 1.6 },
      { kind: 'vent', geyser: true, radius: 100, every: [4, 7], vents: [{ x: 500, y: 3400 }, { x: 900, y: 3250, r: 120 }, { x: 1300, y: 3500 }, { x: 700, y: 2900 }, { x: 1150, y: 2800 }] },
      { kind: 'spout', x: 900, y: 2300, radius: 260, speed: 46, x0: 200, x1: 1600 },
      { kind: 'stormcell', x: 400, y: 20000, radius: 900, speed: 10 },
      { kind: 'stormcell', x: 1400, y: 8000, radius: 850, speed: -9 },
      { kind: 'current', y: 1250, height: 240, dx: 0, dy: 1, strength: 36, x0: 200, x1: 1600, bend: { amp: 150, len: 1500, phase: 0.6 } },
    ],
    randomWaveEvery: [5, 8],
  },
  // Leg 12. New: tide races, broad bands of sea that run one way, go slack, and turn to run
  // the other. One runs across a rock field, one runs straight at you then with you (wait
  // for the turn), one pours through the Narrows between huge rocks. Whales hide in the fog.
  {
    id: 12,
    width: 1800,
    height: 30000,
    start: { x: 900, y: 29800 },
    islandId: 12,
    island: { x: 540, y: 160 },
    from: 'Icaria',
    brief: 'North-west to Estotiland, 7900 fathoms: tide races that run one way, go slack and turn back on you, a tide pouring through the Narrows, whales hidden in the fog, kelp and sharks, and a giant squid off Estotiland that will not let go.',
    cold: true,
    waves: { height: 3.8, damage: 2, bigShare: 0.82, rogueShare: 0, setShare: 0.45, setSize: [2, 4] },
    randomStorms: true,
    fog: { y0: 10600, y1: 12400 },
    squidPass: { y: 1700, attack: true },
    pickups: PICKUPS_12,
    hazards: [
      { kind: 'rocks', rocks: ISLE_RING },
      { kind: 'rocks', rocks: [...rocky(321, 26400, 28200, 49, 16, 38, clearOf(PICKUPS_12)), ...rocky(322, 21400, 23000, 31, 16, 36, clearOf(PICKUPS_12)), ...rocky(323, 17200, 18800, 31, 16, 36, clearOf(PICKUPS_12)), ...rocky(324, 8200, 9800, 31, 16, 36, clearOf(PICKUPS_12)), ...rocky(325, 2200, 3800, 31, 16, 36, clearOf(PICKUPS_12))] },
      { kind: 'rocks', rocks: [{ x: 270, y: 26000, r: 130 }, { x: 1520, y: 23600, r: 140 }, { x: 280, y: 20200, r: 130 }, { x: 1530, y: 13200, r: 145 }, { x: 290, y: 9000, r: 125 }, { x: 1510, y: 5600, r: 130 }] },
      // 1. The first tide race, across a field of rocks: it sets you east, then west.
      { kind: 'current', y: 26600, height: 1300, dx: 1, dy: 0.12, strength: 58, tide: { period: 40 }, bend: { amp: 160, len: 1700, phase: 0.2 } },
      { kind: 'pirate', y: 25200, x0: 200, x1: 1600, speed: 104, range: 660, big: true, chaseShare: 0.85, sight: 1.6 },
      // 2. Kelp and sharks.
      { kind: 'kelp', x: 600, y: 24300, rx: 320, ry: 220 },
      { kind: 'kelp', x: 1250, y: 24000, rx: 260, ry: 200 },
      { kind: 'sharks', x: 900, y: 24100, radius: 380, count: 7 },
      // 3. The long race: half the time it runs south against you, half the time north with you.
      { kind: 'current', y: 19600, height: 1600, dx: 0.15, dy: 1, strength: 50, tide: { period: 46, phase: 0.6 } },
      { kind: 'wave', triggerY: 21000, from: 'west', speed: 100, strength: 4.4, far: 1500, planks: 3 },
      { kind: 'wave', triggerY: 19900, from: 'east', speed: 100, strength: 4.4, far: 1500, planks: 3 },
      WH12A,
      { kind: 'gust', y0: 18000, y1: 19200, every: [2.2, 3.4], strength: 110, toward: WH12A },
      // 4. Glaciers, spouts, swordfish, and two great pirate ships.
      { kind: 'ice', y0: 16600, y1: 17800, count: 6, drift: 7, seed: 1201, glacier: true, size: 1.3, x0: 150, x1: 1650 },
      { kind: 'spout', x: 700, y: 17000, radius: 260, speed: 46, x0: 200, x1: 1600 },
      { kind: 'swordfish', y0: 15000, y1: 17600, every: [3.2, 5.5], pack: 2 },
      { kind: 'pirate', y: 15600, x0: 150, x1: 1650, speed: 104, range: 660, count: 2, big: true, chaseShare: 0.85, sight: 1.6 },
      // 5. The Narrows: two walls of huge rocks with a gap, and a tide pouring through it.
      { kind: 'rocks', rocks: NARROWS },
      { kind: 'current', y: 13700, height: 900, dx: -0.6, dy: 1, strength: 62, tide: { period: 38, phase: 2.1 } },
      { kind: 'roughsea', y0: 12800, y1: 13300, every: [2.5, 3.8], rating: 9 },
      // 6. Fog with the whale pod in it: you won't see them until they're close.
      { kind: 'whalepod', y: 11500, x0: 250, x1: 1550, speed: 26, drift: 260, count: 6 },
      { kind: 'sharks', x: 1100, y: 11000, radius: 320, count: 5 },
      { kind: 'hail', x: 1050, y: 9100, radius: 720, every: [1.2, 2.1] },
      { kind: 'pirate', y: 8400, x0: 200, x1: 1600, speed: 106, range: 680, big: true, chaseShare: 0.85, sight: 1.6 },
      { kind: 'wave', triggerY: 7600, from: 'north', speed: 100, strength: 4.4, far: 1500, planks: 3 },
      // 7. Two whirlpools with the wind blowing into them, the old way.
      { kind: 'whirlpool', x: 500, y: 6800, radius: 400, core: 18, pull: 320 },
      { kind: 'gust', y0: 6200, y1: 7400, every: [2.2, 3.4], strength: 110, toward: { x: 500, y: 6800 } },
      { kind: 'whirlpool', x: 1300, y: 5200, radius: 400, core: 18, pull: 320 },
      { kind: 'gust', y0: 4600, y1: 5800, every: [2.2, 3.4], strength: 110, toward: { x: 1300, y: 5200 } },
      { kind: 'pirate', y: 4200, x0: 150, x1: 1650, speed: 106, range: 680, count: 2, big: true, chaseShare: 0.85, sight: 1.6 },
      // 8. A last tide race across the approach, among rocks, then the squid.
      { kind: 'current', y: 2400, height: 900, dx: -1, dy: 0.1, strength: 54, tide: { period: 36, phase: 1.2 } },
      { kind: 'stormcell', x: 400, y: 22000, radius: 900, speed: 10 },
      { kind: 'stormcell', x: 1400, y: 10000, radius: 900, speed: -10 },
    ],
    randomWaveEvery: [4.8, 7.5],
  },
  // Leg 13. New combination: fire and ice. Sea-bed vents and falling fire among the glaciers
  // under a sky of ash, wandering whirlpools inside a tide race, two pods of dolphins, and
  // the last of the great pirate ships, three at once.
  {
    id: 13,
    width: 1800,
    height: 32000,
    start: { x: 900, y: 31800 },
    islandId: 13,
    island: { x: 540, y: 160 },
    from: 'Estotiland',
    brief: 'South-west to Drogeo, 8500 fathoms: fire and ice together, burning rock falling among the glaciers, vents and geysers under a sky of ash, whirlpools wandering in a tide race, two pods of dolphins, and three great pirate ships at once.',
    cold: true,
    ash: true,
    waves: { height: 4, damage: 2, bigShare: 0.85, rogueShare: 0, setShare: 0.5, setSize: [3, 4] },
    randomStorms: true,
    fog: { y0: 9000, y1: 10600 },
    pickups: PICKUPS_13,
    hazards: [
      { kind: 'rocks', rocks: ISLE_RING },
      { kind: 'rocks', rocks: [...rocky(341, 28600, 30200, 34, 16, 38, clearOf(PICKUPS_13)), ...rocky(342, 23600, 25200, 34, 16, 38, clearOf(PICKUPS_13)), ...rocky(343, 17400, 19000, 34, 16, 38, clearOf(PICKUPS_13)), ...rocky(344, 11000, 12600, 34, 16, 38, clearOf(PICKUPS_13)), ...rocky(345, 2000, 3600, 31, 16, 38, clearOf(PICKUPS_13))] },
      { kind: 'rocks', rocks: [{ x: 1510, y: 29600, r: 140 }, { x: 270, y: 26400, r: 150 }, { x: 1530, y: 22000, r: 135 }, { x: 280, y: 17800, r: 145 }, { x: 1520, y: 12000, r: 140 }, { x: 270, y: 6400, r: 130 }, { x: 1500, y: 2600, r: 125 }] },
      { kind: 'current', y: 30200, height: 300, dx: -1, dy: 0.1, strength: 48, bend: { amp: 200, len: 1700, phase: 0.9 } },
      // 1. Fire and ice: vents boiling up among drifting bergs, burning rock falling.
      { kind: 'ice', y0: 27200, y1: 28800, count: 32, drift: 9, seed: 1301 },
      { kind: 'vent', radius: 90, every: [3.5, 6], vents: [{ x: 450, y: 28500 }, { x: 900, y: 28200, r: 110 }, { x: 1350, y: 28400 }, { x: 650, y: 27700 }, { x: 1150, y: 27500, r: 110 }, { x: 1500, y: 27900 }] },
      { kind: 'bombs', y0: 26800, y1: 29000, every: [2.4, 3.8] },
      { kind: 'pirate', y: 26000, x0: 200, x1: 1600, speed: 108, range: 680, big: true, chaseShare: 0.9, sight: 1.7 },
      // 2. The first pod of dolphins.
      { kind: 'dolphins', y0: 24600, y1: 25400, passes: 1 },
      { kind: 'wave', triggerY: 24000, from: 'east', speed: 102, strength: 4.6, far: 1500, planks: 3 },
      // 3. A tide race with two whirlpools wandering in it, the wind blowing into them.
      { kind: 'current', y: 20200, height: 2600, dx: 1, dy: 0.2, strength: 44, tide: { period: 44 } },
      WH13A,
      { kind: 'gust', y0: 21600, y1: 22800, every: [2.2, 3.4], strength: 112, toward: WH13A },
      WH13B,
      { kind: 'gust', y0: 20200, y1: 21400, every: [2.2, 3.4], strength: 112, toward: WH13B },
      // 4. Glaciers and falling fire, under the hail.
      { kind: 'hail', x: 900, y: 18300, radius: 760, every: [1.1, 2] },
      { kind: 'ice', y0: 17500, y1: 19100, count: 8, drift: -6, seed: 1302, glacier: true, size: 1.35, x0: 150, x1: 1650 },
      { kind: 'bombs', y0: 17400, y1: 19200, every: [3, 4.5] },
      { kind: 'pirate', y: 16400, x0: 150, x1: 1650, speed: 108, range: 680, count: 2, big: true, chaseShare: 0.9, sight: 1.7 },
      { kind: 'roughsea', y0: 15200, y1: 15900, every: [2.4, 3.6], rating: 9 },
      // 5. Whales under the water in a head current, swordfish in packs of three.
      { kind: 'current', y: 13200, height: 1600, dx: 0.3, dy: 1, strength: 28, bend: { amp: 180, len: 1900, phase: 1.6 } },
      { kind: 'whalepod', y: 13900, x0: 250, x1: 1550, speed: 26, drift: 260, count: 7 },
      { kind: 'swordfish', y0: 12400, y1: 15000, every: [3, 5], pack: 3 },
      { kind: 'wave', triggerY: 12800, from: 'west', speed: 102, strength: 4.6, far: 1500, planks: 3 },
      // 6. Geysers in the fog, a siren and sharks.
      { kind: 'vent', geyser: true, radius: 100, every: [4, 7], vents: [{ x: 400, y: 10400 }, { x: 800, y: 10200, r: 120 }, { x: 1250, y: 10500 }, { x: 600, y: 9500 }, { x: 1050, y: 9300, r: 115 }, { x: 1450, y: 9700 }] },
      { kind: 'siren', x: 1150, y: 9900, radius: 320 },
      { kind: 'sharks', x: 700, y: 9600, radius: 360, count: 7 },
      // 7. The second pod, the whale, and the last rogue.
      { kind: 'dolphins', y0: 7600, y1: 8400, passes: 1 },
      { kind: 'whale', x: 900, y: 7000, radius: 420, every: [4.5, 7] },
      { kind: 'wave', triggerY: 6400, from: 'north', speed: 102, strength: 4.6, far: 1500, planks: 3 },
      WH13C,
      { kind: 'gust', y0: 4700, y1: 5900, every: [2.2, 3.4], strength: 112, toward: WH13C },
      // 8. Three great pirate ships at once off Drogeo, then fire falling round the island.
      { kind: 'pirate', y: 3900, x0: 150, x1: 1650, speed: 110, range: 700, count: 3, big: true, chaseShare: 0.9, sight: 1.7 },
      { kind: 'bombs', y0: 1900, y1: 3300, every: [3, 4.6] },
      { kind: 'spout', x: 900, y: 2600, radius: 260, speed: -48, x0: 200, x1: 1600 },
      { kind: 'stormcell', x: 400, y: 24000, radius: 900, speed: 10 },
      { kind: 'stormcell', x: 1400, y: 15000, radius: 900, speed: -10 },
      { kind: 'stormcell', x: 900, y: 6000, radius: 800, speed: 9 },
      { kind: 'current', y: 1250, height: 240, dx: 0, dy: 1, strength: 38, x0: 200, x1: 1600, bend: { amp: 150, len: 1500, phase: 2 } },
    ],
    randomWaveEvery: [4.5, 7],
  },
];

/** Boulders fallen into the crevice: one every few hundred px, off alternate sides, leaving a way through. */
function gorgeRocks(h: Gorge): { x: number; y: number; r: number }[] {
  const out: { x: number; y: number; r: number }[] = [];
  let side = 1;
  for (let y = h.y0 + 260, i = 0; y < h.y1 - 200; y += 230 + ((i * 97) % 120), i++) {
    const half = gorgeHalf(h, y);
    out.push({ x: gorgeCentre(h, y) + side * half * (0.45 + ((i * 31) % 20) / 100), y, r: 10 + ((i * 7) % 6) });
    side = -side;
  }
  return out;
}

for (const leg of LEGS) {
  const gorges = leg.hazards.filter((h): h is Gorge => h.kind === 'gorge');
  for (const g of gorges) leg.hazards.push({ kind: 'rocks', rocks: gorgeRocks(g) });
}
