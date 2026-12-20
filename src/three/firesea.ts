import * as THREE from 'three';
import type { LegData, VentField, VolcanoBombs } from '../data/legs';
import { audio } from './audio';
import type { LifeHost } from './creatures';
import { waveHeight, type SeaState } from './water';
import { S } from './world';

// The burning sea (leg 5, to Brimstone Isle): steam vents on the sea bed that
// bubble up and then blow a column of scalding steam, and an island volcano that
// lobs glowing rocks at boats in range, each one marked first by a red ring of
// boiling water where it will land. Ash drifts down out of a brown sky.
//
// Like northsea.ts this simulates in map px and draws in world metres (px * S),
// and reaches the boat only through the LifeHost main hands in.

/** What the chart needs to draw the vents and where rocks are about to land. */
export interface FireMarks {
  vents: { x: number; y: number; radius: number; hot: boolean }[];
  targets: { x: number; y: number; r: number }[];
}

/** Seconds of bubbling (the warning) before a vent blows, and how long it blows. */
const VENT_WARN = 2.6;
const VENT_BLOW = 2.4;
/** Seconds a bomb's red ring shows before it lands; px radius that it hurts. */
const BOMB_WARN = 2.3;
const BOMB_R = 38;

interface Vent {
  x: number;
  y: number;
  radius: number;
  every: [number, number];
  /** Seconds to the next change of phase. */
  t: number;
  phase: 'quiet' | 'warn' | 'blow';
  g: THREE.Group;
  ring: THREE.Mesh;
  bubbles: THREE.Sprite[];
  steam: THREE.Sprite[];
  hitThisBlow: boolean;
  /** A geyser (leg 10) rather than a volcanic vent: same warning and blow, cleaner water. */
  geyser: boolean;
}

interface Bomb {
  x: number;
  y: number;
  t: number;
  ring: THREE.Mesh;
  rock: THREE.Mesh;
  from: THREE.Vector3;
  trail: THREE.Sprite[];
}

let puffTex: THREE.CanvasTexture | null = null;
function puff(): THREE.CanvasTexture {
  if (puffTex) return puffTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.45)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  puffTex = new THREE.CanvasTexture(c);
  return puffTex;
}

function sprite(colour: number, opacity: number): THREE.Sprite {
  return new THREE.Sprite(new THREE.SpriteMaterial({ map: puff(), color: colour, transparent: true, opacity, depthWrite: false }));
}

/** A ring on the water: foam for a vent, a red boil for a bomb. */
function ringMesh(r: number, colour: number, glow: boolean): THREE.Mesh {
  const m = new THREE.Mesh(
    new THREE.RingGeometry(r * 0.95, r, 96),
    new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0, depthWrite: false, side: THREE.DoubleSide, blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending }),
  );
  m.rotation.x = -Math.PI / 2;
  return m;
}

export class FireSea {
  private vents: Vent[] = [];
  private bombs: Bomb[] = [];
  private zones: VolcanoBombs[] = [];
  private nextBomb = 0;
  private ventWarned = false;
  private bombWarned = false;
  private volcano = new THREE.Vector3();
  private ash: THREE.Points | null = null;
  private add: (o: THREE.Object3D) => void = () => undefined;
  private scene: THREE.Object3D | null = null;
  private bombGeo = new THREE.IcosahedronGeometry(1, 1);
  private bombMat = new THREE.MeshStandardMaterial({ color: 0x2a2220, emissive: 0xff5a18, emissiveIntensity: 1.6, roughness: 0.9, flatShading: true });

  /** Build this leg's vents and ash, and note where the volcano stands. */
  load(leg: LegData, add: (o: THREE.Object3D) => void, scene: THREE.Object3D): void {
    for (const b of this.bombs) this.dropBomb(b);
    this.vents = [];
    this.bombs = [];
    this.add = add;
    this.scene = scene;
    this.zones = leg.hazards.filter((h): h is VolcanoBombs => h.kind === 'bombs');
    this.ventWarned = false;
    this.bombWarned = false;
    // The volcano's crater sits over the island, high up.
    this.volcano.set((leg.island.x + 360) * S, 40, (leg.island.y + 150) * S);
    for (const h of leg.hazards) {
      if (h.kind !== 'vent') continue;
      for (const v of (h as VentField).vents) this.vents.push(this.makeVent(v.x, v.y, v.r ?? h.radius, h.every, !!(h as VentField).geyser));
    }
    this.ash = null;
    if (leg.ash) {
      this.ash = ashFall();
      add(this.ash);
    }
    this.reset();
  }

  private makeVent(x: number, y: number, radius: number, every: [number, number], geyser = false): Vent {
    const g = new THREE.Group();
    g.position.set(x * S, 0, y * S);
    // A pale, sulphur-stained patch of water marks the vent even when it sleeps.
    const stain = new THREE.Mesh(
      new THREE.CircleGeometry(radius * S * 0.9, 40),
      new THREE.MeshBasicMaterial({ map: puff(), color: geyser ? 0xd8eef4 : 0xc9c27a, transparent: true, opacity: 0.28, depthWrite: false }),
    );
    stain.rotation.x = -Math.PI / 2;
    stain.position.y = 0.08;
    g.add(stain);
    const ring = ringMesh(radius * S, 0xf2f0dc, false);
    ring.position.y = 0.12;
    g.add(ring);
    const bubbles: THREE.Sprite[] = [];
    for (let i = 0; i < 34; i++) {
      const b = sprite(0xf4f6f0, 0);
      b.userData = { a: Math.random() * Math.PI * 2, r: Math.random() * radius * S * 0.8, ph: Math.random() };
      g.add(b);
      bubbles.push(b);
    }
    const steam: THREE.Sprite[] = [];
    for (let i = 0; i < 40; i++) {
      const s = sprite(0xf2f2ee, 0);
      s.userData = { a: Math.random() * Math.PI * 2, r: Math.random() * radius * S * 0.45, ph: i / 40 };
      g.add(s);
      steam.push(s);
    }
    this.add(g);
    return { x, y, radius, every, t: 0, phase: 'quiet', g, ring, bubbles, steam, hitThisBlow: false, geyser };
  }

  reset(): void {
    for (const v of this.vents) {
      v.phase = 'quiet';
      v.t = v.every[0] + Math.random() * (v.every[1] - v.every[0]);
      v.hitThisBlow = false;
    }
    for (const b of this.bombs) this.dropBomb(b);
    this.bombs = [];
    this.nextBomb = 3;
  }

  marks(): FireMarks {
    return {
      vents: this.vents.map((v) => ({ x: v.x, y: v.y, radius: v.radius, hot: v.phase !== 'quiet' })),
      targets: this.bombs.map((b) => ({ x: b.x, y: b.y, r: BOMB_R })),
    };
  }

  tick(dt: number, t: number, sea: SeaState, host: LifeHost, camera: THREE.Camera): void {
    const on = host.sailing();
    const bp = host.pos;

    // ----- steam vents: quiet, then bubbling (the warning), then a column of steam.
    for (const v of this.vents) {
      v.t -= dt;
      if (v.t <= 0) {
        if (v.phase === 'quiet') {
          v.phase = 'warn';
          v.t = VENT_WARN;
          const d = Math.hypot(v.x - bp.x, v.y - bp.y);
          if (on && d < v.radius + 420) {
            audio.sfx('vent', { strength: 0.25 + 0.5 * Math.max(0, 1 - d / (v.radius + 420)) });
            if (!this.ventWarned) {
              this.ventWarned = true;
              host.banner(v.geyser ? (host.lookout() ? 'Lookout: a geyser is about to blow! Pull clear!' : 'The sea is boiling up from below! A geyser! Get clear!') : host.lookout() ? 'Lookout: a vent is about to blow! Pull clear!' : 'The water is boiling! Get clear!', 2800);
            }
          }
        } else if (v.phase === 'warn') {
          v.phase = 'blow';
          v.t = VENT_BLOW;
          v.hitThisBlow = false;
          const d = Math.hypot(v.x - bp.x, v.y - bp.y);
          if (d < v.radius + 700) audio.sfx('vent', { strength: 0.6 + 0.6 * Math.max(0, 1 - d / (v.radius + 700)) });
        } else {
          v.phase = 'quiet';
          v.t = v.every[0] + Math.random() * (v.every[1] - v.every[0]);
        }
      }
      const near = Math.hypot(v.x - bp.x, v.y - bp.y) < v.radius + 900;
      v.g.visible = near;
      if (!near) continue;
      const sy = waveHeight(v.x * S, v.y * S, t, sea);
      // The ring of foam tightens as the vent gets ready to blow.
      const ringMat = v.ring.material as THREE.MeshBasicMaterial;
      const k = v.phase === 'warn' ? 1 - v.t / VENT_WARN : 0;
      ringMat.opacity = v.phase === 'warn' ? 0.2 + 0.3 * Math.abs(Math.sin(t * 7)) : v.phase === 'blow' ? 0.4 : 0;
      v.ring.scale.setScalar(v.phase === 'warn' ? 1.15 - 0.2 * k : 1);
      v.ring.position.y = sy + 0.12;
      for (const b of v.bubbles) {
        const u = b.userData as { a: number; r: number; ph: number };
        const cyc = (t * (v.phase === 'quiet' ? 0.6 : 2.2) + u.ph) % 1;
        b.position.set(Math.cos(u.a) * u.r, sy + cyc * 0.6, Math.sin(u.a) * u.r);
        b.scale.setScalar(0.8 + cyc * (v.phase === 'quiet' ? 0.8 : 2.6));
        (b.material as THREE.SpriteMaterial).opacity = (v.phase === 'quiet' ? 0.2 : 0.75) * (1 - cyc);
      }
      // The blow: a roaring white column, spray hanging round its foot.
      const blowK = v.phase === 'blow' ? Math.min(1, (VENT_BLOW - v.t) * 4) * Math.min(1, v.t * 2) : 0;
      for (const s of v.steam) {
        const u = s.userData as { a: number; r: number; ph: number };
        const cyc = (t * 1.1 + u.ph) % 1;
        const h = cyc * 38;
        s.position.set(Math.cos(u.a) * u.r * (1 + cyc * 1.5), sy + h, Math.sin(u.a) * u.r * (1 + cyc * 1.5));
        s.scale.setScalar(4 + cyc * 12);
        (s.material as THREE.SpriteMaterial).opacity = blowK * 0.9 * (1 - cyc * 0.75) + (v.phase === 'quiet' ? 0.05 * (1 - cyc) : 0);
      }
      if (!on || v.phase !== 'blow' || v.hitThisBlow) continue;
      const dx = bp.x - v.x;
      const dy = bp.y - v.y;
      const d = Math.hypot(dx, dy) || 1;
      if (d < v.radius) {
        v.hitThisBlow = true;
        // Scalded and heaved off the top of the blow.
        host.vel.x += (dx / d) * 60;
        host.vel.y += (dy / d) * 60;
        host.hit(v.geyser ? 'The geyser blew right under you! It threw the boat up and split a plank.' : 'The vent blew right under you! Scalding steam split a plank.', 40);
        host.shake(0.8);
        host.splash(new THREE.Vector3(bp.x * S, 0.4, bp.y * S), 2.5);
      }
    }

    // ----- the volcano throws rocks at boats in range, each marked by a red boil first.
    const zone = this.zones.find((z) => bp.y >= z.y0 && bp.y <= z.y1);
    if (on && zone) {
      this.nextBomb -= dt;
      if (this.nextBomb <= 0) {
        this.nextBomb = zone.every[0] + Math.random() * (zone.every[1] - zone.every[0]);
        // Aimed where you're heading, give or take: keep rowing and it misses.
        const lead = 1.6;
        const tx = bp.x + host.vel.x * lead + (Math.random() - 0.5) * 120;
        const ty = bp.y + host.vel.y * lead + (Math.random() - 0.5) * 120;
        this.launch(tx, ty);
        if (!this.bombWarned) {
          this.bombWarned = true;
          host.banner('Falling rocks! Keep clear of the red rings.', 3000);
        }
      }
    }
    for (let i = this.bombs.length - 1; i >= 0; i--) {
      const b = this.bombs[i];
      b.t -= dt;
      const k = 1 - b.t / BOMB_WARN;
      const sy = waveHeight(b.x * S, b.y * S, t, sea);
      const ringMat = b.ring.material as THREE.MeshBasicMaterial;
      ringMat.opacity = 0.2 + 0.35 * k + 0.1 * Math.sin(t * 14);
      b.ring.scale.setScalar(1.25 - 0.25 * k);
      b.ring.position.set(b.x * S, sy + 0.15, b.y * S);
      // The rock arcs down out of the sky from the crater.
      const to = new THREE.Vector3(b.x * S, sy, b.y * S);
      const p = b.from.clone().lerp(to, k);
      p.y += Math.sin(k * Math.PI) * 30;
      b.rock.position.copy(p);
      b.rock.rotation.x += dt * 4;
      b.rock.visible = k > 0.15;
      b.trail.forEach((s, j) => {
        const kk = Math.max(0, k - j * 0.035);
        const q = b.from.clone().lerp(to, kk);
        q.y += Math.sin(kk * Math.PI) * 30;
        s.position.copy(q);
        (s.material as THREE.SpriteMaterial).opacity = b.rock.visible ? 0.45 * (1 - j / b.trail.length) : 0;
      });
      if (b.t > 0) continue;
      // Splash down: a burst of steam and spray, and a plank if you were under it.
      const d = Math.hypot(b.x - bp.x, b.y - bp.y);
      audio.sfx('bomb', { strength: Math.max(0.15, 1 - d / 900) });
      host.splash(new THREE.Vector3(b.x * S, 0.4, b.y * S), 2.2);
      if (on && d < BOMB_R) {
        host.hit('A burning rock from the volcano smashed into the boat!', 35);
        host.shake(0.9);
      } else if (d < 160) host.shake(0.3);
      this.dropBomb(b);
      this.bombs.splice(i, 1);
    }

    // ----- ash drifting down round the camera.
    if (this.ash?.parent) {
      this.ash.position.copy(camera.position);
      const pos = this.ash.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        let y = pos.getY(i) - 0.9 * dt;
        if (y < -14) y += 30;
        pos.setY(i, y);
        pos.setX(i, pos.getX(i) + Math.sin(t * 0.5 + i) * 0.3 * dt);
      }
      pos.needsUpdate = true;
    }
  }

  private launch(x: number, y: number): void {
    const ring = ringMesh(BOMB_R * S, 0xff4a1a, true);
    const rock = new THREE.Mesh(this.bombGeo, this.bombMat);
    rock.scale.setScalar(1.1);
    const trail: THREE.Sprite[] = [];
    for (let i = 0; i < 10; i++) {
      const s = sprite(0x4a4440, 0);
      s.scale.setScalar(1.6 + i * 0.35);
      trail.push(s);
    }
    for (const o of [ring, rock, ...trail]) this.scene?.add(o);
    this.bombs.push({ x, y, t: BOMB_WARN, ring, rock, from: this.volcano.clone(), trail });
    audio.sfx('bomb', { strength: 0.15 });
  }

  private dropBomb(b: Bomb): void {
    for (const o of [b.ring, b.rock, ...b.trail]) o.parent?.remove(o);
    b.ring.geometry.dispose();
    (b.ring.material as THREE.Material).dispose();
    for (const s of b.trail) s.material.dispose();
  }
}

function ashFall(): THREE.Points {
  const n = 420;
  const pts = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) {
    pts[i * 3] = (Math.random() - 0.5) * 60;
    pts[i * 3 + 1] = Math.random() * 30 - 14;
    pts[i * 3 + 2] = (Math.random() - 0.5) * 60;
  }
  return new THREE.Points(
    new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pts, 3)),
    new THREE.PointsMaterial({ color: 0x6a625a, size: 0.12, map: puff(), transparent: true, opacity: 0.8, depthWrite: false }),
  );
}
