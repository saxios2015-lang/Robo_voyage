import * as THREE from 'three';
import type { GustZone, LegData } from '../data/legs';
import { audio } from './audio';
import type { LifeHost } from './creatures';
import { waveHeight, type SeaState } from './water';
import { S } from './world';

// Squalls (leg 6, to Gale Head): in a gusty stretch of sea a blast of wind comes
// down every few seconds and shoves the boat sideways, toward whatever rocks lie
// downwind. You see each one coming as a dark patch of ruffled water racing toward
// you across the sea, and hear it whistle in. Then spray streams past and the boat
// slews off course for a few seconds.
//
// Like firesea.ts this simulates in map px, draws in world metres (px * S), and
// reaches the boat only through the LifeHost main hands in.

/** What the chart needs to show a gust on its way: where it is and where it's blowing. */
export interface WindMarks {
  zones: { y0: number; y1: number }[];
  gust: { x: number; y: number; dx: number; dy: number } | null;
}

/** Seconds from first sight of the dark water to the gust hitting the boat. */
const WARN = 2.2;
/** Seconds the gust blows. */
const BLOW = 3.4;
/** Start distance of the dark patch upwind, px. */
const LEAD = 420;

interface Gust {
  /** Unit direction the wind blows toward. */
  dx: number;
  dy: number;
  strength: number;
  /** Counts up from 0 through WARN + BLOW. */
  t: number;
}

let rippleTex: THREE.CanvasTexture | null = null;
/** Ruffled water: many short dark strokes, fading out at the edge. */
function ripples(): THREE.CanvasTexture {
  if (rippleTex) return rippleTex;
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 256, 256);
  // A dark, soft-edged smudge of wind-roughened water under the ripples.
  const base = ctx.createRadialGradient(128, 128, 0, 128, 128, 126);
  base.addColorStop(0, 'rgba(8,18,26,0.55)');
  base.addColorStop(0.6, 'rgba(8,18,26,0.4)');
  base.addColorStop(1, 'rgba(8,18,26,0)');
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 1400; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * 120;
    const x = 128 + Math.cos(a) * r;
    const y = 128 + Math.sin(a) * r;
    const fade = 1 - r / 124;
    ctx.strokeStyle = `rgba(6,16,24,${0.45 * fade})`;
    ctx.lineWidth = 0.8 + Math.random();
    ctx.beginPath();
    const l = 2 + Math.random() * 4;
    ctx.moveTo(x - l, y + (Math.random() - 0.5) * 2);
    ctx.lineTo(x + l, y + (Math.random() - 0.5) * 2);
    ctx.stroke();
  }
  rippleTex = new THREE.CanvasTexture(c);
  return rippleTex;
}

let streakTex: THREE.CanvasTexture | null = null;
function streak(): THREE.CanvasTexture {
  if (streakTex) return streakTex;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 16;
  const ctx = c.getContext('2d')!;
  // A wisp of spray: bright in the middle, fading out at both ends and both edges.
  const img = ctx.createImageData(64, 16);
  for (let y = 0; y < 16; y++) {
    for (let x = 0; x < 64; x++) {
      const along = Math.sin((x / 63) * Math.PI) ** 1.5;
      const across = Math.max(0, 1 - Math.abs(y - 7.5) / 4) ** 2;
      const i = (y * 64 + x) * 4;
      img.data[i] = img.data[i + 1] = img.data[i + 2] = 255;
      img.data[i + 3] = Math.round(220 * along * across);
    }
  }
  ctx.putImageData(img, 0, 0);
  streakTex = new THREE.CanvasTexture(c);
  return streakTex;
}

let puffTex: THREE.CanvasTexture | null = null;
function puff(): THREE.CanvasTexture {
  if (puffTex) return puffTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.4)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  puffTex = new THREE.CanvasTexture(c);
  return puffTex;
}

export class WindSea {
  private zones: GustZone[] = [];
  private gust: Gust | null = null;
  private next = 0;
  private warned = false;
  /** The dark ruffled patch: many small flat pieces, each riding its own bit of swell. */
  private patch: THREE.Mesh[] = [];
  private spray: THREE.Mesh[] = [];
  /** Spume torn off the wave tops along the front of the gust: what you see coming. */
  private spume: THREE.Sprite[] = [];
  /** Where the dark patch is now, map px (it races toward the boat, then past it). */
  private px = 0;
  private py = 0;

  load(leg: LegData, add: (o: THREE.Object3D) => void): void {
    this.zones = leg.hazards.filter((h): h is GustZone => h.kind === 'gust');
    this.patch = [];
    this.spray = [];
    this.spume = [];
    if (this.zones.length) {
      for (let i = 0; i < 44; i++) {
        const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff(), color: 0xe4eaee, transparent: true, opacity: 0, depthWrite: false }));
        sp.userData = { across: (i / 43 - 0.5) * 130 + (Math.random() - 0.5) * 4, along: (Math.random() - 0.5) * 14, h: 0.4 + Math.random() * 2.2, s: 3 + Math.random() * 5, ph: Math.random() * 6 };
        sp.visible = false;
        add(sp);
        this.spume.push(sp);
      }
      const pg = new THREE.CircleGeometry(1, 20);
      for (let i = 0; i < 46; i++) {
        const m = new THREE.Mesh(pg, new THREE.MeshBasicMaterial({ map: ripples(), transparent: true, opacity: 0, depthWrite: false }));
        m.rotation.x = -Math.PI / 2;
        const a = Math.random() * Math.PI * 2;
        const r = Math.sqrt(Math.random()) * 50;
        m.userData = { ox: Math.cos(a) * r, oz: Math.sin(a) * r * 0.6, s: 9 + Math.random() * 7 };
        m.scale.setScalar(m.userData.s);
        m.visible = false;
        add(m);
        this.patch.push(m);
      }
      const geo = new THREE.PlaneGeometry(1, 0.12);
      for (let i = 0; i < 70; i++) {
        const m = new THREE.Mesh(geo, new THREE.MeshBasicMaterial({ map: streak(), transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide }));
        m.userData = { ox: (Math.random() - 0.5) * 34, oz: (Math.random() - 0.5) * 34, h: 0.3 + Math.random() * 3, ph: Math.random(), len: 1.5 + Math.random() * 2.5 };
        m.visible = false;
        add(m);
        this.spray.push(m);
      }
    }
    this.reset();
  }

  reset(): void {
    this.gust = null;
    this.next = 2;
    this.warned = false;
    for (const m of [...this.patch, ...this.spray, ...this.spume]) m.visible = false;
  }

  /** The gust blowing on the boat right now, 0..1 (for the HUD or sound), and its direction. */
  blowing(): number {
    const g = this.gust;
    if (!g || g.t < WARN) return 0;
    const k = (g.t - WARN) / BLOW;
    return Math.sin(Math.min(1, k) * Math.PI);
  }

  marks(): WindMarks {
    const g = this.gust;
    return {
      zones: this.zones.map((z) => ({ y0: z.y0, y1: z.y1 })),
      gust: g ? { x: this.px, y: this.py, dx: g.dx, dy: g.dy } : null,
    };
  }

  tick(dt: number, t: number, sea: SeaState, host: LifeHost): void {
    const on = host.sailing();
    const bp = host.pos;
    const zone = this.zones.find((z) => bp.y >= z.y0 && bp.y <= z.y1);
    if (!this.gust && on && zone && !host.sheltered?.()) {
      this.next -= dt;
      if (this.next <= 0) {
        this.next = zone.every[0] + Math.random() * (zone.every[1] - zone.every[0]);
        // Mostly across the route, from either side, so it pushes you off your line.
        // Round a whirlpool the wind blows into its eye instead.
        let a = zone.toward
          ? Math.atan2(zone.toward.y - bp.y, zone.toward.x - bp.x) + (Math.random() - 0.5) * 0.4
          : (Math.random() < 0.5 ? 0 : Math.PI) + (Math.random() - 0.5) * 1.1;
        // Wind only ever blows you sideways or back down the route (south, +y), never on
        // toward the island (stefanos): a gust with a northward lean is mirrored south.
        if (Math.sin(a) < 0) a = -a;
        this.gust = { dx: Math.cos(a), dy: Math.sin(a), strength: zone.strength * (0.75 + Math.random() * 0.4), t: 0 };
        audio.sfx('gust', { strength: 0.35, pan: -Math.cos(a) });
        if (!this.warned) {
          this.warned = true;
          host.banner(host.lookout() ? 'Lookout: squall coming! Brace for the gust!' : 'Dark water racing at you: a gust! Hold your course.', 3000);
        }
      }
    }
    const g = this.gust;
    if (!g) return;
    g.t += dt;
    // The dark patch comes in from upwind, reaches the boat as the gust starts, and runs on past.
    const run = (LEAD * 2) / (WARN + BLOW);
    const along = -LEAD + run * g.t;
    this.px = bp.x + g.dx * along;
    this.py = bp.y + g.dy * along;
    const life = g.t / (WARN + BLOW);
    const fade = Math.min(1, g.t / 0.6) * Math.min(1, (1 - life) * 4);
    {
      // Stretched along the wind and rotated to it, so the dark water reads as a band racing in.
      const c = Math.cos(Math.atan2(g.dy, g.dx));
      const sn = Math.sin(Math.atan2(g.dy, g.dx));
      for (const m of this.patch) {
        const u = m.userData as { ox: number; oz: number; s: number };
        // Offsets: ox along the wind, oz across it.
        const wx = this.px * S + u.ox * c * 0.5 - u.oz * sn * 1.6;
        const wz = this.py * S + u.ox * sn * 0.5 + u.oz * c * 1.6;
        m.visible = true;
        m.position.set(wx, waveHeight(wx, wz, t, sea) + 0.25, wz);
        m.rotation.z = -Math.atan2(g.dy, g.dx) + Math.PI / 2 + (u.s - 12) * 0.03;
        (m.material as THREE.MeshBasicMaterial).opacity = 0.85 * fade;
      }
    }
    {
      // A low wall of blown spume along the front of the gust, racing in.
      const ax = -g.dy;
      const ay = g.dx;
      for (const sp of this.spume) {
        const u = sp.userData as { across: number; along: number; h: number; s: number; ph: number };
        const wx = this.px * S + ax * u.across + g.dx * (u.along + 10);
        const wz = this.py * S + ay * u.across + g.dy * (u.along + 10);
        sp.visible = true;
        sp.position.set(wx, waveHeight(wx, wz, t, sea) + u.h + Math.sin(t * 3 + u.ph) * 0.3, wz);
        sp.scale.set(u.s * 1.6, u.s * 0.7, 1);
        (sp.material as THREE.SpriteMaterial).opacity = 0.6 * fade * (0.7 + 0.3 * Math.sin(t * 4 + u.ph));
      }
    }
    if (g.t >= WARN && g.t - dt < WARN) {
      audio.sfx('gust', { strength: 1, pan: -g.dx });
      if (on) host.shake(0.35);
    }
    const k = this.blowing();
    // Spray streaming past downwind while it blows.
    const yaw = Math.atan2(-g.dy, g.dx);
    for (const m of this.spray) {
      m.visible = k > 0.02;
      if (!m.visible) continue;
      const u = m.userData as { ox: number; oz: number; h: number; ph: number; len: number };
      const cyc = (t * 1.6 + u.ph) % 1;
      const sx = bp.x * S + u.ox + g.dx * (cyc - 0.5) * 30;
      const sz = bp.y * S + u.oz + g.dy * (cyc - 0.5) * 30;
      m.position.set(sx, waveHeight(sx, sz, t, sea) + u.h, sz);
      m.rotation.set(0, yaw, 0);
      m.scale.set(u.len, 1, 1);
      (m.material as THREE.MeshBasicMaterial).opacity = k * 0.75 * Math.sin(cyc * Math.PI);
    }
    // Between the crevice cliffs the wind can't reach you (stefanos).
    if (on && k > 0 && !host.sheltered?.()) {
      // Shoved bodily downwind (like a current), and the bow slews round.
      const push = g.strength * k;
      bp.x += g.dx * push * dt;
      bp.y += g.dy * push * dt;
      host.vel.x += g.dx * push * 0.4 * dt;
      host.vel.y += g.dy * push * 0.4 * dt;
      // The wind catches the bow and swings it toward downwind.
      const h = host.heading();
      const want = Math.atan2(g.dx, -g.dy);
      const off = Math.atan2(Math.sin(want - h), Math.cos(want - h));
      host.turn(off * 0.35 * k * dt);
    }
    if (g.t >= WARN + BLOW) {
      this.gust = null;
      for (const m of [...this.patch, ...this.spray, ...this.spume]) m.visible = false;
    }
  }
}
