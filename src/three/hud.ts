// HTML overlay for the 3D game: labelled bars, hull planks, coin, compass,
// distance to the island, banners and big touch oar buttons. Chunky cartoon style.

const CSS = `
#hud { position: fixed; inset: 0; pointer-events: none; font-family: "Trebuchet MS", "Arial Rounded MT Bold", Verdana, sans-serif; color: #fff; user-select: none; }
#hud .panel { position: absolute; background: rgba(20,40,70,0.55); border: 3px solid #1b2333; border-radius: 14px; padding: 8px 12px; box-shadow: 0 3px 0 rgba(0,0,0,0.25); }
#hud .stats { left: 12px; top: 12px; width: 190px; }
#hud .row { display: flex; align-items: center; gap: 8px; margin: 4px 0; font-weight: bold; font-size: 13px; text-shadow: 0 2px 0 #1b2333; }
#hud .row .name { width: 58px; }
#hud .bar { flex: 1; height: 12px; border-radius: 7px; background: #1b2333; overflow: hidden; border: 2px solid #1b2333; }
#hud .bar i { display: block; height: 100%; width: 50%; border-radius: 5px; transition: background 0.2s; }
#hud .stamina i { background: linear-gradient(#9ef07a, #4fbf3a); }
#hud .stamina.low i { background: linear-gradient(#ff8a7a, #e0413a); }
#hud .tilt i { background: linear-gradient(#ffe27a, #e9a91e); }
#hud .tilt.high i { background: linear-gradient(#ff8a7a, #e0413a); }
#hud .planks { display: flex; gap: 4px; }
#hud .plank { width: 22px; height: 12px; border-radius: 3px; background: linear-gradient(#d89a5c, #9b6436); border: 2px solid #1b2333; }
#hud .plank.gone { background: #1b2333; opacity: 0.5; }
#hud .coin { display: inline-block; width: 14px; height: 14px; border-radius: 50%; background: radial-gradient(circle at 35% 35%, #fff3a0, #f5c518 55%, #c99a1e); border: 2px solid #1b2333; vertical-align: middle; }
#hud .dist { left: 50%; top: 12px; transform: translateX(-50%); width: min(360px, 46vw); padding: 6px 12px; }
#hud .dist .track { position: relative; height: 10px; border-radius: 6px; background: #1b2333; }
#hud .dist .fill { height: 100%; border-radius: 6px; background: linear-gradient(90deg, #5cc3f0, #bfe8ff); width: 0; }
#hud .dist .label { display: flex; justify-content: space-between; font-size: 11px; font-weight: bold; margin-bottom: 3px; text-shadow: 0 2px 0 #1b2333; }
#hud .compass { right: 14px; top: 12px; width: 74px; height: 74px; padding: 0; border-radius: 50%; background: radial-gradient(#fdf6e3, #e6d6a8); }
#hud .compass .n { position: absolute; left: 50%; top: 3px; transform: translateX(-50%); color: #e0413a; font-weight: bold; font-size: 11px; }
#hud .compass .needle { position: absolute; left: 50%; top: 50%; width: 10px; height: 56px; margin: -28px 0 0 -5px; }
#hud .compass .needle::before { content: ""; position: absolute; left: 0; top: 0; border-left: 5px solid transparent; border-right: 5px solid transparent; border-bottom: 28px solid #e0413a; }
#hud .compass .needle::after { content: ""; position: absolute; left: 0; bottom: 0; border-left: 5px solid transparent; border-right: 5px solid transparent; border-top: 28px solid #1b2333; }
#hud .compass .cap { position: absolute; left: 50%; top: 50%; width: 10px; height: 10px; margin: -5px; border-radius: 50%; background: #f5c518; border: 2px solid #1b2333; }
#hud .compass-label { position: absolute; right: 14px; top: 92px; width: 74px; text-align: center; font-size: 11px; font-weight: bold; text-shadow: 0 2px 0 #1b2333; }
#hud .banner { position: absolute; left: 50%; top: 30%; width: 90vw; transform: translate(-50%, -50%) scale(0.8); font-size: clamp(22px, 4vw, 40px); font-weight: 900; color: #fff; text-shadow: 0 4px 0 #1b2333, 0 0 18px rgba(0,0,0,0.3); -webkit-text-stroke: 2px #1b2333; opacity: 0; transition: opacity 0.3s, transform 0.3s; text-align: center; }
#hud .banner.show { opacity: 1; transform: translate(-50%, -50%) scale(1); }
#hud .hint { position: absolute; left: 50%; bottom: 22px; transform: translateX(-50%); text-align: center; font-weight: bold; font-size: 15px; text-shadow: 0 2px 0 #1b2333; transition: opacity 1s; background: rgba(20,40,70,0.45); padding: 8px 16px; border-radius: 12px; }
#hud .warn { position: absolute; left: 50%; bottom: 80px; transform: translateX(-50%); font-weight: 900; font-size: 18px; color: #ffd34d; text-shadow: 0 2px 0 #1b2333; opacity: 0; transition: opacity 0.25s; }
#hud .warn.show { opacity: 1; }
#hud .oar { position: absolute; bottom: 20px; width: 110px; height: 110px; border-radius: 50%; background: rgba(255,255,255,0.18); border: 4px solid rgba(27,35,51,0.6); pointer-events: auto; display: none; align-items: center; justify-content: center; font-weight: 900; font-size: 18px; text-shadow: 0 2px 0 #1b2333; touch-action: none; }
#hud .oar.l { left: 20px; } #hud .oar.r { right: 20px; }
#hud.touch .oar { display: flex; }
#hud .oar.press { background: rgba(255,255,255,0.4); }
.screen { position: fixed; inset: 0; display: flex; flex-direction: column; align-items: center; justify-content: space-between; padding: 7vh 0 9vh; box-sizing: border-box; gap: 14px; font-family: "Trebuchet MS", Verdana, sans-serif; color: #fff; text-align: center; background: linear-gradient(rgba(10,30,60,0.35), rgba(10,30,60,0) 35%, rgba(10,30,60,0) 65%, rgba(10,30,60,0.35)); }
.screen .top, .screen .bottom { display: flex; flex-direction: column; align-items: center; gap: 10px; }
.screen h1 { margin: 0; font-size: clamp(36px, 8vw, 84px); font-weight: 900; color: #ffd34d; -webkit-text-stroke: 3px #1b2333; text-shadow: 0 6px 0 #1b2333; letter-spacing: 2px; }
.screen p { margin: 0; font-size: 18px; font-weight: bold; text-shadow: 0 2px 0 #1b2333; }
.screen button { pointer-events: auto; font: inherit; font-size: 22px; font-weight: 900; color: #1b2333; background: linear-gradient(#ffe27a, #f5b51e); border: 4px solid #1b2333; border-radius: 16px; padding: 10px 28px; box-shadow: 0 5px 0 #1b2333; cursor: pointer; }
.screen button:hover { transform: translateY(-2px); }
.screen button:active { transform: translateY(3px); box-shadow: 0 2px 0 #1b2333; }
.screen .small { font-size: 14px; opacity: 0.9; }
`;

export class Hud {
  readonly root: HTMLDivElement;
  private stamina: HTMLElement;
  private tilt: HTMLElement;
  private planks: HTMLElement;
  private coin: HTMLElement;
  private fill: HTMLElement;
  private distText: HTMLElement;
  private needle: HTMLElement;
  private banner: HTMLElement;
  private bannerTimer = 0;
  readonly hint: HTMLElement;
  private warn: HTMLElement;
  readonly oarLeft: HTMLElement;
  readonly oarRight: HTMLElement;

  constructor(maxHull: number) {
    const style = document.createElement('style');
    style.textContent = CSS;
    document.head.append(style);
    this.root = document.createElement('div');
    this.root.id = 'hud';
    this.root.innerHTML = `
      <div class="panel stats">
        <div class="row"><span class="name">Stamina</span><div class="bar stamina"><i></i></div></div>
        <div class="row"><span class="name">Tilt</span><div class="bar tilt"><i></i></div></div>
        <div class="row"><span class="name">Hull</span><div class="planks"></div></div>
        <div class="row"><span class="name">Coin</span><span class="coin"></span><span class="coin-n">0</span></div>
      </div>
      <div class="panel dist"><div class="label"><span>Harbour</span><span class="dist-t"></span><span>Island</span></div><div class="track"><div class="fill"></div></div></div>
      <div class="panel compass"><span class="n">&#9650;</span><div class="needle"></div><div class="cap"></div></div>
      <div class="compass-label">To island</div>
      <div class="banner"></div>
      <div class="warn"></div>
      <div class="hint">Tap <b>A</b> and <b>D</b> (or <b>&larr;</b> and <b>&rarr;</b>) in turn to row.<br/>Tap one side only to turn that way.</div>
      <div class="oar l">LEFT<br/>OAR</div><div class="oar r">RIGHT<br/>OAR</div>
    `;
    document.body.append(this.root);
    const q = (s: string) => this.root.querySelector(s) as HTMLElement;
    this.stamina = q('.stamina');
    this.tilt = q('.tilt');
    this.planks = q('.planks');
    this.coin = q('.coin-n');
    this.fill = q('.fill');
    this.distText = q('.dist-t');
    this.needle = q('.needle');
    this.banner = q('.banner');
    this.hint = q('.hint');
    this.warn = q('.warn');
    this.oarLeft = q('.oar.l');
    this.oarRight = q('.oar.r');
    for (let i = 0; i < maxHull; i++) {
      const p = document.createElement('div');
      p.className = 'plank';
      this.planks.append(p);
    }
    if ('ontouchstart' in window || navigator.maxTouchPoints > 0) this.root.classList.add('touch');
  }

  setVisible(v: boolean): void {
    this.root.style.display = v ? '' : 'none';
  }

  update(s: { stamina: number; tilt: number; hull: number; coin: number; progress: number; metres: number; compass: number; exhausted: boolean }): void {
    (this.stamina.firstElementChild as HTMLElement).style.width = `${s.stamina}%`;
    this.stamina.classList.toggle('low', s.stamina < 25 || s.exhausted);
    (this.tilt.firstElementChild as HTMLElement).style.width = `${Math.min(100, s.tilt)}%`;
    this.tilt.classList.toggle('high', s.tilt > 60);
    [...this.planks.children].forEach((p, i) => p.classList.toggle('gone', i >= s.hull));
    this.coin.textContent = `${s.coin}`;
    this.fill.style.width = `${(s.progress * 100).toFixed(1)}%`;
    this.distText.textContent = `${Math.max(0, Math.round(s.metres))} m`;
    this.needle.style.transform = `rotate(${s.compass}rad)`;
    this.warn.textContent = s.exhausted ? 'Out of breath! Stop rowing to rest.' : '';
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
