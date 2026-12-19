// Sea legs are data: a world size, a start point, the island to reach,
// and a hand-placed set piece of hazards. Coordinates are world pixels, y grows south.

export interface CurrentBand {
  kind: 'current';
  y: number; // top edge
  height: number;
  /** Push direction (unit-ish vector) and strength in px/s^2. */
  dx: number;
  dy: number;
  strength: number;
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
}

/** A giant squid lurking under a dark patch. It grabs boats that come too close. */
export interface Squid {
  kind: 'squid';
  x: number;
  y: number;
  /** Grab radius. */
  radius: number;
}

export type Hazard = CurrentBand | Whirlpool | WaveTrigger | RockField | Squid;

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
    hazards: [
      // 1. A side current: cut across it at an angle.
      { kind: 'current', y: 4950, height: 220, dx: -1, dy: 0.15, strength: 42 },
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
      // 4. A current pushing straight back: row harder.
      { kind: 'current', y: 2150, height: 260, dx: 0, dy: 1, strength: 30 },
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
    weather: 'storm',
    hazards: [
      // 1. Out of the harbour, a current shoves you east.
      { kind: 'current', y: 6300, height: 250, dx: 1, dy: 0.1, strength: 45 },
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
      // 5. A second squid where the boat comes out of the gap.
      { kind: 'squid', x: 720, y: 3250, radius: 120 },
      // 6. A head current: dig in and row.
      { kind: 'current', y: 2450, height: 300, dx: 0, dy: 1, strength: 36 },
      // 7. Two last waves from opposite sides.
      { kind: 'wave', triggerY: 1900, from: 'east', speed: 75 },
      { kind: 'wave', triggerY: 1350, from: 'north', speed: 62 },
    ],
    randomWaveEvery: [14, 24],
  },
];
