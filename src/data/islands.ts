import { EXTRA_TAVERN } from './crew';
// Island maps are 30 x 17 tiles of 16 px (one screen at 480 x 270).
// Legend:  ~ water   . sand   , grass   T palm   R rock   = dock   H hut (tavern wall, not walkable)
// Later these will come from Tiled JSON; a string grid keeps the slice self-contained.

export const TILE = 16;

export interface DigSpot {
  id: string;
  col: number;
  row: number;
  coin: number;
  /** 'x' shows a cracked X in the sand; 'glint' only sparkles now and then. */
  clue: 'x' | 'glint';
  /** Only there once this torn map piece (from a message in a bottle) has been found. */
  needsMap?: string;
}

export interface Npc {
  id: string;
  col: number;
  row: number;
  kind: 'fisher' | 'shipwright' | 'barkeep' | 'merchant' | 'tackle' | 'beggar' | 'hermit' | 'wench' | 'keeper' | 'wife';
  lines: string[];
  /** A personal name, for people the game places itself (the tavern's serving women). */
  name?: string;
}

export interface IslandData {
  id: number;
  name: string;
  map: string[];
  spawn: { col: number; row: number };
  boat: { col: number; row: number };
  digSpots: DigSpot[];
  npcs: Npc[];
  /** Coin paid per clam in the clam job. */
  clamWage: number;
  /** Beach tiles where clams pop up; the sea is just past row r1 (south). */
  clamBeach: { c0: number; c1: number; r0: number; r1: number };
  /** Ship grades the shipwright sells here (see data/ships.ts). */
  shipsForSale: number[];
  /** Crew ids waiting in the tavern (see data/crew.ts). */
  tavern: string[];
  /** A cold northern island: pines instead of palms, turf, grey sand. */
  climate?: 'north' | 'volcanic';
  /** The leg that sets off from this island's boat. */
  nextLeg: number | null;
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
      '~~..,,,,,,,,,,,,,,,,T,HH,..~~~',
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
        lines: ['Fisher: Clams wash up between the waves. Want work?'],
      },
      {
        id: 'shipwright',
        col: 28,
        row: 7,
        kind: 'shipwright',
        lines: ['Shipwright: Boats for sale. Have a look.'],
      },
      {
        id: 'barkeep',
        col: 23,
        row: 9,
        kind: 'barkeep',
        lines: ['Barkeep: Sailors looking for a berth sit inside.'],
      },
      {
        id: 'merchant',
        col: 20,
        row: 13,
        kind: 'merchant',
        lines: ['Fishmonger: Same price for fish on every island. I buy it all.'],
      },
    ],
    clamWage: 0.5,
    clamBeach: { c0: 10, c1: 21, r0: 13, r1: 14 },
    shipsForSale: [2],
    tavern: ['mara', 'teo', 'old-finn'],
    nextLeg: 2,
  },
  {
    id: 2,
    name: 'Saltmarsh Key',
    map: [
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~.......~~~~~~~~~~',
      '~~~~~~~~~~...,,,,,,,...~~~~~~~',
      '~~~~~~~...,,,T,,,,,,,,,..~~~~~',
      '~~~~~..,,,,,,,,,R,,,,T,,,..~~~',
      '~~~~..,,T,,,,,,,,,,,,,,,,,,..~',
      '====..,,,,,,HH,,,,,,,,,R,,,..~',
      '~~~..,,,,,,,,,,,,,,,,,,,,,,..~',
      '~~..,,,,,R,,,,,,,T,,,,,,,,..~~',
      '~~..,,T,,,,,,,,,,,,,,,,,,T..~~',
      '~~~..,,,,,,,,,,,,,,,,,,,,,..~~',
      '~~~~...,,,,,,,,,,,,,,,,,,...~~',
      '~~~~~~....................~~~~',
      '~~~~~~~~~...............~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
    ],
    spawn: { col: 15, row: 13 },
    boat: { col: 15, row: 15 },
    // Treasure on island 2 totals 220 coin.
    digSpots: [
      { id: 'i2-x', col: 6, row: 9, coin: 90, clue: 'x' },
      { id: 'i2-ridge', col: 22, row: 5, coin: 70, clue: 'glint' },
      { id: 'i2-marsh', col: 15, row: 10, coin: 60, clue: 'glint' },
      // Marked on the torn map from the bottle adrift on leg 1.
      { id: 'i2-bottle', col: 23, row: 4, coin: 150, clue: 'x', needsMap: 'map-1' },
    ],
    npcs: [
      { id: 'fisher2', col: 8, row: 12, kind: 'fisher', lines: ['Fisher: The clams here are fat. Want a shift?'] },
      { id: 'shipwright2', col: 1, row: 7, kind: 'shipwright', lines: ['Shipwright: Boats for sale.'] },
      { id: 'barkeep2', col: 13, row: 8, kind: 'barkeep', lines: ['Barkeep: Sailors inside, looking for a berth.'] },
      { id: 'merchant2', col: 19, row: 12, kind: 'merchant', lines: ['Fishmonger: Same price as everywhere.'] },
    ],
    clamWage: 0.5,
    clamBeach: { c0: 9, c1: 20, r0: 13, r1: 14 },
    shipsForSale: [2, 4],
    tavern: ['ines', 'bo', 'pell', 'wren', 'wat'],
    nextLeg: 3,
  },
  {
    id: 3,
    name: 'Whalebone Cay',
    map: [
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~.......~~~~~~~~~~~~~~',
      '~~~~~~~...,,,,,,....~~~~~~~~~~',
      '~~~~~...,T,,,,,,,,,...~~~~~~~~',
      '~~~~..,,,,,,,,R,,,,,,,..~~~~~~',
      '~~~..,,,,,,,,,,,,,T,,,,,..~~~~',
      '~~~..T,,,,,,,,,,,,,,,,,,R.====',
      '~~..,,,,,,,,,,,,,,,,,,HH,..~~~',
      '~~..,,,,,,,R,,,,,,,,,,,,,..~~~',
      '~~~..,,R,,,,,,,,,,,,,T,,,..~~~',
      '~~~~...,,,,,,,,,T,,,,,,...~~~~',
      '~~~~~.....,,,,,,,,,,,.....~~~~',
      '~~~~~~~..................~~~~~',
      '~~~~~~~~~..............~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
    ],
    spawn: { col: 15, row: 13 },
    boat: { col: 15, row: 15 },
    // Treasure on island 3 totals 300 coin.
    digSpots: [
      { id: 'i3-x', col: 8, row: 9, coin: 120, clue: 'x' },
      { id: 'i3-north', col: 19, row: 4, coin: 90, clue: 'glint' },
      { id: 'i3-south', col: 12, row: 12, coin: 90, clue: 'glint' },
    ],
    npcs: [
      { id: 'fisher3', col: 9, row: 13, kind: 'fisher', lines: ['Fisher: Whales come close in the evenings. Clams, though, those you can count on.'] },
      { id: 'shipwright3', col: 28, row: 7, kind: 'shipwright', lines: ['Shipwright: Built from wreck timber, every one.'] },
      { id: 'barkeep3', col: 23, row: 9, kind: 'barkeep', lines: ['Barkeep: Hands looking for a berth, inside.'] },
      { id: 'merchant3', col: 20, row: 13, kind: 'merchant', lines: ['Fishmonger: Same price as everywhere.'] },
    ],
    clamWage: 0.5,
    clamBeach: { c0: 10, c1: 21, r0: 13, r1: 14 },
    shipsForSale: [4, 5],
    tavern: ['hal', 'sola', 'kit', 'aldous', 'joan'],
    nextLeg: 4,
  },
  {
    id: 4,
    name: 'Skerry Holm',
    climate: 'north',
    map: [
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~......~~~~~~~~~~~',
      '~~~~~~~~...,,,,,,,,,...~~~~~~~',
      '~~~~~~..,,T,,,,R,,,,T,,..~~~~~',
      '~~~~~..,,,,,,,,,,,,,,,,,,..~~~',
      '~~~~..,,T,,,,R,,,,,,,T,,,,..~~',
      '====..,,,,,,,,,,,,,,,,,,R,,..~',
      '~~~..,,,,,HH,,,,,,T,,,,,,,..~~',
      '~~..,,T,,,,,,,,,,,,,,,,,T,..~~',
      '~~..,,,,,,,,R,,,,,,,,,,,,..~~~',
      '~~~..,,,,T,,,,,,,,,R,,,,..~~~~',
      '~~~~...,,,,,,,,,,,,,,,,...~~~~',
      '~~~~~~...................~~~~~',
      '~~~~~~~~~..............~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
    ],
    spawn: { col: 15, row: 13 },
    boat: { col: 15, row: 15 },
    // Treasure on island 4 totals 380 coin (and 200 more with the bottle map).
    digSpots: [
      { id: 'i4-x', col: 7, row: 10, coin: 150, clue: 'x' },
      { id: 'i4-cairn', col: 16, row: 4, coin: 120, clue: 'glint' },
      { id: 'i4-pines', col: 22, row: 9, coin: 110, clue: 'glint' },
      // Marked on the torn map from the bottle adrift in the ice.
      { id: 'i4-bottle', col: 20, row: 11, coin: 200, clue: 'x', needsMap: 'map-4' },
    ],
    npcs: [
      { id: 'fisher4', col: 9, row: 13, kind: 'fisher', lines: ['Fisher: Cold water, sweet clams. Want a shift?'] },
      { id: 'shipwright4', col: 1, row: 7, kind: 'shipwright', lines: ['Shipwright: Northern oak and pine pitch. Have a look.'] },
      { id: 'barkeep4', col: 10, row: 9, kind: 'barkeep', lines: ['Barkeep: Come in out of the wind. Hands are inside.'] },
      { id: 'merchant4', col: 20, row: 13, kind: 'merchant', lines: ['Fishmonger: Same price as everywhere, friend.'] },
    ],
    clamWage: 0.5,
    clamBeach: { c0: 9, c1: 20, r0: 13, r1: 14 },
    shipsForSale: [4, 5],
    tavern: ['eirik', 'gudrun', 'brand', 'agnes', 'osric'],
    nextLeg: 5,
  },
  {
    id: 5,
    name: 'Brimstone Isle',
    climate: 'volcanic',
    map: [
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~......~~~~~~~~~~~~',
      '~~~~~~~~~..,,,,,,,,,..~~~~~~~~',
      '~~~~~~~..,,,,VVVV,,,,,..~~~~~~',
      '~~~~~~..,T,,VVVVVV,,R,,,..~~~~',
      '~~~~~..,,,,,VVVVVV,,,,,T,..~~~',
      '====..,,R,,,,VVVV,,,,,,,,,..~~',
      '~~~..,,,,,HH,,,,,,,,R,,,,,,..~',
      '~~..,,T,,,,,,,,,,,,,,,,,,T,..~',
      '~~..,,,,,,,,,,,,R,,,,,,,,,..~~',
      '~~~..,,,T,,,,,,,,,,,,T,,,,..~~',
      '~~~~...,,,,,,,,,,,,,,,,,...~~~',
      '~~~~~~...................~~~~~',
      '~~~~~~~~~..............~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
    ],
    spawn: { col: 15, row: 13 },
    boat: { col: 15, row: 15 },
    // Treasure on island 5 totals 450 coin (and 240 more with the bottle map).
    digSpots: [
      { id: 'i5-x', col: 7, row: 10, coin: 170, clue: 'x' },
      { id: 'i5-crater', col: 19, row: 6, coin: 150, clue: 'glint' },
      { id: 'i5-palms', col: 24, row: 10, coin: 130, clue: 'glint' },
      // Marked on the torn map from the bottle in the ash.
      { id: 'i5-bottle', col: 5, row: 11, coin: 240, clue: 'x', needsMap: 'map-5' },
    ],
    npcs: [
      { id: 'fisher5', col: 9, row: 13, kind: 'fisher', lines: ['Fisher: Warm water, fat clams. Want a shift?'] },
      { id: 'shipwright5', col: 1, row: 7, kind: 'shipwright', lines: ['Shipwright: Oak from the mainland, pitch from the mountain.'] },
      { id: 'barkeep5', col: 10, row: 9, kind: 'barkeep', lines: ['Barkeep: Shake the ash off and come in.'] },
      { id: 'merchant5', col: 20, row: 13, kind: 'merchant', lines: ['Fishmonger: Same price as everywhere, friend.'] },
    ],
    clamWage: 0.5,
    clamBeach: { c0: 9, c1: 20, r0: 13, r1: 14 },
    shipsForSale: [4, 5, 6],
    tavern: ['rafael', 'beatriz', 'tomas', 'yusuf', 'leonor'],
    nextLeg: 6,
  },
  {
    id: 6,
    name: 'Gale Head',
    map: [
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~..R.~~~~~~~~~~',
      '~~~~~~~~~~~~..,,,,,,,..~~~~~~~',
      '~~~~~~~~~..,,,R,,,T,,,,..~~~~~',
      '~~~~~~~..,,,,,,,,,,,,,,,,..~~~',
      '~~~~~..,,T,,,,,,R,,,,,T,,,..~~',
      '====..,,,,,,,,,,,,,,,,,,,,,..~',
      '~~~..,,,,,HH,,,,,,,,,R,,,,,..~',
      '~~..,,T,,,,,,,,,,,,,,,,,,T,..~',
      '~~..,,,,,,,,,,R,,,,,,,,,,..~~~',
      '~~~..,,,T,,,,,,,,,,,,,T,,..~~~',
      '~~~~...,,,,,,,,,,,,,,,,,...~~~',
      '~~~~~~...................~~~~~',
      '~~~~~~~~~..............~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
    ],
    spawn: { col: 15, row: 13 },
    boat: { col: 15, row: 15 },
    // Treasure on island 6 totals 500 coin (and 260 more with the bottle map).
    digSpots: [
      { id: 'i6-x', col: 7, row: 10, coin: 190, clue: 'x' },
      { id: 'i6-cairn', col: 16, row: 3, coin: 170, clue: 'glint' },
      { id: 'i6-point', col: 24, row: 9, coin: 140, clue: 'glint' },
      // Marked on the torn map from the bottle blown out to sea.
      { id: 'i6-bottle', col: 5, row: 11, coin: 260, clue: 'x', needsMap: 'map-6' },
    ],
    npcs: [
      { id: 'fisher6', col: 9, row: 13, kind: 'fisher', lines: ['Fisher: Wind takes the nets if you let it. Help me hold them?'] },
      { id: 'shipwright6', col: 1, row: 7, kind: 'shipwright', lines: ['Shipwright: Every hull here is built to take a gale on the beam.'] },
      { id: 'barkeep6', col: 10, row: 9, kind: 'barkeep', lines: ['Barkeep: Shut the door behind you, the wind gets in.'] },
      { id: 'merchant6', col: 20, row: 13, kind: 'merchant', lines: ['Fishmonger: Same price as everywhere, friend.'] },
    ],
    clamWage: 0.5,
    clamBeach: { c0: 9, c1: 20, r0: 13, r1: 14 },
    shipsForSale: [5, 6, 7],
    tavern: ['godfrey', 'maud', 'piers', 'johanna', 'watkin'],
    nextLeg: 7,
  },
  {
    id: 7,
    name: "Saint Brendan's Isle",
    climate: 'north',
    map: [
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~..T..~~~~~~~~~~~~~~',
      '~~~~~~~~..,,,,,,,..~~..~~~~~~~',
      '~~~~~~~..,,T,,,R,,,,,,,..~~~~~',
      '~~~~~~..,,,,,,,,,,,,T,,,,..~~~',
      '~~~~~..,,R,,,,T,,,,,,,,,,,..~~',
      '====..,,,,,,,,,,,,,,,R,,,,,..~',
      '~~~..,,,,,HH,,,,,,,,,,,,T,,..~',
      '~~..,,T,,,,,,,,,,,,,,,,,,,,..~',
      '~~..,,,,,,,,,,,T,,,,,,,R,,..~~',
      '~~~..,,,R,,,,,,,,,,,,,,,,,..~~',
      '~~~~...,,,,,,,,,,,,,T,,,...~~~',
      '~~~~~~...................~~~~~',
      '~~~~~~~~~..............~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
    ],
    spawn: { col: 15, row: 13 },
    boat: { col: 15, row: 15 },
    // Treasure on island 7 totals 560 coin (and 300 more with the bottle map).
    digSpots: [
      { id: 'i7-x', col: 6, row: 10, coin: 210, clue: 'x' },
      { id: 'i7-cell', col: 13, row: 3, coin: 190, clue: 'glint' },
      { id: 'i7-cairn', col: 22, row: 9, coin: 160, clue: 'glint' },
      // Marked on the map frozen into the floe.
      { id: 'i7-bottle', col: 5, row: 11, coin: 300, clue: 'x', needsMap: 'map-7' },
    ],
    npcs: [
      { id: 'fisher7', col: 9, row: 13, kind: 'fisher', lines: ['Fisher: Cold water, sweet clams. Lend a hand?'] },
      { id: 'shipwright7', col: 1, row: 7, kind: 'shipwright', lines: ['Shipwright: The monks built boats here before any of us. Leather and oak.'] },
      { id: 'barkeep7', col: 10, row: 9, kind: 'barkeep', lines: ['Barkeep: Warm yourself. The monks brew it, I only pour it.'] },
      { id: 'merchant7', col: 20, row: 13, kind: 'merchant', lines: ['Fishmonger: Same price as everywhere, friend.'] },
    ],
    clamWage: 0.5,
    clamBeach: { c0: 9, c1: 20, r0: 13, r1: 14 },
    shipsForSale: [6, 7, 8],
    tavern: ['colm', 'aine', 'ragnhild', 'thorkel', 'una'],
    nextLeg: 8,
  },
  {
    id: 8,
    name: 'Ben\'s Island',
    map: [
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~...~~~~~~~~~~~~~',
      '~~~~~~~~~..,,,,,,,,,..~~~~~~~~',
      '~~~~~~~..,,T,,,,,,T,,,,..~~~~~',
      '~~~~~~..,,,,,,R,,,,,,,,,,..~~~',
      '~~~~~..,,,,,,,,,,,,,T,,,,,..~~',
      '====..,,,T,,,,,,,,,,,,,,R,,..~',
      '~~~..,,,,,HH,,,,,T,,,,,,,,,..~',
      '~~..,,,,,,,,,,,,,,,,,,,,T,,..~',
      '~~..,,T,,,,,,,,,,,,R,,,,,,..~~',
      '~~~..,,,,,,,,T,,,,,,,,,,,,..~~',
      '~~~~...,,,,,,,,,,,,,,,,,...~~~',
      '~~~~~~...................~~~~~',
      '~~~~~~~~~..............~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
    ],
    spawn: { col: 15, row: 13 },
    boat: { col: 15, row: 15 },
    // Treasure on island 8 totals 620 coin (and 340 more with the bottle map).
    digSpots: [
      { id: 'i8-x', col: 7, row: 10, coin: 230, clue: 'x' },
      { id: 'i8-ring', col: 15, row: 3, coin: 210, clue: 'glint' },
      { id: 'i8-point', col: 22, row: 9, coin: 180, clue: 'glint' },
      { id: 'i8-bottle', col: 5, row: 11, coin: 340, clue: 'x', needsMap: 'map-8' },
      // Ricky's secret, once you pay his tavern tab: a pirate's purse by the lone tree south of the ruin.
      { id: 'i8-ricky', col: 13, row: 12, coin: 300, clue: 'x', needsMap: 'ricky-secret' },
    ],
    npcs: [
      { id: 'fisher8', col: 9, row: 13, kind: 'fisher', lines: ['Fisher: The clams here are as big as your fist. Dig a few?'] },
      { id: 'shipwright8', col: 1, row: 7, kind: 'shipwright', lines: ['Shipwright: Nobody finds this place twice. Buy while you can.'] },
      { id: 'barkeep8', col: 10, row: 9, kind: 'barkeep', lines: ['Barkeep: You found us. Most never do. Sit down.'] },
      { id: 'merchant8', col: 20, row: 13, kind: 'merchant', lines: ['Fishmonger: Same price as everywhere, friend.'] },
    ],
    clamWage: 0.5,
    clamBeach: { c0: 9, c1: 20, r0: 13, r1: 14 },
    shipsForSale: [7, 8, 9],
    tavern: ['niall', 'sorcha', 'diarmuid', 'eithne', 'fergal'],
    nextLeg: 9,
  },
  {
    id: 9,
    name: 'Antillia',
    // The Isle of the Seven Cities, on the charts since the bishops fled there.
    map: [
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~...~~~~~~~~~~~~~~',
      '~~~~~~~~~..,,T,,,,,..~~~~~~~~~',
      '~~~~~~~..,,,,,,,,T,,,,..~~~~~~',
      '~~~~~~..,T,,HH,,,,,,HH,,..~~~~',
      '~~~~~..,,,,,,,,,R,,,,,,,,..~~~',
      '====..,,T,,,,,,,,,,,,,T,,,..~~',
      '~~~..,,,,,HH,,,T,,,HH,,,,,,..~',
      '~~..,,T,,,,,,,,,,,,,,,,,T,,..~',
      '~~..,,,,,,,,,,,,,,,,R,,,,,..~~',
      '~~~..,,,T,,,,,,T,,,,,,,T,,..~~',
      '~~~~...,,,,,,,,,,,,,,,,,...~~~',
      '~~~~~~...................~~~~~',
      '~~~~~~~~~..............~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
    ],
    spawn: { col: 15, row: 13 },
    boat: { col: 15, row: 15 },
    digSpots: [
      { id: 'i9-x', col: 6, row: 10, coin: 260, clue: 'x' },
      { id: 'i9-bishop', col: 17, row: 3, coin: 240, clue: 'glint' },
      { id: 'i9-point', col: 23, row: 10, coin: 200, clue: 'glint' },
      { id: 'i9-bottle', col: 4, row: 11, coin: 380, clue: 'x', needsMap: 'map-9' },
    ],
    npcs: [
      { id: 'fisher9', col: 9, row: 13, kind: 'fisher', lines: ['Fisher: Warm water, fat clams. Lend a hand?'] },
      { id: 'shipwright9', col: 1, row: 7, kind: 'shipwright', lines: ['Shipwright: The bishops brought shipwrights with them. We still build like Lisbon.'] },
      { id: 'barkeep9', col: 10, row: 9, kind: 'barkeep', lines: ['Barkeep: Seven cities, one tavern worth drinking in. This one.'] },
      { id: 'merchant9', col: 20, row: 13, kind: 'merchant', lines: ['Fishmonger: Same price as everywhere, friend.'] },
    ],
    clamWage: 0.5,
    clamBeach: { c0: 9, c1: 20, r0: 13, r1: 14 },
    shipsForSale: [8, 9, 10],
    tavern: ['vasco', 'catarina', 'duarte', 'filipa', 'bartolomeu'],
    nextLeg: 10,
  },
  {
    id: 10,
    name: 'Frisland',
    climate: 'north',
    // The great island the Zeno brothers charted in the north sea, a few years before 1400.
    map: [
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~...T~~~~~~~~~~~~~~',
      '~~~~~~~~..,,,,,,,,..~~~~~~~~~~',
      '~~~~~~~..,,T,,,,,,,R,,..~~~~~~',
      '~~~~~~..,,,,,,,,T,,,,,,,..~~~~',
      '~~~~~..,,R,,,,,,,,,,,,T,,,..~~',
      '====..,,,,,,,T,,,,,,,,,,R,,..~',
      '~~~..,,,,,HH,,,,,,,,,,,,,,,..~',
      '~~..,,T,,,,,,,,,,,R,,,,,T,,..~',
      '~~..,,,,,,,,,,T,,,,,,,,,,,..~~',
      '~~~..,,,R,,,,,,,,,,,T,,,,,..~~',
      '~~~~...,,,,,,,,,,,,,,,,,...~~~',
      '~~~~~~...................~~~~~',
      '~~~~~~~~~..............~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
    ],
    spawn: { col: 15, row: 13 },
    boat: { col: 15, row: 15 },
    digSpots: [
      { id: 'i10-x', col: 6, row: 10, coin: 290, clue: 'x' },
      { id: 'i10-cairn', col: 19, row: 3, coin: 260, clue: 'glint' },
      { id: 'i10-point', col: 23, row: 10, coin: 220, clue: 'glint' },
    ],
    npcs: [
      { id: 'fisher10', col: 9, row: 13, kind: 'fisher', lines: ['Fisher: Cold clams keep best. Lend a hand?'] },
      { id: 'shipwright10', col: 1, row: 7, kind: 'shipwright', lines: ['Shipwright: Venetians came here once. We learnt a thing or two.'] },
      { id: 'barkeep10', col: 10, row: 9, kind: 'barkeep', lines: ['Barkeep: Through the hail? Sit by the fire.'] },
      { id: 'merchant10', col: 20, row: 13, kind: 'merchant', lines: ['Fishmonger: Same price as everywhere, friend.'] },
    ],
    clamWage: 0.5,
    clamBeach: { c0: 9, c1: 20, r0: 13, r1: 14 },
    shipsForSale: [8, 9, 10],
    tavern: ['snorri', 'hallveig', 'torvald', 'gisla', 'ketil'],
    nextLeg: 11,
  },
  {
    id: 11,
    name: 'Icaria',
    climate: 'north',
    // Another of the Zeno brothers' islands: high and green, the folk proud and slow to trust.
    map: [
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~.....~~~~~~~~~~~~~~',
      '~~~~~~~~..,,,T,,,..~~~~~~~~~~~',
      '~~~~~~~..,,,,,,,R,,,..~~~~~~~~',
      '~~~~~~..,,T,,,,,,,,,T,,..~~~~~',
      '~~~~~..,,,,,,R,,,,,,,,,,,..~~~',
      '====..,,,,,,,,,,,T,,,,,R,,,..~',
      '~~~..,,,,,HH,,,,,,,,,,,,,,,..~',
      '~~..,,,,,,,,,,,R,,,,,,,T,,,..~',
      '~~..,,T,,,,,,,,,,,,,,,,,,,..~~',
      '~~~..,,,,,,,,,T,,,,,R,,,,,..~~',
      '~~~~...,,,,,,,,,,,,,,,,,...~~~',
      '~~~~~~...................~~~~~',
      '~~~~~~~~~..............~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
    ],
    spawn: { col: 15, row: 13 },
    boat: { col: 15, row: 15 },
    digSpots: [
      { id: 'i11-x', col: 7, row: 11, coin: 310, clue: 'x' },
      { id: 'i11-crag', col: 14, row: 3, coin: 280, clue: 'glint' },
      { id: 'i11-point', col: 24, row: 9, coin: 240, clue: 'glint' },
    ],
    npcs: [
      { id: 'fisher11', col: 9, row: 13, kind: 'fisher', lines: ['Fisher: The clams here hide deep. Lend a hand?'] },
      { id: 'shipwright11', col: 1, row: 7, kind: 'shipwright', lines: ['Shipwright: Whirlpools that wander? Then build her strong and pray.'] },
      { id: 'barkeep11', col: 10, row: 9, kind: 'barkeep', lines: ['Barkeep: Strangers are few on Icaria. Drink, and tell us the news.'] },
      { id: 'merchant11', col: 20, row: 13, kind: 'merchant', lines: ['Fishmonger: Same price as everywhere, friend.'] },
    ],
    clamWage: 0.5,
    clamBeach: { c0: 9, c1: 20, r0: 13, r1: 14 },
    shipsForSale: [8, 9, 10],
    tavern: ['orm', 'thora', 'grim', 'asa', 'halfdan'],
    nextLeg: 12,
  },
  {
    id: 12,
    name: 'Estotiland',
    // The rich land in the far west of the Zeno chart: woods, gold, and books in Latin no one can read.
    map: [
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~......~~~~~~~~~~~',
      '~~~~~~~~~..,,T,,,,T,..~~~~~~~~',
      '~~~~~~~..,,,,,,,,,,,,,..~~~~~~',
      '~~~~~~..,T,,,T,,,,,T,,,,..~~~~',
      '~~~~~..,,,,,,,,,R,,,,,,T,..~~~',
      '====..,,T,,,,,,,,,,,,,,,,,,..~',
      '~~~..,,,,,HH,,,,,T,,,,,,R,,..~',
      '~~..,,T,,,,,,,,,,,,,,,,,,T,..~',
      '~~..,,,,,,,,,,,,T,,,,,,,,,..~~',
      '~~~..,,,R,,,,,,,,,,,,T,,,,..~~',
      '~~~~...,,,,,,,,,,,,,,,,,...~~~',
      '~~~~~~...................~~~~~',
      '~~~~~~~~~..............~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
    ],
    spawn: { col: 15, row: 13 },
    boat: { col: 15, row: 15 },
    digSpots: [
      { id: 'i12-x', col: 21, row: 10, coin: 340, clue: 'x' },
      { id: 'i12-grove', col: 12, row: 4, coin: 300, clue: 'glint' },
      { id: 'i12-point', col: 5, row: 9, coin: 260, clue: 'glint' },
    ],
    npcs: [
      { id: 'fisher12', col: 9, row: 13, kind: 'fisher', lines: ['Fisher: The tide turns twice an hour out there, and the clams come up when it does. Lend a hand?'] },
      { id: 'shipwright12', col: 1, row: 7, kind: 'shipwright', lines: ['Shipwright: Good oak in these woods. The best ships I ever built were built here.'] },
      { id: 'barkeep12', col: 10, row: 9, kind: 'barkeep', lines: ['Barkeep: Through the Narrows on the turn of the tide? Then you have earned this.'] },
      { id: 'merchant12', col: 20, row: 13, kind: 'merchant', lines: ['Fishmonger: Same price as everywhere, friend.'] },
    ],
    clamWage: 0.5,
    clamBeach: { c0: 9, c1: 20, r0: 13, r1: 14 },
    shipsForSale: [8, 9, 10],
    tavern: ['aonghus', 'brigid', 'lucan', 'mor', 'dubhghall'],
    nextLeg: 13,
  },
  {
    id: 13,
    name: 'Drogeo',
    climate: 'volcanic',
    // The farthest land on the Zeno chart, south-west of Estotiland: a burning mountain and dark woods.
    map: [
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~.......~~~~~~~~~',
      '~~~~~~~~~~..,,,,,,,,,..~~~~~~~',
      '~~~~~~~~..,,,,,,VVVV,,,..~~~~~',
      '~~~~~~..,T,,,,,VVVVVV,,,,..~~~',
      '~~~~~..,,,,R,,,VVVVVV,,T,,..~~',
      '====..,,,,,,,,,,VVVV,,,,,,,..~',
      '~~~..,,,,,HH,,,,,,,,,,,,R,,..~',
      '~~..,,T,,,,,,,,,,,,,,,,,,T,..~',
      '~~..,,,,,,,,,,R,,,,,,,,,,,..~~',
      '~~~..,,,T,,,,,,,,,,,,T,,,,..~~',
      '~~~~...,,,,,,,,,,,,,,,,,...~~~',
      '~~~~~~...................~~~~~',
      '~~~~~~~~~..............~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
      '~~~~~~~~~~~~~~~~~~~~~~~~~~~~~~',
    ],
    spawn: { col: 15, row: 13 },
    boat: { col: 15, row: 15 },
    digSpots: [
      { id: 'i13-x', col: 6, row: 10, coin: 380, clue: 'x' },
      { id: 'i13-ash', col: 13, row: 4, coin: 330, clue: 'glint' },
      { id: 'i13-point', col: 23, row: 10, coin: 290, clue: 'glint' },
    ],
    npcs: [
      { id: 'fisher13', col: 9, row: 13, kind: 'fisher', lines: ['Fisher: Warm sand from the mountain, fat clams. Lend a hand?'] },
      { id: 'shipwright13', col: 1, row: 7, kind: 'shipwright', lines: ['Shipwright: Nobody sails this far for a ship. But here they are, if you want one.'] },
      { id: 'barkeep13', col: 10, row: 9, kind: 'barkeep', lines: ['Barkeep: Fire falling on the ice, three great ships at once, and you lived? Sit down.'] },
      { id: 'merchant13', col: 20, row: 13, kind: 'merchant', lines: ['Fishmonger: Same price as everywhere, friend.'] },
    ],
    clamWage: 0.5,
    clamBeach: { c0: 9, c1: 20, r0: 13, r1: 14 },
    shipsForSale: [8, 9, 10],
    tavern: ['inigo', 'maite', 'ruadh', 'eithne', 'cadoc'],
    nextLeg: null,
  },
];

// Extra hands so every shipwright's island can crew the ships it sells (data/crew.ts).
for (const isle of ISLANDS) isle.tavern.push(...(EXTRA_TAVERN[isle.id] ?? []));

export function isWalkable(ch: string | undefined): boolean {
  return ch === '.' || ch === ',' || ch === '=';
}
