// The captain's log (stefanos): your best catches, your close calls, the islands
// you've found and the strange things you've seen. Kept in the save; L opens it.

export interface Journal {
  /** Fish landed, by fish id. */
  catches: Record<string, number>;
  /** Close calls, newest first: what happened and where. */
  closeCalls: { text: string; where: string }[];
  rogues: number;
  overboard: number;
  serpentsSeen: number;
  serpentsSlain: number;
  ghostShips: number;
  deliveries: number;
  forecasts: number;
}

export function freshJournal(): Journal {
  return { catches: {}, closeCalls: [], rogues: 0, overboard: 0, serpentsSeen: 0, serpentsSlain: 0, ghostShips: 0, deliveries: 0, forecasts: 0 };
}

/** How many close calls the log keeps. */
const KEEP = 12;

export function noteCatch(j: Journal, fishId: string): void {
  j.catches[fishId] = (j.catches[fishId] ?? 0) + 1;
}

export function noteCloseCall(j: Journal, text: string, where: string): void {
  j.closeCalls = [{ text, where }, ...j.closeCalls].slice(0, KEEP);
}

/** Island 8 was called Hy-Brasil until stefanos renamed it; logs in older saves still say so. */
export function renamePlaces(j: Journal): Journal {
  const fix = (s: string) => s.replaceAll('Hy-Brasil', "Ben's Island");
  return { ...j, closeCalls: j.closeCalls.map((c) => ({ text: fix(c.text), where: fix(c.where) })) };
}
