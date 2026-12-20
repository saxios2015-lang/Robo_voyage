import * as THREE from 'three';
import type { HailStorm, LegData } from '../data/legs';
import { audio } from './audio';
import type { LifeHost } from './creatures';
import { waveHeight, type SeaState } from './water';
import { S } from './world';

// The hailstorm (stefanos, leg 10): a black cloud sitting over a patch of sea. Under
// it, hail rattles down all round the boat, and every second or two a big ice ball
// is coming for you: a dark ring opens on the water where it will land, and it falls
// out of the cloud a moment later. Row off the ring. Three hits crack a plank.
//
// Simulates in map px, draws in world metres (px * S), like the other sea modules.

/** Seconds from the ring showing to the ice ball landing. */
const WARN = 1.5;
/** How close (px) to the landing point counts as a hit. */
const HIT_R = 16;
/** Hits that crack one plank. */
const HITS_PER_PLANK = 3;
/** World metres the ice balls fall from. */
const DROP = 34;
/** Ice ball radius, world metres: the size of a fist, and then some. */
const BALL = 0.55;

interface Stone {
  x: number;
  y: number;
  t: number;
  ring: THREE.Mesh;
  ball: THREE.Mesh;
}

interface Cell {
  h: HailStorm;
  g: THREE.Group;
  next: number;
  warned: boolean;
}

export interface HailMarks {
  storms: { x: number; y: number; radius: number }[];
}

function ringTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(64, 64, 10, 64, 64, 62);
  g.addColorStop(0, 'rgba(10,14,20,0.0)');
  g.addColorStop(0.55, 'rgba(10,14,20,0.55)');
  g.addColorStop(0.8, 'rgba(230,240,250,0.8)');
  g.addColorStop(1, 'rgba(230,240,250,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 128, 128);
  return new THREE.CanvasTexture(c);
}

export class HailSea {
  private cells: Cell[] = [];
  private stones: Stone[] = [];
  private hits = 0;
  private add: (o: THREE.Object3D) => void = () => {};
  private scene: THREE.Object3D | null = null;
  private ringTex: THREE.CanvasTexture | null = null;
  private ballGeo = new THREE.IcosahedronGeometry(BALL, 1);
  private ballMat = new THREE.MeshStandardMaterial({ color: 0xe8f2fa, roughness: 0.3, metalness: 0.05, flatShading: true });
  /** Small hail falling round the boat while it's under a cloud. */
  private rain: THREE.Points | null = null;
  private inside = 0;

  load(leg: LegData, add: (o: THREE.Object3D) => void, scene: THREE.Object3D): void {
    this.clearStones();
    this.cells = [];
    this.add = add;
    this.scene = scene;
    this.hits = 0;
    for (const h of leg.hazards) {
      if (h.kind !== 'hail') continue;
      this.cells.push({ h, g: this.cloud(h), next: 1, warned: false });
    }
    this.rain = null;
    if (this.cells.length) {
      this.rain = this.hailFall();
      add(this.rain);
    }
  }

  reset(): void {
    this.clearStones();
    this.hits = 0;
    for (const c of this.cells) {
      c.next = 1;
      c.warned = false;
    }
  }

  marks(): HailMarks {
    return { storms: this.cells.map((c) => ({ x: c.h.x, y: c.h.y, radius: c.h.radius })) };
  }

  /** 0 outside, 1 deep under a hail cloud (main darkens the sky with it). */
  depth(): number {
    return this.inside;
  }

  private clearStones(): void {
    for (const s of this.stones) {
      this.scene?.remove(s.ring);
      this.scene?.remove(s.ball);
    }
    this.stones = [];
  }

  /** A low black cloud: a cluster of dark, flattened puffs over the storm's circle. */
  private cloud(h: HailStorm): THREE.Group {
    const g = new THREE.Group();
    const mat = new THREE.MeshStandardMaterial({ color: 0x2a2e34, roughness: 1, transparent: true, opacity: 0.88, depthWrite: false });
    const R = h.radius * S;
    let st = Math.round(h.x * 7 + h.y);
    const rnd = () => (st = (st * 16807) % 2147483647) / 2147483647;
    for (let i = 0; i < 26; i++) {
      const a = rnd() * Math.PI * 2;
      const r = Math.sqrt(rnd()) * R * 0.85;
      const puff = new THREE.Mesh(new THREE.SphereGeometry(R * (0.22 + rnd() * 0.16), 12, 8), mat);
      puff.scale.y = 0.35;
      puff.position.set(Math.cos(a) * r, DROP + 4 + rnd() * 6, Math.sin(a) * r);
      g.add(puff);
    }
    // A grey veil of hail hanging under the cloud, seen from afar.
    const veil = new THREE.Mesh(
      new THREE.CylinderGeometry(R * 0.9, R * 0.95, DROP + 4, 40, 1, true),
      new THREE.MeshBasicMaterial({ color: 0xb8c4cc, transparent: true, opacity: 0.16, side: THREE.DoubleSide, depthWrite: false }),
    );
    veil.position.y = (DROP + 4) / 2;
    g.add(veil);
    g.position.set(h.x * S, 0, h.y * S);
    this.add(g);
    return g;
  }

  private hailFall(): THREE.Points {
    const n = 500;
    const pos = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 60;
      pos[i * 3 + 1] = Math.random() * DROP;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 60;
    }
    const geo = new THREE.BufferGeometry();
    geo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pts = new THREE.Points(geo, new THREE.PointsMaterial({ color: 0xf0f6fa, size: 0.22, transparent: true, opacity: 0, depthWrite: false }));
    pts.frustumCulled = false;
    return pts;
  }

  tick(dt: number, t: number, sea: SeaState, host: LifeHost): void {
    const on = host.sailing();
    const bp = host.pos;
    let inside = 0;
    for (const c of this.cells) {
      const d = Math.hypot(bp.x - c.h.x, bp.y - c.h.y);
      if (on && !c.warned && d < c.h.radius + 500) {
        c.warned = true;
        host.banner(host.lookout() ? 'Lookout: a hailstorm ahead! Row round it, or watch for the rings on the water.' : 'A black cloud on the water ahead. Hail! Watch for dark rings and row off them.', 3600);
      }
      if (d > c.h.radius) continue;
      inside = Math.max(inside, Math.min(1, (c.h.radius - d) / 200));
      c.next -= dt;
      if (on && c.next <= 0) {
        c.next = c.h.every[0] + Math.random() * (c.h.every[1] - c.h.every[0]);
        this.drop(bp.x + host.vel.x * WARN * 0.8 + (Math.random() - 0.5) * 40, bp.y + host.vel.y * WARN * 0.8 + (Math.random() - 0.5) * 40);
      }
    }
    this.inside += (inside - this.inside) * (1 - Math.exp(-2 * dt));

    // Hail streaming down round the boat.
    if (this.rain) {
      const m = this.rain.material as THREE.PointsMaterial;
      m.opacity = this.inside * 0.85;
      this.rain.visible = this.inside > 0.02;
      if (this.rain.visible) {
        this.rain.position.set(bp.x * S, 0, bp.y * S);
        const p = this.rain.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < p.count; i++) {
          let y = p.getY(i) - dt * 26;
          if (y < 0) y += DROP;
          p.setY(i, y);
        }
        p.needsUpdate = true;
      }
    }

    for (const s of this.stones) {
      s.t += dt;
      const k = Math.min(1, s.t / WARN);
      const wx = s.x * S;
      const wz = s.y * S;
      const sy = waveHeight(wx, wz, t, sea);
      s.ring.position.set(wx, sy + 0.12, wz);
      s.ring.scale.setScalar(0.6 + 0.4 * k);
      (s.ring.material as THREE.MeshBasicMaterial).opacity = 0.35 + 0.6 * k;
      // Falls with gravity's ease-in: slow at first, fast at the end.
      s.ball.position.set(wx, sy + BALL + DROP * (1 - k * k), wz);
      s.ball.rotation.x += dt * 4;
      if (s.t >= WARN) {
        const d = Math.hypot(bp.x - s.x, bp.y - s.y);
        host.splash(new THREE.Vector3(wx, sy + 0.3, wz), 1.2);
        audio.sfx('ice', { strength: d < 120 ? 0.9 : 0.4 });
        if (on && d < HIT_R) {
          this.hits += 1;
          host.shake(0.45);
          if (this.hits >= HITS_PER_PLANK) {
            this.hits = 0;
            host.hit('Hailstones have cracked a plank!', 20);
          } else host.banner(`Hit by a hailstone! (${this.hits} of ${HITS_PER_PLANK} before a plank cracks)`, 1800);
        }
      }
    }
    for (const s of this.stones.filter((x) => x.t >= WARN)) {
      this.scene?.remove(s.ring);
      this.scene?.remove(s.ball);
    }
    this.stones = this.stones.filter((s) => s.t < WARN);
  }

  private drop(x: number, y: number): void {
    this.ringTex ??= ringTexture();
    const ring = new THREE.Mesh(
      new THREE.PlaneGeometry(HIT_R * S * 2.4, HIT_R * S * 2.4),
      new THREE.MeshBasicMaterial({ map: this.ringTex, transparent: true, opacity: 0.4, depthWrite: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    const ball = new THREE.Mesh(this.ballGeo, this.ballMat);
    ball.castShadow = true;
    this.scene?.add(ring);
    this.scene?.add(ball);
    this.stones.push({ x, y, t: 0, ring, ball });
  }
}
