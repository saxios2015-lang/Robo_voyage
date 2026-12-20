import * as THREE from 'three';
import { CATCH_ODDS } from '../data/fish';
import { audio } from './audio';
import type { LifeHost } from './creatures';
import { waveHeight, type SeaState } from './water';
import { S } from './world';

// Gulls over a big fish (stefanos): out in open water, now and then a big fish
// (a striped bass or a tuna) comes up feeding, in open water or off an island, and a pod of gulls wheels and dives
// over it. Row to the gulls and cast under them, and that fish takes the hook.
//
// Big fish stay just as rare: a pod turns up about as often as a cast would land
// one anyway (the same odds as CATCH_ODDS, rolled every so often while you row),
// it lingers only a couple of minutes, and casts anywhere else are unchanged.

/** Seconds between chances of a pod turning up, while out in open water. */
const ROLL_EVERY = 40;
/** Seconds a pod stays before the fish goes down and the gulls drift off. */
const POD_LIFE = 120;
/** Cast within this many px of the pod to hook its fish. */
export const POD_REACH = 90;
/** Pods stay at least this far (px) from an island's centre, out on the water. */
const LAND_CLEAR = 300;

export interface GullPod {
  x: number;
  y: number;
  fish: string;
  life: number;
  taken: boolean;
  g: THREE.Group;
  birds: THREE.Group[];
  froth: THREE.Mesh;
  nextCry: number;
}

let frothTex: THREE.CanvasTexture | null = null;
function froth(): THREE.CanvasTexture {
  if (frothTex) return frothTex;
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  for (let i = 0; i < 260; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * 58;
    const fade = 1 - r / 60;
    ctx.fillStyle = `rgba(255,255,255,${0.7 * fade})`;
    ctx.beginPath();
    ctx.arc(64 + Math.cos(a) * r, 64 + Math.sin(a) * r, 1 + Math.random() * 2.5, 0, Math.PI * 2);
    ctx.fill();
  }
  frothTex = new THREE.CanvasTexture(c);
  return frothTex;
}

const wingMat = new THREE.MeshStandardMaterial({ color: 0xf4f4f0, roughness: 0.8, side: THREE.DoubleSide });
const tipMat = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, roughness: 0.8, side: THREE.DoubleSide });
const bodyMat = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 });

/** One gull: a white body and two wings (with dark tips) that flap. */
function gull(): THREE.Group {
  const g = new THREE.Group();
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.09, 0.42, 3, 6), bodyMat);
  body.rotation.x = Math.PI / 2;
  g.add(body);
  for (const side of [-1, 1]) {
    const pivot = new THREE.Group();
    pivot.name = side < 0 ? 'wl' : 'wr';
    const w = new THREE.Mesh(new THREE.PlaneGeometry(0.62, 0.2), wingMat);
    w.rotation.x = -Math.PI / 2;
    w.position.x = side * 0.31;
    const tip = new THREE.Mesh(new THREE.PlaneGeometry(0.2, 0.14), tipMat);
    tip.rotation.x = -Math.PI / 2;
    tip.position.set(side * 0.7, 0, 0.02);
    pivot.add(w, tip);
    g.add(pivot);
  }
  g.scale.setScalar(1.6);
  // Yaw first, then pitch and bank in the bird's own frame.
  g.rotation.order = 'YXZ';
  return g;
}

export class Gulls {
  pods: GullPod[] = [];
  private next = ROLL_EVERY;
  private warned = false;
  private width = 1800;
  private add: (o: THREE.Object3D) => void = () => undefined;

  load(width: number, add: (o: THREE.Object3D) => void): void {
    this.clear();
    this.width = width;
    this.add = add;
    this.warned = false;
    this.next = ROLL_EVERY * 0.5;
  }

  reset(): void {
    this.clear();
    this.next = ROLL_EVERY * 0.5;
  }

  private clear(): void {
    for (const p of this.pods) p.g.parent?.remove(p.g);
    this.pods = [];
  }

  /** The fish under the pod close enough to cast under, if any. Casting there uses it up. */
  take(x: number, y: number): string | null {
    const p = this.pods.find((q) => !q.taken && Math.hypot(q.x - x, q.y - y) < POD_REACH);
    if (!p) return null;
    // The fish is on the line; the gulls hang about a few seconds more, then go.
    p.taken = true;
    p.life = Math.min(p.life, 8);
    return p.fish;
  }

  /** Force a pod into being near (x, y), for testing. */
  spawn(x: number, y: number, fish = 'bass'): void {
    const g = new THREE.Group();
    g.position.set(x * S, 0, y * S);
    const birds: THREE.Group[] = [];
    for (let i = 0; i < 9; i++) {
      const b = gull();
      b.userData = { r: 3 + Math.random() * 7, a: Math.random() * Math.PI * 2, h: 3 + Math.random() * 6, sp: (0.5 + Math.random() * 0.5) * (i % 3 ? 1 : -1), ph: Math.random() * 6, dive: Math.random() * 10 };
      g.add(b);
      birds.push(b);
    }
    const f = new THREE.Mesh(new THREE.CircleGeometry(7, 32), new THREE.MeshBasicMaterial({ map: froth(), transparent: true, opacity: 0.8, depthWrite: false }));
    f.rotation.x = -Math.PI / 2;
    g.add(f);
    this.add(g);
    this.pods.push({ x, y, fish, life: POD_LIFE, taken: false, g, birds, froth: f, nextCry: 0 });
  }

  /** Where the pods are, for the chart. */
  marks(): { x: number; y: number }[] {
    return this.pods.filter((p) => !p.taken).map((p) => ({ x: p.x, y: p.y }));
  }

  /**
   * Pods turn up ahead of the boat, out in open water and (stefanos) near islands too,
   * so a bass or a tuna can be had in the shallows under the gulls. `isle` is the
   * island's centre, so a pod never sits on dry land.
   */
  tick(dt: number, t: number, sea: SeaState, host: LifeHost, isle?: { x: number; y: number }): void {
    const bp = host.pos;
    if (host.sailing() && this.pods.length === 0) {
      this.next -= dt;
      if (this.next <= 0) {
        this.next = ROLL_EVERY * (0.75 + Math.random() * 0.5);
        // The same odds as a cast landing a striped bass or a tuna.
        const bass = CATCH_ODDS.find((o) => o.catch === 'bass')?.chance ?? 0.1;
        const tuna = CATCH_ODDS.find((o) => o.catch === 'tuna')?.chance ?? 0.02;
        const r = Math.random();
        const fish = r < tuna ? 'tuna' : r < tuna + bass ? 'bass' : null;
        for (let tries = 0; fish && tries < 6; tries++) {
          const a = host.heading() + (Math.random() - 0.5) * (1.4 + tries * 0.8);
          const d = 320 + Math.random() * 260;
          const x = THREE.MathUtils.clamp(bp.x + Math.sin(a) * d, 120, this.width - 120);
          const y = bp.y - Math.cos(a) * d;
          if (isle && Math.hypot(x - isle.x, y - isle.y) < LAND_CLEAR) continue;
          this.spawn(x, y, fish);
          if (!this.warned) {
            this.warned = true;
            host.banner('Gulls diving ahead! Something big is feeding there. Cast under them.', 3200);
          }
          break;
        }
      }
    }
    for (let i = this.pods.length - 1; i >= 0; i--) {
      const p = this.pods[i];
      p.life -= dt;
      const fade = Math.min(1, p.life / 4);
      const sy = waveHeight(p.x * S, p.y * S, t, sea);
      for (const b of p.birds) {
        const u = b.userData as { r: number; a: number; h: number; sp: number; ph: number; dive: number };
        u.a += u.sp * dt;
        // Every few seconds a bird folds and drops at the water, then climbs again.
        u.dive -= dt;
        if (u.dive < -1.4) u.dive = 4 + Math.random() * 8;
        const dk = u.dive < 0 ? Math.sin((-u.dive / 1.4) * Math.PI) : 0;
        // When the fish goes down they spiral up and away.
        const leave = p.life < 4 ? (4 - p.life) * 4 : 0;
        b.position.set(Math.cos(u.a) * (u.r + leave * 2), sy + u.h * (1 - dk * 0.85) + leave * 3, Math.sin(u.a) * (u.r + leave * 2));
        b.rotation.set(dk * 0.6, -u.a - (Math.sign(u.sp) * Math.PI) / 2, Math.sign(u.sp) * 0.35);
        const flap = dk > 0.2 ? -0.9 : Math.sin(t * 7 + u.ph) * 0.5;
        b.getObjectByName('wl')!.rotation.z = flap;
        b.getObjectByName('wr')!.rotation.z = -flap;
        b.visible = fade > 0.02;
      }
      p.froth.position.y = sy + 0.15;
      p.froth.rotation.z += dt * 0.3;
      (p.froth.material as THREE.MeshBasicMaterial).opacity = (0.5 + 0.3 * Math.sin(t * 5)) * fade * (p.taken ? 0.3 : 1);
      const d = Math.hypot(p.x - bp.x, p.y - bp.y);
      p.nextCry -= dt;
      if (p.nextCry <= 0 && d < 900 && host.sailing()) {
        p.nextCry = 2.5 + Math.random() * 3;
        const rel = Math.atan2(p.x - bp.x, -(p.y - bp.y)) - host.heading();
        audio.sfx('gull', { pan: Math.max(-1, Math.min(1, Math.sin(rel))), strength: 0.3 + 0.7 * Math.max(0, 1 - d / 900) });
      }
      // Rowed far past it: it's gone.
      if (p.life <= 0 || d > 1600) {
        p.g.parent?.remove(p.g);
        this.pods.splice(i, 1);
      }
    }
  }
}
