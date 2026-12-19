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
#hud .coin-n, #hud .hold-n { font-size: 13px; letter-spacing: 0; text-transform: none; }
#hud .dist { left: 50%; top: 14px; transform: translateX(-50%); width: min(380px, 46vw); padding: 8px 14px; }
#hud .dist .track { position: relative; height: 4px; border-radius: 2px; background: rgba(255,255,255,0.16); }
#hud .dist .fill { height: 100%; border-radius: 2px; background: linear-gradient(90deg, #7fb8d8, #e6f2f8); width: 0; }
#hud .dist .label { display: flex; justify-content: space-between; font-size: 10px; font-weight: 600; letter-spacing: 1.2px; text-transform: uppercase; margin-bottom: 6px; opacity: 0.9; }
#hud .compass { right: 16px; top: 14px; width: 78px; height: 78px; padding: 0; border-radius: 50%; background: radial-gradient(circle at 40% 35%, #f4ead2, #d8c79f 70%, #a88c55); border: 3px solid #8a6a2e; box-shadow: 0 6px 18px rgba(0,0,0,0.35), inset 0 0 0 2px #c9a65a; backdrop-filter: none; }
#hud .compass .n { position: absolute; left: 50%; top: 4px; transform: translateX(-50%); color: #8b1e1e; font-size: 9px; }
#hud .compass .needle { position: absolute; left: 50%; top: 50%; width: 8px; height: 58px; margin: -29px 0 0 -4px; }
#hud .compass .needle::before { content: ""; position: absolute; left: 0; top: 0; border-left: 4px solid transparent; border-right: 4px solid transparent; border-bottom: 29px solid #a32020; }
#hud .compass .needle::after { content: ""; position: absolute; left: 0; bottom: 0; border-left: 4px solid transparent; border-right: 4px solid transparent; border-top: 29px solid #2b2b2b; }
#hud .compass .cap { position: absolute; left: 50%; top: 50%; width: 8px; height: 8px; margin: -4px; border-radius: 50%; background: radial-gradient(#f6e3a0, #8a6a2e); }
#hud .compass-label { position: absolute; right: 16px; top: 98px; width: 84px; text-align: center; font-size: 10px; font-weight: 600; letter-spacing: 1.2px; text-transform: uppercase; text-shadow: 0 1px 3px rgba(0,0,0,0.6); }
#hud .banner { position: absolute; left: 50%; top: 28%; width: 90vw; transform: translate(-50%, -50%); font-family: Georgia, "Times New Roman", serif; font-size: clamp(20px, 3.4vw, 36px); font-weight: 400; font-style: italic; color: #fff; text-shadow: 0 2px 12px rgba(0,0,0,0.55); opacity: 0; transition: opacity 0.5s; text-align: center; }
#hud .banner.show { opacity: 1; }
#hud .controls { top: 168px; }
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
.screen p { margin: 0; font-size: 16px; font-family: Georgia, serif; font-style: italic; text-shadow: 0 1px 8px rgba(0,0,0,0.6); }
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
      .controls .k { display: flex; gap: 3px; min-width: 62px; }
      .controls kbd { display: inline-block; min-width: 18px; padding: 1px 5px; text-align: center; border-radius: 4px; background: rgba(255,255,255,0.16); border: 1px solid rgba(255,255,255,0.3); border-bottom-width: 2px; font: 700 11px "Segoe UI", Arial, sans-serif; color: #fff; }
    `;
    document.head.append(st);
  }
  const body = rows
    .map(([k, alt, what]) => `<div class="r"><span class="k"><kbd>${k}</kbd>${alt ? `<kbd>${alt}</kbd>` : ''}</span><span>${what}</span></div>`)
    .join('');
  return `<div class="controls"><div class="h">Controls</div>${body}</div>`;
}

export class Hud {
  readonly root: HTMLDivElement;
  private stamina: HTMLElement;
  private tilt: HTMLElement;
  private planks: HTMLElement;
  private coin: HTMLElement;
  private hold: HTMLElement;
  private fill: HTMLElement;
  private distText: HTMLElement;
  private needle: HTMLElement;
  private banner: HTMLElement;
  private bannerTimer = 0;
  readonly hint: HTMLElement;
  private warn: HTMLElement;
  readonly oarLeft: HTMLElement;
  readonly burstButton: HTMLElement;
  readonly oarRight: HTMLElement;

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
        <div class="row"><span class="name">Hold</span><span class="hold-n">0/3</span><span style="opacity:.6;font-weight:500">fish &middot; J to cast</span></div>
      </div>
      <div class="panel dist"><div class="label"><span class="from-t">The wreck</span><span class="dist-t"></span><span class="to-t">Landfall</span></div><div class="track"><div class="fill"></div></div></div>
      <div class="panel compass"><span class="n">&#9650;</span><div class="needle"></div><div class="cap"></div></div>
      <div class="compass-label">Homeward</div>
      <div class="banner"></div>
      <div class="warn"></div>
      <div class="hint">Tap <b>A</b> and <b>D</b> (or <b>&larr;</b> and <b>&rarr;</b>) in turn to row.<br/>Tap one side only to turn that way. Tap <b>Shift</b> for a burst.</div>
      ${controlsPanel([
        ['A', '&larr;', 'Left oar'],
        ['D', '&rarr;', 'Right oar'],
        ['Shift', '', 'Tap to burst (1.5x)'],
        ['J', '', 'Fish when stopped'],
        ['X', '', 'Throw cheapest catch back'],
        ['M', '', 'Sound on / off'],
      ])}
      <div class="oar l">LEFT<br/>OAR</div><div class="oar r">RIGHT<br/>OAR</div><div class="oar b">BURST</div>
    `;
    document.body.append(this.root);
    const q = (s: string) => this.root.querySelector(s) as HTMLElement;
    this.stamina = q('.stamina');
    this.tilt = q('.tilt');
    this.planks = q('.planks');
    this.coin = q('.coin-n');
    this.hold = q('.hold-n');
    this.fill = q('.fill');
    this.distText = q('.dist-t');
    this.needle = q('.needle');
    this.banner = q('.banner');
    this.hint = q('.hint');
    this.warn = q('.warn');
    this.oarLeft = q('.oar.l');
    this.burstButton = q('.oar.b');
    this.oarRight = q('.oar.r');
    this.setMaxHull(maxHull);
    if ('ontouchstart' in window || navigator.maxTouchPoints > 0) this.root.classList.add('touch');
  }

  setMaxHull(n: number): void {
    this.planks.replaceChildren();
    for (let i = 0; i < n; i++) {
      const p = document.createElement('div');
      p.className = 'plank';
      this.planks.append(p);
    }
  }

  setVisible(v: boolean): void {
    this.root.style.display = v ? '' : 'none';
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
    this.needle.style.transform = `rotate(${s.compass}rad)`;
    this.stamina.classList.toggle('burst', !!s.bursting);
    this.warn.textContent = s.exhausted ? 'Burst spent. It refills while you row.' : '';
    this.warn.classList.toggle('show', s.exhausted);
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
