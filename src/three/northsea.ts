import * as THREE from 'three';
import type { IceField, KelpBed, LegData, Waterspout } from '../data/legs';
import { audio } from './audio';
import type { LifeHost } from './creatures';
import { waveHeight, type SeaState } from './water';
import { S } from './world';

// The cold northern crossing (leg 4): drifting icebergs and growlers, waterspouts
// that wander across the route under their squall clouds, kelp beds that foul the
// oars, and a little snow in the air.
//
// Like creatures.ts this simulates in map px and draws in world metres (px * S),
// and reaches the boat only through the LifeHost main hands in.

/** What the chart needs to draw the moving ice and spouts where they are now. */
export interface NorthMarks {
  ice: { x: number; y: number; r: number }[];
  spouts: { x: number; y: number; radius: number }[];
}

interface Floe {
  x: number;
  y: number;
  r: number;
  big: boolean;
  drift: number;
  g: THREE.Group;
  phase: number;
  /** Bounds for fenced ice. */
  lo?: number;
  hi?: number;
}

interface Spout {
  h: Waterspout;
  x: number;
  y: number;
  dir: number;
  g: THREE.Group;
  columns: THREE.Mesh[];
  spray: THREE.Sprite[];
  rest: number;
  /** The boat being carried out of the spout after a fling: px/s, and seconds left. */
  fling: { vx: number; vy: number; t: number } | null;
  nextRoar: number;
  warned: boolean;
}

interface Kelp {
  h: KelpBed;
  fronds: THREE.InstancedMesh;
  bulbs: THREE.InstancedMesh;
  spots: { x: number; z: number; a: number; s: number; bulb: boolean }[];
}

/** A small seeded random generator so ice lies the same way every crossing. */
function rng(seed: number): () => number {
  let a = seed * 2654435761;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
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

// ------------------------------------------------------------------ ice

const iceMat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0, flatShading: true, emissive: 0x0d1c26 });

/**
 * An iceberg (or a growler, if small) `r` metres across at the waterline. Faceted,
 * bright white above, blue-green in the cracks and where it goes under, with a pale
 * turquoise glow of submerged ice around it.
 */
function icebergMesh(r: number, big: boolean, rand: () => number): THREE.Group {
  const g = new THREE.Group();
  const geo = new THREE.IcosahedronGeometry(1, big ? 2 : 1);
  const p = geo.attributes.position;
  // Tall and craggy for bergs (sometimes flat-topped), low and lumpy for growlers.
  const tall = big ? 0.7 + rand() * 0.6 : 0.35 + rand() * 0.2;
  const tabular = big && rand() < 0.4;
  const lean = (rand() - 0.5) * 0.5;
  const lumps = [rand() * 9, rand() * 9, rand() * 9];
  const dirKey = new Map<string, number>();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    // Same displacement for vertices that share a position, so the faces stay closed.
    const key = `${x.toFixed(3)},${y.toFixed(3)},${z.toFixed(3)}`;
    let n = dirKey.get(key);
    if (n === undefined) {
      n = 0.72 + 0.28 * (0.5 + 0.5 * Math.sin(x * 4.1 + lumps[0]) * Math.cos(z * 3.7 + lumps[1]) + 0.25 * Math.sin(y * 5.3 + lumps[2])) + (rand() - 0.5) * 0.18;
      dirKey.set(key, n);
    }
    let ny = y * n;
    if (ny > 0) {
      ny *= tall * 1.6;
      if (tabular) ny = Math.min(ny, tall * 1.05);
    } else ny *= 0.55;
    p.setXYZ(i, x * n * (1 + (ny > 0 ? lean * ny * 0.3 : 0)), ny, z * n);
  }
  geo.scale(r, r, r);
  // Colour by height: deep blue-green under the water, white on top, bluer in the hollows.
  const cols: number[] = [];
  const under = new THREE.Color(0x2f8a9a);
  const low = new THREE.Color(0x9fd2e0);
  const top = new THREE.Color(0xf4fbff);
  const tmp = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i) / r;
    if (y < 0) tmp.copy(under).lerp(low, Math.max(0, 1 + y * 2.2));
    else tmp.copy(low).lerp(top, THREE.MathUtils.smoothstep(y, 0.02, 0.35));
    // Streaks of old blue ice through the berg.
    if (Math.sin(p.getX(i) * 1.7 / r + p.getY(i) * 3.1 / r) > 0.86) tmp.lerp(new THREE.Color(0x6fb0d0), 0.55);
    cols.push(tmp.r, tmp.g, tmp.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  const geoFlat = geo.toNonIndexed();
  geoFlat.computeVertexNormals();
  const berg = new THREE.Mesh(geoFlat, iceMat);
  berg.castShadow = true;
  berg.receiveShadow = true;
  berg.name = 'berg';
  g.add(berg);
  // Turquoise ice seen through the water round its foot.
  const halo = new THREE.Mesh(
    new THREE.CircleGeometry(r * 1.45, 32),
    new THREE.MeshBasicMaterial({ map: puff(), color: 0x5ec8d4, transparent: true, opacity: 0.45, depthWrite: false }),
  );
  halo.rotation.x = -Math.PI / 2;
  halo.position.y = 0.04;
  g.add(halo);
  // Surf breaking round its waterline.
  const foam = new THREE.Mesh(
    new THREE.RingGeometry(r * 0.95, r * 1.25, 36),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.4, depthWrite: false }),
  );
  foam.rotation.x = -Math.PI / 2;
  foam.name = 'foam';
  g.add(foam);
  return g;
}

// ------------------------------------------------------------------ waterspout

let streakTex: THREE.CanvasTexture | null = null;
/** Vertical streaks of spray, tiling round the column. */
function streaks(): THREE.CanvasTexture {
  if (streakTex) return streakTex;
  const c = document.createElement('canvas');
  c.width = 128;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgba(255,255,255,0.18)';
  ctx.fillRect(0, 0, 128, 256);
  for (let i = 0; i < 70; i++) {
    const x = Math.random() * 128;
    const w = 1 + Math.random() * 5;
    const a = 0.15 + Math.random() * 0.5;
    const grd = ctx.createLinearGradient(0, 0, 0, 256);
    grd.addColorStop(0, `rgba(255,255,255,0)`);
    grd.addColorStop(0.3 + Math.random() * 0.3, `rgba(255,255,255,${a})`);
    grd.addColorStop(1, `rgba(255,255,255,0)`);
    ctx.fillStyle = grd;
    // Slanted, so the column seems to twist as the texture scrolls.
    ctx.save();
    ctx.translate(x, 0);
    ctx.transform(1, 0, -0.35, 1, 0, 0);
    ctx.fillRect(0, 0, w, 256);
    ctx.restore();
  }
  streakTex = new THREE.CanvasTexture(c);
  streakTex.wrapS = streakTex.wrapT = THREE.RepeatWrapping;
  return streakTex;
}

const SPOUT_H = 75;

function spoutMesh(): { g: THREE.Group; columns: THREE.Mesh[]; spray: THREE.Sprite[] } {
  const g = new THREE.Group();
  const columns: THREE.Mesh[] = [];
  // Two nested funnels, narrow at the sea and flaring into the cloud, bent like a rope.
  for (const [base, topR, op, col] of [[1.6, 9, 0.7, 0xb9c3c8], [2.6, 12, 0.42, 0x9aa6ad]] as const) {
    const geo = new THREE.CylinderGeometry(topR, base, SPOUT_H, 28, 40, true);
    geo.translate(0, SPOUT_H / 2, 0);
    const p = geo.attributes.position;
    for (let i = 0; i < p.count; i++) {
      const y = p.getY(i);
      const k = y / SPOUT_H;
      // Flare sharply near the cloud base; a lazy S-bend along the height.
      const flare = 1 + Math.pow(k, 4) * 1.6;
      p.setX(i, p.getX(i) * flare + Math.sin(k * 3.4) * 6 * k);
      p.setZ(i, p.getZ(i) * flare + Math.sin(k * 2.2 + 1) * 3 * k);
    }
    geo.computeVertexNormals();
    const tex = streaks().clone();
    tex.needsUpdate = true;
    tex.repeat.set(3, 1);
    const m = new THREE.Mesh(
      geo,
      new THREE.MeshStandardMaterial({ map: tex, alphaMap: tex, color: col, transparent: true, opacity: op, side: THREE.DoubleSide, depthWrite: false, roughness: 0.9 }),
    );
    columns.push(m);
    g.add(m);
  }
  // The squall cloud it hangs from: a dark, lumpy lid.
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    const d = i === 0 ? 0 : 10 + Math.random() * 26;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff(), color: 0x4a545c, transparent: true, opacity: 0.85, depthWrite: false, fog: true }));
    s.scale.setScalar(30 + Math.random() * 26);
    s.position.set(Math.cos(a) * d + 5, SPOUT_H + 4 + Math.random() * 8, Math.sin(a) * d + 2);
    g.add(s);
  }
  // A skirt of spray whirling round its foot.
  const spray: THREE.Sprite[] = [];
  for (let i = 0; i < 26; i++) {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff(), color: 0xf2f6f8, transparent: true, opacity: 0.7, depthWrite: false }));
    s.userData = { a: Math.random() * Math.PI * 2, r: 3 + Math.random() * 9, y: Math.random() * 6, s: 4 + Math.random() * 6 };
    spray.push(s);
    g.add(s);
  }
  // The darker, stirred-up water under it.
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(2, 18, 40),
    new THREE.MeshBasicMaterial({ color: 0xe8eef0, transparent: true, opacity: 0.25, depthWrite: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.3;
  ring.name = 'skirt';
  g.add(ring);
  return { g, columns, spray };
}

// ------------------------------------------------------------------ kelp

let frondTex: THREE.CanvasTexture | null = null;
/** A floating kelp blade: olive-brown, ruffled at the edges. */
function kelpTexture(): THREE.CanvasTexture {
  if (frondTex) return frondTex;
  const c = document.createElement('canvas');
  c.width = 32;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.clearRect(0, 0, 32, 128);
  ctx.beginPath();
  ctx.moveTo(16, 0);
  for (let y = 0; y <= 128; y += 8) ctx.lineTo(16 + 11 * Math.sin((y / 128) * Math.PI) + (y % 16 ? 2 : -2), y);
  for (let y = 128; y >= 0; y -= 8) ctx.lineTo(16 - 11 * Math.sin((y / 128) * Math.PI) - (y % 16 ? 2 : -2), y);
  ctx.closePath();
  const grd = ctx.createLinearGradient(0, 0, 32, 0);
  grd.addColorStop(0, '#2a260c');
  grd.addColorStop(0.5, '#54491a');
  grd.addColorStop(1, '#2a260c');
  ctx.fillStyle = grd;
  ctx.fill();
  ctx.strokeStyle = 'rgba(30,26,8,0.8)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(16, 0);
  ctx.lineTo(16, 128);
  ctx.stroke();
  frondTex = new THREE.CanvasTexture(c);
  frondTex.colorSpace = THREE.SRGBColorSpace;
  return frondTex;
}

function kelpBed(h: KelpBed): Kelp {
  const area = Math.PI * h.rx * h.ry * S * S;
  const n = Math.min(2400, Math.round(area / 5));
  const spots: Kelp['spots'] = [];
  const rand = rng(Math.round(h.x + h.y));
  for (let i = 0; i < n; i++) {
    // Denser in the middle of the bed, thinning out at its edge.
    const a = rand() * Math.PI * 2;
    const d = Math.sqrt(rand()) * (rand() < 0.75 ? 0.85 : 1.05);
    spots.push({ x: (h.x + Math.cos(a) * d * h.rx) * S, z: (h.y + Math.sin(a) * d * h.ry) * S, a: rand() * Math.PI * 2, s: 0.7 + rand() * 0.8, bulb: rand() < 0.18 });
  }
  const blade = new THREE.PlaneGeometry(0.55, 2.4);
  blade.rotateX(-Math.PI / 2);
  const fronds = new THREE.InstancedMesh(blade, new THREE.MeshStandardMaterial({ map: kelpTexture(), color: h.weed ? new THREE.Color(2.2, 1.55, 0.45) : 0x8c8060, alphaTest: 0.35, side: THREE.DoubleSide, roughness: 1, metalness: 0, envMapIntensity: 0.15 }), n);
  const bulbs = new THREE.InstancedMesh(new THREE.SphereGeometry(0.22, 8, 6), new THREE.MeshStandardMaterial({ color: h.weed ? 0x9a7018 : 0x4a4010, roughness: 0.5, envMapIntensity: 0.3 }), spots.filter((s) => s.bulb).length);
  fronds.frustumCulled = false;
  bulbs.frustumCulled = false;
  return { h, fronds, bulbs, spots };
}

// ------------------------------------------------------------------ the sea

/** Pull radius fraction that is the spout's foot: in there the boat is lifted and flung. */
const SPOUT_CORE = 0.2;
/** A fling carries the boat about FLING_SPEED * FLING_T / 2 px clear of the spout. */
const FLING_SPEED = 220;
const FLING_T = 1.4;
/** A hunting spout's throw toward a whirlpool carries about 260 px. */
const TOSS_SPEED = 370;

export class NorthSea {
  private floes: Floe[] = [];
  private spouts: Spout[] = [];
  private kelp: Kelp[] = [];
  private width = 1000;
  private iceBump = 0;
  private iceWarned = new Set<IceField>();
  private fields: IceField[] = [];
  private inKelp = false;
  private snow: THREE.Points | null = null;
  private m = new THREE.Matrix4();
  private q = new THREE.Quaternion();
  private v = new THREE.Vector3();
  private sc = new THREE.Vector3();
  private up = new THREE.Vector3(0, 1, 0);

  /** Build this leg's ice, spouts and kelp. Returns foam rings for main to bob with the swell. */
  load(leg: LegData, add: (o: THREE.Object3D) => void): THREE.Object3D[] {
    this.floes = [];
    this.spouts = [];
    this.kelp = [];
    this.iceWarned.clear();
    this.width = leg.width;
    this.fields = leg.hazards.filter((h): h is IceField => h.kind === 'ice');
    const foam: THREE.Object3D[] = [];
    for (const h of leg.hazards) {
      if (h.kind === 'ice') {
        const rand = rng(h.seed);
        const placed: { x: number; y: number; r: number }[] = [];
        for (let i = 0; i < h.count; i++) {
          const big = h.glacier || i % 3 === 0;
          const k = h.glacier ? (h.size ?? 1) : 1;
          const r = h.glacier ? (55 + rand() * 50) * k : big ? 22 + rand() * 18 : 7 + rand() * 7;
          const gap = h.glacier ? 80 * Math.sqrt(k) : 34;
          // Keep a gap between pieces so there is always a way through, if a narrow one.
          let x = 0;
          let y = 0;
          for (let tries = 0; tries < 30; tries++) {
            x = (h.x0 ?? 0) + rand() * ((h.x1 ?? leg.width) - (h.x0 ?? 0));
            y = h.y0 + r + rand() * (h.y1 - h.y0 - 2 * r);
            if (placed.every((p) => Math.hypot(p.x - x, p.y - y) > p.r + r + gap)) break;
          }
          placed.push({ x, y, r });
          const g = icebergMesh(r * S, big, rand);
          g.rotation.y = rand() * Math.PI * 2;
          g.position.set(x * S, 0, y * S);
          add(g);
          const f = g.getObjectByName('foam');
          if (f) foam.push(f);
          this.floes.push({ x, y, r, big, drift: h.drift * (big ? 0.8 : 1.15), g, phase: rand() * 6, lo: h.x0, hi: h.x1 });
        }
      } else if (h.kind === 'spout') {
        const art = spoutMesh();
        art.g.position.set(h.x * S, 0, h.y * S);
        add(art.g);
        this.spouts.push({ h, x: h.x, y: h.y, dir: Math.sign(h.speed) || 1, g: art.g, columns: art.columns, spray: art.spray, rest: 0, fling: null, nextRoar: 0, warned: false });
      } else if (h.kind === 'kelp') {
        const k = kelpBed(h);
        add(k.fronds);
        add(k.bulbs);
        this.kelp.push(k);
      }
    }
    if (leg.cold) {
      this.snow ??= snowFlakes();
      add(this.snow);
    }
    // Lay the kelp out once, flat, so it shows before the first update.
    for (const k of this.kelp) this.layKelp(k, 0, undefined);
    return foam;
  }

  reset(): void {
    this.iceBump = 0;
    this.inKelp = false;
    this.iceWarned.clear();
    for (const s of this.spouts) {
      s.x = s.h.x;
      s.dir = Math.sign(s.h.speed) || 1;
      s.rest = 0;
      s.fling = null;
      s.warned = false;
    }
  }

  /** Ice is solid and it moves: main bumps the boat off it like rock. */
  rocks(): { x: number; y: number; r: number }[] {
    return this.floes;
  }

  marks(): NorthMarks {
    return {
      ice: this.floes.map((f) => ({ x: f.x, y: f.y, r: f.r })),
      spouts: this.spouts.map((s) => ({ x: s.x, y: s.y, radius: s.h.radius })),
    };
  }

  /** How deep in kelp (0 clear water .. 1 thick weed) a point is. */
  kelpAt(x: number, y: number): number {
    let best = 0;
    for (const k of this.kelp) {
      const dx = (x - k.h.x) / k.h.rx;
      const dy = (y - k.h.y) / k.h.ry;
      const d = Math.hypot(dx, dy);
      best = Math.max(best, 1 - THREE.MathUtils.smoothstep(d, 0.75, 1.05));
    }
    return best;
  }

  /** The boat just pulled a stroke: in the weed the oars foul and rustle. */
  stroke(x: number, y: number): void {
    const k = this.kelpAt(x, y);
    if (k > 0.2) audio.sfx('kelp', { strength: 0.4 + k * 0.6 });
  }

  tick(dt: number, t: number, sea: SeaState, host: LifeHost, camera: THREE.Camera): void {
    const on = host.sailing();
    const bp = host.pos;
    this.iceBump = Math.max(0, this.iceBump - dt);

    // ----- ice drifts, bobs and rocks a little in the swell.
    for (const f of this.floes) {
      f.x += f.drift * dt;
      // Fenced ice (in a hailstorm) drifts back and forth inside its bounds.
      if (f.lo !== undefined && f.hi !== undefined) {
        if ((f.x < f.lo && f.drift < 0) || (f.x > f.hi && f.drift > 0)) f.drift = -f.drift;
      } else {
        // Off one side of the sea and back in on the other, out of sight.
        const m = 80 + f.r;
        if (f.x < -m) f.x += this.width + 2 * m;
        else if (f.x > this.width + m) f.x -= this.width + 2 * m;
      }
      const wx = f.x * S;
      const wz = f.y * S;
      f.g.position.x = wx;
      f.g.position.z = wz;
      // Big bergs barely move with the sea; growlers ride it.
      f.g.position.y = waveHeight(wx, wz, t, sea) * (f.big ? 0.25 : 0.7) - 0.15;
      f.g.rotation.x = Math.sin(t * 0.5 + f.phase) * (f.big ? 0.015 : 0.05);
      f.g.rotation.z = Math.cos(t * 0.43 + f.phase) * (f.big ? 0.015 : 0.05);
      if (!on) continue;
      const d = Math.hypot(f.x - bp.x, f.y - bp.y);
      if (d < f.r + 9 && this.iceBump <= 0) {
        this.iceBump = 1.2;
        audio.sfx('ice', { strength: f.big ? 1 : 0.7 });
        host.shake(f.big ? 0.6 : 0.35);
        host.banner(f.big ? 'Struck an iceberg! Ice is as hard as rock.' : 'Ran into a growler. Small, but it bites.', 2000);
      }
    }
    if (on) {
      for (const f of this.floes) {
        // The first time the boat nears each ice field, a word of warning.
        const field = this.fieldOf(f);
        if (field && !this.iceWarned.has(field) && Math.abs(f.y - bp.y) < (host.lookout() ? 700 : 420) && bp.y > field.y0 - 200) {
          this.iceWarned.add(field);
          host.banner(
            field.glacier
              ? 'Glacier ice! Whole slabs of it, drifting. Do not get caught between them.'
              : host.lookout()
                ? 'Lookout: ice ahead! Bergs and growlers, drifting.'
                : 'Ice! Drifting bergs ahead. The gaps open and close.',
            3000,
          );
          audio.sfx('ice', { strength: 0.35 });
        }
      }
    }

    // ----- waterspouts wander, twist, and fling the boat.
    for (const s of this.spouts) {
      const h = s.h;
      const huntD = Math.hypot(s.x - bp.x, s.y - bp.y);
      if (h.chase && on && !s.fling && huntD < h.radius + 800) {
        // A hunting spout wanders after the boat, a little slower than she goes.
        const sp = Math.max(14, host.vel.length() * h.chase);
        s.x += ((bp.x - s.x) / (huntD || 1)) * sp * dt;
        s.y += ((bp.y - s.y) / (huntD || 1)) * sp * dt;
      } else if (h.chase) {
        // Drift back toward its post.
        s.x += (h.x - s.x) * Math.min(1, 0.05 * dt);
        s.y += (h.y - s.y) * Math.min(1, 0.05 * dt);
      } else {
        s.x += s.dir * Math.abs(h.speed) * dt;
        if (s.x > h.x1) s.dir = -1;
        else if (s.x < h.x0) s.dir = 1;
        s.y = h.y + Math.sin(t * 0.13 + h.x) * 60;
      }
      if (h.chase) {
        s.x = Math.max(h.x0, Math.min(h.x1, s.x));
        // It skirts the whirlpool rather than vanishing into it.
        if (h.tossAt && h.keepOff) {
          const ox = s.x - h.tossAt.x;
          const oy = s.y - h.tossAt.y;
          const od = Math.hypot(ox, oy) || 1;
          if (od < h.keepOff) {
            s.x = h.tossAt.x + (ox / od) * h.keepOff;
            s.y = h.tossAt.y + (oy / od) * h.keepOff;
          }
        }
      }
      s.g.position.set(s.x * S, 0, s.y * S);
      s.columns.forEach((c, i) => {
        const m = c.material as THREE.MeshStandardMaterial;
        m.map!.offset.x = t * (i ? 0.25 : 0.42);
        m.map!.offset.y = -t * (i ? 0.2 : 0.35);
        c.rotation.y = Math.sin(t * 0.3 + i) * 0.15;
      });
      for (const p of s.spray) {
        const u = p.userData as { a: number; r: number; y: number; s: number };
        u.a += dt * (2.4 - u.r * 0.12);
        u.y += dt * 2.5;
        if (u.y > 10) u.y = 0;
        p.position.set(Math.cos(u.a) * u.r, u.y, Math.sin(u.a) * u.r);
        p.scale.setScalar(u.s * (0.6 + u.y * 0.12));
        (p.material as THREE.SpriteMaterial).opacity = 0.75 * (1 - u.y / 10);
      }
      const skirt = s.g.getObjectByName('skirt');
      if (skirt) {
        skirt.rotation.z = t * 1.6;
        skirt.position.y = waveHeight(s.x * S, s.y * S, t, sea) + 0.25;
      }
      if (!on) continue;
      s.rest = Math.max(0, s.rest - dt);
      if (s.fling) {
        // Carried clear on the wind and spray, then dropped back on the sea.
        const k = s.fling.t / FLING_T;
        bp.x += s.fling.vx * k * dt;
        bp.y += s.fling.vy * k * dt;
        s.fling.t -= dt;
        if (s.fling.t <= 0) s.fling = null;
        continue;
      }
      const dx = s.x - bp.x;
      const dy = s.y - bp.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < h.radius + 600 && t > s.nextRoar) {
        s.nextRoar = t + 3;
        const rel = Math.atan2(dx, -dy) - host.heading();
        audio.sfx('spout', { pan: Math.max(-1, Math.min(1, Math.sin(rel))), strength: 0.3 + 0.9 * Math.max(0, 1 - d / (h.radius + 600)) });
      }
      if (!s.warned && d < h.radius + (host.lookout() ? 520 : 320)) {
        s.warned = true;
        host.banner(host.lookout() ? 'Lookout: waterspout! Row across its path, not into it.' : 'A waterspout! Keep clear of its foot.', 3000);
      }
      if (d < h.radius) {
        const k = 1 - d / h.radius;
        // Dragged in and swung round it, anticlockwise, harder close in.
        const pull = 11 * (0.3 + 0.7 * k);
        host.vel.x += (dx / d) * pull * dt + (dy / d) * pull * 1.1 * k * dt;
        host.vel.y += (dy / d) * pull * dt + (-dx / d) * pull * 1.1 * k * dt;
        host.turn(0.9 * k * k * dt);
        host.shake(0.15 + 0.3 * k);
        if (d < h.radius * SPOUT_CORE && s.rest <= 0) {
          s.rest = 5;
          // Lifted and spat out the far side, spinning; a hunting spout throws you at the whirlpool.
          let ax = -dx / d;
          let ay = -dy / d;
          let speed = FLING_SPEED;
          if (h.tossAt) {
            const tx = h.tossAt.x - bp.x;
            const ty = h.tossAt.y - bp.y;
            const td = Math.hypot(tx, ty) || 1;
            ax = tx / td;
            ay = ty / td;
            speed = TOSS_SPEED;
          }
          host.vel.x = ax * 20;
          host.vel.y = ay * 20;
          s.fling = { vx: ax * speed, vy: ay * speed, t: FLING_T };
          host.turn((Math.random() < 0.5 ? -1 : 1) * (1.4 + Math.random()));
          host.hit(h.tossAt ? 'The waterspout flung you toward the Maelstrom! Row for your life!' : 'The waterspout picked you up and threw you out!', 45);
          host.shake(1);
          audio.sfx('waveHit', { strength: 1 });
          host.splash(new THREE.Vector3(bp.x * S, 0.4, bp.y * S), 3);
        }
      } else if (d > h.radius + 900) s.warned = false;
    }

    // ----- kelp floats on the swell; it tells you when you row into it.
    for (const k of this.kelp) {
      const d = Math.hypot(k.h.x - bp.x, k.h.y - bp.y);
      if (d < Math.max(k.h.rx, k.h.ry) + 700) this.layKelp(k, t, sea);
    }
    const ink = this.kelpAt(bp.x, bp.y);
    if (on && ink > 0.4 && !this.inKelp) {
      this.inKelp = true;
      host.banner(this.kelp.some((k) => k.h.weed) ? 'Sargasso weed! Burst through it.' : 'Kelp! The oars foul in the weed. Burst through or row round.', 2600);
    } else if (ink < 0.05) this.inKelp = false;

    // ----- a few snowflakes drift down round the camera in the cold.
    if (this.snow?.parent) {
      this.snow.position.copy(camera.position);
      const pos = this.snow.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        let y = pos.getY(i) - 1.6 * dt;
        if (y < -14) y += 30;
        pos.setY(i, y);
        pos.setX(i, pos.getX(i) + Math.sin(t * 0.7 + i) * 0.4 * dt);
      }
      pos.needsUpdate = true;
    }
  }

  private fieldOf(f: Floe): IceField | undefined {
    return this.fields.find((h) => f.y >= h.y0 && f.y <= h.y1);
  }

  private layKelp(k: Kelp, t: number, sea: SeaState | undefined): void {
    let b = 0;
    k.spots.forEach((s, i) => {
      const y = waveHeight(s.x, s.z, t, sea) + 0.06;
      // Fronds lie on the water and sway a little with it.
      this.q.setFromAxisAngle(this.up, s.a + Math.sin(t * 0.6 + i) * 0.12);
      this.v.set(s.x, y, s.z);
      this.sc.set(s.s, 1, s.s);
      this.m.compose(this.v, this.q, this.sc);
      k.fronds.setMatrixAt(i, this.m);
      if (s.bulb) {
        this.v.y = y + 0.05;
        this.sc.set(1, 0.7, 1);
        this.m.compose(this.v, this.q, this.sc);
        k.bulbs.setMatrixAt(b++, this.m);
      }
    });
    k.fronds.instanceMatrix.needsUpdate = true;
    k.bulbs.instanceMatrix.needsUpdate = true;
  }
}

function snowFlakes(): THREE.Points {
  const n = 500;
  const pts = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    pts[i * 3] = (Math.random() - 0.5) * 60;
    pts[i * 3 + 1] = Math.random() * 30 - 14;
    pts[i * 3 + 2] = (Math.random() - 0.5) * 60;
  }
  return new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pts, 3)),
    new THREE.PointsMaterial({ color: 0xffffff, size: 0.14, map: puff(), transparent: true, opacity: 0.85, depthWrite: false }),
  );
}
