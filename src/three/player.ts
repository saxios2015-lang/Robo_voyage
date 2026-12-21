import { ISLANDS } from '../data/islands';
import { checkOnline, cloudOn, createPlayer, findPlayer, player, resolve, signOut, type Conflict } from '../systems/cloud';
import { freshSave, loadSave, type SaveData } from '../systems/save';
import { audio } from './audio';
import type { MenuItem } from './ui';

// Online saves for players: "Ann 3057". Save online in the game menu takes a name and hands out
// the number; Load my game on the title screen takes both on another device.

const CSS = `
.screen .player { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; min-height: 31px; }
.screen .player button { font-size: 13px; font-weight: 500; letter-spacing: 0.04em; text-transform: none; padding: 7px 14px; border-color: rgba(255,255,255,0.4); }
.player-wrap { position: fixed; inset: 0; z-index: 460; display: flex; align-items: center; justify-content: center; background: rgba(5,12,20,0.55); font-family: "Segoe UI", "Helvetica Neue", Arial, sans-serif; }
.player-box { box-sizing: border-box; width: min(420px, 92vw); max-height: 92vh; overflow: auto; background: rgba(14,22,32,0.94); color: #f3f1ea; border: 1px solid rgba(255,255,255,0.18); border-radius: 12px; box-shadow: 0 16px 48px rgba(0,0,0,0.45); padding: 20px 22px; }
.player-box h2 { margin: 0 0 8px; font: 400 25px Georgia, "Times New Roman", serif; letter-spacing: 0.03em; }
.player-box p { margin: 0 0 12px; font-size: 14px; line-height: 1.5; opacity: 0.9; }
.player-box .tag { margin: 6px 0 12px; padding: 12px; border-radius: 8px; background: rgba(255,255,255,0.08); text-align: center; font: 600 28px Georgia, serif; color: #f0cf7a; overflow-wrap: anywhere; user-select: text; -webkit-user-select: text; }
.player-box label { display: block; margin: 0 0 10px; font-size: 12px; font-weight: 600; }
.player-box input { box-sizing: border-box; display: block; width: 100%; margin-top: 4px; padding: 10px 12px; font: 500 17px "Segoe UI", Arial, sans-serif; color: #14202c; background: #f3f1ea; border: 0; border-radius: 6px; }
.player-box .err { min-height: 19px; margin: 0 0 8px; font-size: 13px; color: #ffb59c; opacity: 1; }
.player-box button { display: block; width: 100%; margin-top: 8px; padding: 12px; font: 600 15px "Segoe UI", Arial, sans-serif; color: #f3f1ea; background: rgba(255,255,255,0.08); border: 1px solid rgba(255,255,255,0.25); border-radius: 8px; cursor: pointer; }
.player-box button.main { color: #14202c; background: #f0cf7a; border-color: #f0cf7a; }
.player-box button:disabled { opacity: 0.5; cursor: default; }
html.touch .player-wrap { align-items: flex-start; padding-top: calc(5vh + env(safe-area-inset-top)); }
`;

const ERRORS: Record<string, string> = {
  'bad-name': 'Use up to 16 letters, numbers or spaces.',
  'name-number': 'Just the name, please. The game gives you the number.',
  'not-found': 'No voyage under that name and number. Check both.',
  'slow-down': 'Too many tries. Wait a while and try again.',
  'name-full': 'Too many captains use that name. Pick another.',
};
const errorText = (code: string) => ERRORS[code] ?? "Couldn't reach the online saves. Try again in a moment.";

const isleName = (s: SaveData) => ISLANDS.find((i) => i.id === s.islandReached)?.name ?? 'the first crossing';
const describe = (s: SaveData) => `${isleName(s)}, ${s.coin} coin`;

let box: HTMLDivElement | null = null;
function onKey(e: KeyboardEvent): void {
  // Typing must not row the boat or start the voyage behind the box.
  e.stopPropagation();
  if (e.code === 'Escape') close();
}
function close(): void {
  box?.remove();
  box = null;
  window.removeEventListener('keydown', onKey, true);
}

/** Open the box (or change what it shows). The html must be fixed text: put names in with textContent. */
function show(html: string): HTMLDivElement {
  if (!document.getElementById('player-css')) installStyle();
  if (!box) {
    box = document.createElement('div');
    box.className = 'player-wrap';
    document.body.append(box);
    window.addEventListener('keydown', onKey, true);
    audio.sfx('select');
  }
  box.innerHTML = `<div class="player-box">${html}</div>`;
  box.querySelector('.cancel')?.addEventListener('click', close);
  return box;
}

function installStyle(): void {
  const st = document.createElement('style');
  st.id = 'player-css';
  st.textContent = CSS;
  document.head.append(st);
}

const q = <T extends HTMLElement>(sel: string) => box?.querySelector(sel) as T;

/** Run a form's request with its button off, showing any error it returns. */
function onSubmit(run: () => Promise<string | null>): void {
  const mine = q('.player-box');
  q('form').addEventListener('submit', async (e) => {
    e.preventDefault();
    const go = q<HTMLButtonElement>('.main');
    go.disabled = true;
    q('.err').textContent = '';
    const error = await run();
    if (!mine.isConnected) return;
    go.disabled = false;
    if (error) q('.err').textContent = errorText(error);
  });
}

function openCreate(done: () => void): void {
  show(`<h2>Save online</h2>
    <p>Pick a name and the game gives you a number to go with it. Type both on any phone or computer to carry on your voyage there. No password.</p>
    <form><label>Name (a nickname is best)<input name="n" maxlength="16" autocomplete="off" autocapitalize="words" spellcheck="false" enterkeyhint="go" required /></label>
    <p class="err"></p><button class="main">Get my number</button><button type="button" class="cancel">Cancel</button></form>`);
  q('input').focus();
  onSubmit(async () => {
    const error = await createPlayer(q<HTMLInputElement>('input').value, loadSave() ?? freshSave());
    if (error) return error;
    done();
    if (box) openPlayer(done, true);
    return null;
  });
}

function openLoad(done: () => void): void {
  show(`<h2>Load my game</h2>
    <form><label>Name<input name="n" maxlength="16" autocomplete="off" autocapitalize="words" spellcheck="false" required /></label>
    <label>Number<input name="d" inputmode="numeric" pattern="[0-9]{4}" maxlength="4" placeholder="4 digits" autocomplete="off" enterkeyhint="go" required /></label>
    <p class="err"></p><button class="main">Load</button><button type="button" class="cancel">Cancel</button></form>`);
  q('input').focus();
  // The whole of "Ann 3057" typed into the name box: move the number to its own.
  q('[name=n]').addEventListener('change', () => {
    const n = q<HTMLInputElement>('[name=n]');
    const d = q<HTMLInputElement>('[name=d]');
    const m = /^(.*\S)\s+(\d{4})$/.exec(n.value.trim());
    if (m && !d.value) [n.value, d.value] = [m[1], m[2]];
  });
  onSubmit(async () => {
    const found = await findPlayer(q<HTMLInputElement>('[name=n]').value, q<HTMLInputElement>('[name=d]').value);
    if ('error' in found) return found.error;
    if (!box) return null; // Cancelled meanwhile.
    const finish = () => {
      found.take();
      close();
      done();
    };
    const here = loadSave();
    if (!here || (here.islandReached === 0 && here.coin === 0 && !here.sea)) {
      finish();
      return null;
    }
    show(`<h2>Replace the voyage here?</h2><p>This device has its own voyage, which isn't saved online. Loading yours replaces it for good.</p>
      <p>Here: <b class="a"></b><br/>Online: <b class="b"></b></p>
      <button class="main">Load the online voyage</button><button class="cancel">Keep the one here</button>`);
    q('.a').textContent = describe(here);
    q('.b').textContent = describe(found.save);
    q('.main').addEventListener('click', finish);
    return null;
  });
}

/** `inGame`: opened over a voyage under way, so no signing out from here. */
function openPlayer(done: () => void, isNew = false, inGame = false): void {
  const p = player();
  if (!p) return;
  show(`<h2>${isNew ? 'Your voyage is saved online' : 'Your online save'}</h2><div class="tag"></div>
    <p>${isNew ? 'Write this down or take a screenshot. ' : ''}On another device, choose <b>Load my game</b> and type this name and number. Anyone who has both can play your voyage, and a lost number can't be looked up.</p>
    <p class="err"></p><button class="main cancel">${isNew ? 'Got it' : 'Close'}</button>${isNew || inGame ? '' : '<button class="out">Sign out on this device</button>'}`);
  q('.tag').textContent = `${p.name} ${p.number}`;
  q('.out')?.addEventListener('click', async () => {
    const out = q<HTMLButtonElement>('.out');
    out.disabled = true;
    const ok = await signOut();
    if (ok) {
      close();
      done();
    } else if (out.isConnected) {
      out.disabled = false;
      q('.err').textContent = "Your latest progress isn't online yet, so you're still signed in. Try again in a moment.";
    }
  });
}

function openConflict(c: Conflict, done: () => void): void {
  const here = loadSave() ?? freshSave();
  show(`<h2>Which voyage?</h2><p>You played on two devices and they don't match. Pick the one to carry on with. The other is dropped.</p>
    <button class="main online"></button><button class="here"></button>`);
  q('.online').textContent = `Other device: ${describe(c.online)}`;
  q('.here').textContent = `This device: ${describe(here)}`;
  for (const pick of ['online', 'here'] as const) {
    q(`.${pick}`).addEventListener('click', () => {
      resolve(c, pick);
      close();
      done();
    });
  }
}

let checking: Promise<void> | null = null;

/** Look for a newer save from another device; refresh() redraws the title if one came down. */
export function checkPlayer(onTitle: () => boolean, refresh: () => void): Promise<void> {
  checking ??= checkOnline(onTitle)
    .then((r) => {
      if (typeof r === 'object') openConflict(r, refresh);
      else if (r !== 'same') refresh();
    })
    .finally(() => (checking = null));
  return checking;
}

/** Give a check that is under way a moment to finish. False if it left the player with a choice to make. */
export async function playerReady(): Promise<boolean> {
  if (checking) await Promise.race([checking, new Promise((r) => setTimeout(r, 3000))]);
  return !box;
}

/** Is a box open? The game holds still behind it. */
export function playerOpen(): boolean {
  return !!box;
}

let online = false;
/** Find out early whether there are online saves, so the game menu can offer them at once. */
export function installPlayer(): void {
  void cloudOn().then((on) => (online = on));
}

/** The game menu's online save line, or null where there are no online saves. */
export function onlineItem(save: () => string | null): MenuItem | null {
  const p = player();
  if (p) {
    return {
      title: `Playing as ${p.name}`,
      detail: 'Your voyage is saved online. See your number.',
      pick: () => {
        openPlayer(() => {}, false, true);
        return 'close';
      },
    };
  }
  if (!online) {
    installPlayer();
    return null;
  }
  return {
    title: 'Save online',
    detail: 'Pick a name, get a number, and carry on from any phone or computer. No password.',
    pick: () => {
      const no = save();
      if (no) return no;
      openCreate(() => {});
      return 'close';
    },
  };
}

/** The title screen's row for loading a game from another device. Empty where there are no online saves. */
export function playerRow(refresh: () => void): HTMLDivElement {
  if (!document.getElementById('player-css')) installStyle();
  const row = document.createElement('div');
  row.className = 'player';
  const add = (text: string, act: () => void) => {
    const b = document.createElement('button');
    b.textContent = text;
    b.addEventListener('click', () => {
      b.blur();
      act();
    });
    row.append(b);
  };
  const p = player();
  if (p) add(`Playing as ${p.name}`, () => openPlayer(refresh));
  else {
    void cloudOn().then((on) => {
      if (!on) return;
      add('Load my game', () => openLoad(refresh));
    });
  }
  return row;
}
