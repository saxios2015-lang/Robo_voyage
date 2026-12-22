import { shipByGrade } from './ships';

// Escort ships (stefanos): from Frisland on you can buy up to two armed ships that sail beside
// you. They have their own captain and crew, keep up as best they can, and go after pirates
// that attack you. How they sail and fight is in src/three/fleet.ts.

export interface Escort {
  /** What she is called, which is also how the two are told apart. */
  name: string;
  /** Ship grade (data/ships.ts). */
  grade: number;
  /** Planks left. Absent = sound. */
  hull?: number;
  /** Sunk. She keeps her place (and name) until you pay to have her raised, or give her up. */
  lost?: boolean;
}

export const MAX_ESCORTS = 2;
/** The first island whose shipwright sells them (Frisland). Every shipwright on a later island does too. */
export const ESCORTS_FROM = 10;
/** The ships on offer: the ones with guns. The Great ship is yours alone. */
export const ESCORT_GRADES = [7, 8, 9];

const NAMES = ['Marigold', 'Gabriel', 'Swan', 'Saint Olaf'];

/** Those still sailing with you. */
export const afloat = (escorts: Escort[] | undefined): Escort[] => (escorts ?? []).filter((e) => !e.lost);

/** What a shipwright asks to raise a sunk escort and fit her out again: a third of her price, to the nearest 50. */
export const raiseFee = (grade: number): number => Math.round(shipByGrade(grade).price / 150) * 50;

/** A name neither of your escorts has yet. */
export function escortName(have: Escort[]): string {
  return NAMES.find((n) => !have.some((e) => e.name === n)) ?? NAMES[0];
}

/** Planks she has left. */
export function escortHull(e: Escort): number {
  const max = shipByGrade(e.grade).hull;
  return Math.max(1, Math.min(max, e.hull ?? max));
}

/** Badly holed, she breaks off until her crew have patched her to half. */
export const breaksOff = (hull: number, max: number): boolean => hull <= Math.ceil(max * 0.25);
