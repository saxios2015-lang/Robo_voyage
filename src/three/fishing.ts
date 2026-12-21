import type { Kit } from '../data/tackle';
import { fishById, rollCatch, type Catch, type FishData } from '../data/fish';
import { audio } from './audio';
import { isTouch, keyButton } from './mobile';

// The fishing minigame, drawn as an HTML panel over the 3D view so the boat keeps
// drifting underneath at sea. Flow: cast, wait for a bite, hook it in time, then reel:
// hold J (or press the panel) to lift the green zone, let go to drop it. A heavy fish
// (anything bigger than a small fish) only comes in while Space is held to brace,
// and keep the fish inside it. Time inside adds up (it never drains); fill the
// catch meter before the line timer runs out, or the fish gets away.

const CSS = `
.fish { position: fixed; right: 18px; bottom: 18px; width: 230px; height: 250px; background: linear-gradient(rgba(150,190,215,0.55), rgba(20,70,100,0.75) 38%, rgba(5,25,45,0.9)); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); border: 1px solid rgba(255,255,255,0.22); border-radius: 12px; box-shadow: 0 12px 36px rgba(0,0,0,0.4); overflow: hidden; font: 600 13px "Segoe UI", Arial, sans-serif; color: #fff; user-select: none; touch-action: none; }
.fish .title { position: absolute; left: 0; right: 0; top: 8px; text-align: center; text-shadow: 0 1px 4px rgba(0,0,0,0.6); font-size: 15px; padding: 0 8px; }
.fish .line { position: absolute; left: 50%; top: 0; width: 2px; height: 120px; background: rgba(255,255,255,0.7); transform-origin: top; }
.fish .bob { position: absolute; left: calc(50% - 11px); top: 112px; width: 22px; height: 22px; border-radius: 50%; background: linear-gradient(#c0392b 50%, #f3f1ea 50%); border: 1px solid #222; }
.fish .ring { position: absolute; left: calc(50% - 22px); top: 124px; width: 44px; height: 10px; border: 2px solid rgba(255,255,255,0.8); border-radius: 50%; opacity: 0; }
.fish .bar { position: absolute; left: 22px; top: 40px; width: 44px; height: 190px; background: rgba(0,10,20,0.55); border: 1px solid rgba(255,255,255,0.25); border-radius: 6px; display: none; }
.fish .zone { position: absolute; left: 3px; right: 3px; background: rgba(120,200,120,0.55); border: 1px solid rgba(180,240,180,0.9); border-radius: 4px; }
.fish .fishy { position: absolute; left: 50%; width: 30px; height: 16px; margin-left: -15px; margin-top: -8px; }
.fish .meter { position: absolute; left: 80px; top: 40px; width: 16px; height: 190px; background: rgba(0,10,20,0.55); border: 1px solid rgba(255,255,255,0.25); border-radius: 4px; display: none; overflow: hidden; }
.fish .meter i { position: absolute; left: 0; right: 0; bottom: 0; background: linear-gradient(#f0cf7a, #c9962e); }
.fish .clock { position: absolute; left: 104px; right: 8px; top: 40px; font-size: 13px; color: #f0cf7a; display: none; }
.fish .heavy { color: #ffcf5a; font-size: 15px; letter-spacing: 0.06em; }
.fish .tip.slack .heavy { color: #ff6b5a; animation: heavyPulse 0.5s infinite alternate; }
@keyframes heavyPulse { from { opacity: 1; } to { opacity: 0.35; } }
.fish .bail { position: absolute; right: 10px; bottom: 6px; font-size: 11px; opacity: 0.75; text-shadow: 0 1px 3px rgba(0,0,0,0.6); }
.fish .tip { position: absolute; left: 104px; right: 8px; top: 70px; font-size: 13px; text-shadow: 0 1px 4px rgba(0,0,0,0.6); }
.fish .result { position: absolute; left: 0; right: 0; top: 80px; text-align: center; font-size: 17px; text-shadow: 0 1px 4px rgba(0,0,0,0.6); display: none; padding: 0 10px; }
.fish .result svg { display: block; margin: 8px auto; }
.fish .bang { position: absolute; left: 50%; top: 70px; transform: translateX(-50%); font-size: 34px; font-weight: 700; color: #f0cf7a; text-shadow: 0 2px 8px rgba(0,0,0,0.6); display: none; }
`;

export function fishIcon(colour: string, size = 30): string {
  return `<svg width="${size}" height="${Math.round(size * 0.55)}" viewBox="0 0 40 22"><path d="M2 11 C10 0 26 0 32 11 C26 22 10 22 2 11 Z" fill="${colour}" stroke="rgba(0,0,0,0.55)" stroke-width="1.5"/><path d="M31 11 L39 3 L39 19 Z" fill="${colour}" stroke="rgba(0,0,0,0.55)" stroke-width="1.5" stroke-linejoin="round"/><circle cx="10" cy="9" r="2" fill="#111"/></svg>`;
}

type Phase = 'wait' | 'bite' | 'reel' | 'done';

export interface FishingResult {
  fish: FishData | null;
  cancelled?: boolean;
  /** A shark took the bait and bit you. */
  shark?: boolean;
}

export class Fishing {
  private el: HTMLDivElement;
  private phase: Phase = 'wait';
  private t = 0;
  private biteAt: number;
  private fish: FishData | null = null;
  /** Decided when the line goes in. */
  private catch: Catch;
  private shark = false;
  private holding = false;
  /** Space held: needed to make headway on a heavy fish. */
  private bracing = false;
  private zone = 0.5; // centre, 0 bottom .. 1 top
  private zoneVel = 0;
  private fishPos = 0.5;
  private fishTarget = 0.5;
  private fishTimer = 0;
  private progress = 0;
  /** Seconds left before the fish breaks the line. */
  private lineLeft = 0;
  /** What came up, while the panel still shows it. */
  private outcome: FishingResult | null = null;
  private gear: string[] = [];
  private onKeyDown: (e: KeyboardEvent) => void;
  private braceBtn: HTMLElement | null = null;
  private onKeyUp: (e: KeyboardEvent) => void;

  constructor(
    private where: 'island' | 'sea',
    /** Bait (a cast that would come up empty gets a second roll) and the gear you own. */
    kit: Kit,
    private onDone: (r: FishingResult) => void,
  ) {
    this.gear = kit.gear;
    const forced = kit.forced ? fishById(kit.forced) : undefined;
    this.catch = forced ?? rollCatch(where, Math.random, kit.gear);
    if (!forced && kit.baited && this.catch === null) this.catch = rollCatch(where, Math.random, kit.gear);
    if (!document.getElementById('fish-css')) {
      const s = document.createElement('style');
      s.id = 'fish-css';
      s.textContent = CSS;
      document.head.append(s);
    }
    this.el = document.createElement('div');
    this.el.className = 'fish';
    this.el.innerHTML = `
      <div class="title">Line out... wait for a bite</div>
      <div class="line"></div><div class="ring"></div><div class="bob"></div><div class="bang">!</div>
      <div class="bar"><div class="zone"></div><div class="fishy"></div></div>
      <div class="meter"><i></i></div>
      <div class="clock"></div>
      <div class="tip"></div>
      <div class="bail">${isTouch ? '&times; to bail out' : '<b>X</b> bail out'}</div>
      <div class="result"></div>`;
    if (isTouch) {
      // No Escape or Space on a phone: a close button, and a brace button for heavy fish.
      this.braceBtn = keyButton('Space', 'BRACE', 'braceb');
      this.braceBtn.style.visibility = 'hidden';
      this.el.append(keyButton('Escape', '&times;', 'closeb'), this.braceBtn);
    }
    document.body.append(this.el);
    this.biteAt = 2 + Math.random() * 4;
    audio.sfx('cast');
    const act = (down: boolean) => {
      if (down) this.press();
      this.holding = down;
    };
    this.onKeyDown = (e) => {
      // Escape or X: reel in and drop the rod, e.g. when a wave is coming.
      if (e.code === 'Escape' || e.code === 'KeyX') {
        e.preventDefault();
        return this.finish({ fish: null, cancelled: true });
      }
      if (e.code !== 'KeyJ' && e.code !== 'Space') return;
      e.preventDefault();
      // While reeling, Space braces against a heavy fish and only J moves the box.
      if (e.code === 'Space') {
        this.bracing = true;
        if (this.phase === 'reel') return;
      }
      if (!e.repeat) act(true);
    };
    this.onKeyUp = (e) => {
      if (e.code === 'Space') this.bracing = false;
      if (e.code === 'KeyJ' || (e.code === 'Space' && this.phase !== 'reel')) act(false);
    };
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    this.el.addEventListener('pointerdown', (e) => {
      e.preventDefault();
      act(true);
    });
    this.el.addEventListener('pointerup', () => act(false));
    this.el.addEventListener('pointerleave', () => act(false));
  }

  private q(s: string): HTMLElement {
    return this.el.querySelector(s) as HTMLElement;
  }

  private press(): void {
    if (this.phase === 'wait' && this.t > 0.4) {
      // Reeling in early just pulls the line out.
      this.finish({ fish: null, cancelled: true });
    } else if (this.phase === 'bite' && this.catch === 'shark') {
      this.shark = true;
      this.showResult('<b style="color:#ff8a7a">A shark!</b><br/>' + (this.where === 'sea' ? 'It rams the boat and tears the line away.' : 'It bites your hand and tears the line away.'));
    } else if (this.phase === 'bite') {
      this.phase = 'reel';
      audio.sfx('hooked');
      this.q('.bang').style.display = 'none';
      this.q('.bob').style.display = 'none';
      this.q('.line').style.display = 'none';
      this.q('.ring').style.display = 'none';
      this.q('.bar').style.display = 'block';
      this.q('.meter').style.display = 'block';
      this.q('.clock').style.display = 'block';
      // Tougher fish need longer in the box and give you less time.
      this.lineLeft = [0, 16, 15, 15][this.fish!.fight] * (this.gear.includes('line') ? 1.4 : 1);
      this.q('.title').textContent = 'Hooked! Reel it in';
      this.q('.tip').innerHTML = isTouch
        ? this.heavy
          ? '<b class="heavy">HEAVY!</b><br/>Hold <b>BRACE</b> with one thumb, press the panel with the other.'
          : 'Press and hold the panel to raise the green box, let go to drop it. Keep the fish inside!'
        : this.heavy
          ? '<b class="heavy">HEAVY!</b><br/>Hold <b>Space</b> to brace while <b>J</b> keeps the box on the fish.'
          : 'Hold <b>J</b> to raise the green box, let go to drop it. Time with the fish inside adds up. Fill the meter before time runs out!';
      if (this.braceBtn && this.heavy) this.braceBtn.style.visibility = 'visible';
      this.q('.fishy').innerHTML = fishIcon(this.fish!.colour, 28);
    }
  }

  /** Big fish (striped bass and up) need Space held while reeling. */
  private get heavy(): boolean {
    // Crabs and small fry reel in without bracing (stefanos).
    return !!this.fish && !['smallfish', 'sardine', 'crab'].includes(this.fish.id);
  }

  get busy(): boolean {
    return this.phase !== 'done';
  }

  update(dt: number): void {
    if (this.phase === 'done') return;
    this.t += dt;
    if (this.phase === 'wait') {
      const bob = Math.sin(this.t * 3) * 3;
      this.q('.bob').style.transform = `translateY(${bob}px)`;
      if (this.t >= this.biteAt && this.catch === null) {
        // A third of the casts bring up nothing at all.
        this.showResult('Nothing’s biting. Try another cast.');
      } else if (this.t >= this.biteAt) {
        this.phase = 'bite';
        this.t = 0;
        this.fish = this.catch === 'shark' ? null : this.catch;
        this.q('.bang').style.display = 'block';
        this.q('.title').textContent = isTouch ? 'A bite! Tap now!' : 'A bite! Press J now!';
        audio.sfx('bite');
      }
    } else if (this.phase === 'bite') {
      this.q('.bob').style.transform = `translateY(${10 + Math.sin(this.t * 30) * 4}px)`;
      const r = this.q('.ring');
      r.style.opacity = `${1 - ((this.t * 3) % 1)}`;
      r.style.transform = `scale(${1 + ((this.t * 3) % 1) * 1.5})`;
      if (this.t > 0.9) {
        this.fish = null;
        audio.sfx('escape');
        this.showResult('It got away. Too slow!');
      }
    } else if (this.phase === 'reel') {
      const f = this.fish!;
      audio.reeling(dt, this.holding);
      const size = [0, 0.34, 0.27, 0.24][f.fight];
      // Zone physics: hold to rise, release to fall.
      this.zoneVel += (this.holding ? 2.6 : -2.2) * dt;
      this.zoneVel *= Math.exp(-2.5 * dt);
      this.zone += this.zoneVel * dt;
      if (this.zone < size / 2 || this.zone > 1 - size / 2) {
        this.zone = Math.min(1 - size / 2, Math.max(size / 2, this.zone));
        this.zoneVel *= -0.3;
      }
      // The fish darts to new depths; tougher fish dart more often and faster.
      this.fishTimer -= dt;
      if (this.fishTimer <= 0) {
        this.fishTimer = (0.5 + Math.random() * 1.2) / f.fight;
        this.fishTarget = 0.08 + Math.random() * 0.84;
      }
      this.fishPos += (this.fishTarget - this.fishPos) * Math.min(1, dt * (1.2 + f.fight * 1.1));
      const inside = Math.abs(this.fishPos - this.zone) < size / 2;
      // About 4 / 5.5 / 6.3 seconds inside the box in total, depending on the fish.
      // A heavy fish only comes in while you brace with Space.
      const braced = !this.heavy || this.bracing;
      this.q('.tip').classList.toggle('slack', this.heavy && !this.bracing);
      if (inside && braced) this.progress += [0, 0.25, 0.18, 0.16][f.fight] * (this.gear.includes('line') ? 1.25 : 1) * dt;
      this.lineLeft -= dt;
      this.q('.clock').textContent = `Line: ${Math.max(0, Math.ceil(this.lineLeft))}s`;
      const bar = 184;
      const zoneEl = this.q('.zone');
      zoneEl.style.height = `${size * bar}px`;
      zoneEl.style.bottom = `${(this.zone - size / 2) * bar}px`;
      this.q('.fishy').style.top = `${(1 - this.fishPos) * bar}px`;
      (this.q('.meter i') as HTMLElement).style.height = `${Math.max(0, Math.min(1, this.progress)) * 100}%`;
      if (this.progress >= 1) audio.sfx('catch');
      else if (this.lineLeft <= 0) audio.sfx('escape');
      if (this.progress >= 1) this.showResult(`Caught a ${f.name}!<br/>Worth ${f.price} coin${fishIcon(f.colour, 64)}`);
      else if (this.lineLeft <= 0) {
        this.fish = null;
        this.showResult('Out of time. It broke the line and got away.');
      }
    }
  }

  private showResult(html: string): void {
    this.phase = 'done';
    for (const s of ['.bar', '.meter', '.clock', '.tip', '.bail', '.bob', '.line', '.ring', '.bang']) this.q(s).style.display = 'none';
    this.q('.title').textContent = '';
    const r = this.q('.result');
    r.innerHTML = html;
    r.style.display = 'block';
    const fish = this.fish;
    const shark = this.shark;
    this.outcome = { fish, shark };
    window.setTimeout(() => this.finish({ fish, shark }), shark ? 2200 : 1500);
  }

  /** Pack up now: a fish already landed is kept, a line still out is pulled in. */
  packUp(): void {
    this.finish(this.outcome ?? { fish: null, cancelled: true });
  }

  /** Close the panel; safe to call more than once (e.g. when the boat capsizes). */
  finish(r: FishingResult): void {
    if (!this.el.isConnected) return;
    this.phase = 'done';
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.el.remove();
    this.onDone(r);
  }
}
