import * as THREE from 'three';
import { inked, toon } from './toon';
import { audio } from './audio';

// The hero's dog (stefanos's own dog): a ginger hound mix with a white chest and
// throat, a greying white muzzle, a black nose, dark eyes, soft floppy ears that are a
// shade darker than the coat, and a long ginger tail that never stops wagging.
// It goes everywhere with you: it rides in the boat, trots at your heel on every
// island and follows you into the cave. Nothing in the game can hurt it, and it is
// always happy. Modelled in code as smooth lofted shapes with painted-in markings
// (no model file) and animated in code. Faces +Z like a Person; the root sits on the
// ground under its paws.

const COAT = new THREE.Color(0xc27a3a);
const COAT_DARK = new THREE.Color(0x9c5a26);
const COAT_LIGHT = new THREE.Color(0xd9a266);
const WHITE = new THREE.Color(0xf0e8da);
const MUZZLE = new THREE.Color(0xdcd2c4);
const EAR = 0x8a4c22;
const NOSE = 0x141010;
const EYE = 0x22140b;
const TONGUE = 0xe06f7a;
const PAD = 0x2c2420;

type Mode = 'free' | 'boat';

interface Leg {
  hip: THREE.Group;
  knee: THREE.Group;
  front: boolean;
  /** Gait phase offset: diagonal pairs move together at the trot. */
  phase: number;
}

/** A cross-section along a loft: centre (y, z in the part's own space), half width and half height. */
type Station = [y: number, z: number, w: number, h: number];
/** Colours a loft vertex: local position, v (-1 underside .. 1 top/back), u (0 .. 1 along). */
type Paint = (p: THREE.Vector3, v: number, u: number, side: number) => THREE.Color;

const smooth = (a: number, b: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const crKnot = (p0: number, p1: number, p2: number, p3: number, t: number): number =>
  0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);

/**
 * A smooth, closed tube through `stations` (Catmull-Rom between them), with
 * superelliptic cross-sections square to the path and colours painted per vertex.
 * The path lies in the YZ plane; "up" in each section is the path tangent crossed with +X.
 */
function loft(stations: Station[], paint: Paint, steps = 28, ring = 18, x = 0): THREE.BufferGeometry {
  const n = stations.length;
  const at = (s: number): Station => {
    const f = s * (n - 1);
    const i = Math.min(n - 2, Math.floor(f));
    const t = f - i;
    const k = (j: number) => stations[Math.max(0, Math.min(n - 1, j))];
    return [0, 1, 2, 3].map((c) => crKnot(k(i - 1)[c], k(i)[c], k(i + 1)[c], k(i + 2)[c], t)) as Station;
  };
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const X = new THREE.Vector3(1, 0, 0);
  const p = new THREE.Vector3();
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const [cy, cz, w0, h0] = at(u);
    const [ay, az] = at(Math.max(0, u - 0.01));
    const [by, bz] = at(Math.min(1, u + 0.01));
    const T = new THREE.Vector3(0, by - ay, bz - az).normalize();
    const up = new THREE.Vector3().crossVectors(T, X).normalize();
    // Close the ends into soft rounded caps.
    const cap = i === 0 || i === steps ? 0.02 : 1;
    const w = Math.max(0.002, w0 * cap);
    const h = Math.max(0.002, h0 * cap);
    for (let j = 0; j < ring; j++) {
      const a = (j / ring) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const sx = Math.sign(ca) * Math.abs(ca) ** 0.85;
      const sy = Math.sign(sa) * Math.abs(sa) ** 0.85;
      p.set(x + sx * w, cy, cz).addScaledVector(up, sy * h);
      pos.push(p.x, p.y, p.z);
      const c = paint(p, sa, u, sx);
      col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < ring; j++) {
      const a = i * ring + j;
      const b = i * ring + ((j + 1) % ring);
      const c = a + ring;
      const d = b + ring;
      idx.push(a, b, c, b, d, c);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

let furMat: THREE.MeshPhysicalMaterial | null = null;
/** Short coat: matte with a soft sheen at grazing angles, coloured per vertex. */
const fur = (): THREE.MeshPhysicalMaterial =>
  (furMat ??= new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.82, sheen: 0.7, sheenRoughness: 0.45, sheenColor: new THREE.Color(0xf2c890) }));
const part = (geo: THREE.BufferGeometry): THREE.Mesh => inked(geo, fur());
const ell = (rx: number, ry: number, rz: number, colour: number, rough = 0.85): THREE.Mesh => {
  const m = inked(new THREE.SphereGeometry(1, 20, 14), toon(colour, { roughness: rough }));
  m.scale.set(rx, ry, rz);
  return m;
};
const tmp = new THREE.Color();
const mix = (a: THREE.Color, b: THREE.Color, k: number): THREE.Color => tmp.copy(a).lerp(b, Math.min(1, Math.max(0, k)));
/** Ginger, a touch darker along the back and lighter underneath. */
const coatShade = (v: number): THREE.Color => (v > 0 ? mix(COAT, COAT_DARK, v * v * 0.8) : mix(COAT, COAT_LIGHT, -v * 0.7));

export class Dog {
  readonly root = new THREE.Group();
  /** Rises and pitches for the gait and sitting; the legs stay planted under it. */
  private torso = new THREE.Group();
  private neck = new THREE.Group();
  private head = new THREE.Group();
  private jaw = new THREE.Group();
  private tongue: THREE.Mesh;
  private ears: THREE.Group[] = [];
  private tail: THREE.Group[] = [];
  private legs: Leg[] = [];
  private gait = 0;
  private sitT = 0;
  private idle = 0;
  private hop = 0;
  private tilt = 0;
  private tiltTarget = 0;
  private nextTilt = 2;
  private nextBark = 8 + Math.random() * 10;
  private look = 0;
  private lookTarget = 0;
  private mode: Mode = 'free';
  // Following on foot.
  private pos = new THREE.Vector2();
  private facing = 0;
  private speed = 0;
  private placed = false;
  private stuck = 0;

  constructor() {
    this.root.add(this.torso);
    this.torso.position.y = 0.47;
    // A good-sized hound: about 62 cm at the shoulder.
    this.root.scale.setScalar(1.15);

    // Body, rump to chest: rounded hips, a tucked waist and a deep chest; a white
    // bib down the front of the chest and a pale belly.
    const body: Station[] = [
      [0.04, -0.37, 0.05, 0.05],
      [0.035, -0.33, 0.1, 0.11],
      [0.03, -0.25, 0.125, 0.14],
      [0.028, -0.16, 0.122, 0.138],
      [0.045, -0.06, 0.106, 0.112],
      [0.02, 0.05, 0.124, 0.152],
      [0.0, 0.15, 0.134, 0.172],
      [0.012, 0.24, 0.124, 0.158],
      [0.04, 0.31, 0.098, 0.125],
      [0.06, 0.36, 0.05, 0.06],
    ];
    this.torso.add(
      part(
        loft(body, (p, v, _u, side) => {
          const bib = smooth(0.12, 0.26, p.z) * smooth(0.45, -0.1, v) * smooth(1.0, 0.6, Math.abs(side));
          const belly = smooth(-0.5, -0.85, v) * smooth(-0.2, -0.05, p.z);
          return mix(coatShade(v), WHITE, Math.max(bib, belly));
        }, 36, 22),
      ),
    );

    // Neck rising from the shoulders, white at the throat.
    this.neck.position.set(0, 0.07, 0.27);
    this.neck.rotation.x = -0.6;
    this.torso.add(this.neck);
    const neck: Station[] = [
      [-0.04, -0.01, 0.09, 0.1],
      [0.06, 0.0, 0.082, 0.085],
      [0.15, 0.01, 0.072, 0.074],
      [0.22, 0.02, 0.066, 0.07],
    ];
    // In neck space the path runs up +Y, so the section's "up" is -Z: v > 0 is the nape.
    this.neck.add(part(loft(neck, (_p, v, _u, side) => mix(coatShade(v), WHITE, smooth(0.0, -0.55, v) * smooth(0.95, 0.5, Math.abs(side))), 14, 18)));

    // Head: a broad skull, a clear stop, and a long muzzle greying to white at the tip and chin.
    this.head.position.set(0, 0.2, 0.01);
    this.head.rotation.x = 0.55;
    this.head.scale.setScalar(1.15);
    this.neck.add(this.head);
    const head: Station[] = [
      [0.035, -0.11, 0.03, 0.03],
      [0.035, -0.085, 0.074, 0.074],
      [0.035, -0.035, 0.098, 0.088],
      [0.025, 0.025, 0.094, 0.084],
      [0.005, 0.075, 0.074, 0.066],
      [-0.018, 0.12, 0.058, 0.052],
      [-0.024, 0.175, 0.05, 0.046],
      [-0.022, 0.215, 0.04, 0.036],
      [-0.02, 0.235, 0.02, 0.02],
    ];
    this.head.add(
      part(
        loft(head, (p, v) => {
          const grey = smooth(0.1, 0.2, p.z) * (v < 0.35 ? 1 : 0.55) + smooth(0.05, 0.12, p.z) * smooth(-0.2, -0.7, v);
          return mix(v > 0.5 && p.z < 0.08 ? mix(COAT, COAT_DARK, (v - 0.5) * 0.8) : COAT, MUZZLE, grey);
        }, 30, 20),
      ),
    );
    const nose = ell(0.03, 0.022, 0.02, NOSE, 0.25);
    nose.position.set(0, -0.006, 0.236);
    this.head.add(nose);
    for (const s of [-1, 1]) {
      const eye = ell(0.018, 0.017, 0.012, EYE, 0.12);
      eye.position.set(s * 0.05, 0.04, 0.072);
      eye.rotation.y = s * 0.5;
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.0045, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      glint.position.set(s * 0.053 + 0.004, 0.047, 0.081);
      // A soft brow over each eye.
      const brow = ell(0.024, 0.01, 0.02, 0xc98446);
      brow.position.set(s * 0.04, 0.07, 0.058);
      brow.rotation.z = -s * 0.35; // lifted at the inner corner: a soft, hopeful look
      this.head.add(eye, glint, brow);
      // Big, soft ears hang from the top corners of the skull and swing as it moves.
      const ear = new THREE.Group();
      ear.position.set(s * 0.072, 0.075, -0.035);
      ear.rotation.z = s * 0.3;
      const flap = ell(0.016, 0.1, 0.066, EAR);
      flap.position.set(s * 0.012, -0.08, 0.005);
      flap.rotation.x = 0.15;
      ear.add(flap);
      this.head.add(ear);
      this.ears.push(ear);
    }
    // Open, smiling mouth: a pale lower jaw and a pink tongue lolling out.
    this.jaw.position.set(0, -0.055, 0.08);
    this.jaw.rotation.x = 0.22;
    const chin = ell(0.04, 0.02, 0.085, MUZZLE.getHex());
    chin.position.set(0, -0.004, 0.06);
    this.tongue = ell(0.03, 0.009, 0.055, TONGUE, 0.35);
    this.tongue.position.set(0.006, 0.008, 0.1);
    this.jaw.add(chin, this.tongue);
    this.head.add(this.jaw);

    // Legs: a muscled upper leg from the shoulder or hip, a slim lower leg, a paw.
    const legAt: [number, number, number, boolean, number][] = [
      [-0.068, -0.03, 0.19, true, 0],
      [0.068, -0.03, 0.19, true, Math.PI],
      [-0.07, 0.0, -0.22, false, Math.PI],
      [0.07, 0.0, -0.22, false, 0],
    ];
    const legPaint: Paint = (_p, v, u) => mix(COAT, COAT_LIGHT, u * 0.4 + (v < 0 ? 0.15 : 0));
    for (const [x, y, z, front, phase] of legAt) {
      const hip = new THREE.Group();
      hip.position.set(x, y, z);
      const upper: Station[] = front
        ? [[0.1, 0.0, 0.02, 0.03], [0.03, 0.0, 0.048, 0.075], [-0.06, 0.005, 0.046, 0.06], [-0.15, 0.0, 0.036, 0.042], [-0.215, 0.0, 0.03, 0.034]]
        : [[0.11, -0.01, 0.02, 0.04], [0.04, -0.01, 0.056, 0.1], [-0.05, 0.0, 0.055, 0.088], [-0.15, 0.015, 0.04, 0.052], [-0.225, 0.02, 0.03, 0.034]];
      hip.add(part(loft(upper, legPaint, 16, 14)));
      const knee = new THREE.Group();
      knee.position.set(0, front ? -0.215 : -0.225, front ? 0 : 0.02);
      const lower: Station[] = [[0.02, 0, 0.029, 0.032], [-0.08, 0, 0.026, 0.029], [-0.19, 0.005, 0.025, 0.028]];
      knee.add(part(loft(lower, (_p, _v, u) => mix(COAT, COAT_LIGHT, 0.4 + u * 0.3), 12, 12)));
      const paw = ell(0.036, 0.024, 0.05, front ? COAT_LIGHT.getHex() : WHITE.getHex());
      paw.position.set(0, -0.2, 0.022);
      const pads = ell(0.028, 0.008, 0.035, PAD, 0.5);
      pads.position.set(0, -0.22, 0.018);
      knee.add(paw, pads);
      hip.add(knee);
      this.torso.add(hip);
      this.legs.push({ hip, knee, front, phase });
    }

    // Tail: a chain of overlapping segments carried high, tapering, wagging from the root.
    const tailRoot = new THREE.Group();
    tailRoot.position.set(0, 0.07, -0.34);
    tailRoot.rotation.x = -0.75; // carried up and back
    this.torso.add(tailRoot);
    let parent: THREE.Object3D = tailRoot;
    for (let i = 0; i < 8; i++) {
      const seg = new THREE.Group();
      if (i > 0) seg.position.y = 0.05;
      const r = 0.027 - i * 0.0026;
      const bone = inked(new THREE.CapsuleGeometry(r, 0.04, 6, 12), toon(i > 5 ? COAT_LIGHT.getHex() : COAT.getHex(), { roughness: 0.85 }));
      bone.position.y = 0.025;
      seg.add(bone);
      parent.add(seg);
      this.tail.push(seg);
      parent = seg;
    }

    this.root.traverse((o) => {
      o.castShadow = true;
    });
  }

  /** In the boat: braced on the floorboards, rocking with the hull. */
  ride(): void {
    this.mode = 'boat';
    this.speed = 0;
  }

  /** Arriving somewhere new: the next follow() puts it at your heel. */
  arrive(): void {
    this.placed = false;
  }

  /** Put the dog down at your heel (on arriving somewhere new). */
  place(x: number, z: number, facing: number, y = 0): void {
    this.mode = 'free';
    this.pos.set(x, z);
    this.facing = facing;
    this.speed = 0;
    this.placed = true;
    this.root.position.set(x, y, z);
    this.root.rotation.y = facing;
  }

  /**
   * Trot after the hero, keeping a spot at their side (`back` metres behind, negative
   * = ahead; `side` metres to their right). `ground` gives the height under a point;
   * `ok` says whether the dog can stand there.
   */
  follow(
    dt: number,
    t: number,
    hx: number,
    hz: number,
    heroFacing: number,
    ground: (x: number, z: number) => number,
    ok: (x: number, z: number) => boolean = () => true,
    back = 0.4,
    side = 1.0,
  ): void {
    const tx = hx - Math.sin(heroFacing) * back + Math.cos(heroFacing) * side;
    const tz = hz - Math.cos(heroFacing) * back - Math.sin(heroFacing) * side;
    if (!this.placed || Math.hypot(this.pos.x - hx, this.pos.y - hz) > 14) this.place(ok(tx, tz) ? tx : hx, ok(tx, tz) ? tz : hz, heroFacing, ground(hx, hz));
    const dx = tx - this.pos.x;
    const dz = tz - this.pos.y;
    const d = Math.hypot(dx, dz);
    const heroD = Math.hypot(hx - this.pos.x, hz - this.pos.y);
    // Keeps up easily (it's a dog): trots near, gallops when left behind.
    const want = d < 0.35 ? 0 : Math.min(9, 1.5 + d * 2.2);
    this.speed += (want - this.speed) * Math.min(1, dt * 6);
    let moved = false;
    if (this.speed > 0.05 && d > 0.01) {
      const step = Math.min(d, this.speed * dt);
      const nx = this.pos.x + (dx / d) * step;
      const nz = this.pos.y + (dz / d) * step;
      if (ok(nx, nz)) this.pos.set(nx, nz);
      else if (ok(nx, this.pos.y)) this.pos.x = nx;
      else if (ok(this.pos.x, nz)) this.pos.y = nz;
      moved = true;
      const face = Math.atan2(dx, dz);
      this.facing += Math.atan2(Math.sin(face - this.facing), Math.cos(face - this.facing)) * Math.min(1, dt * 10);
      // Stuck behind something: hop to your side.
      const now = Math.hypot(tx - this.pos.x, tz - this.pos.y);
      this.stuck = now > d - step * 0.3 && d > 1.5 ? this.stuck + dt : 0;
      if (this.stuck > 1.2) {
        this.stuck = 0;
        this.place(ok(tx, tz) ? tx : hx, ok(tx, tz) ? tz : hz, heroFacing, ground(hx, hz));
      }
    } else if (heroD > 0.6) {
      // Standing by: turn to watch you.
      const face = Math.atan2(hx - this.pos.x, hz - this.pos.y);
      this.facing += Math.atan2(Math.sin(face - this.facing), Math.cos(face - this.facing)) * Math.min(1, dt * 3);
    }
    if (!moved) this.speed = Math.max(0, this.speed - dt * 8);
    this.root.position.set(this.pos.x, ground(this.pos.x, this.pos.y), this.pos.y);
    this.root.rotation.y = this.facing;
    this.update(dt, t, this.speed);
  }

  /** A happy bark (or two). */
  bark(): void {
    audio.sfx('bark');
    this.hop = 1;
  }

  /** Animate: gait at `speed` m/s, sitting when idle, and always wagging and smiling. */
  update(dt: number, t: number, speed = 0): void {
    const moving = speed > 0.3;
    this.idle = moving ? 0 : this.idle + dt;
    // Sit down after standing a moment (not in the boat: it stands to see over the side).
    const sit = this.mode === 'free' && this.idle > 2.5 ? 1 : 0;
    this.sitT += (sit - this.sitT) * Math.min(1, dt * 4);
    const s = this.sitT;

    // Trot: diagonal pairs; faster speed = faster, longer strides and a bounding gallop.
    const stride = Math.min(1, speed / 4);
    this.gait += dt * (moving ? 5 + speed * 1.6 : 0);
    const g = this.gait;
    for (const leg of this.legs) {
      const ph = g + leg.phase + (speed > 6 && !leg.front ? 0.6 : 0);
      const swing = moving ? Math.sin(ph) * (0.35 + 0.35 * stride) : 0;
      const lift = moving ? Math.max(0, Math.cos(ph)) * (0.5 + 0.3 * stride) : 0;
      if (leg.front) {
        leg.hip.rotation.x = swing + s * 0.55;
        leg.knee.rotation.x = lift * 0.9;
      } else {
        // Sitting: hind legs fold forward under the hips.
        leg.hip.rotation.x = swing - s * 0.45;
        leg.knee.rotation.x = -lift * 0.7 + s * 2.0;
      }
    }

    // Body: bob with the stride, lean back and drop the rump to sit, little happy hops.
    this.hop = Math.max(0, this.hop - dt * 3);
    const hopY = Math.sin(this.hop * Math.PI) * 0.08;
    const bob = moving ? Math.abs(Math.sin(g)) * 0.025 * (0.6 + stride) : Math.sin(t * 2.2) * 0.004;
    this.torso.position.y = 0.47 + bob + hopY - s * 0.1;
    this.torso.rotation.x = -s * 0.55 + (moving ? Math.sin(g * 2) * 0.03 * stride : 0);
    this.torso.position.z = -s * 0.04;

    // Head: looks about, cocks to one side now and then, nods with the trot.
    this.nextTilt -= dt;
    if (this.nextTilt <= 0) {
      this.nextTilt = 2 + Math.random() * 4;
      this.tiltTarget = Math.random() < 0.45 ? (Math.random() < 0.5 ? -0.35 : 0.35) : 0;
      this.lookTarget = moving ? 0 : (Math.random() - 0.5) * 1.2;
    }
    this.tilt += (this.tiltTarget - this.tilt) * Math.min(1, dt * 5);
    this.look += (this.lookTarget - this.look) * Math.min(1, dt * 3);
    this.neck.rotation.x = -0.6 + s * 0.3 + (moving ? Math.sin(g * 2) * 0.05 : 0);
    this.neck.rotation.y = this.look * 0.5;
    this.head.rotation.set(0.55 + s * 0.15, this.look * 0.5, this.tilt);

    // Panting: jaw open, tongue bouncing out of a big smile.
    const pant = Math.sin(t * (moving ? 16 : 11));
    this.jaw.rotation.x = 0.24 + pant * 0.07;
    this.tongue.position.z = 0.1 + pant * 0.008;
    this.tongue.scale.z = 0.055 + (moving ? 0.012 : 0.004) * (1 + pant);

    // Ears swing with the head and flap at a run.
    for (const [i, ear] of this.ears.entries()) {
      const sgn = i === 0 ? -1 : 1;
      ear.rotation.z = sgn * (0.3 + (moving ? 0.12 * stride + Math.sin(g * 2 + i) * 0.1 * stride : 0)) - this.tilt * 0.6;
      ear.rotation.x = moving ? -0.25 * stride + Math.sin(g * 2) * 0.08 : Math.sin(t * 1.3 + i) * 0.03;
    }

    // The tail: always wagging, harder when it's on the move or just barked.
    const wagRate = 13 + (moving ? 3 : 0) + this.hop * 6;
    const wagAmp = 0.55 + this.hop * 0.3;
    this.tail.forEach((seg, i) => {
      seg.rotation.z = Math.sin(t * wagRate - i * 0.55) * wagAmp * (i === 0 ? 1 : 0.35);
      if (i > 0) seg.rotation.x = -0.09 - (moving ? 0.04 : 0);
    });
    // The whole rear sways a little with each wag.
    this.torso.rotation.y = Math.sin(t * wagRate) * 0.035;

    // A happy woof now and then.
    this.nextBark -= dt;
    if (this.nextBark <= 0) {
      this.nextBark = 18 + Math.random() * 30;
      this.bark();
    }
  }
}
