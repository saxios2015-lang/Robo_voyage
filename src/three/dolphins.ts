import * as THREE from 'three';
import type { DolphinPod, LegData } from '../data/legs';
import { audio } from './audio';
import type { LifeHost } from './creatures';
import { waveHeight, type SeaState } from './water';
import { S } from './world';

// A pod of dolphins (leg 10, Antillia to Frisland; stefanos: "a single pod that can hurt
// the ship"). Unlike a swordfish, which is one fish charging you, the pod is a wide
// pack of a dozen big bottlenoses porpoising together. They show up off your bow,
// leaping in a crowd, then stream across your bow at where you'll be. Keep your speed
// and course and the whole pod slams into the hull; check, sprint or turn away and they
// rush past ahead or astern. Then they swing round and come again from the other side,
// a few times, before they lose interest.
//
// Like warmsea.ts this simulates in map px, draws in world metres (px * S), and reaches
// the boat only through the LifeHost main hands in.

/** What the chart needs: the pod's waters, and the pod itself while it is running. */
export interface DolphinMarks {
  zones: { y0: number; y1: number }[];
  pod?: { x: number; y: number; r: number };
}

/** How far off (px) the pod shows itself before a run. */
const LEAD = 480;
/** Run speed, px/s: slower than a swordfish, so you see the crowd coming. */
const SPEED = 140;
/** Half-width of the pod (px). The boat inside this as it passes is struck. */
const POD_R = 52;
/** Seconds the pod mills about, leaping, before each run. */
const GATHER = 2.2;
/** Dolphins in the pod. */
const COUNT = 12;

interface Swimmer {
  g: THREE.Group;
  /** Offset in the pod, px: across and along the run. */
  ox: number;
  oy: number;
  phase: number;
  /** Seconds per leap. */
  period: number;
  wasUp: boolean;
}

function dolphinModel(): THREE.Group {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0x5d6b78, roughness: 0.32, metalness: 0.15 });
  const belly = new THREE.MeshStandardMaterial({ color: 0xd9dee2, roughness: 0.4, metalness: 0.1 });
  // Body along +z, about 2.6 m: a fat torpedo.
  const body = new THREE.Mesh(new THREE.SphereGeometry(0.34, 14, 10), skin);
  body.scale.set(1, 1, 3.8);
  g.add(body);
  const under = new THREE.Mesh(new THREE.SphereGeometry(0.3, 12, 8), belly);
  under.scale.set(0.85, 0.72, 3.4);
  under.position.y = -0.12;
  g.add(under);
  // The short beak and the melon above it.
  const beak = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.1, 0.45, 8), skin);
  beak.rotation.x = Math.PI / 2;
  beak.position.set(0, -0.06, 1.42);
  g.add(beak);
  const melon = new THREE.Mesh(new THREE.SphereGeometry(0.24, 10, 8), skin);
  melon.position.set(0, 0.05, 1.05);
  g.add(melon);
  // A hooked dorsal fin.
  const fin = new THREE.Shape();
  fin.moveTo(0, 0);
  fin.quadraticCurveTo(-0.1, 0.4, -0.42, 0.55);
  fin.quadraticCurveTo(-0.38, 0.2, -0.65, 0);
  const dorsal = new THREE.Mesh(new THREE.ShapeGeometry(fin), new THREE.MeshStandardMaterial({ color: 0x46525e, side: THREE.DoubleSide, roughness: 0.4 }));
  dorsal.rotation.y = -Math.PI / 2;
  dorsal.position.set(0, 0.28, 0.1);
  g.add(dorsal);
  // Flat flukes, side to side (unlike a fish's upright tail).
  const fluke = new THREE.Shape();
  fluke.moveTo(0, 0);
  fluke.quadraticCurveTo(0.35, -0.1, 0.55, -0.35);
  fluke.quadraticCurveTo(0.2, -0.25, 0, -0.12);
  fluke.quadraticCurveTo(-0.2, -0.25, -0.55, -0.35);
  fluke.quadraticCurveTo(-0.35, -0.1, 0, 0);
  const fm = new THREE.Mesh(new THREE.ShapeGeometry(fluke), new THREE.MeshStandardMaterial({ color: 0x46525e, side: THREE.DoubleSide, roughness: 0.4 }));
  fm.rotation.x = -Math.PI / 2;
  fm.position.z = -1.2;
  g.add(fm);
  // Big bottlenoses: you need to pick the pod out a long way off.
  g.scale.setScalar(1.6);
  g.traverse((o) => (o.castShadow = true));
  return g;
}

type Stage = 'away' | 'gather' | 'run' | 'gone';

export class Dolphins {
  private zones: DolphinPod[] = [];
  private swimmers: Swimmer[] = [];
  private stage: Stage = 'away';
  private x = 0;
  private y = 0;
  private dx = 0;
  private dy = 0;
  private left = 0;
  private wait = 0;
  private passes = 0;
  private side = 1;
  private hitDone = false;
  private closest = Infinity;
  private warned = false;
  private splashGap = 0;
  /** Your real speed over the ground (px/s), currents and rocks included, smoothed. */
  private ground = new THREE.Vector2();
  private lastPos: THREE.Vector2 | null = null;
  private add: (o: THREE.Object3D) => void = () => undefined;

  load(leg: LegData, add: (o: THREE.Object3D) => void): void {
    this.add = add;
    this.zones = leg.hazards.filter((h): h is DolphinPod => h.kind === 'dolphins');
    this.swimmers = [];
    if (this.zones.length) {
      for (let i = 0; i < COUNT; i++) {
        const g = dolphinModel();
        g.visible = false;
        this.add(g);
        // A loose crowd, packed in the middle, a few stragglers at the edges.
        const a = i * 2.39996;
        const r = Math.sqrt((i + 0.5) / COUNT) * POD_R * 0.95;
        this.swimmers.push({ g, ox: Math.cos(a) * r, oy: Math.sin(a) * r * 1.3, phase: Math.random(), period: 1.3 + Math.random() * 0.5, wasUp: false });
      }
    }
    this.reset();
  }

  reset(): void {
    for (const s of this.swimmers) s.g.visible = false;
    this.stage = 'away';
    this.passes = 0;
    this.warned = false;
    this.wait = 0;
    this.lastPos = null;
  }

  marks(): DolphinMarks {
    const live = this.stage === 'gather' || this.stage === 'run';
    return { zones: this.zones.map((z) => ({ y0: z.y0, y1: z.y1 })), pod: live ? { x: this.x, y: this.y, r: POD_R } : undefined };
  }

  tick(dt: number, t: number, sea: SeaState, host: LifeHost): void {
    if (!this.swimmers.length) return;
    const on = host.sailing();
    const bp = host.pos;
    const zone = this.zones.find((z) => bp.y >= z.y0 && bp.y <= z.y1);
    if (this.lastPos && dt > 0) {
      const k = 1 - Math.exp(-3 * dt);
      this.ground.x += ((bp.x - this.lastPos.x) / dt - this.ground.x) * k;
      this.ground.y += ((bp.y - this.lastPos.y) / dt - this.ground.y) * k;
      if (this.ground.length() > host.vel.length() + 120) this.ground.copy(host.vel);
    } else this.ground.copy(host.vel);
    this.lastPos = (this.lastPos ?? new THREE.Vector2()).copy(bp);
    if (this.stage === 'away') {
      if (!on || !zone) return;
      this.wait -= dt;
      if (this.wait <= 0 && this.passes < (zone.passes ?? 3)) this.gather(host);
      else if (this.passes >= (zone.passes ?? 3)) this.stage = 'gone';
    }
    if (this.stage === 'gone') return;
    if (this.stage === 'gather') {
      // Milling about off your beam, leaping, before they come.
      this.wait -= dt;
      this.x += -this.dx * 18 * dt;
      this.y += -this.dy * 18 * dt;
      if (this.wait <= 0) this.run(host);
    } else if (this.stage === 'run') {
      this.left -= SPEED * dt;
      this.x += this.dx * SPEED * dt;
      this.y += this.dy * SPEED * dt;
      const d = Math.hypot(bp.x - this.x, bp.y - this.y);
      if (on && !this.hitDone) {
        if (d < POD_R + 10) {
          this.hitDone = true;
          host.hit('Dolphins! The whole pod slams into the hull!', 26);
          host.shake(0.7);
          host.splash(new THREE.Vector3(bp.x * S, waveHeight(bp.x * S, bp.y * S, t, sea), bp.y * S), 1);
        }
        // Passing: ask whether they came close.
        const along = (bp.x - this.x) * this.dx + (bp.y - this.y) * this.dy;
        if (along < -POD_R && !this.hitDone) {
          this.hitDone = true;
          if (this.closest < POD_R * 2.2) host.banner('The pod streams past your bow!', 1800);
        }
        this.closest = Math.min(this.closest, d);
      }
      if (this.left < -LEAD * 0.9) {
        // Off they go, to swing round and come again from the other side.
        for (const s of this.swimmers) s.g.visible = false;
        this.passes++;
        this.side = -this.side;
        this.stage = 'away';
        this.wait = 4 + Math.random() * 3;
        if (this.passes >= (zone?.passes ?? 3)) host.banner('The dolphins lose interest and head off.', 2400);
      }
    }
    this.draw(dt, t, sea, host);
  }

  private gather(host: LifeHost): void {
    const h = host.heading();
    // Off the bow, to one side, so you always see them gather before they come.
    const a = h + this.side * (0.35 + Math.random() * 0.2);
    this.x = host.pos.x + Math.sin(a) * LEAD;
    this.y = host.pos.y - Math.cos(a) * LEAD;
    const len = Math.hypot(host.pos.x - this.x, host.pos.y - this.y) || 1;
    this.dx = (host.pos.x - this.x) / len;
    this.dy = (host.pos.y - this.y) / len;
    this.stage = 'gather';
    this.wait = GATHER;
    for (const s of this.swimmers) s.g.visible = true;
    audio.sfx('dolphin', { strength: 0.8, pan: this.side });
    if (!this.warned) {
      this.warned = true;
      host.banner(host.lookout() ? 'Lookout: a pod of dolphins off the bow, coming fast! Check or sprint to let them by!' : 'A pod of dolphins, coming fast! Check or sprint to let them by!', 3600);
    } else host.banner('The dolphins are coming round again!', 2200);
  }

  private run(host: LifeHost): void {
    // They aim where you'll be when they get there: hold your course and speed and they hit.
    const dist = Math.hypot(host.pos.x - this.x, host.pos.y - this.y);
    const time = dist / SPEED;
    const ax = host.pos.x + this.ground.x * time;
    const ay = host.pos.y + this.ground.y * time;
    const len = Math.hypot(ax - this.x, ay - this.y) || 1;
    this.dx = (ax - this.x) / len;
    this.dy = (ay - this.y) / len;
    this.left = len;
    this.stage = 'run';
    this.hitDone = false;
    this.closest = Infinity;
    audio.sfx('dolphin', { strength: 1, pan: this.side });
  }

  private draw(dt: number, t: number, sea: SeaState, host: LifeHost): void {
    const yaw = Math.atan2(this.dx, this.dy);
    const fast = this.stage === 'run';
    this.splashGap -= dt;
    for (const s of this.swimmers) {
      // Across the run (ox) and along it (oy).
      const px = this.x + this.dy * s.ox + this.dx * s.oy;
      const py = this.y - this.dx * s.ox + this.dy * s.oy;
      const wx = px * S;
      const wz = py * S;
      const sy = waveHeight(wx, wz, t, sea);
      // Porpoising: a long arc out of the water each period, a short dive between.
      const k = ((t / s.period + s.phase) % 1 + 1) % 1;
      const air = fast ? 0.55 : 0.4;
      let y: number;
      let pitch: number;
      if (k < air) {
        const u = k / air;
        y = sy - 0.3 + Math.sin(u * Math.PI) * (fast ? 1.9 : 1.2);
        pitch = -Math.cos(u * Math.PI) * 0.75;
      } else {
        const u = (k - air) / (1 - air);
        y = sy - 0.3 - Math.sin(u * Math.PI) * 1.1;
        pitch = Math.cos(u * Math.PI) * 0.35;
      }
      const up = y > sy;
      if (s.wasUp && !up && this.splashGap <= 0) {
        // Back in with a splash, now and then (not every one, for the frame rate).
        this.splashGap = 0.25;
        host.splash(new THREE.Vector3(wx, sy, wz), 0.35);
      }
      s.wasUp = up;
      s.g.position.set(wx, y, wz);
      s.g.rotation.set(pitch, yaw, 0, 'YXZ');
    }
  }
}
