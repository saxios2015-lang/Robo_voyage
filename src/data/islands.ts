// Island maps are 30 x 17 tiles of 16 px (one screen at 480 x 270).
// Legend:  ~ water   . sand   , grass   T palm   R rock   = dock
// Later these will come from Tiled JSON; a string grid keeps the slice self-contained.

export const TILE = 16;

export interface DigSpot {
  id: string;
  col: number;
  row: number;
  coin: number;
  /** 'x' shows a cracked X in the sand; 'glint' only sparkles now and then. */
  clue: 'x' | 'glint';
}

export interface Npc {
  id: string;
  col: number;
  row: number;
  kind: 'fisher' | 'shipwright';
  lines: string[];
}

export interface IslandData {
  id: number;
  name: string;
  map: string[];
  spawn: { col: number; row: number };
  boat: { col: number; row: number };
  digSpots: DigSpot[];
  npcs: Npc[];
}

export const ISLANDS: IslandData[] = [
  {
    id: 1,
    name: 'Gull Rock',
    map: [
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~.......~~~~~~~~~~~~~~',
      '~~~~~~~...,,,,,,....~~~~~~~~~~',
      '~~~~~...,,,T,,,,,,,...~~~~~~~~',
      '~~~~..,,,,,,,,,,R,,,,,..~~~~~~',
      '~~~..,,T,,,,,,,,,,,,T,,,..~~~~',
      '~~~..,,,,,,,,R,,,,,,,,,,,.====',
      '~~..,,,,,,,,,,,,,,,,T,,,,..~~~',
      '~~..,,T,,,,,,,,,,,,,,,,,,..~~~',
      '~~~..,,,,,,,R,,,,,,,,,T,,..~~~',
      '~~~~...,,,,,,,,,,,,,,,,...~~~~',
      '~~~~~.....,,,,,,,,,,,.....~~~~',
      '~~~~~~~..................~~~~~',
      '~~~~~~~~~..............~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
    ],
    spawn: { col: 15, row: 13 },
    boat: { col: 15, row: 15 },
    // Treasure on island 1 totals 150 coin, per the leg table in the spec.
    digSpots: [
      { id: 'i1-x', col: 7, row: 8, coin: 60, clue: 'x' },
      { id: 'i1-rock', col: 17, row: 6, coin: 50, clue: 'glint' },
      { id: 'i1-palm', col: 21, row: 11, coin: 40, clue: 'glint' },
    ],
    npcs: [
      {
        id: 'fisher',
        col: 9,
        row: 13,
        kind: 'fisher',
        lines: [
          'Fisher: Clams wash up between the waves.',
          'Fisher: Clam work opens in the next build.',
        ],
      },
      {
        id: 'shipwright',
        col: 28,
        row: 7,
        kind: 'shipwright',
        lines: [
          'Shipwright: A two-seat rowboat, 120 coin.',
          'Shipwright: The yard opens in the next build.',
        ],
      },
    ],
  },
];

export function isWalkable(ch: string | undefined): boolean {
  return ch === '.' || ch === ',' || ch === '=';
}
