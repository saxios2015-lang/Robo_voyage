// The wind that drives the big sailing ships (grade 6 and up). It blows mostly the way
// you want to go, wandering from one quarter to the other. Now and then it heads you for
// a while or dies altogether, and then it's the sweeps (big oars) that keep her moving.
// Angles are radians clockwise from north, and say where the wind blows TO.

const TAU = Math.PI * 2;
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

export type WindState = 'fair' | 'head' | 'calm';

export class Breeze {
  /** Where it blows to, and how hard (0 calm .. 1 a good sailing breeze, up to 1.25 in a storm). */
  to = 0;
  force = 0.9;
  state: WindState = 'fair';
  private aim = 0;
  private want = 0.9;
  private left = 30;

  /** A fair wind to set out on. */
  reset(home: number): void {
    this.state = 'fair';
    this.aim = this.to = wrap(home + (Math.random() - 0.5) * 1.2);
    this.want = this.force = 0.95;
    this.left = 35;
  }

  /** Returns true when the wind has just changed its mood. */
  tick(dt: number, home: number, storm: boolean): boolean {
    this.left -= dt;
    let changed = false;
    if (this.left <= 0) {
      const was = this.state;
      const r = Math.random();
      // Never two hard spells running: a calm or a headwind is always followed by a fair one.
      this.state = was !== 'fair' ? 'fair' : r < 0.18 ? 'calm' : r < 0.36 ? 'head' : 'fair';
      if (this.state === 'fair') {
        this.aim = wrap(home + (Math.random() - 0.5) * 2);
        this.want = 0.8 + Math.random() * 0.3;
        this.left = 25 + Math.random() * 25;
      } else if (this.state === 'head') {
        this.aim = wrap(home + Math.PI + (Math.random() - 0.5) * 1.2);
        this.want = 0.8;
        this.left = 13 + Math.random() * 8;
      } else {
        this.want = 0.06;
        this.left = 11 + Math.random() * 7;
      }
      changed = this.state !== was;
    }
    // It backs and veers rather than jumping round.
    this.to = wrap(this.to + Math.max(-0.5 * dt, Math.min(0.5 * dt, wrap(this.aim - this.to))));
    const want = storm ? Math.max(this.want, 1.2) : this.want;
    this.force += (want - this.force) * (1 - Math.exp(-0.7 * dt));
    return changed;
  }

  /** The wind off the bow: 0 dead astern (blowing the way she points), ±PI dead ahead. */
  offBow(heading: number): number {
    return wrap(this.to - heading);
  }

  /**
   * How well her sails draw on this heading, 0..1.2. Best with the wind on the quarter,
   * good on the beam; pointing into it they only shake.
   */
  drive(heading: number): number {
    const off = Math.abs(this.offBow(heading));
    const pts: [number, number][] = [[0, 0.9], [0.7, 1], [1.57, 0.85], [2.1, 0.5], [2.5, 0.2], [Math.PI, 0.1]];
    let k = pts[pts.length - 1][1];
    for (let i = 1; i < pts.length; i++) {
      if (off <= pts[i][0]) {
        const [a0, v0] = pts[i - 1];
        const [a1, v1] = pts[i];
        k = v0 + ((v1 - v0) * (off - a0)) / (a1 - a0);
        break;
      }
    }
    return k * this.force;
  }
}

/** Degrees for a CSS arrow that points where the wind blows, bow up. */
export function arrowDeg(rad: number): number {
  return (((rad % TAU) + TAU) % TAU) * (180 / Math.PI);
}
