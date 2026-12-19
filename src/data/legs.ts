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
}

export interface Whirlpool {
  kind: 'whirlpool';
  x: number;
  y: number;
  radius: number; // pull radius
  core: number; // capsize radius
  pull: number; // px/s^2 at the edge of the core
}

export interface WaveTrigger {
  kind: 'wave';
  /** Fires when the boat first rows north of this y. */
  triggerY: number;
  /** Direction the wave travels: 'west' means it rolls in from the east. */
  from: 'east' | 'west' | 'north';
  speed: number;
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

export type Hazard = CurrentBand | Whirlpool | WaveTrigger | RockField | Squid | Cliff | StormCell;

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
  /** Past this y (map px), a giant squid glides by under the boat, once per crossing. */
  squidPass?: { y: number };
  /** Seconds between random swells; 0 turns them off. */
  randomWaveEvery: [number, number];
}

export const LEGS: LegData[] = [
  {
    id: 1,
    width: 1400,
    height: 6200,
    start: { x: 700, y: 6000 },
    islandId: 1,
    island: { x: 600, y: 160 },
    squidPass: { y: 1100 },
    from: 'The wreck',
    wreck: { x: 790, y: 5740 },
    hazards: [
      // 1. A side current: cut across it at an angle.
      { kind: 'current', y: 4950, height: 220, dx: -1, dy: 0.15, strength: 30 },
      // Off to the right: a cliff with something glinting at its foot, behind spikes.
      { kind: 'cliff', x: 1300, y0: 3800, y1: 4750, loot: { id: 'l1-cliff', x: 1284, y: 4330 } },
      {
        kind: 'rocks',
        spiky: true,
        rocks: [
          { x: 1180, y: 4180, r: 9 }, { x: 1235, y: 4230, r: 8 }, { x: 1150, y: 4290, r: 8 },
          { x: 1210, y: 4370, r: 9 }, { x: 1265, y: 4420, r: 8 }, { x: 1160, y: 4450, r: 9 },
          { x: 1240, y: 4520, r: 8 }, { x: 1275, y: 4250, r: 7 }, { x: 1120, y: 4370, r: 7 },
        ],
      },
      // 2. The first big wave, alone and in clear view: turn the bow into it.
      { kind: 'wave', triggerY: 4300, from: 'east', speed: 62 },
      // 3. A whirlpool on the direct route, ringed by rocks.
      { kind: 'whirlpool', x: 760, y: 3300, radius: 190, core: 16, pull: 75 },
      {
        kind: 'rocks',
        rocks: [
          { x: 520, y: 3180, r: 11 },
          { x: 990, y: 3420, r: 12 },
          { x: 600, y: 3520, r: 9 },
          { x: 930, y: 3110, r: 10 },
        ],
      },
      // A storm cell rolling across the middle of the crossing: wait for it to pass or dodge it.
      { kind: 'stormcell', x: 150, y: 2900, radius: 990, speed: 9 },
      // 4. A current pushing straight back, faster than you row: burst through or go round its west end.
      { kind: 'current', y: 2150, height: 260, dx: 0, dy: 1, strength: 27, x0: 340, x1: 1400 },
      // 5. A last wave from the other side.
      { kind: 'wave', triggerY: 1500, from: 'west', speed: 70 },
    ],
    randomWaveEvery: [28, 45],
  },
  {
    id: 2,
    width: 1600,
    height: 7400,
    start: { x: 800, y: 7200 },
    islandId: 2,
    island: { x: 450, y: 160 },
    squidPass: { y: 1100 },
    from: 'Gull Rock',
    weather: 'storm',
    hazards: [
      // 1. Off Gull Rock, a current shoves you east.
      { kind: 'current', y: 6300, height: 250, dx: 1, dy: 0.1, strength: 32 },
      // Off to the right: a cliff with a wedged chest behind a field of spikes.
      { kind: 'cliff', x: 1480, y0: 4950, y1: 6000, loot: { id: 'l2-cliff', x: 1464, y: 5480 } },
      {
        kind: 'rocks',
        spiky: true,
        rocks: [
          { x: 1360, y: 5320, r: 9 }, { x: 1420, y: 5370, r: 8 }, { x: 1330, y: 5440, r: 9 },
          { x: 1400, y: 5500, r: 9 }, { x: 1455, y: 5560, r: 8 }, { x: 1340, y: 5590, r: 9 },
          { x: 1430, y: 5640, r: 8 }, { x: 1455, y: 5410, r: 7 }, { x: 1300, y: 5520, r: 7 },
          { x: 1385, y: 5700, r: 8 },
        ],
      },
      // 2. The first squid, just off the direct line.
      { kind: 'squid', x: 860, y: 5600, radius: 110 },
      // 3. A big wave from the west while you steer around it.
      { kind: 'wave', triggerY: 5200, from: 'west', speed: 70 },
      // 4. Twin whirlpools with rocks between: thread the gap or go wide.
      { kind: 'whirlpool', x: 520, y: 4300, radius: 180, core: 16, pull: 80 },
      { kind: 'whirlpool', x: 1100, y: 4050, radius: 180, core: 16, pull: 80 },
      {
        kind: 'rocks',
        rocks: [
          { x: 800, y: 4380, r: 12 },
          { x: 760, y: 4020, r: 10 },
          { x: 880, y: 3900, r: 11 },
          { x: 300, y: 3950, r: 9 },
          { x: 1350, y: 4400, r: 10 },
        ],
      },
      // A storm cell inside the storm: blacker cloud, lightning that can hit you.
      { kind: 'stormcell', x: 1500, y: 3000, radius: 900, speed: -10 },
      // 5. A second squid where the boat comes out of the gap.
      { kind: 'squid', x: 720, y: 3250, radius: 120 },
      // 6. A head current: dig in and row.
      { kind: 'current', y: 2450, height: 300, dx: 0, dy: 1, strength: 30, x0: 0, x1: 1220 },
      // 7. Two last waves from opposite sides.
      { kind: 'wave', triggerY: 1900, from: 'east', speed: 75 },
      { kind: 'wave', triggerY: 1350, from: 'north', speed: 62 },
    ],
    randomWaveEvery: [14, 24],
  },
];
