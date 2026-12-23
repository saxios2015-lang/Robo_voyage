import * as THREE from 'three';
import { GHOST_CHEST, GHOST_PRIZE, type Omens } from '../data/forecast';
import type { LegData } from '../data/legs';
import { audio } from './audio';
import type { LifeHost } from './creatures';
import { waveHeight, type SeaState } from './water';
import { S, shipwreck } from './world';

// Chance encounters, rolled once a crossing (or foretold by the tavern's weather-wise):
//
// The ghost ship (stefanos): at night, or inside a fog bank, a glowing wreck drifts by.
// Follow her and she leads you to a drowned chest where she goes down. She picks up speed
// while you're astern of her, to suit your boat. Stray too close and cold hands drag at
// your oars.
//
// The sea serpent (stefanos): a rare beast that rises mid-crossing and circles the
// boat, lunging at the hull. Strike it three times with a harpoon (H) for a huge
// bounty, or row away and outrun it.

export interface EncounterHost {
  life: LifeHost;
  /** Pay coin and say why. */
  reward(coin: number, text: string): void;
  /** Record a deed in the captain's log. */
  note(what: 'ghost' | 'serpentSeen' | 'serpentSlain' | 'serpentFled'): void;
  hasHarpoon(): boolean;
}

export interface EncounterMarks {
  ghost?: { x: number; y: number };
  chest?: { x: number; y: number };
  serpent?: { x: number; y: number };
}

/** Ghost ship: px/s when nobody follows, how close is too close, how close to grab the chest. */
const GHOST_SPEED = 11;
const GHOST_DRAG = 75;
const CHEST_REACH = 40;
/**
 * With you astern of her, within `range`, she keys her speed to yours (stefanos): `near` times it when
 * you're close, easing to `far` times it further back. So any boat settles in about 200 px behind her,
 * clear of GHOST_DRAG, and she never leaves you.
 */
const GHOST_FOLLOW = { range: 900, nearAt: 110, near: 1.1, farAt: 350, far: 0.85 };
/** Seconds into her sinking that the chest's light comes up: soon, or a fast ship is past it already. */
const CHEST_RISE = 1;
/** Serpent: harpoon reach (px), strikes to kill it, bounty (coin), time it stays (s). */
export const HARPOON_RANGE = 170;
const SERPENT_HITS = 3;
const SERPENT_BOUNTY = 250;
const SERPENT_STAY = 60;
const SEGMENTS = 18;
/** Metres between body segments. */
const SEG_GAP = 2.2;

interface Ghost {
  g: THREE.Group;
  x: number;
  y: number;
  to: { x: number; y: number };
  fade: number;
  sinking: number;
  lost: number;
  warned: boolean;
  /** Her speed now, px/s. */
  speed: number;
}

interface Serpent {
  g: THREE.Group;
  head: THREE.Group;
  segs: THREE.Mesh[];
  x: number;
  y: number;
  /** Head path in map px, newest first. */
  trail: { x: number; y: number }[];
  ang: number;
  radius: number;
  life: number;
  nextLunge: number;
  lunging: number;
  hits: number;
  dying: number;
  rise: number;
}

const ghostMat = new THREE.MeshBasicMaterial({ color: 0x9dffe0, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide });

function ghostShip(): THREE.Group {
  const g = new THREE.Group();
  const w = shipwreck();
  w.traverse((o) => {
    const m = o as THREE.Mesh;
    if (m.isMesh) m.material = ghostMat;
  });
  // Riding high, listing as she went down: she sails though she's long drowned.
  w.rotation.set(0, Math.PI, 0);
  w.position.y = 1.5;
  g.add(w);
  const light = new THREE.PointLight(0x7dffd0, 14, 70, 1.4);
  light.position.set(0, 8, 0);
  g.add(light);
  return g;
}

function chestGlow(): THREE.Group {
  const g = new THREE.Group();
  const beam = new THREE.Mesh(new THREE.CylinderGeometry(0.6, 2.2, 26, 20, 1, true), new THREE.MeshBasicMaterial({ color: 0x8dffd8, transparent: true, opacity: 0.18, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
  beam.position.y = 13;
  g.add(beam);
  const light = new THREE.PointLight(0x7dffd0, 8, 40, 1.5);
  light.position.y = 2;
  g.add(light);
  return g;
}

function serpentMesh(): { g: THREE.Group; head: THREE.Group; segs: THREE.Mesh[] } {
  const g = new THREE.Group();
  const skin = new THREE.MeshStandardMaterial({ color: 0x3d6b45, roughness: 0.32, metalness: 0.2, emissive: 0x08140a });
  const belly = new THREE.MeshStandardMaterial({ color: 0x8a8a55, roughness: 0.6 });
  const fin = new THREE.MeshStandardMaterial({ color: 0x5a1d1a, roughness: 0.6, side: THREE.DoubleSide });
  const segs: THREE.Mesh[] = [];
  for (let i = 0; i < SEGMENTS; i++) {
    const r = THREE.MathUtils.lerp(1.8, 0.5, i / (SEGMENTS - 1));
    const m = new THREE.Mesh(new THREE.SphereGeometry(r, 16, 12), skin);
    m.scale.set(1, 1, 1.5);
    // A ragged red crest along the back.
    if (i % 2 === 0) {
      const c = new THREE.Mesh(new THREE.ConeGeometry(r * 0.35, r * 1.3, 4), fin);
      c.position.y = r * 1.05;
      c.rotation.x = -0.5;
      m.add(c);
    }
    g.add(m);
    segs.push(m);
  }
  const head = new THREE.Group();
  const skull = new THREE.Mesh(new THREE.SphereGeometry(1.25, 20, 14), skin);
  skull.scale.set(1, 0.85, 1.7);
  head.add(skull);
  const jaw = new THREE.Mesh(new THREE.ConeGeometry(0.9, 2.6, 12), belly);
  jaw.rotation.x = Math.PI / 2;
  jaw.position.set(0, -0.45, 2.0);
  head.add(jaw);
  const snout = new THREE.Mesh(new THREE.ConeGeometry(0.95, 2.8, 12), skin);
  snout.rotation.x = Math.PI / 2;
  snout.position.set(0, 0.15, 2.1);
  head.add(snout);
  const eyeMat = new THREE.MeshBasicMaterial({ color: 0xffd23a });
  for (const s of [-1, 1]) {
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), eyeMat);
    eye.position.set(s * 0.8, 0.5, 0.9);
    head.add(eye);
    const horn = new THREE.Mesh(new THREE.ConeGeometry(0.22, 1.6, 8), fin);
    horn.position.set(s * 0.55, 1.0, -0.4);
    horn.rotation.x = -0.9;
    head.add(horn);
  }
  // Head's local +z is the snout.
  head.scale.setScalar(1.6);
  g.add(head);
  return { g, head, segs };
}

export class Encounters {
  private omens: Omens | null = null;
  private ghost: Ghost | null = null;
  private ghostDone = false;
  /** Your speed over the last second or so (px/s), which the ghost ship keys off, and where you were. */
  private pace = 0;
  private lastPos: { x: number; y: number } | null = null;
  private chest: { x: number; y: number; g: THREE.Group } | null = null;
  private serpent: Serpent | null = null;
  private serpentDone = false;
  private serpentAt = -Infinity;
  private harpoonCool = 0;
  private bolt: { m: THREE.Mesh; from: THREE.Vector3; to: THREE.Vector3; t: number; hit: boolean } | null = null;
  private leg: LegData | null = null;

  constructor(private scene: THREE.Scene) {}

  /** Set this crossing's encounters. null = none (fishing off an island). */
  plan(leg: LegData, omens: Omens | null, lair?: { x: number; y: number; r: number }): void {
    this.leg = leg;
    this.omens = lair ? { leg: leg.id, serpent: true, ghost: false } : omens;
    this.lair = lair ?? null;
    const span = leg.start.y - leg.island.y;
    this.serpentAt = leg.start.y - span * (0.35 + Math.random() * 0.4);
    this.reset();
  }

  /** On an excursion: the serpent lives here, and rises when you row within r of it. */
  private lair: { x: number; y: number; r: number } | null = null;

  /** Clear what's out there (a new attempt at the crossing keeps the same omens). */
  reset(): void {
    if (this.ghost) this.scene.remove(this.ghost.g);
    if (this.chest) this.scene.remove(this.chest.g);
    if (this.serpent) this.scene.remove(this.serpent.g);
    if (this.bolt) this.scene.remove(this.bolt.m);
    this.ghost = null;
    this.chest = null;
    this.serpent = null;
    this.bolt = null;
    this.ghostDone = false;
    this.pace = 0;
    this.lastPos = null;
    this.serpentDone = false;
  }

  /** The omens with whatever has already come and gone struck out, for a save made at sea. */
  left(): Omens | undefined {
    const o = this.omens;
    if (!o || this.lair) return undefined;
    return { ...o, serpent: o.serpent && !this.serpentDone, ghost: o.ghost && !this.ghostDone };
  }

  /** The line under the distance bar while a ghost ship or her chest is out there: what to do, for what, how far. */
  note(pos: { x: number; y: number }): string {
    const at = this.chest ?? this.ghost;
    if (!at) return '';
    const d = Math.hypot(at.x - pos.x, at.y - pos.y);
    const far = `${Math.round((d * 0.5) / 1.83)} fathoms`;
    if (this.chest) return `Row into the green light: chest of ${GHOST_PRIZE} · ${far}`;
    if (this.ghost!.sinking === 0 && d < GHOST_DRAG) return 'Too close to the ghost ship! Drop back';
    return `Follow the ghost ship to a chest of ${GHOST_PRIZE} · ${far}`;
  }

  marks(): EncounterMarks {
    return {
      ghost: this.ghost && !this.chest && this.ghost.fade > 0.2 ? { x: this.ghost.x, y: this.ghost.y } : undefined,
      chest: this.chest ? { x: this.chest.x, y: this.chest.y } : undefined,
      serpent: this.serpent && this.serpent.dying === 0 ? { x: this.serpent.x, y: this.serpent.y } : undefined,
    };
  }

  /** Is the serpent out and alive (for the touch HARPOON button)? */
  serpentUp(): boolean {
    return !!this.serpent && this.serpent.dying === 0;
  }

  /**
   * `night` 0..1 (1 = full night), `fog` 0..1 inside a fog bank.
   */
  tick(dt: number, t: number, sea: SeaState, host: EncounterHost, night: number, fog: number): void {
    const life = host.life;
    const leg = this.leg;
    if (!leg || !this.omens) return;
    const calm = !this.lair && life.pos.y > leg.start.y - 1000;
    // Read from how far you really moved, so currents count too.
    const moved = this.lastPos && dt > 0 ? Math.hypot(life.pos.x - this.lastPos.x, life.pos.y - this.lastPos.y) / dt : 0;
    this.lastPos = { x: life.pos.x, y: life.pos.y };
    this.pace += (Math.min(moved, life.vel.length() + 80) - this.pace) * (1 - Math.exp(-1.5 * dt));
    // --- ghost ship
    if (this.omens.ghost && !this.ghostDone && !this.ghost && life.sailing() && !calm && (night > 0.6 || fog > 0.5) && life.pos.y > leg.island.y + 1800) {
      this.spawnGhost(life);
    }
    if (this.ghost) this.tickGhost(dt, t, sea, host);
    if (this.chest) {
      const c = this.chest;
      c.g.position.y = waveHeight(c.x * S, c.y * S, t, sea);
      c.g.rotation.y += dt * 0.4;
      if (life.sailing() && Math.hypot(c.x - life.pos.x, c.y - life.pos.y) < CHEST_REACH) {
        this.scene.remove(c.g);
        this.chest = null;
        const coin = GHOST_CHEST.min + Math.floor(Math.random() * (GHOST_CHEST.max - GHOST_CHEST.min + 1));
        host.note('ghost');
        host.reward(coin, `A drowned chest where the ghost ship went down! +${coin} coin`);
        audio.sfx('treasure');
      }
    }
    // --- sea serpent
    const due = this.lair ? Math.hypot(life.pos.x - this.lair.x, life.pos.y - this.lair.y) < this.lair.r : life.pos.y < this.serpentAt;
    if (this.omens.serpent && !this.serpentDone && !this.serpent && life.sailing() && due) this.spawnSerpent(life, host);
    if (this.serpent) this.tickSerpent(dt, t, sea, host);
    this.harpoonCool = Math.max(0, this.harpoonCool - dt);
    if (this.bolt) this.tickBolt(dt);
  }

  // ------------------------------------------------------------ ghost ship

  private spawnGhost(life: LifeHost): void {
    const leg = this.leg!;
    const h = life.heading();
    const side = Math.random() < 0.5 ? -1 : 1;
    const x = THREE.MathUtils.clamp(life.pos.x + Math.sin(h) * 420 + Math.cos(h) * side * 160, 100, leg.width - 100);
    const y = life.pos.y - Math.cos(h) * 420 + Math.sin(h) * side * 160;
    // She leads you off the course a way, and then on ahead.
    const to = { x: THREE.MathUtils.clamp(x + side * (300 + Math.random() * 300), 150, leg.width - 150), y: Math.max(leg.island.y + 900, y - 900 - Math.random() * 400) };
    const g = ghostShip();
    g.position.set(x * S, 0, y * S);
    this.scene.add(g);
    this.ghost = { g, x, y, to, fade: 0, sinking: 0, lost: 0, warned: false, speed: GHOST_SPEED };
    audio.sfx('siren', { strength: 0.4 });
    life.banner(`A ghost ship! Follow her to a sunken chest of ${GHOST_PRIZE}, but not too close.`, 5000);
  }

  private tickGhost(dt: number, t: number, sea: SeaState, host: EncounterHost): void {
    const gh = this.ghost!;
    const life = host.life;
    const dx = gh.to.x - gh.x;
    const dy = gh.to.y - gh.y;
    const left = Math.hypot(dx, dy);
    if (gh.sinking === 0) {
      gh.fade = Math.min(1, gh.fade + dt * 0.4);
      if (left > 8) {
        const step = Math.min(left, this.ghostSpeed(gh, life, dx / left, dy / left, dt) * dt);
        gh.x += (dx / left) * step;
        gh.y += (dy / left) * step;
        gh.g.rotation.y = Math.atan2(dx, dy);
      } else {
        gh.sinking = 0.001;
        life.banner(`The ghost ship is going down! Row into the green light for her chest: ${GHOST_PRIZE}.`, 4000);
      }
    } else {
      gh.sinking += dt;
      gh.fade = Math.max(0, 1 - gh.sinking / 5);
      if (gh.sinking > CHEST_RISE && !this.ghostDone) {
        const c = chestGlow();
        c.position.set(gh.x * S, 0, gh.y * S);
        this.scene.add(c);
        this.chest = { x: gh.x, y: gh.y, g: c };
        this.ghostDone = true;
      }
      if (gh.sinking > 5) {
        this.scene.remove(gh.g);
        this.ghost = null;
        return;
      }
    }
    const sy = waveHeight(gh.x * S, gh.y * S, t, sea);
    gh.g.position.set(gh.x * S, sy + 0.4 + Math.sin(t * 0.7) * 0.4 - gh.sinking * 2.4, gh.y * S);
    gh.g.rotation.z = Math.sin(t * 0.5) * 0.06;
    ghostMat.opacity = 0.5 * gh.fade * (0.8 + 0.2 * Math.sin(t * 3));
    const d = Math.hypot(gh.x - life.pos.x, gh.y - life.pos.y);
    // Too close: cold hands drag at the oars.
    if (life.sailing() && d < GHOST_DRAG && gh.sinking === 0) {
      life.vel.multiplyScalar(Math.exp(-2.2 * dt));
      if (!gh.warned) {
        gh.warned = true;
        life.banner('Cold hands drag at your oars! Pull away from her.', 2600);
        audio.sfx('breath');
      }
    } else if (d > GHOST_DRAG * 1.6) gh.warned = false;
    // Lose her in the dark and she's gone.
    gh.lost = d > 1300 ? gh.lost + dt : 0;
    if (gh.lost > 12) {
      this.scene.remove(gh.g);
      this.ghost = null;
      this.ghostDone = true;
      life.banner('You lost sight of the ghost ship, and her chest with her.', 2600);
    }
  }

  /** Her speed, eased along: a slow drift, or keyed to yours while you follow (GHOST_FOLLOW). `ux, uy` is her course. */
  private ghostSpeed(gh: Ghost, life: LifeHost, ux: number, uy: number, dt: number): number {
    const bx = life.pos.x - gh.x;
    const by = life.pos.y - gh.y;
    const d = Math.hypot(bx, by);
    const F = GHOST_FOLLOW;
    const astern = life.sailing() && d < F.range && bx * ux + by * uy < 0;
    const share = THREE.MathUtils.mapLinear(THREE.MathUtils.clamp(d, F.nearAt, F.farAt), F.nearAt, F.farAt, F.near, F.far);
    const want = astern ? Math.max(GHOST_SPEED, this.pace * share) : GHOST_SPEED;
    gh.speed += (want - gh.speed) * (1 - Math.exp(-1.5 * dt));
    return gh.speed;
  }

  // ------------------------------------------------------------ sea serpent

  private spawnSerpent(life: LifeHost, host: EncounterHost): void {
    const h = life.heading() + (Math.random() < 0.5 ? -0.9 : 0.9);
    const x = life.pos.x + Math.sin(h) * 260;
    const y = life.pos.y - Math.cos(h) * 260;
    const { g, head, segs } = serpentMesh();
    this.scene.add(g);
    this.serpent = {
      g,
      head,
      segs,
      x,
      y,
      trail: [{ x, y }],
      ang: Math.atan2(x - life.pos.x, -(y - life.pos.y)),
      radius: 240,
      life: SERPENT_STAY,
      nextLunge: 7,
      lunging: 0,
      hits: 0,
      dying: 0,
      rise: 0,
    };
    host.note('serpentSeen');
    audio.sfx('whale', { strength: 1 });
    life.shake(0.6);
    life.banner(host.hasHarpoon() ? 'A SEA SERPENT! Get close and harpoon it (H)!' : 'A SEA SERPENT! Row for your life!', 3600);
  }

  private tickSerpent(dt: number, t: number, sea: SeaState, host: EncounterHost): void {
    const s = this.serpent!;
    const life = host.life;
    const bp = life.pos;
    s.rise = Math.min(1, s.rise + dt * 0.5);
    if (s.dying > 0) {
      s.dying += dt;
      if (s.dying > 6) {
        this.scene.remove(s.g);
        this.serpent = null;
        this.serpentDone = true;
        return;
      }
    } else {
      s.life -= dt;
      const d = Math.hypot(s.x - bp.x, s.y - bp.y);
      if (d > 700 || !life.sailing()) {
        // Outrun (or the boat went over): it sinks back down.
        if (life.sailing()) {
          host.note('serpentFled');
          life.banner('You outran the sea serpent!', 2400);
        }
        s.dying = 0.001;
      } else if (s.life <= 0) {
        s.dying = 0.001;
        life.banner('The serpent loses interest and slides back into the deep.', 2400);
      } else if (s.lunging > 0) {
        // Lunge: straight at the boat, fast.
        s.lunging -= dt;
        const k = 95 * dt;
        s.x += ((bp.x - s.x) / Math.max(1, d)) * k;
        s.y += ((bp.y - s.y) / Math.max(1, d)) * k;
        if (d < 28) {
          life.hit('The serpent struck the hull!', 35);
          audio.sfx('rockHit');
          s.lunging = 0;
          s.radius = 220;
          s.ang = Math.atan2(s.x - bp.x, -(s.y - bp.y));
        }
        if (s.lunging <= 0) s.ang = Math.atan2(s.x - bp.x, -(s.y - bp.y));
      } else {
        // Circle the boat, closing in.
        s.radius = Math.max(95, s.radius - 6 * dt);
        s.ang += (34 / s.radius) * dt;
        const tx = bp.x + Math.sin(s.ang) * s.radius;
        const ty = bp.y - Math.cos(s.ang) * s.radius;
        const k = 1 - Math.exp(-2 * dt);
        s.x += (tx - s.x) * k;
        s.y += (ty - s.y) * k;
        s.nextLunge -= dt;
        if (s.nextLunge <= 0) {
          s.nextLunge = 6 + Math.random() * 4;
          s.lunging = 2.2;
          audio.sfx('whale', { strength: 0.8 });
          life.banner('It turns on you! Brace!', 1400);
        }
      }
    }
    // Lay the body along the head's wake.
    const last = s.trail[0];
    if (Math.hypot(s.x - last.x, s.y - last.y) > 1.5) s.trail.unshift({ x: s.x, y: s.y });
    if (s.trail.length > 260) s.trail.length = 260;
    const sy = waveHeight(s.x * S, s.y * S, t, sea);
    const sink = s.dying > 0 ? s.dying * 1.6 : (1 - s.rise) * 4;
    const rear = s.lunging > 0 ? 4.2 : s.dying > 0 ? 5 : 3.2;
    s.head.position.set(s.x * S, sy + rear - sink, s.y * S);
    const ahead = s.trail[Math.min(3, s.trail.length - 1)];
    s.head.rotation.set(s.dying > 0 ? -0.8 : -0.15, Math.atan2(s.x - ahead.x, s.y - ahead.y), s.dying > 0 ? Math.sin(t * 9) * 0.6 : 0);
    let acc = 0;
    let ti = 0;
    for (let i = 0; i < s.segs.length; i++) {
      // Walk the trail SEG_GAP metres per segment.
      const want = (i + 1) * (SEG_GAP / S);
      while (ti < s.trail.length - 1 && acc < want) {
        acc += Math.hypot(s.trail[ti + 1].x - s.trail[ti].x, s.trail[ti + 1].y - s.trail[ti].y);
        ti++;
      }
      const p = s.trail[ti];
      const seg = s.segs[i];
      const wy = waveHeight(p.x * S, p.y * S, t, sea);
      // Humps rolling down the body, rising out of the water and back under.
      const hump = Math.sin(i * 0.75 - t * 2.6) * 1.8 - 0.1;
      seg.position.set(p.x * S, wy + hump - sink, p.y * S);
      const q = s.trail[Math.max(0, ti - 2)];
      seg.rotation.y = Math.atan2(q.x - p.x, q.y - p.y);
    }
  }

  /** H: throw the harpoon. Returns a message to show, or null if there's nothing to throw at. */
  throwHarpoon(host: EncounterHost, boatAt: THREE.Vector3): string | null {
    const s = this.serpent;
    if (!host.hasHarpoon()) return s ? 'You have no harpoon. The tackle shop sells them.' : null;
    if (!s || s.dying > 0) return null;
    if (this.harpoonCool > 0) return 'Still hauling the line back in...';
    const life = host.life;
    const d = Math.hypot(s.x - life.pos.x, s.y - life.pos.y);
    if (d > HARPOON_RANGE) return 'Too far for a throw. Get closer!';
    this.harpoonCool = 2.5;
    const hit = Math.random() < 0.7;
    const to = s.head.position.clone();
    if (!hit) to.add(new THREE.Vector3((Math.random() - 0.5) * 8, -1, (Math.random() - 0.5) * 8));
    const m = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.05, 2.6, 6), new THREE.MeshStandardMaterial({ color: 0x4a3420, roughness: 0.7 }));
    this.scene.add(m);
    this.bolt = { m, from: boatAt.clone().add(new THREE.Vector3(0, 1.4, 0)), to, t: 0, hit };
    audio.sfx('cast');
    if (!hit) return 'Missed! Haul the line in and throw again.';
    s.hits += 1;
    if (s.hits >= SERPENT_HITS) {
      s.dying = 0.001;
      host.note('serpentSlain');
      window.setTimeout(() => host.reward(SERPENT_BOUNTY, `The serpent is slain! Its bounty is yours: +${SERPENT_BOUNTY} coin`), 700);
      audio.sfx('whale', { strength: 1 });
      return 'A deep strike! The serpent thrashes...';
    }
    // Wounded, it turns on you.
    s.lunging = 2.2;
    s.nextLunge = 6;
    audio.sfx('whale', { strength: 1 });
    return `A hit! (${s.hits}/${SERPENT_HITS}) It screams and turns on you!`;
  }

  private tickBolt(dt: number): void {
    const b = this.bolt!;
    b.t += dt / 0.45;
    const k = Math.min(1, b.t);
    b.m.position.lerpVectors(b.from, b.to, k);
    b.m.position.y += Math.sin(k * Math.PI) * 3;
    const dir = b.to.clone().sub(b.from).normalize();
    b.m.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir);
    if (b.t > 1.6) {
      this.scene.remove(b.m);
      this.bolt = null;
    }
  }
}
