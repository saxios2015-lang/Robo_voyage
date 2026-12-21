import { isTouch } from './mobile';

// Automatic picture quality. The game watches its own frame rate and, when it stutters,
// drops the drawing detail one step at a time until it runs smoothly. When there has
// been room to spare for a while it tries a step back up.
//
// Not every slow frame rate is the graphics' fault: an iPhone in Low Power Mode caps
// Safari at 30 fps, for one. If two steps down gain nothing, the detail goes back to
// where it was, and the game waits a good while before trying again.

export interface Detail {
  name: string;
  /** Share of the device's full drawing resolution (each way). */
  scale: number;
  /** Multisampling (edge smoothing) on the main buffer. */
  samples: number;
  /** Shadow map size in pixels. */
  shadow: number;
  bloom: boolean;
  /** Share of an island's grass tufts drawn. */
  grass: number;
}

const FULL_SAMPLES = isTouch ? 2 : 4;

/** Best first. The sea shader costs by the pixel, so resolution does most of the work. */
export const DETAILS: readonly Detail[] = [
  { name: 'full', scale: 1, samples: FULL_SAMPLES, shadow: 2048, bloom: true, grass: 1 },
  { name: 'high', scale: 0.85, samples: FULL_SAMPLES, shadow: 2048, bloom: true, grass: 0.8 },
  { name: 'medium', scale: 0.7, samples: 2, shadow: 1024, bloom: true, grass: 0.6 },
  { name: 'low', scale: 0.6, samples: 2, shadow: 1024, bloom: false, grass: 0.45 },
  { name: 'lowest', scale: 0.5, samples: 2, shadow: 1024, bloom: false, grass: 0.3 },
];

const KEY = 'rowboat-detail';
/** Frame rates are judged over windows this long (ms). */
const WINDOW = 1500;
/** Below this many frames a second counts as stuttering. */
const SLOW = 48;
/** A step down has helped if the frame rate rises by this much. */
const GAIN = 1.08;
/** Ignore frames for this long after a change of detail or of scene, while things load (ms). */
const SETTLE = 700;
const SCENE_SETTLE = 2000;
/** A gap this long is a hidden tab or a loading pause, not a slow frame (ms). */
const GAP = 1000;
const UP_WAIT = 20_000;
const UP_WAIT_MAX = 320_000;
const HOLD = 60_000;
const HOLD_MAX = 600_000;
/** Stuttering this soon after a step up means the step up was a mistake (ms). */
const TRIAL = 15_000;

export class Quality {
  /** Index into DETAILS. */
  level: number;
  /** Called whenever the level changes. */
  onChange: () => void = () => {};

  private last = 0;
  private scene = '';
  private quietUntil = 0;
  private time = 0;
  private frames = 0;
  private worst = 0;
  private slowWindows = 0;
  private best = 0;
  /** While stepping down: the last level that helped, and the frame rate to beat. */
  private probe: { from: number; fps: number; misses: number } | null = null;
  private holdUntil = 0;
  private hold = HOLD;
  private goodSince = 0;
  private upWait = UP_WAIT;
  private steppedUpAt = -Infinity;
  private pinned = false;

  constructor() {
    const saved = Number(localStorage.getItem(KEY));
    this.level = Number.isInteger(saved) && saved > 0 && saved < DETAILS.length ? saved : 0;
  }

  get detail(): Detail {
    return DETAILS[this.level];
  }

  /** The renderer's pixel ratio at this level. Never so low that the picture turns to mush. */
  pixelRatio(): number {
    // Phones have 3x screens and small GPUs: 1.5x looks the same and keeps the frame rate up.
    const full = Math.min(window.devicePixelRatio, isTouch ? 1.5 : 2);
    return Math.max(isTouch ? 0.75 : 0.6, full * this.detail.scale);
  }

  /** Testing helper: stay at one level, e.g. for screenshots on a slow machine. */
  pin(level: number): void {
    this.pinned = true;
    this.set(level);
  }

  /** Call once per drawn frame, with the time in ms and which scene is showing. */
  frame(now: number, scene: string): void {
    const dt = now - this.last;
    this.last = now;
    if (this.pinned) return;
    if (scene !== this.scene) {
      // A new place has its own load, so judge it afresh.
      this.scene = scene;
      this.probe = null;
      this.holdUntil = 0;
      this.hold = HOLD;
      this.upWait = UP_WAIT;
      this.restart(now, SCENE_SETTLE);
      return;
    }
    if (dt > GAP) {
      this.restart(now, SETTLE);
      return;
    }
    if (now < this.quietUntil) return;
    this.time += dt;
    this.frames++;
    this.worst = Math.max(this.worst, dt);
    if (this.time < WINDOW || this.frames < 3) return;
    // Leave out the one longest frame, so a single hitch isn't taken for a slow device.
    const fps = ((this.frames - 1) * 1000) / (this.time - this.worst);
    this.clearWindow();
    this.judge(now, fps);
  }

  private judge(now: number, fps: number): void {
    this.best = Math.max(this.best, fps);
    if (this.probe) {
      const p = this.probe;
      if (fps >= p.fps * GAIN) {
        p.from = this.level;
        p.fps = fps;
        p.misses = 0;
      } else {
        p.misses++;
      }
      if (fps >= SLOW) {
        this.probe = null;
      } else if (p.misses >= 2 || this.level === DETAILS.length - 1) {
        // As good as it gets. Take back any steps that bought nothing.
        this.probe = null;
        this.holdUntil = now + this.hold;
        this.hold = Math.min(HOLD_MAX, this.hold * 2);
        this.change(now, p.from);
      } else {
        this.change(now, this.level + 1);
      }
      return;
    }

    if (fps < SLOW) {
      this.goodSince = 0;
      this.slowWindows++;
      if (this.slowWindows < 2 || now < this.holdUntil || this.level === DETAILS.length - 1) return;
      if (now - this.steppedUpAt < TRIAL) this.upWait = Math.min(UP_WAIT_MAX, this.upWait * 2);
      this.probe = { from: this.level, fps, misses: 0 };
      this.change(now, this.level + 1);
      return;
    }

    this.slowWindows = 0;
    // Room to spare: as fast as this screen goes (most refresh 60 times a second, some 50).
    if (fps < Math.min(60, this.best) * 0.95) {
      this.goodSince = 0;
      return;
    }
    this.goodSince ||= now;
    if (this.level > 0 && now - this.goodSince >= this.upWait) {
      this.steppedUpAt = now;
      this.change(now, this.level - 1);
    }
  }

  private change(now: number, level: number): void {
    this.set(level);
    this.restart(now, SETTLE);
  }

  private set(level: number): void {
    if (level === this.level) return;
    this.level = level;
    if (!this.pinned) localStorage.setItem(KEY, String(level));
    this.onChange();
  }

  private restart(now: number, settle: number): void {
    this.quietUntil = now + settle;
    this.slowWindows = 0;
    this.goodSince = 0;
    this.clearWindow();
  }

  private clearWindow(): void {
    this.time = this.frames = this.worst = 0;
  }
}

export const quality = new Quality();
