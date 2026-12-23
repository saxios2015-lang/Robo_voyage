import * as THREE from 'three';
import type { LegData, Swordfish } from '../data/legs';
import { audio } from './audio';
import type { LifeHost } from './creatures';
import { waveHeight, type SeaState } from './water';
import { S } from './world';

/** 10% fewer swordfish everywhere (stefanos, Dec 21): every gap between charges is 1/0.9 as long. */
const SPACING = 1 / 0.9;

// Swordfish (leg 9, the warm sea west of Ben's Island). In a swordfish run, every few
// seconds a big fish picks out the boat and charges: you see its tall fin and a
// white wake slicing in across the swell, straight at you. At the last moment it
// leaps clear of the water. Be somewhere else by then, or its bill goes through a
// plank. It charges where you are going to be, so turning or sprinting off your
// line is what saves you.
//
// Like windsea.ts this simulates in map px, draws in world metres (px * S), and
// reaches the boat only through the LifeHost main hands in.

/** What the chart needs: the runs, and any fish charging right now. */
export interface WarmMarks {
  zones: { y0: number; y1: number }[];
  fish: { x: number; y: number }[];
}

/** Start distance from the boat, px. */
const LEAD = 430;
/** Charge speed, px/s. */
const SPEED = 215;
/** It leaps this far (px) before reaching its mark, and lands as far beyond. */
const LEAP = 70;
/** A bill within this many px of the boat's centre as it passes goes through the hull. */
const HIT = 20;
/** Swordfish aim roughly (stefanos: they were too accurate): the line can miss by up to this many px either side. */
const AIM_SPREAD = 46;

interface Charge {
  x: number;
  y: number;
  dx: number;
  dy: number;
  /** px still to run to the aim point (negative once past it). */
  left: number;
  hitDone: boolean;
  g: THREE.Group;
  wake: THREE.Mesh;
  spray: THREE.Sprite[];
}

function fishModel(): THREE.Group {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0x1d3a5c, roughness: 0.35, metalness: 0.2 });
  const belly = new THREE.MeshStandardMaterial({ color: 0xc8d2da, roughness: 0.4, metalness: 0.2 });
  // Body along +z (nose forward), about 3 m long.
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.32, 14, 10), skin);
  body.scale.set(1, 0.95, 4.2);
  g.add(body);
  const under = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8), belly);
  under.scale.set(0.9, 0.7, 3.6);
  under.position.y = -0.1;
  g.add(under);
  // The sword: a long flat bill.
  const bill = new THREE.Mesh(new THREE.ConeGeometry(0.07, 1.6, 8), new THREE.MeshStandardMaterial({ color: 0x2a3440, roughness: 0.5 }));
  bill.rotation.x = Math.PI / 2;
  bill.position.z = 2.05;
  bill.scale.x = 1.6;
  g.add(bill);
  // A tall sail-like dorsal fin, the thing you see cutting the water.
  const fin = new THREE.Shape();
  fin.moveTo(0, 0);
  fin.quadraticCurveTo(-0.15, 0.9, -0.55, 1.15);
  fin.lineTo(-0.7, 0.2);
  fin.lineTo(-1.1, 0);
  const dorsal = new THREE.Mesh(new THREE.ShapeGeometry(fin), new THREE.MeshStandardMaterial({ color: 0x14283f, side: THREE.DoubleSide, roughness: 0.5 }));
  dorsal.rotation.y = -Math.PI / 2;
  dorsal.position.set(0, 0.22, 0.5);
  g.add(dorsal);
  // Crescent tail.
  const tail = new THREE.Shape();
  tail.moveTo(0, 0);
  tail.lineTo(0.7, 0.75);
  tail.quadraticCurveTo(0.25, 0.05, 0.7, -0.75);
  tail.lineTo(0, 0);
  const tm = new THREE.Mesh(new THREE.ShapeGeometry(tail), new THREE.MeshStandardMaterial({ color: 0x14283f, side: THREE.DoubleSide, roughness: 0.5 }));
  tm.rotation.y = Math.PI / 2;
  tm.position.z = -1.35;
  g.add(tm);
  // A big fish: you need to pick it out at a hundred yards.
  g.scale.setScalar(1.5);
  g.traverse((o) => (o.castShadow = true));
  return g;
}

let puffTex: THREE.CanvasTexture | null = null;
function puff(): THREE.CanvasTexture {
  if (puffTex) return puffTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.5)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  puffTex = new THREE.CanvasTexture(c);
  return puffTex;
}

let wakeTex: THREE.CanvasTexture | null = null;
/** A V of white water trailing behind the fin. */
function wakeTexture(): THREE.CanvasTexture {
  if (wakeTex) return wakeTex;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  const img = ctx.createImageData(64, 256);
  for (let y = 0; y < 256; y++) {
    const along = y / 255; // 0 at the fin, 1 far behind
    const spread = 4 + along * 26;
    for (let x = 0; x < 64; x++) {
      const d = Math.abs(Math.abs(x - 31.5) - spread);
      const a = Math.max(0, 1 - d / (3 + along * 6)) * (1 - along) ** 1.3;
      const core = Math.max(0, 1 - Math.abs(x - 31.5) / 3) * (1 - along) ** 3;
      const i = (y * 64 + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = Math.round(255 * Math.min(1, a * 0.9 + core));
    }
  }
  ctx.putImageData(img, 0, 0);
  wakeTex = new THREE.CanvasTexture(c);
  return wakeTex;
}

export class WarmSea {
  private zones: Swordfish[] = [];
  private charges: Charge[] = [];
  private pool: { g: THREE.Group; wake: THREE.Mesh; spray: THREE.Sprite[] }[] = [];
  private next = 0;
  private warned = false;
  private add: (o: THREE.Object3D) => void = () => undefined;

  load(leg: LegData, add: (o: THREE.Object3D) => void): void {
    this.add = add;
    this.zones = leg.hazards.filter((h): h is Swordfish => h.kind === 'swordfish');
    this.pool = [];
    this.charges = [];
    if (this.zones.length) for (let i = 0; i < 3; i++) this.pool.push(this.make());
    this.reset();
  }

  private make(): { g: THREE.Group; wake: THREE.Mesh; spray: THREE.Sprite[] } {
    const g = fishModel();
    g.visible = false;
    const wake = new THREE.Mesh(new THREE.PlaneGeometry(7, 26), new THREE.MeshBasicMaterial({ map: wakeTexture(), transparent: true, depthWrite: false, opacity: 0.85 }));
    wake.geometry.rotateX(-Math.PI / 2);
    // The fin end of the wake sits at the local origin, trailing back along -z.
    wake.geometry.translate(0, 0, -13);
    wake.visible = false;
    // White water thrown up round the fin and trailing behind it: what you see first.
    const spray: THREE.Sprite[] = [];
    for (let i = 0; i < 8; i++) {
      const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff(), color: 0xffffff, transparent: true, depthWrite: false, opacity: 0 }));
      sp.visible = false;
      this.add(sp);
      spray.push(sp);
    }
    this.add(g);
    this.add(wake);
    return { g, wake, spray };
  }

  reset(): void {
    for (const c of this.charges) {
      c.g.visible = false;
      c.wake.visible = false;
      for (const sp of c.spray) sp.visible = false;
      this.pool.push({ g: c.g, wake: c.wake, spray: c.spray });
    }
    this.charges = [];
    this.next = 3;
    this.warned = false;
  }

  marks(): WarmMarks {
    return { zones: this.zones.map((z) => ({ y0: z.y0, y1: z.y1 })), fish: this.charges.map((c) => ({ x: c.x, y: c.y })) };
  }

  tick(dt: number, t: number, sea: SeaState, host: LifeHost): void {
    const on = host.sailing();
    const bp = host.pos;
    const zone = this.zones.find((z) => bp.y >= z.y0 && bp.y <= z.y1);
    if (on && zone && this.charges.length < (zone.pack ?? 1)) {
      this.next -= dt;
      if (this.next <= 0) {
        this.next = (zone.every[0] + Math.random() * (zone.every[1] - zone.every[0])) * SPACING;
        this.launch(host);
      }
    }
    for (const c of [...this.charges]) {
      c.left -= SPEED * dt;
      c.x += c.dx * SPEED * dt;
      c.y += c.dy * SPEED * dt;
      const wx = c.x * S;
      const wz = c.y * S;
      const sy = waveHeight(wx, wz, t, sea);
      const yaw = Math.atan2(c.dx, c.dy);
      // Under the surface, fin out, until LEAP px from the mark; then a long leap.
      let y = sy - 0.2;
      let pitch = 0;
      const inAir = c.left < LEAP && c.left > -LEAP;
      if (inAir) {
        const k = (LEAP - c.left) / (2 * LEAP);
        y = sy - 0.35 + Math.sin(k * Math.PI) * 3.2;
        pitch = -Math.cos(k * Math.PI) * 0.6;
      } else if (c.left <= -LEAP) {
        y = sy - 0.35 - Math.min(2.5, (-LEAP - c.left) * 0.04);
      }
      c.g.position.set(wx, y, wz);
      c.g.rotation.set(pitch, yaw, 0, 'YXZ');
      c.wake.visible = c.left > LEAP;
      c.wake.position.set(wx, sy + 0.12, wz);
      c.wake.rotation.set(0, yaw, 0);
      c.spray.forEach((sp, i) => {
        sp.visible = c.left > LEAP - 10;
        if (!sp.visible) return;
        const back = i * 2.2 + ((t * 9 + i * 0.37) % 1) * 2.2;
        const px = wx - c.dx * back;
        const pz = wz - c.dy * back;
        const k = 1 - i / 8;
        sp.position.set(px, waveHeight(px, pz, t, sea) + 0.5 + k * 0.6, pz);
        sp.scale.set(1.6 + k * 1.8, 1.1 + k * 1.4, 1);
        (sp.material as THREE.SpriteMaterial).opacity = 0.75 * k;
      });
      if (!c.hitDone && c.left < LEAP && c.left + SPEED * dt >= LEAP) {
        // Out of the water.
        host.splash(new THREE.Vector3(wx, sy, wz), 0.8);
        audio.sfx('waveHit', { strength: 0.35 });
      }
      // Passing the boat: how close does the bill come?
      if (!c.hitDone && on) {
        const rx = bp.x - c.x;
        const ry = bp.y - c.y;
        const along = rx * c.dx + ry * c.dy;
        const across = Math.abs(rx * c.dy - ry * c.dx);
        if (along < 0 && along > -60) {
          c.hitDone = true;
          if (across < HIT) {
            host.hit('Swordfish! A bill through the planks!', 30);
            host.shake(0.8);
            host.splash(new THREE.Vector3(bp.x * S, sy, bp.y * S), 1);
          } else if (across < HIT * 2.5) host.banner('Missed you by a hand\'s breadth!', 1800);
        }
      }
      if (c.left < -LEAP - 120) {
        c.g.visible = false;
        c.wake.visible = false;
        for (const sp of c.spray) sp.visible = false;
        this.charges = this.charges.filter((x) => x !== c);
        this.pool.push({ g: c.g, wake: c.wake, spray: c.spray });
      }
    }
  }

  private launch(host: LifeHost): void {
    const bp = host.pos;
    // It aims where you will be when it gets there.
    const time = LEAD / SPEED;
    // They only half read your course, and their line wanders: about half the charges
    // would miss a boat that holds its course, and turning off the line beats the rest.
    let ax = bp.x + host.vel.x * time * 0.6;
    let ay = bp.y + host.vel.y * time * 0.6;
    // From either side or from ahead, never from behind where you can't see it coming.
    const h = host.heading();
    const side = Math.random() < 0.5 ? -1 : 1;
    const a = h + side * (0.3 + Math.random() * 0.6);
    const sx = ax + Math.sin(a) * LEAD;
    const sy = ay - Math.cos(a) * LEAD;
    const off = (Math.random() * 2 - 1) * AIM_SPREAD;
    ax += Math.cos(a) * off;
    ay += Math.sin(a) * off;
    const len = Math.hypot(ax - sx, ay - sy) || 1;
    const p = this.pool.pop() ?? this.make();
    p.g.visible = true;
    this.charges.push({ x: sx, y: sy, dx: (ax - sx) / len, dy: (ay - sy) / len, left: len, hitDone: false, g: p.g, wake: p.wake, spray: p.spray });
    audio.sfx('shark', { strength: 0.5, pan: Math.sin(a - h) });
    if (!this.warned) {
      this.warned = true;
      host.banner(host.lookout() ? 'Lookout: swordfish! Turn off your line!' : 'Swordfish! Turn off your line!', 3000);
    }
  }
}
