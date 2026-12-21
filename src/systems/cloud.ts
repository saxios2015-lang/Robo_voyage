import { clearSave, onSaved, rawSave, replaceSave, type SaveData } from './save';
// Online saves (api/save.js). The browser's own save stays the one the game plays from, so
// everything works offline; this copies it online a few seconds after it changes and brings
// a newer one down on the title screen. A player is a name and a 4-digit number, no password.

const KEY = 'rowboat-voyage-player';
const DEVICE_KEY = 'rowboat-voyage-device';
/** Wait this long after a change before sending, and at least this long between sends. */
const SETTLE = 4000;
const GAP = 15000;

export interface Player {
  name: string;
  number: string;
  /** Long random key from the server, used instead of the number once signed in. */
  key: string;
  /** The online save this device last sent or received. */
  rev: number;
  /** The save here has changes that aren't online yet. */
  dirty: boolean;
}

/** Both this device and another one changed the save: the player picks. */
export interface Conflict {
  online: SaveData;
  rev: number;
}

type Result = { ok: true; data: any } | { ok: false; error: string };

const hex = () => [...crypto.getRandomValues(new Uint8Array(16))].map((b) => b.toString(16).padStart(2, '0')).join('');

let deviceId = '';
function device(): string {
  if (deviceId) return deviceId;
  try {
    deviceId = localStorage.getItem(DEVICE_KEY) ?? '';
    if (!deviceId) localStorage.setItem(DEVICE_KEY, (deviceId = hex()));
  } catch {
    deviceId = hex();
  }
  return deviceId;
}

export function player(): Player | null {
  try {
    return JSON.parse(localStorage.getItem(KEY) ?? 'null') as Player | null;
  } catch {
    return null;
  }
}

function remember(p: Player | null): void {
  try {
    if (p) localStorage.setItem(KEY, JSON.stringify(p));
    else localStorage.removeItem(KEY);
  } catch {
    /* private mode: signed in until the page closes is not worth faking */
  }
}

async function call(body: object, keepalive = false): Promise<Result> {
  try {
    const res = await fetch('/api/save', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ ...body, device: device() }),
      keepalive,
      signal: AbortSignal.timeout(10000),
    });
    const data = await res.json();
    return res.ok ? { ok: true, data } : { ok: false, error: String(data.error) };
  } catch {
    return { ok: false, error: 'offline' };
  }
}

let on: Promise<boolean> | null = null;
/** Is there an online save service behind this copy of the game? */
export function cloudOn(): Promise<boolean> {
  on ??= fetch('/api/save', { signal: AbortSignal.timeout(8000) })
    .then((r) => r.json())
    .then((d) => d.on === true)
    .catch(() => {
      on = null; // Offline just now: ask again next time.
      return false;
    });
  return on;
}

let timer = 0;
let lastSend = 0;
let sending: Promise<void> | null = null;
/** Another device got ahead: hold our changes until the player has picked on the title screen. */
let blocked = false;
let warn: () => void = () => {};

function schedule(): void {
  if (blocked || timer) return;
  timer = window.setTimeout(() => {
    timer = 0;
    void send();
  }, Math.max(SETTLE, lastSend + GAP - Date.now()));
}

async function sendNow(keepalive: boolean): Promise<void> {
  const p = player();
  const raw = rawSave();
  if (!p?.dirty || !raw || blocked) return;
  lastSend = Date.now();
  const r = await call({ action: 'push', name: p.name, number: p.number, key: p.key, base: p.rev, save: JSON.parse(raw) }, keepalive);
  const now = player();
  if (!now || now.key !== p.key) return; // Signed out or switched player meanwhile.
  if (r.ok) {
    const changed = rawSave() !== raw;
    remember({ ...now, rev: Math.max(now.rev, r.data.rev), dirty: changed });
    if (changed) schedule();
  } else if (r.error === 'newer-save') {
    blocked = true;
    warn();
  } else if (r.error === 'offline' || r.error === 'database') {
    schedule();
  }
}

/** Send any changes now, one request at a time. */
async function send(): Promise<void> {
  while (sending) await sending;
  sending = sendNow(false).finally(() => (sending = null));
  await sending;
}

/** Send the save online now instead of in a few seconds. */
export function pushNow(): void {
  void send();
}

/** Where a save made now ends up: only here, online too, or held back by a newer one from another device. */
export function onlineState(): 'here' | 'online' | 'behind' {
  return !player() ? 'here' : blocked ? 'behind' : 'online';
}

/** Start copying saves online. onAhead runs if another device turns out to have a newer save. */
export function installCloud(onAhead: () => void): void {
  warn = onAhead;
  onSaved(() => {
    const p = player();
    if (!p) return;
    if (!p.dirty) remember({ ...p, dirty: true });
    schedule();
  });
  // Closing the tab or switching app: send what's left while we still can.
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) void sendNow(true);
  });
  window.addEventListener('online', () => void send());
}

/**
 * Compare with the online save, on the title screen only. Returns 'updated' if a newer save
 * from another device was brought down, or a Conflict if both sides changed.
 */
export async function checkOnline(stillOnTitle: () => boolean): Promise<'updated' | 'same' | 'signed-out' | Conflict> {
  while (sending) await sending;
  const p = player();
  if (!p) return 'same';
  const r = await call({ action: 'pull', name: p.name, number: p.number, key: p.key });
  const now = player();
  if (!now || now.key !== p.key || !stillOnTitle()) return 'same';
  if (!r.ok) {
    if (r.error !== 'signed-out') return 'same';
    // The online save is gone. Forget the player but keep the voyage here, so it can be saved again.
    remember(null);
    return 'signed-out';
  }
  const { rev, mine, save } = r.data as { rev: number; mine: boolean; save: SaveData };
  if (rev > now.rev && !mine) {
    if (now.dirty && rawSave() !== JSON.stringify(save)) return { online: save, rev };
    adopt(now, save, rev);
    return 'updated';
  }
  blocked = false;
  remember({ ...now, rev: Math.max(rev, now.rev) });
  if (now.dirty) void send();
  return 'same';
}

function adopt(p: Player, save: SaveData, rev: number): void {
  blocked = false;
  replaceSave(save);
  remember({ ...p, rev, dirty: false });
}

/** The player's pick after a Conflict. */
export function resolve(c: Conflict, keep: 'online' | 'here'): void {
  const p = player();
  if (!p) return;
  if (keep === 'online') return adopt(p, c.online, c.rev);
  blocked = false;
  remember({ ...p, rev: c.rev, dirty: true });
  void send();
}

/** Put this device's save online under a new name. Returns an error code, or null when done. */
export async function createPlayer(name: string, save: SaveData): Promise<string | null> {
  const r = await call({ action: 'create', name, save });
  if (!r.ok) return r.error;
  const { name: shown, number, key, rev } = r.data;
  blocked = false;
  remember({ name: shown, number, key, rev, dirty: false });
  return null;
}

/** Look up a player's online save. Nothing changes here until take() is called. */
export async function findPlayer(name: string, number: string): Promise<{ error: string } | { save: SaveData; take: () => void }> {
  const r = await call({ action: 'login', name, number });
  if (!r.ok) return { error: r.error };
  const { name: shown, key, rev, save } = r.data;
  return { save, take: () => adopt({ name: shown, number, key, rev, dirty: false }, save, rev) };
}

/** Sign out and clear this device's copy. False if it has changes that couldn't be sent. */
export async function signOut(): Promise<boolean> {
  await send();
  if (player()?.dirty) return false;
  remember(null);
  clearSave();
  return true;
}
