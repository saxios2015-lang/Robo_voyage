import * as THREE from 'three';
import { GORGE_WALL, type LegData } from '../data/legs';
import { breaksOff, escortHull, type Escort } from '../data/escorts';
import { shipByGrade } from '../data/ships';
import { audio } from './audio';
import type { Consort, LifeHost, Raider, SeaLife } from './creatures';
import { isTouch } from './mobile';
import { Person, type Look } from './people';
import { ShipModel } from './ship';
import type { Side } from './boat';
import { waveHeight, type SeaState } from './water';
import { ISLE_TILE, S } from './world';

// Your escort ships (stefanos): up to two armed ships that sail beside you. Each holds a place
// off one side of you as well as her own speed allows, goes round rocks, ice and whirlpools, and
// goes for any pirate that is after you. While she fights one, that pirate leaves you alone.
// Badly holed, she breaks off and hangs back while her crew patch her, but the pirate she was
// fighting presses after her for a while: more hits then can sink her (stefanos), and a
// shipwright has to raise her.
//
// Simulated in map px like the rest of the sea (see main.ts); drawn in world metres (px * S).

/**
 * She lies this far off your side (px, on top of both ships' half-beams) and this far ahead of
 * your middle, where the chase camera can see her. A phone held upright sees less to the sides,
 * so there she lies closer in and further ahead.
 */
const BERTH = { wide: 85, tall: 45 };
const AHEAD = { wide: 120, tall: 250 };
/** Badly holed, she keeps this far astern of you instead. */
const ASTERN = 190;
/** The further behind she drops the more sail she crowds on, up to CROWD times her usual best at FULL px. */
const CROWD = 1.35;
const FULL = 300;
/** Within this of her place she keeps your course; further off she makes straight for it. */
const NEAR = 250;
/** Further behind than this she follows in your track: where you got through, so can she. */
const TRACK = 400;
const CRUMB = 60;
/** She goes for pirates within this many px of you, and gives up the fight if you get this far from her. */
const GUARD = 750;
const LEAVE = 1700;
/** The range she likes to fight at (px), and the furthest she fires from. */
const DUEL = 150;
const FIRE = 290;
/** Seconds to load a broadside, and how much her crew scatter their shot (your own guns go from 1.1 with no gunner to 0.6). */
const RELOAD = 11;
const AIM = 1.1;
/** Seconds to patch a plank while she isn't fighting. */
const MEND = 25;
/** Seconds a pirate presses after her once she has broken off, and how far she must get to shake it off. */
const PRESS = 24;
const SHAKEN = 420;
/** Half full of water, she can't run at her best until the pirate is off her. */
const WALLOW = 0.8;
/** Seconds she takes to go down. */
const SINKING = 9;
/** Top rate she turns at, rad/s. */
const TURN = 0.55;

const LOOKS: Look[] = [
  { shirt: '#2f4a6a', hair: 0x3a2414, hat: 'cap', hatColour: 0x2e3a4a, beard: true },
  { shirt: '#6a4a3a', hair: 0x14141c, hat: 'none' },
];

/** Something solid (or deadly) to steer round, px. */
interface Block {
  x: number;
  y: number;
  r: number;
}

/** What the fleet needs to know about you and the sea this frame. */
export interface FleetHost {
  life: LifeHost;
  sea: SeaLife;
  /** Your ship's length and beam, world units. */
  length: number;
  beam: number;
  /** Siren rocks, drifting ice: whatever is solid beyond the leg's own rocks. */
  rocks: Block[];
  /** How thick the fog is, 0..1, and how dark the night. */
  fog: number;
  night: number;
  camera: THREE.PerspectiveCamera;
}

/** What the chart draws. */
export type FleetMarks = { x: number; y: number; heading: number; hurt: boolean }[];

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

let wakeTex: THREE.CanvasTexture | null = null;
/** Broken white water, thick at the stern and fading down the wake. */
function wakeTexture(): THREE.CanvasTexture {
  if (wakeTex) return wakeTex;
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  let seed = 23;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 420; i++) {
    const v = rnd();
    // Two arms spreading from the bow, and a churned trail between them.
    const arm = rnd() < 0.6;
    const x = 32 + (arm ? (rnd() < 0.5 ? -1 : 1) * (12 + v * 13) + (rnd() - 0.5) * 7 : (rnd() - 0.5) * 24);
    const r = 1.5 + rnd() * 4;
    const g = ctx.createRadialGradient(x, v * 124 + 2, 0, x, v * 124 + 2, r);
    g.addColorStop(0, `rgba(255,255,255,${0.6 * (1 - v) ** 1.3})`);
    g.addColorStop(1, 'rgba(255,255,255,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 128);
  }
  wakeTex = new THREE.CanvasTexture(c);
  return wakeTex;
}

const WAKE_ROWS = 12;

class EscortShip implements Consort {
  readonly root = new THREE.Group();
  private body = new THREE.Group();
  private ship: ShipModel;
  private wake: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private hands: Person[] = [];
  readonly name: string;
  readonly max: number;
  private top: number;
  x = 0;
  y = 0;
  vx = 0;
  vy = 0;
  heading = 0;
  speed = 0;
  hull: number;
  foe: Raider | null = null;
  hunter: Raider | null = null;
  private pressed = 0;
  hurt: boolean;
  /** Seconds since she was sunk, or -1 while she floats. */
  going = -1;
  /** She has told you she can't keep up. */
  behind = false;
  /** On her way back from a fight, which isn't falling behind. */
  back = false;
  private wheel = 0;
  private roll = 0;
  private reload = 3;
  private mend = MEND;
  /** Where she was a while ago, to tell if something has her boxed in, and seconds left of slipping past it. */
  private mark = { x: 0, y: 0, t: 0 };
  slip = 0;
  /** Set when her planks change, for the save. */
  dirty = false;
  justHurt = false;
  justMended = false;

  constructor(readonly data: Escort, private side: number) {
    const s = shipByGrade(data.grade);
    this.name = data.name;
    this.max = s.hull;
    this.hull = escortHull(data);
    this.hurt = breaksOff(this.hull, this.max);
    this.top = s.sailSpeed ?? 60;
    this.ship = new ShipModel(data.grade);
    this.ship.escort();
    this.body.add(this.ship.group);
    this.root.add(this.body);
    // Her captain at the wheel, and on a computer a hand at the sheets. (People are the dearest thing aboard to draw.)
    LOOKS.slice(0, isTouch ? 1 : 2).forEach((look, i) => {
      const p = new Person(look);
      if (i === 0) {
        p.root.position.copy(this.ship.helm);
        p.root.rotation.y = Math.PI;
        p.setRest('idle');
        p.reachFor('left', this.ship.grips.left);
        p.reachFor('right', this.ship.grips.right);
      } else {
        const at = this.ship.station('sailing');
        p.root.position.set(at.x, at.y, at.z);
        p.root.rotation.y = at.face;
        p.setRest(at.pose);
        if (at.rope) {
          p.reachFor('left', at.rope);
          p.reachFor('right', at.rope);
        }
      }
      this.body.add(p.root);
      this.hands.push(p);
    });
    this.wake = new THREE.Mesh(
      new THREE.PlaneGeometry(1, 1, 2, WAKE_ROWS),
      new THREE.MeshBasicMaterial({ map: wakeTexture(), color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }),
    );
    this.wake.frustumCulled = false;
  }

  addTo(scene: THREE.Scene): void {
    scene.add(this.root, this.wake);
  }

  dispose(scene: THREE.Scene): void {
    scene.remove(this.root, this.wake);
    this.wake.geometry.dispose();
    this.ship.group.traverse((o) => (o as THREE.Mesh).geometry?.dispose());
  }

  struck(): void {
    if (this.going >= 0) return;
    this.hull = Math.max(0, this.hull - 1);
    this.roll += 0.06 * (Math.random() < 0.5 ? -1 : 1);
    this.dirty = true;
    audio.sfx('rockHit', { strength: 0.5 });
    if (this.hull === 0) {
      this.going = 0;
      this.foe = this.hunter = null;
    } else if (!this.hurt && breaksOff(this.hull, this.max)) {
      this.hurt = this.justHurt = true;
      this.hunter = this.foe;
      this.pressed = PRESS;
      this.foe = null;
    }
  }

  /** Is the pirate she ran from still after her? */
  shake(dt: number, raiders: Raider[]): void {
    const h = this.hunter;
    if (!h) return;
    this.pressed -= dt;
    if (this.pressed <= 0 || !raiders.includes(h) || Math.hypot(h.x - this.x, h.y - this.y) > SHAKEN) this.hunter = null;
  }

  /** Going down: she loses way as she fills. True once she is under. */
  founder(dt: number): boolean {
    this.going += dt;
    this.speed *= Math.exp(-0.5 * dt);
    this.x += Math.sin(this.heading) * this.speed * dt;
    this.y -= Math.cos(this.heading) * this.speed * dt;
    return this.going > SINKING;
  }

  private get half(): number {
    return this.ship.plan.length / S / 2;
  }

  /** Her place beside you: off her own side and a little ahead, or well astern when she is hurt. */
  private station(host: FleetHost, course: number, pace: number, width: number): { x: number; y: number } {
    const p = host.life.pos;
    const fx = Math.sin(course);
    const fy = -Math.cos(course);
    const tall = THREE.MathUtils.clamp((1.3 - host.camera.aspect) / 0.7, 0, 1);
    const out = THREE.MathUtils.lerp(BERTH.wide, BERTH.tall, tall) + (host.beam + this.ship.plan.beam) / 2 / S;
    const along = this.hurt ? -ASTERN - host.length / 2 / S : THREE.MathUtils.lerp(AHEAD.wide, AHEAD.tall, tall) + host.length / 2 / S;
    const at = (side: number, k: number) => ({ x: p.x - fy * side * out + fx * k, y: p.y + fx * side * out + fy * k });
    const s = at(this.side, along);
    // No room on that side by the edge of the chart: under way, she drops in astern.
    if ((s.x < 60 || s.x > width - 60) && pace > 8) return at(this.side * 0.3, -ASTERN * (this.side > 0 ? 1 : 1.7) - host.length / 2 / S);
    return s;
  }

  /** Straight to her place, as when you set sail. */
  toStation(host: FleetHost, course: number, width: number): void {
    const s = this.station(host, course, 0, width);
    this.x = s.x;
    this.y = s.y;
    this.heading = course;
    this.halt();
  }

  /** A fresh start: nothing under way. */
  halt(): void {
    this.speed = this.vx = this.vy = 0;
    this.foe = this.hunter = null;
    this.reload = 3;
    this.behind = this.back = false;
  }

  /**
   * Boxed in by rocks or ice, and well out of your way, she slips through: better that nobody
   * sees how than that she is left there for good.
   */
  unstick(dt: number, away: number): void {
    this.slip = Math.max(0, this.slip - dt);
    this.mark.t += dt;
    if (this.mark.t < 10) return;
    if (!this.foe && away > TRACK && Math.hypot(this.x - this.mark.x, this.y - this.mark.y) < 120) this.slip = 12;
    this.mark = { x: this.x, y: this.y, t: 0 };
  }

  sail(dt: number, host: FleetHost, course: number, pace: number, blocks: Block[], width: number, track: { x: number; y: number }[]): void {
    const f = this.foe;
    let want: number;
    let speed: number;
    let slip = 0;
    if (f) {
      const dx = f.x + f.vx * 1.5 - this.x;
      const dy = f.y + f.vy * 1.5 - this.y;
      const d = Math.hypot(dx, dy);
      const bearing = Math.atan2(dx, -dy);
      if (d > DUEL + 90) {
        want = bearing;
        speed = this.top * 1.15;
      } else {
        // Circle her with your guns bearing, closing or opening to the range she likes.
        const turn = wrap(bearing - this.heading) >= 0 ? -1 : 1;
        want = bearing + turn * (Math.PI / 2 - THREE.MathUtils.clamp((d - DUEL) / 80, -0.8, 0.8));
        speed = this.top * 0.6;
      }
    } else {
      const s = this.station(host, course, pace, width);
      const dx = s.x - this.x;
      const dy = s.y - this.y;
      const d = Math.hypot(dx, dy);
      const fx = Math.sin(course);
      const fy = -Math.cos(course);
      const along = dx * fx + dy * fy;
      const abeam = -dx * fy + dy * fx;
      const most = this.top * (this.hunter ? WALLOW : THREE.MathUtils.lerp(1, CROWD, Math.min(1, d / FULL)));
      if (d < NEAR) {
        // Near enough: hold your course, easing in and trimming her speed to yours.
        speed = THREE.MathUtils.clamp(pace + along * 0.3, 0, most);
        want = course + THREE.MathUtils.clamp(abeam * 0.012, -0.7, 0.7) * Math.min(1, speed / 12);
        slip = THREE.MathUtils.clamp(abeam * 0.1, -5, 5);
      } else {
        want = Math.atan2(dx, -dy);
        if (d > TRACK) {
          let at = 0;
          let best = Infinity;
          track.forEach((c, i) => {
            const far = Math.hypot(c.x - this.x, c.y - this.y);
            if (far <= best) [at, best] = [i, far];
          });
          const next = track[at + 2];
          if (next) want = Math.atan2(next.x - this.x, -(next.y - this.y));
        }
        speed = most;
      }
    }

    // Round anything in the way: the nearest thing on her line sets the course.
    let first = Infinity;
    let round = want;
    for (const b of blocks) {
      const dx = b.x - this.x;
      const dy = b.y - this.y;
      const d = Math.hypot(dx, dy);
      const room = b.r + this.half * 0.5 + 26;
      if (d - room > 170 || d >= first) continue;
      const off = wrap(Math.atan2(dx, -dy) - want);
      const clear = Math.asin(Math.min(1, room / Math.max(d, 1)));
      if (Math.abs(off) >= clear) continue;
      first = d;
      round = want + off - (off >= 0 ? 1 : -1) * clear;
    }
    if (first < Infinity) {
      want = round;
      speed = Math.max(speed * 0.8, Math.min(speed, 20));
      slip = 0;
    }

    const turn = wrap(want - this.heading);
    const rate = TURN * (0.35 + 0.65 * Math.min(1, this.speed / 25)) * (f ? 1.3 : 1);
    const step = THREE.MathUtils.clamp(turn * 1.2, -rate, rate);
    this.heading = wrap(this.heading + step * dt);
    this.wheel = step / TURN;
    // Off her course she loses way, as she must to come round.
    speed *= Math.max(0.35, Math.cos(turn));
    this.speed += (speed - this.speed) * (1 - Math.exp(-0.7 * dt));
    this.vx = Math.sin(this.heading) * this.speed + Math.cos(this.heading) * slip;
    this.vy = -Math.cos(this.heading) * this.speed + Math.sin(this.heading) * slip;
    this.x += this.vx * dt;
    this.y += this.vy * dt;
  }

  /** Shoulder her clear of everything solid, you included. She gives way; it costs nobody a plank. */
  clear(host: FleetHost, blocks: Block[], others: EscortShip[], leg: LegData): void {
    const push = (x: number, y: number, r: number) => {
      const dx = this.x - x;
      const dy = this.y - y;
      const d = Math.hypot(dx, dy) || 1;
      if (d >= r) return;
      this.x += (dx / d) * (r - d);
      this.y += (dy / d) * (r - d);
    };
    const wide = this.ship.plan.beam / S / 2;
    const p = host.life.pos;
    // Ships are long, not round: measure from the nearest point down your keel.
    const hx = Math.sin(host.life.heading());
    const hy = -Math.cos(host.life.heading());
    const reach = (host.length / S) * 0.4;
    const k = THREE.MathUtils.clamp((this.x - p.x) * hx + (this.y - p.y) * hy, -reach, reach);
    push(p.x + hx * k, p.y + hy * k, wide + host.beam / S / 2 + 24);
    for (const o of others) if (o !== this) push(o.x, o.y, wide + 60);
    for (const r of host.sea.raiders()) push(r.x, r.y, wide + (r.h.big ? 52 : 34));
    for (const b of blocks) push(b.x, b.y, b.r + wide + 5);
    // The island: she stands off while you go in.
    const tile = ISLE_TILE / S;
    const ex = (this.x - leg.island.x - 15 * tile) / (15 * tile + 50);
    const ey = (this.y - leg.island.y - 8.5 * tile) / (8.5 * tile + 60);
    const e = Math.hypot(ex, ey);
    if (e < 1) {
      this.x += ex * (1 / Math.max(e, 0.01) - 1) * (15 * tile + 50);
      this.y += ey * (1 / Math.max(e, 0.01) - 1) * (8.5 * tile + 60);
    }
    for (const h of leg.hazards) {
      if (h.kind === 'cliff' && this.y > h.y0 && this.y < h.y1) this.x = Math.min(this.x, h.x - wide - 30);
      else if (h.kind === 'gorge') {
        // Too narrow in there for the three of you: she waits outside.
        const east = h.x + h.half + h.wiggle * 1.25 + GORGE_WALL + wide + 20;
        const north = h.y0 - 60;
        if (this.x < east && this.y > north && this.y < h.y1 + GORGE_WALL + 60) {
          if (east - this.x < this.y - north) this.x = east;
          else this.y = north;
        }
      }
    }
    this.x = THREE.MathUtils.clamp(this.x, 30, leg.width - 30);
    this.y = THREE.MathUtils.clamp(this.y, 30, leg.height - 30);
  }

  /** Her guns, and her carpenters. */
  work(dt: number, host: FleetHost): void {
    this.reload -= dt;
    const f = this.foe;
    if (f && this.reload <= 0) {
      const d = Math.hypot(f.x - this.x, f.y - this.y);
      const off = Math.sin(Math.atan2(f.x - this.x, -(f.y - this.y)) - this.heading);
      if (d < FIRE && Math.abs(off) > 0.6) {
        this.reload = RELOAD;
        const side: Side = off > 0 ? 'right' : 'left';
        this.root.updateMatrixWorld(true);
        host.sea.broadside(this.ship.muzzles[side].map((m) => m.getWorldPosition(new THREE.Vector3())), { x: f.x, y: f.y, vx: f.vx, vy: f.vy, d }, AIM, this.name);
        this.ship.recoil(side);
        this.roll += (off > 0 ? 1 : -1) * 0.05;
        const p = host.life.pos;
        const pan = Math.sin(Math.atan2(this.x - p.x, -(this.y - p.y)) - host.life.heading());
        audio.sfx('cannon', { pan: pan * 0.7, strength: Math.max(0.2, 0.7 - Math.hypot(this.x - p.x, this.y - p.y) / 1500) });
      }
    }
    if (f || this.hunter || this.hull >= this.max) {
      this.mend = MEND;
      return;
    }
    this.mend -= dt;
    if (this.mend > 0) return;
    this.mend = MEND;
    this.hull += 1;
    this.dirty = true;
    if (this.hurt && this.hull >= this.max / 2) {
      this.hurt = false;
      this.justMended = true;
    }
  }

  draw(dt: number, t: number, sea: SeaState, host: FleetHost, view: THREE.Frustum): void {
    const x = this.x * S;
    const z = this.y * S;
    const cam = host.camera.position;
    const len = this.ship.plan.length;
    const far = Math.hypot(x - cam.x, z - cam.z);
    // Out of sight costs nothing. Thick fog swallows her outright, like everything else (see updateFog in main.ts).
    const seen = far < 900 && !(host.fog > 0.5 && far > 90) && view.intersectsSphere(new THREE.Sphere(new THREE.Vector3(x, len * 0.4, z), len));
    this.root.visible = this.wake.visible = seen;
    this.roll *= Math.exp(-1.5 * dt);
    // Placed even when unseen: her guns fire from where she is.
    const fx = Math.sin(this.heading);
    const fz = -Math.cos(this.heading);
    const reach = len * 0.32;
    const wide = this.ship.plan.beam * 0.6;
    const fore = waveHeight(x + fx * reach, z + fz * reach, t, sea);
    const aft = waveHeight(x - fx * reach, z - fz * reach, t, sea);
    this.root.position.set(x, waveHeight(x, z, t, sea) * 0.4 + (fore + aft) * 0.3 - 0.32, z);
    this.root.rotation.y = -this.heading;
    if (!seen) return;
    const lean = waveHeight(x - fz * wide, z + fx * wide, t, sea) - waveHeight(x + fz * wide, z - fx * wide, t, sea);
    this.body.rotation.x = Math.atan((fore - aft) / (reach * 2)) * 0.8;
    this.body.rotation.z = Math.atan(lean / (wide * 2)) * 0.5 + this.roll - this.wheel * 0.03;
    if (this.going >= 0) {
      // Over on her side and down by the stern, slowly at first.
      const k = this.going / SINKING;
      this.root.position.y -= k ** 2.2 * len * 1.1;
      this.body.rotation.z += this.side * Math.min(1, k * 1.6) * 0.7;
      this.body.rotation.x += k * 0.35;
    }
    this.ship.setNight(host.night);
    const way = Math.min(1, this.speed / 30);
    this.ship.update(dt, t, { swing: { left: 1, right: 1 }, idle: 9, set: 0.25 + 0.75 * Math.min(1, this.speed / 12), fill: 0.4 + 0.6 * way, wind: 0.5 + 0.3 * Math.sin(t * 0.07 + this.side), wheel: this.wheel });
    const near = far < (isTouch ? 70 : 110);
    if (near) this.body.updateMatrixWorld(true);
    for (const p of this.hands) {
      p.root.visible = near;
      if (near) p.update(dt, false);
    }
    // Her wake lies on the swell, from just aft of the bow to well astern.
    this.wake.material.opacity = 0.75 * way * (1 - 0.6 * host.night);
    const pos = this.wake.geometry.attributes.position as THREE.BufferAttribute;
    const beam = this.ship.plan.beam;
    for (let i = 0; i <= WAKE_ROWS; i++) {
      const v = i / WAKE_ROWS;
      const along = len * (0.42 - v * (1.1 + 0.9 * way));
      const w = beam * (0.75 + v * 1.3);
      for (let j = 0; j < 3; j++) {
        const wx = x + fx * along - fz * w * (j - 1);
        const wz = z + fz * along + fx * w * (j - 1);
        pos.setXYZ(i * 3 + j, wx, waveHeight(wx, wz, t, sea) + 0.16, wz);
      }
    }
    pos.needsUpdate = true;
  }
}

export class Fleet {
  private ships: EscortShip[] = [];
  /** Those going down. */
  private wrecks: EscortShip[] = [];
  /** Names of those sunk since the save last heard. */
  private sunk: string[] = [];
  /** The leg's fixed obstacles. */
  private fixed: Block[] = [];
  private leg: LegData | null = null;
  /** The way you have come, a point every CRUMB px, oldest first. */
  private track: { x: number; y: number }[] = [];
  /** Your course and speed, smoothed: a rowing boat's bow swings with every stroke. */
  private course = 0;
  private pace = 0;
  private last: { x: number; y: number } | null = null;
  private nextWord = 0;
  private view = new THREE.Frustum();

  constructor(private scene: THREE.Scene) {}

  /** Bring these ships along (none: send them away). Ships already here keep their models. */
  muster(escorts: Escort[], leg: LegData): void {
    this.clearWrecks();
    this.sunk = [];
    const same = escorts.length === this.ships.length && escorts.every((e, i) => e.name === this.ships[i].name && e.grade === this.ships[i].data.grade);
    if (same) {
      this.ships.forEach((s, i) => {
        s.hull = escortHull(escorts[i]);
        s.hurt = breaksOff(s.hull, s.max);
      });
    } else {
      for (const s of this.ships) s.dispose(this.scene);
      this.ships = escorts.map((e, i) => new EscortShip(e, i === 0 ? 1 : -1));
      for (const s of this.ships) s.addTo(this.scene);
    }
    this.leg = leg;
    this.fixed = [];
    for (const h of leg.hazards) {
      if (h.kind === 'rocks') for (const r of h.rocks) this.fixed.push({ x: r.x, y: r.y, r: r.r * 1.25 });
      else if (h.kind === 'islet') this.fixed.push({ x: h.x, y: h.y, r: h.r });
    }
  }

  private clearWrecks(): void {
    for (const w of this.wrecks) w.dispose(this.scene);
    this.wrecks = [];
  }

  /** Alongside you, or where a save made at sea left them. */
  place(host: FleetHost, at?: { x: number; y: number }[]): void {
    this.clearWrecks();
    host.sea.consorts = this.ships;
    this.course = host.life.heading();
    this.pace = 0;
    this.last = null;
    this.track = [];
    this.ships.forEach((s, i) => {
      s.toStation(host, this.course, this.leg!.width);
      if (at?.[i]) Object.assign(s, { x: at[i].x, y: at[i].y });
      // A few rounds, so that shoving clear of one thing doesn't leave her in another.
      for (let k = 0; k < 6; k++) s.clear(host, this.near(s, host), this.ships, this.leg!);
    });
  }

  private near(s: EscortShip, host: FleetHost): Block[] {
    // Read afresh each time: some whirlpools wander.
    const whirls = this.leg!.hazards.flatMap((h) => (h.kind === 'whirlpool' ? [{ x: h.x, y: h.y, r: h.radius * 0.75 }] : []));
    return [...this.fixed, ...whirls, ...host.rocks].filter((b) => Math.abs(b.y - s.y) < b.r + 320 && Math.abs(b.x - s.x) < b.r + 320);
  }

  spots(): { x: number; y: number }[] {
    return this.ships.map((s) => ({ x: Math.round(s.x), y: Math.round(s.y) }));
  }

  marks(): FleetMarks {
    return this.ships.map((s) => ({ x: s.x, y: s.y, heading: s.heading, hurt: s.hurt }));
  }

  /** Each ship's planks if any have changed since last asked, by name. 0 = sunk. */
  damage(): Record<string, number> | null {
    if (!this.sunk.length && !this.ships.some((s) => s.dirty)) return null;
    for (const s of this.ships) s.dirty = false;
    const sunk = this.sunk;
    this.sunk = [];
    return Object.fromEntries([...sunk.map((n) => [n, 0]), ...this.ships.map((s) => [s.name, s.hull])]);
  }

  tick(dt: number, t: number, sea: SeaState, host: FleetHost): void {
    if (!(this.ships.length || this.wrecks.length) || !this.leg || dt <= 0) return;
    const p = host.life.pos;
    const on = host.life.sailing();
    // How fast you really go, currents and all. A jump (washed back, a reset) isn't speed.
    const vx = this.last ? (p.x - this.last.x) / dt : 0;
    const vy = this.last ? (p.y - this.last.y) / dt : 0;
    this.last = { x: p.x, y: p.y };
    const end = this.track[this.track.length - 1];
    if (!end || Math.hypot(end.x - p.x, end.y - p.y) > CRUMB) this.track.push({ x: p.x, y: p.y });
    if (this.track.length > 600) this.track.shift();
    this.course = wrap(this.course + wrap(host.life.heading() - this.course) * (1 - Math.exp(-0.7 * dt)));
    const made = THREE.MathUtils.clamp(vx * Math.sin(this.course) - vy * Math.cos(this.course), 0, 250);
    this.pace += (made - this.pace) * (1 - Math.exp(-1 * dt));

    this.lose(t, host);
    this.assign(on, t, host);
    for (const s of this.ships) {
      s.shake(dt, on ? host.sea.raiders() : []);
      s.unstick(dt, Math.hypot(s.x - p.x, s.y - p.y));
      const blocks = s.slip > 0 ? [] : this.near(s, host);
      s.sail(dt, host, this.course, this.pace, blocks, this.leg.width, this.track);
      s.clear(host, blocks, this.ships, this.leg);
      s.work(dt, host);
      this.report(s, t, on, host);
    }
    host.camera.updateMatrixWorld();
    this.view.setFromProjectionMatrix(new THREE.Matrix4().multiplyMatrices(host.camera.projectionMatrix, host.camera.matrixWorldInverse));
    this.wrecks = this.wrecks.filter((w) => {
      const under = w.founder(dt);
      if (under) w.dispose(this.scene);
      return !under;
    });
    for (const s of [...this.ships, ...this.wrecks]) s.draw(dt, t, sea, host, this.view);
  }

  /** Any that have taken their last hit go down, and stop being anyone's target. */
  private lose(t: number, host: FleetHost): void {
    const lost = this.ships.filter((s) => s.going >= 0);
    if (!lost.length) return;
    this.wrecks.push(...lost);
    this.sunk.push(...lost.map((s) => s.name));
    this.ships = this.ships.filter((s) => s.going < 0);
    host.sea.consorts = this.ships;
    audio.sfx('rockHit', { strength: 0.9 });
    const names = lost.map((s) => s.name).join(' and the ');
    this.say(t, 0, host, `The ${names} is going down! Your boats pick up her crew. A shipwright can raise her for a fee`, 4500);
  }

  /** Who fights whom: each ship takes the nearest pirate that is after you, a different one each if there are two. */
  private assign(on: boolean, t: number, host: FleetHost): void {
    const p = host.life.pos;
    const raiders = on ? host.sea.raiders() : [];
    for (const s of this.ships) {
      if (s.foe && (!raiders.includes(s.foe) || Math.hypot(s.x - p.x, s.y - p.y) > LEAVE)) s.foe = null;
      if (s.foe || s.hurt) continue;
      let best = Infinity;
      for (const r of raiders) {
        if (Math.hypot(r.x - p.x, r.y - p.y) > GUARD || Math.hypot(s.x - p.x, s.y - p.y) > LEAVE * 0.8) continue;
        const d = Math.hypot(r.x - s.x, r.y - s.y) + (this.ships.some((o) => o.foe === r) ? 500 : 0);
        if (d < best) {
          best = d;
          s.foe = r;
        }
      }
      if (s.foe) this.say(t, 6, host, this.ships.every((o) => o.foe) && this.ships.length > 1 ? 'Your escorts are going for the pirates!' : `The ${s.name} is going for the pirates!`, 2600);
    }
  }

  private report(s: EscortShip, t: number, on: boolean, host: FleetHost): void {
    if (s.justHurt) {
      s.justHurt = false;
      this.say(t, 0, host, `The ${s.name} is badly holed! ${s.hunter ? 'She is running, with the pirates after her. Help her or she may sink' : 'She breaks off to patch her hull'}`, 3600);
    } else if (s.justMended) {
      s.justMended = false;
      this.say(t, 0, host, `The ${s.name} is patched up and ready to fight again`, 2600);
    }
    if (s.foe || s.hurt) s.back = true;
    if (!on || s.foe || s.hurt) return;
    const d = Math.hypot(s.x - host.life.pos.x, s.y - host.life.pos.y);
    if (d < 400) s.back = false;
    if (!s.behind && !s.back && d > 700) {
      s.behind = true;
      this.say(t, 6, host, `The ${s.name} is falling behind. She'll catch up if you slow down`, 3000);
    } else if (s.behind && d < 260) {
      s.behind = false;
      this.say(t, 6, host, `The ${s.name} is back beside you`, 2000);
    }
  }

  /** Put a word up, unless the fleet has just said something (`gap` seconds; 0 for news that can't wait). */
  private say(t: number, gap: number, host: FleetHost, text: string, ms: number): void {
    if (gap > 0 && t < this.nextWord) return;
    this.nextWord = t + Math.max(gap, 3);
    host.life.banner(text, ms);
  }
}
