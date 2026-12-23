import * as THREE from 'three';
import type { IslandData } from '../data/islands';
import { ISLE_TILE as T, islandHeight, volcanoAt } from './world';

// The camera ashore: low and close behind the hero, swinging round after him as he turns
// (stefanos: "always behind him"). Trees, rocks and buildings push it in towards him so
// nothing stands between you and the hero.

/** Something solid the camera must not look through: an upright cylinder or a box. */
type Solid = { kind: 'post'; x: number; z: number; r: number; top: number } | { kind: 'box'; box: THREE.Box3 };

/** Behind the hero, above his feet, how far ahead of him it looks and how high. */
const CHASE = { back: 5.4, up: 2.9, ahead: 3.2, lookUp: 1.15 };
/** On a clam shift: higher, so the clams in the sand are easy to see. */
const CLAMS = { back: 6, up: 9, ahead: 1.5, lookUp: 0.6 };
/** An upright phone sees a lot of sky: stand further off and look lower. */
const TALL = { back: 1.2, up: 0.5, ahead: 0, lookUp: -0.55 };
/** How quickly it swings after a turn (per second), and the fastest it may spin (radians a second). */
const SWING = 1.8;
const MAX_SPIN = 1.9;
/** The camera hangs off a point about the hero's head. */
const HEAD = 1.6;
/** Room left between the camera and whatever it would have run into. */
const GAP = 0.35;

const wrap = (a: number) => Math.atan2(Math.sin(a), Math.cos(a));

export class IsleCamera {
  /** Which side of the hero it is on: 0 south of him looking north, PI north of him looking south. */
  yaw = 0;
  private land: Solid[] = [];
  private boats: Solid[] = [];
  private pivot = new THREE.Vector3();
  /** 0: the usual view, 1: the clam shift's. */
  private clams = 0;
  /** How much of the full distance back it has: less with something in the way. */
  private reach = 1;
  private ray = new THREE.Ray();
  private hit = new THREE.Vector3();

  constructor(private camera: THREE.PerspectiveCamera) {}

  /** A new island: its trees, rocks and huts from the map, and `props` and round `towers` for what the game has built on it. */
  setIsland(isle: IslandData, props: THREE.Object3D[], towers: { x: number; z: number; r: number; height: number }[] = []): void {
    this.land = props.map((o) => boxOf(o));
    const post = (x: number, z: number, r: number, height: number) => this.land.push({ kind: 'post', x, z, r, top: islandHeight(isle, x, z) + height });
    for (const t of towers) post(t.x, t.z, t.r, t.height);
    isle.map.forEach((row, r) =>
      [...row].forEach((ch, c) => {
        const x = (c + 0.5) * T;
        const z = (r + 0.5) * T;
        // A pine's needles hang low; a palm is a bare trunk with its fronds well overhead.
        if (ch === 'T') post(x, z, isle.climate === 'north' ? 1.7 : 0.45, 6);
        else if (ch === 'R') post(x, z, 1.4, 1.5);
        else if (ch === 'H') {
          const y = islandHeight(isle, x, z);
          this.land.push({ kind: 'box', box: new THREE.Box3(new THREE.Vector3(x - T / 2, y - 1, z - 1.9), new THREE.Vector3(x + T / 2, y + 4, z + 1.9)) });
        }
      }),
    );
    const v = volcanoAt(isle);
    if (v) post(v.x, v.z, v.r * 0.95, 20);
  }

  /** The boats drawn up on the beach or at anchor off it. */
  setBoats(boats: THREE.Object3D[]): void {
    this.boats = boats.map((o) => boxOf(o));
  }

  /**
   * Follow the hero, whose feet are at x, y, z and who faces `facing`. `snap` jumps
   * straight there; `clams` is the high view down the beach.
   */
  update(dt: number, x: number, y: number, z: number, facing: number, clams: boolean, snap: boolean, groundY: (x: number, z: number) => number): void {
    const ease = (rate: number) => (snap ? 1 : 1 - Math.exp(-rate * dt));
    const turn = wrap((clams ? 0 : facing) + Math.PI - this.yaw);
    this.yaw = wrap(this.yaw + (snap ? turn : THREE.MathUtils.clamp(turn * ease(SWING), -MAX_SPIN * dt, MAX_SPIN * dt)));
    this.clams += ((clams ? 1 : 0) - this.clams) * ease(3);
    this.pivot.x += (x - this.pivot.x) * ease(9);
    this.pivot.z += (z - this.pivot.z) * ease(9);
    // Slower up and down, so it doesn't nod over every bump.
    this.pivot.y += (y - this.pivot.y) * ease(5);

    const tall = THREE.MathUtils.clamp((1 - this.camera.aspect) / 0.4, 0, 1);
    const mix = (k: keyof typeof CHASE) => THREE.MathUtils.lerp(CHASE[k] + TALL[k] * tall, CLAMS[k], this.clams);
    const bx = Math.sin(this.yaw);
    const bz = Math.cos(this.yaw);
    const { x: px, y: py, z: pz } = this.pivot;
    const head = new THREE.Vector3(px, py + HEAD, pz);
    const full = new THREE.Vector3(px + bx * mix('back'), py + mix('up'), pz + bz * mix('back'));

    // In quickly when something blocks the view, out again gently.
    const clear = this.clearance(head, full);
    this.reach += (clear - this.reach) * ease(clear < this.reach ? 14 : 2.5);
    const at = head.lerp(full, this.reach);
    // Pushed right up behind him, look over his head rather than at the back of it.
    at.y += (1 - this.reach) * 0.7;
    at.y = Math.max(at.y, groundY(at.x, at.z) + 1.2, 1.2);
    this.camera.position.copy(at);
    this.camera.lookAt(px - bx * mix('ahead'), py + mix('lookUp'), pz - bz * mix('ahead'));
  }

  /** How far from `from` towards `to` the view is clear, 0 to 1. */
  private clearance(from: THREE.Vector3, to: THREE.Vector3): number {
    const len = from.distanceTo(to);
    this.ray.origin.copy(from);
    const d = this.ray.direction.copy(to).sub(from).divideScalar(len);
    let best = len;
    for (const s of [...this.land, ...this.boats]) {
      if (s.kind === 'box') {
        // From inside (you can walk under an awning) there's nothing to stop at.
        if (s.box.containsPoint(from) || !this.ray.intersectBox(s.box, this.hit)) continue;
        best = Math.min(best, this.hit.distanceTo(from) - GAP);
      } else {
        const ox = from.x - s.x;
        const oz = from.z - s.z;
        const a = d.x * d.x + d.z * d.z;
        const b = ox * d.x + oz * d.z;
        const c = ox * ox + oz * oz - s.r * s.r;
        const disc = b * b - a * c;
        if (c <= 0 || b >= 0 || disc <= 0) continue;
        const t = (-b - Math.sqrt(disc)) / a;
        if (from.y + d.y * t < s.top) best = Math.min(best, t - GAP);
      }
    }
    return THREE.MathUtils.clamp(best / len, 0.12, 1);
  }
}

function boxOf(o: THREE.Object3D): Solid {
  return { kind: 'box', box: new THREE.Box3().setFromObject(o) };
}
