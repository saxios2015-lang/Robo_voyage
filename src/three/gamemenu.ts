import { onlineState, pushNow } from '../systems/cloud';
import { onlineItem } from './player';
import type { MenuItem } from './ui';

// The menu under Escape (MENU on a phone), the same at sea, ashore and in the cave:
// save, save online, and exit to the title screen.

export interface GameMenuHost {
  /** What the first line says, such as "Back to the island". */
  back: string;
  /** What a save keeps here, in a few words. */
  keeps: string;
  /** Write the save. Returns why not, if this is no moment to save. */
  save: () => string | null;
  /** The log's line about its map, which only sails you anywhere from land. */
  map: string;
  /** At sea: give up and go back to the island you came from. */
  turnBack?: { island: string; question: string; go: () => void };
  log: () => void;
  exit: () => void;
}

/** The menu's lines. What came of a save shows on the line itself, in view on any screen. */
export function gameMenu(host: GameMenuHost): () => MenuItem[] {
  let saved = '';
  let refused = '';
  return () => {
    const back = host.turnBack;
    const online = onlineItem(host.save);
    return [
      { title: host.back, pick: () => 'close' },
      {
        title: 'Save game',
        detail: saved || host.keeps,
        pick: () => {
          saved = host.save() ?? '';
          if (saved) return;
          pushNow();
          saved = { here: 'Saved on this device.', online: 'Saved here, and sending it online.', behind: 'Saved on this device only. You also played on another device: exit to the title screen to pick which voyage to keep.' }[onlineState()];
        },
      },
      {
        title: 'Save and exit',
        detail: refused || 'Back to the title screen. Continue picks up from this save.',
        pick: () => {
          refused = host.save() ?? '';
          if (refused) return;
          pushNow();
          window.setTimeout(host.exit, 50);
          return 'close';
        },
      },
      ...(back
        ? [
            {
              title: `Return to ${back.island}`,
              detail: 'Give up this trip and go back ashore.',
              ask: { question: back.question, yes: 'Yes, turn back', no: 'No, keep going' },
              pick: () => {
                back.go();
                return 'close';
              },
            },
          ]
        : []),
      ...(online ? [online] : []),
      {
        title: "Captain's log",
        detail: `Your catches, close calls, letters, and a map of the islands. ${host.map}`,
        pick: () => {
          window.setTimeout(host.log, 50);
          return 'close';
        },
      },
    ];
  };
}
