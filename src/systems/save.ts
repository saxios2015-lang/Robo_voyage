// The save game lives in localStorage. Landing on an island saves silently.

const KEY = 'rowboat-voyage-save-v1';

export interface SaveData {
  /** Last island reached; 0 means still at the starting harbour. */
  islandReached: number;
  coin: number;
  dug: string[];
  capsizes: number;
}

export function freshSave(): SaveData {
  return { islandReached: 0, coin: 0, dug: [], capsizes: 0 };
}

export function loadSave(): SaveData | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const data = JSON.parse(raw) as Partial<SaveData>;
    return { ...freshSave(), ...data };
  } catch {
    return null;
  }
}

export function writeSave(data: SaveData): void {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch {
    // Private mode or storage full: the game still plays, it just won't remember.
  }
}

export function clearSave(): void {
  try {
    localStorage.removeItem(KEY);
  } catch {
    /* ignore */
  }
}
