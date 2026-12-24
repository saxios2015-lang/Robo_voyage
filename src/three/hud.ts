import { shipByGrade } from '../data/ships';
import type { SaveData } from '../systems/save';
import { Chart } from './chart';
import { installMobile, isTouch, keyButton } from './mobile';
// HTML overlay for the 3D game: labelled bars, hull planks, coin, compass,
// distance to the island, banners and big touch oar buttons. Chunky cartoon style.

const CSS = `
#hud { position: fixed; inset: 0; pointer-events: none; font-family: "Segoe UI", "Helvetica Neue", Arial, sans-serif; color: #f3f1ea; user-select: none; }
#hud .panel { position: absolute; background: rgba(12,20,30,0.42); backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); border: 1px solid rgba(255,255,255,0.16); border-radius: 10px; padding: 10px 14px; box-shadow: 0 6px 24px rgba(0,0,0,0.25); }
#hud .stats { left: 14px; top: 14px; width: 200px; }
#hud .row { display: flex; align-items: center; gap: 10px; margin: 5px 0; font-weight: 600; font-size: 11px; letter-spacing: 1.2px; text-transform: uppercase; }
#hud .row .name { width: 62px; opacity: 0.85; }
#hud .bar { flex: 1; height: 6px; border-radius: 3px; background: rgba(255,255,255,0.14); overflow: hidden; }
#hud .bar i { display: block; height: 100%; width: 50%; border-radius: 3px; transition: background 0.3s; }
#hud .stamina i { background: linear-gradient(90deg, #6fbf73, #a8e08a); }
#hud .stamina.low i { background: linear-gradient(90deg, #c0392b, #e8705f); }
#hud .tilt i { background: linear-gradient(90deg, #d9a441, #f0cf7a); }
#hud .tilt.high i { background: linear-gradient(90deg, #c0392b, #e8705f); }
#hud .planks { display: flex; gap: 4px; }
#hud .plank { width: 20px; height: 8px; border-radius: 2px; background: linear-gradient(#b98a5a, #7a5230); box-shadow: inset 0 -1px 0 rgba(0,0,0,0.4); }
#hud .plank.gone { background: rgba(255,255,255,0.12); box-shadow: none; }
#hud .coin { display: inline-block; width: 11px; height: 11px; border-radius: 50%; background: radial-gradient(circle at 35% 35%, #fff1b0, #d4a52c 60%, #8f6b16); vertical-align: middle; }
#hud .coin-n, #hud .hold-n, #hud .knots-n, #hud .speed-n { font-size: 13px; letter-spacing: 0; text-transform: none; }
#hud .dist { left: 50%; top: 14px; transform: translateX(-50%); width: min(380px, 46vw); padding: 8px 14px; }
#hud .dist .track { position: relative; height: 4px; border-radius: 2px; background: rgba(255,255,255,0.16); }
#hud .dist .fill { height: 100%; border-radius: 2px; background: linear-gradient(90deg, #7fb8d8, #e6f2f8); width: 0; }
#hud .dist .label { display: flex; justify-content: space-between; font-size: 10px; font-weight: 600; letter-spacing: 1.2px; text-transform: uppercase; margin-bottom: 6px; opacity: 0.9; }
#hud .banner { position: absolute; left: 50%; top: 28%; width: 90vw; transform: translate(-50%, -50%); font-family: Georgia, "Times New Roman", serif; font-size: clamp(20px, 3.4vw, 36px); font-weight: 400; font-style: italic; color: #fff; text-shadow: 0 2px 12px rgba(0,0,0,0.55); opacity: 0; transition: opacity 0.5s; text-align: center; }
#hud .dist .quest { display: none; margin-top: 6px; font-size: 12px; font-weight: 600; text-align: center; white-space: nowrap; color: #9dffe0; }
#hud .dist .quest.show { display: block; }
#hud .banner.show { opacity: 1; }
#hud .ship-only { display: none; }
#hud.ship .ship-only { display: flex; }
#hud.ship:not(.armed) .guns-only { display: none; }
#hud .sail-only { display: none; }
#hud.sails .sail-only { display: flex; }
#hud .sail-t { font-size: 12px; letter-spacing: 0; text-transform: none; color: #ffd58a; }
#hud .sail-t.on { color: #bfe3f5; }
#hud .speed-n.low { color: #ffd58a; }
#hud .speed-n.bad { color: #ff9c86; }
#hud .guns i { background: linear-gradient(90deg, #8a8f98, #d6dbe2); }
#hud .guns.ready i { background: linear-gradient(90deg, #d9822b, #ffc46b); }
#hud .planks { flex-wrap: wrap; }
#hud .planks.many { gap: 3px; }
#hud .planks.many .plank { width: 13px; height: 7px; }
#hud .controls { top: 222px; }
#hud.sails .controls { top: 248px; }
#hud.ship.armed .controls { top: 282px; }
#hud .hint { position: absolute; left: 50%; bottom: 24px; transform: translateX(-50%); text-align: center; font-size: 13px; line-height: 1.5; transition: opacity 1s; background: rgba(12,20,30,0.42); backdrop-filter: blur(6px); padding: 8px 16px; border-radius: 10px; border: 1px solid rgba(255,255,255,0.16); }
#hud .warn { position: absolute; left: 50%; bottom: 84px; transform: translateX(-50%); font-weight: 600; font-size: 15px; color: #ffd58a; text-shadow: 0 1px 6px rgba(0,0,0,0.7); opacity: 0; transition: opacity 0.25s; }
#hud .warn.show { opacity: 1; }
#hud .oar { position: absolute; bottom: 20px; width: 104px; height: 104px; border-radius: 50%; background: rgba(12,20,30,0.3); border: 1px solid rgba(255,255,255,0.3); pointer-events: auto; display: none; align-items: center; justify-content: center; font-weight: 600; font-size: 12px; letter-spacing: 1px; text-align: center; touch-action: none; backdrop-filter: blur(4px); }
#hud .oar.l { left: 20px; } #hud .oar.r { right: 20px; }
#hud .oar.b { left: 50%; transform: translateX(-50%); width: 84px; height: 84px; bottom: 110px; }
#hud .bar.stamina.burst i { background: linear-gradient(90deg, #ffd58a, #ff9f43) !important; }
#hud.touch .oar { display: flex; }
#hud .oar.press { background: rgba(255,255,255,0.25); }
.screen { position: fixed; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: space-between; padding: 9vh 0 10vh; box-sizing: border-box; gap: 14px; font-family: "Segoe UI", "Helvetica Neue", Arial, sans-serif; color: #fff; text-align: center; background: linear-gradient(rgba(5,15,25,0.45), rgba(5,15,25,0) 35%, rgba(5,15,25,0) 65%, rgba(5,15,25,0.45)); }
.screen .top, .screen .bottom { display: flex; flex-direction: column; align-items: center; gap: 10px; }
.screen h1 { margin: 0; font-family: Georgia, "Times New Roman", serif; font-size: clamp(34px, 7vw, 76px); font-weight: 400; letter-spacing: 0.18em; text-transform: uppercase; color: #fbf6ea; text-shadow: 0 3px 20px rgba(0,0,0,0.5); }
.screen p { margin: 0; padding: 0 16px; font-size: 16px; font-family: Georgia, serif; font-style: italic; text-shadow: 0 1px 8px rgba(0,0,0,0.6); }
.screen button { pointer-events: auto; font: inherit; font-size: 15px; font-weight: 600; letter-spacing: 0.2em; text-transform: uppercase; color: #fff; background: rgba(12,20,30,0.45); border: 1px solid rgba(255,255,255,0.55); border-radius: 4px; padding: 12px 34px; cursor: pointer; backdrop-filter: blur(6px); transition: background 0.2s; }
.screen button:hover { background: rgba(255,255,255,0.18); }
.screen .story { max-width: 620px; padding: 0 24px; font-size: 17px; line-height: 1.55; }
.screen .small { font-size: 12px; font-family: "Segoe UI", Arial, sans-serif; font-style: normal; letter-spacing: 0.05em; opacity: 0.85; }
`;

/** The always-on list of keys at the left of the screen. Rows are [key, alt key, action]. */
export function controlsPanel(rows: [string, string, string][]): string {
  if (!document.getElementById('controls-css')) {
    const st = document.createElement('style');
    st.id = 'controls-css';
    st.textContent = `
      .controls { position: absolute; left: 14px; width: 200px; box-sizing: border-box; background: rgba(12,20,30,0.42); backdrop-filter: blur(6px); -webkit-backdrop-filter: blur(6px); border: 1px solid rgba(255,255,255,0.16); border-radius: 10px; padding: 8px 12px; color: #f3f1ea; font: 500 12px "Segoe UI", "Helvetica Neue", Arial, sans-serif; pointer-events: none; }
      .controls .h { font-size: 10px; font-weight: 700; letter-spacing: 1.2px; text-transform: uppercase; opacity: 0.7; margin-bottom: 5px; }
      .controls .r { display: flex; align-items: center; gap: 8px; margin: 4px 0; }
      .controls .r.idle { display: none; }
      .controls .k { display: flex; gap: 3px; min-width: 62px; }
      .controls kbd { display: inline-block; min-width: 18px; padding: 1px 5px; text-align: center; border-radius: 4px; background: rgba(255,255,255,0.16); border: 1px solid rgba(255,255,255,0.3); border-bottom-width: 2px; font: 700 11px "Segoe UI", Arial, sans-serif; color: #fff; }
      /* A laptop-height window: wider and tighter, so the last keys aren't cut off at the bottom. */
      @media (max-height: 820px) {
        .controls { width: 268px; font-size: 11px; padding: 6px 10px; }
        .controls .r { margin: 2px 0; }
        .controls kbd { padding: 0 5px; font-size: 10px; }
      }
    `;
    document.head.append(st);
  }
  const body = rows
    .map(([k, alt, what]) => `<div class="r" data-key="Key${k}"><span class="k"><kbd>${k}</kbd>${alt ? `<kbd>${alt}</kbd>` : ''}</span><span>${what}</span></div>`)
    .join('');
  return `<div class="controls"><div class="h">Controls</div>${body}</div>`;
}

/** Keys that would do nothing for you now: no fish to throw back, no crew to look after, no such gear. */
function idleKeys(save: SaveData): string[] {
  const has = {
    KeyX: save.hold.length > 0,
    KeyF: save.gear.includes('hammer'),
    KeyH: save.gear.includes('harpoon'),
    KeyS: save.crew.length > 0,
    // The crew page is also where a bigger boat tells you what hands she needs.
    KeyC: shipByGrade(save.shipGrade).seats > 1 || save.crew.length > 0 || !!save.waiting?.length || !!save.escorts?.length,
    KeyT: (save.treats ?? 3) > 0,
    KeyB: (save.owned?.length ?? 0) > 1,
  };
  return Object.entries(has).filter(([, use]) => !use).map(([key]) => key);
}

/** Hide the controls you can't use yet, in the list of keys and among the touch buttons (stefanos). Cheap to call every frame. */
export function hideIdleControls(root: HTMLElement, save: SaveData): void {
  const idle = idleKeys(save);
  const now = idle.join();
  if (root.dataset.idle === now) return;
  root.dataset.idle = now;
  for (const e of root.querySelectorAll<HTMLElement>('[data-key]')) e.classList.toggle('idle', idle.includes(e.dataset.key!));
}

const HINT = isTouch
  ? 'Tap <b>LEFT</b> and <b>RIGHT</b> in turn to row.<br/>Tap one side only to turn that way.'
  : 'Tap <b>A</b> and <b>D</b> (or <b>&larr;</b> and <b>&rarr;</b>) in turn to row.<br/>Tap one side only to turn that way. Tap <b>Shift</b> for a burst.';
const SHIP_HINT = isTouch
  ? '<b>Hold</b> LEFT or RIGHT to turn the wheel.<br/><b>Tap</b> in turn to pull the oars.'
  : '<b>Hold A</b> or <b>D</b> to turn the wheel. With the sails down she goes the way you point her.<br/><b>Tap</b> A and D in turn to pull the oars for more speed and tighter turns.';

type Keys = [string, string, string][];
const MORE_KEYS: Keys = [
  ['J', '', 'Fish when stopped'],
  ['X', '', 'Throw back cheapest catch, or stop fishing'],
  ['F', '', 'Hold 2 s: patch hull (hammer)'],
  ['S', '', 'Hold 3 s: haul a man overboard back in'],
  ['H', '', 'Throw the harpoon (sea serpent)'],
  ['L', '', "Captain's log"],
  ['C', '', 'Crew roster'],
  ['T', '', 'Give Penny a treat'],
  ['M', '', 'Sound on / off'],
  ['V', '', 'Frame rate'],
  ['Esc', '', 'Menu: save, turn back, exit'],
];
const SAIL_KEY: Keys[number] = ['W', '&uarr;', 'Sails down (go) or up'];
const boatKeys = (sail: boolean): Keys => [['A', '&larr;', 'Left oar'], ['D', '&rarr;', 'Right oar'], ...((sail ? [SAIL_KEY] : []) as Keys), ['Shift', '', 'Tap to burst (2x)'], ...MORE_KEYS];
const shipKeys = (guns: boolean): Keys => [
  ['A', '&larr;', 'Hold: wheel to port. Tap: oars'],
  ['D', '&rarr;', 'Hold: wheel to starboard. Tap: oars'],
  SAIL_KEY,
  ...((guns ? [['G', '', 'Fire a broadside']] : []) as Keys),
  ['Shift', '', 'All hands to the oars (2x)'],
  ...MORE_KEYS,
];

export class Hud {
  readonly root: HTMLDivElement;
  private stamina: HTMLElement;
  private tilt: HTMLElement;
  private planks: HTMLElement;
  private coin: HTMLElement;
  private hold: HTMLElement;
  private fill: HTMLElement;
  private distText: HTMLElement;
  private banner: HTMLElement;
  private bannerTimer = 0;
  readonly hint: HTMLElement;
  private warn: HTMLElement;
  readonly oarLeft: HTMLElement;
  readonly burstButton: HTMLElement;
  readonly oarRight: HTMLElement;

  /** The sea chart with its compass dial, top right. */
  readonly chart = new Chart();

  constructor(maxHull: number) {
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.append(style);
    this.root = document.createElement('div');
    this.root.id = 'hud';
    this.root.innerHTML = `
      <div class="panel stats">
        <div class="row"><span class="name">Burst</span><div class="bar stamina"><i></i></div></div>
        <div class="row"><span class="name">Tilt</span><div class="bar tilt"><i></i></div></div>
        <div class="row"><span class="name">Hull</span><div class="planks"></div></div>
        <div class="row"><span class="name">Coin</span><span class="coin"></span><span class="coin-n">0</span></div>
        <div class="row"><span class="name">Hold</span><span class="hold-n">0/3</span><span class="extra" style="opacity:.6;font-weight:500">fish &middot; J to cast</span></div>
        <div class="row"><span class="name">Speed</span><span class="knots-n">0.0 knots</span></div>
        <div class="row"><span class="name">Max</span><span class="speed-n">100%</span><span class="extra" style="opacity:.6;font-weight:500">of her best</span></div>
        <div class="row sail-only"><span class="name">Sails</span><span class="sail-t"></span></div>
        <div class="row ship-only guns-only"><span class="name">Guns</span><div class="bar guns"><i></i></div></div>
      </div>
      <div class="panel dist"><div class="label"><span class="from-t">The wreck</span><span class="dist-t"></span><span class="to-t">Landfall</span></div><div class="track"><div class="fill"></div></div><div class="quest"></div></div>
      <div class="banner"></div>
      <div class="warn"></div>
      <div class="hint">${HINT}</div>
      ${controlsPanel(boatKeys(false))}
      <div class="oar l">LEFT<br/>OAR</div><div class="oar r">RIGHT<br/>OAR</div><div class="oar b">BURST</div>
    `;
    // Fishing and throwing back are keys on a keyboard; on a phone they get buttons.
    this.root.append(keyButton('KeyJ', 'FISH', 'fishb'), keyButton('KeyX', 'THROW<br/>BACK', 'throwb'), keyButton('KeyL', 'LOG', 'logb'), keyButton('KeyC', 'CREW', 'crewb'), keyButton('KeyT', 'TREAT', 'treatb'), keyButton('KeyW', 'SAILS', 'sailb'), keyButton('KeyG', 'FIRE', 'fireb'), keyButton('Escape', 'MENU', 'menub'));
    document.body.append(this.root);
    installMobile();
    const q = (s: string) => this.root.querySelector(s) as HTMLElement;
    this.stamina = q('.stamina');
    this.tilt = q('.tilt');
    this.planks = q('.planks');
    this.coin = q('.coin-n');
    this.hold = q('.hold-n');
    this.fill = q('.fill');
    this.distText = q('.dist-t');
    this.banner = q('.banner');
    this.hint = q('.hint');
    this.warn = q('.warn');
    this.oarLeft = q('.oar.l');
    this.burstButton = q('.oar.b');
    this.oarRight = q('.oar.r');
    this.setMaxHull(maxHull);
    if (isTouch) this.root.classList.add('touch');
  }

  setMaxHull(n: number): void {
    this.planks.replaceChildren();
    this.planks.classList.toggle('many', n > 30);
    for (let i = 0; i < n; i++) {
      const p = document.createElement('div');
      p.className = 'plank';
      this.planks.append(p);
    }
  }

  /** Boats with a sail get a key and button for it. Big ships have a wheel too, and maybe guns (null: not a ship). */
  setShip(guns: number | null, sail: boolean): void {
    const ship = guns !== null;
    document.documentElement.classList.toggle('on-ship', ship);
    this.root.classList.toggle('ship', ship);
    this.root.classList.toggle('sails', sail);
    this.root.classList.toggle('armed', !!guns);
    this.hint.innerHTML = ship ? SHIP_HINT : HINT;
    this.root.querySelector('.controls')!.outerHTML = controlsPanel(ship ? shipKeys(!!guns) : boatKeys(sail));
    // A new list: hideIdleControls has to go over it again.
    delete this.root.dataset.idle;
    this.oarLeft.innerHTML = ship ? '&#9664; WHEEL<br/>tap: oars' : 'LEFT<br/>OAR';
    this.oarRight.innerHTML = ship ? 'WHEEL &#9654;<br/>tap: oars' : 'RIGHT<br/>OAR';
  }

  /** The speedometer. */
  setKnots(knots: number): void {
    const text = `${knots.toFixed(1)} knots`;
    const e = this.root.querySelector('.knots-n') as HTMLElement;
    if (e.textContent !== text) e.textContent = text;
  }

  /** The top speed she can reach with the hands now at work, as a percent of her best (stefanos). */
  setTopSpeed(percent: number): void {
    const e = this.root.querySelector('.speed-n') as HTMLElement;
    e.textContent = `${percent}%`;
    e.classList.toggle('low', percent < 100 && percent >= 60);
    e.classList.toggle('bad', percent < 60);
  }

  /** Are the sails down, and are they driving her? */
  setSails(word: string, driving: boolean): void {
    const e = this.root.querySelector('.sail-t') as HTMLElement;
    if (e.textContent !== word) e.textContent = word;
    e.classList.toggle('on', driving);
  }

  /** How far the guns are loaded, 0..1, and whether a pirate is in range. */
  setGuns(loaded: number, inRange: boolean): void {
    const g = this.root.querySelector('.guns') as HTMLElement;
    (g.firstElementChild as HTMLElement).style.width = `${loaded * 100}%`;
    g.classList.toggle('ready', loaded >= 1);
    const f = this.root.querySelector('.fireb') as HTMLElement;
    f.classList.toggle('on', inRange);
    f.classList.toggle('loading', loaded < 1);
  }

  setVisible(v: boolean): void {
    this.root.style.display = v ? '' : 'none';
    this.chart.setVisible(v);
  }

  /** Name both ends of this crossing on the distance bar. */
  setRoute(from: string, to: string): void {
    (this.root.querySelector('.from-t') as HTMLElement).textContent = from;
    (this.root.querySelector('.to-t') as HTMLElement).textContent = to;
  }

  update(s: { stamina: number; tilt: number; hull: number; coin: number; progress: number; metres: number; compass: number; exhausted: boolean; bursting?: boolean; hold: string }): void {
    (this.stamina.firstElementChild as HTMLElement).style.width = `${s.stamina}%`;
    this.stamina.classList.toggle('low', s.stamina < 25 || s.exhausted);
    (this.tilt.firstElementChild as HTMLElement).style.width = `${Math.min(100, s.tilt)}%`;
    this.tilt.classList.toggle('high', s.tilt > 60);
    [...this.planks.children].forEach((p, i) => p.classList.toggle('gone', i >= s.hull));
    this.coin.textContent = `${s.coin}`;
    this.hold.textContent = s.hold;
    this.fill.style.width = `${(s.progress * 100).toFixed(1)}%`;
    // About 1400: distances in fathoms (about 1.8 m).
    this.distText.textContent = `${Math.max(0, Math.round(s.metres / 1.83))} fathoms`;
    this.stamina.classList.toggle('burst', !!s.bursting);
    this.warn.textContent = s.exhausted ? 'Burst spent. It refills while you row.' : '';
    this.warn.classList.toggle('show', s.exhausted);
  }

  /** A line under the distance bar for something to chase on the way ('' hides it). */
  setQuest(text: string): void {
    const e = this.root.querySelector('.quest') as HTMLElement;
    if (e.textContent !== text) e.textContent = text;
    e.classList.toggle('show', !!text);
  }

  showBanner(text: string, ms: number): void {
    this.banner.textContent = text;
    this.banner.classList.add('show');
    clearTimeout(this.bannerTimer);
    this.bannerTimer = window.setTimeout(() => this.banner.classList.remove('show'), ms);
  }
}

export function screen(html: string): HTMLDivElement {
  const el = document.createElement('div');
  el.className = 'screen';
  el.innerHTML = html;
  document.body.append(el);
  return el;
}
