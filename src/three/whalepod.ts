import * as THREE from 'three';
import type { LegData, WhalePodDeep } from '../data/legs';
import { audio } from './audio';
import type { LifeHost } from './creatures';
import { waveHeight, type SeaState } from './water';
import { S } from './world';

// A pod of great whales cruising just under the surface (leg 10; stefanos: "under water.
// you can see them. they are moving. if you hit them you take damage. they don't try to
// hit you"). Unlike the breaching whale (creatures.ts), these never come up and never
// come for you: five huge dark shapes swim slowly together across the sea, flukes
// beating, and you see them down through the water. They are a moving reef: steer
// round them or wait for them to pass. Run into one and it costs a plank.
//
// The sea surface is opaque, so (like the giant squid in leviathan.ts) each whale is a
// soft dark silhouette laid on the water and following the waves, with a murky halo.
// Simulates in map px, draws in world metres (px * S).

/** What the chart needs: where each whale is right now. */
export interface WhalePodMarks {
  whales: { x: number; y: number; dx: number; dy: number }[];
}

/** Whale length in px (about 16 m). */
const LEN = 64;
/** Half-width of the body for collisions, px. */
const BODY = 13;
/** How close the boat's centre may come to a whale's spine before it strikes, px. */
const HIT = BODY + 12;
/** Seconds before the same whale can cost you another plank. */
const COOLDOWN = 4;

let whaleTex: THREE.CanvasTexture | null = null;
/** Top-down humpback: long body, long pectoral fins, broad flukes. Nose at +y of the canvas top. */
function whaleTexture(): THREE.CanvasTexture {
  if (whaleTex) return whaleTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.filter = 'blur(3px)';
  ctx.fillStyle = 'rgba(96,140,150,0.95)';
  // Body: a long teardrop, head at the top.
  ctx.beginPath();
  ctx.moveTo(64, 14);
  ctx.bezierCurveTo(96, 20, 100, 90, 90, 140);
  ctx.bezierCurveTo(82, 180, 70, 205, 66, 218);
  ctx.lineTo(62, 218);
  ctx.bezierCurveTo(58, 205, 46, 180, 38, 140);
  ctx.bezierCurveTo(28, 90, 32, 20, 64, 14);
  ctx.fill();
  // Long pectoral fins, swept back.
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(64 + side * 22, 70);
    ctx.quadraticCurveTo(64 + side * 56, 100, 64 + side * 60, 140);
    ctx.quadraticCurveTo(64 + side * 44, 112, 64 + side * 24, 92);
    ctx.fill();
  }
  // Flukes.
  ctx.beginPath();
  ctx.moveTo(64, 212);
  ctx.quadraticCurveTo(30, 226, 14, 246);
  ctx.quadraticCurveTo(44, 240, 64, 232);
  ctx.quadraticCurveTo(84, 240, 114, 246);
  ctx.quadraticCurveTo(98, 226, 64, 212);
  ctx.fill();
  // Pale knobbles and fin edges catching the light from above.
  ctx.filter = 'blur(2px)';
  ctx.fillStyle = 'rgba(190,215,220,0.45)';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.ellipse(64 + side * 50, 120, 5, 14, side * 0.5, 0, Math.PI * 2);
    ctx.fill();
  }
  whaleTex = new THREE.CanvasTexture(c);
  return whaleTex;
}

let haloTex: THREE.CanvasTexture | null = null;
function haloTexture(): THREE.CanvasTexture {
  if (haloTex) return haloTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  g.addColorStop(0, 'rgba(255,255,255,0.9)');
  g.addColorStop(0.6, 'rgba(255,255,255,0.35)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  haloTex = new THREE.CanvasTexture(c);
  return haloTex;
}

interface Whale {
  /** Place in the pod, px: across (ox) and along (oy) its line of travel. */
  ox: number;
  oy: number;
  phase: number;
  x: number;
  y: number;
  cool: number;
  body: THREE.Mesh;
  halo: THREE.Mesh;
}

interface Pod {
  h: WhalePodDeep;
  x: number;
  y: number;
  dir: number;
  /** Heading of travel, radians (0 = east). */
  ang: number;
  whales: Whale[];
  sung: boolean;
}

export class WhalePods {
  private pods: Pod[] = [];

  load(leg: LegData, add: (o: THREE.Object3D) => void): void {
    this.pods = [];
    for (const h of leg.hazards) {
      if (h.kind !== 'whalepod') continue;
      const whales: Whale[] = [];
      const n = h.count ?? 5;
      for (let i = 0; i < n; i++) {
        const bodyMat = new THREE.MeshBasicMaterial({ map: whaleTexture(), transparent: true, opacity: 0.78, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
        const body = new THREE.Mesh(new THREE.PlaneGeometry(LEN * S * 0.5, LEN * S), bodyMat);
        body.geometry.rotateX(-Math.PI / 2);
        body.renderOrder = 2;
        body.frustumCulled = false;
        const haloMat = new THREE.MeshBasicMaterial({ map: haloTexture(), color: 0x04121a, transparent: true, opacity: 0.5, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
        const halo = new THREE.Mesh(new THREE.PlaneGeometry(LEN * S * 0.9, LEN * S * 1.4), haloMat);
        halo.geometry.rotateX(-Math.PI / 2);
        halo.renderOrder = 1;
        halo.frustumCulled = false;
        add(halo);
        add(body);
        // A loose echelon: a big bull leading, the rest staggered behind and to the sides.
        const row = Math.ceil(i / 2);
        const side = i === 0 ? 0 : i % 2 ? -1 : 1;
        whales.push({ ox: side * (46 + row * 10), oy: -row * 58, phase: i * 1.7, x: 0, y: 0, cool: 0, body, halo });
      }
      this.pods.push({ h, x: 0, y: h.y, dir: 1, ang: 0, whales, sung: false });
    }
    this.reset();
  }

  reset(): void {
    for (const p of this.pods) {
      // Somewhere along its beat, a different place each crossing.
      p.dir = Math.random() < 0.5 ? -1 : 1;
      p.x = p.h.x0 + Math.random() * (p.h.x1 - p.h.x0);
      p.y = p.h.y;
      p.sung = false;
      for (const w of p.whales) w.cool = 0;
    }
  }

  marks(): WhalePodMarks {
    const whales: WhalePodMarks['whales'] = [];
    for (const p of this.pods) for (const w of p.whales) whales.push({ x: w.x, y: w.y, dx: Math.cos(p.ang), dy: Math.sin(p.ang) });
    return { whales };
  }

  tick(dt: number, t: number, sea: SeaState, host: LifeHost): void {
    if (!this.pods.length) return;
    const on = host.sailing();
    const bp = host.pos;
    for (const p of this.pods) {
      // Cruise the beat end to end, wandering a little north and south as they go.
      p.x += p.dir * p.h.speed * dt;
      if (p.x > p.h.x1) p.dir = -1;
      if (p.x < p.h.x0) p.dir = 1;
      const wander = Math.sin(t * 0.05 + p.h.y) * 0.35;
      p.y = p.h.y + Math.sin(t * 0.05 + p.h.y) * (p.h.drift ?? 220);
      const want = (p.dir > 0 ? 0 : Math.PI) + p.dir * wander;
      // Turn round gently at the ends rather than flipping.
      let da = want - p.ang;
      da = Math.atan2(Math.sin(da), Math.cos(da));
      p.ang += da * (1 - Math.exp(-0.4 * dt));
      const fx = Math.cos(p.ang);
      const fy = Math.sin(p.ang);
      const near = Math.hypot(bp.x - p.x, bp.y - p.y);
      if (on && !p.sung && near < 700) {
        p.sung = true;
        audio.sfx('whale', { strength: 0.7 });
        host.banner(host.lookout() ? 'Lookout: great whales under the water ahead! Steer clear of them!' : 'Great whales, just under the water! Steer clear of them!', 3200);
      }
      for (const w of p.whales) {
        w.cool = Math.max(0, w.cool - dt);
        // Each keeps its place in the pod, rising and dipping a little out of step.
        const sway = Math.sin(t * 0.6 + w.phase) * 6;
        w.x = p.x + fx * w.oy - fy * (w.ox + sway);
        w.y = p.y + fy * w.oy + fx * (w.ox + sway);
        const wx = w.x * S;
        const wz = w.y * S;
        const sy = waveHeight(wx, wz, t, sea);
        // Rotation: the texture's nose points to -z (map north); turn it to the travel heading.
        const yaw = -Math.atan2(fx, -fy);
        const beat = Math.sin(t * 1.1 + w.phase) * 0.05;
        w.body.position.set(wx, sy + 0.06, wz);
        w.body.rotation.set(0, yaw + beat, 0);
        w.halo.position.set(wx, sy + 0.04, wz);
        w.halo.rotation.set(0, yaw, 0);
        // A slow breathing of depth: darker as it rises, fainter as it goes down.
        const depth = 0.5 + 0.5 * Math.sin(t * 0.35 + w.phase);
        (w.body.material as THREE.MeshBasicMaterial).opacity = 0.42 + 0.28 * depth;
        if (!on || w.cool > 0) continue;
        // Distance from the boat to the whale's spine (a segment along the travel line).
        const rx = bp.x - w.x;
        const ry = bp.y - w.y;
        const along = THREE.MathUtils.clamp(rx * fx + ry * fy, -LEN * 0.45, LEN * 0.45);
        const cx = w.x + fx * along;
        const cy = w.y + fy * along;
        const d = Math.hypot(bp.x - cx, bp.y - cy);
        if (d < HIT) {
          w.cool = COOLDOWN;
          host.hit('You ran onto a whale! A plank stove in!', 24);
          host.shake(0.6);
          host.splash(new THREE.Vector3(bp.x * S, sy, bp.y * S), 0.9);
          // The whale shrugs you off: push the boat clear of its back.
          const k = (HIT + 6 - d) / (d || 1);
          bp.x += (bp.x - cx) * k;
          bp.y += (bp.y - cy) * k;
          host.vel.multiplyScalar(0.3);
        }
      }
    }
  }
}
