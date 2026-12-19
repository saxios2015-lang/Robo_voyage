// One limited palette for the whole game (see the build spec's art direction).
// Colours are CSS strings for canvas drawing; use `hex()` to get a Phaser number.
export const PAL = {
  ink: '#14141c',
  deepSea: '#16304f',
  sea: '#1f4a74',
  seaMid: '#2b6190',
  seaLight: '#3f7fae',
  foam: '#d8eef5',
  white: '#ffffff',
  sand: '#e8cf8e',
  sandDark: '#c9a865',
  wetSand: '#b8975c',
  grass: '#5f9e4a',
  grassDark: '#3f7a3a',
  trunk: '#8a5a33',
  leaf: '#2f7d3c',
  leafLight: '#4fa354',
  rock: '#7b7f8a',
  rockDark: '#4d505a',
  rockLight: '#a3a7b0',
  wood: '#9c6b3f',
  woodDark: '#6b4426',
  woodLight: '#c08a55',
  skin: '#f0c08a',
  shirt: '#d9534f',
  shirtDark: '#a63a36',
  hair: '#4a2f1f',
  gold: '#ffd34d',
  goldDark: '#c99a1e',
  red: '#e0413a',
  green: '#7ed957',
  hudBg: '#0e1a2b',
  hudLine: '#5a7fa3',
} as const;

export type PalKey = keyof typeof PAL;

export function hex(c: string): number {
  return parseInt(c.slice(1), 16);
}
