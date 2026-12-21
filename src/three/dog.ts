import * as THREE from 'three';
import { inked, toon } from './toon';
import { audio } from './audio';

/** Her name (stefanos's dog). */
export const DOG_NAME = 'Penny';

// Penny, the hero's dog (stefanos's own dog). She's a Labrador and shepherd mix: a ginger
// coat that is darker and redder along the back and paler underneath, a white chest
// and throat, a greying white muzzle, a big black nose, warm brown eyes, soft folded
// ears a shade darker than the coat and a thick otter tail that never stops wagging.
// She goes everywhere with you: she rides in the boat, trots at your side on every
// island and follows you into the cave. Nothing in the game can hurt her, and she is
// always happy.
//
// Everything is built and animated in code (no model file): smooth lofted shapes with
// painted-in markings, a coat of shell fur (layers of strands pushed out along the
// surface), a tail bent on the CPU each frame, springy ears, blinking eyes, breathing,
// and poses blended together: standing, trotting, galloping, sitting, lying down and
// a play bow. Faces +Z like a Person; the root sits on the ground under her paws.

const COAT = new THREE.Color(0xc98840);
const COAT_DARK = new THREE.Color(0x9a5524);
const COAT_LIGHT = new THREE.Color(0xe0ab70);
const CREAM = new THREE.Color(0xeedcbf);
const WHITE = new THREE.Color(0xf3ece0);
const MUZZLE = new THREE.Color(0xdfd6ca);
const EAR = new THREE.Color(0x8c4a20);
const EAR_INNER = new THREE.Color(0xc98a76);
const NOSE = 0x121010;
const TONGUE = 0xdf6a78;
const PAD = 0x2a221e;
const NAIL = 0x2e2824;

const SHELLS = 9;
const BALL_R = 0.045;

type Mode = 'free' | 'boat';

interface Leg {
  hip: THREE.Group;
  knee: THREE.Group;
  paw: THREE.Group;
  front: boolean;
  side: number;
}

/** A cross-section along a loft: centre (y, z in the part's own space), half width and half height. */
type Station = [y: number, z: number, w: number, h: number];
/** Colours a loft vertex: local position, v (-1 underside .. 1 top/back), u (0 .. 1 along), side (-1 .. 1). */
type Paint = (p: THREE.Vector3, v: number, u: number, side: number) => THREE.Color;
/** Fur length multiplier at a loft vertex (same arguments). */
type Pile = (p: THREE.Vector3, v: number, u: number, side: number) => number;

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
const crKnot = (p0: number, p1: number, p2: number, p3: number, t: number): number =>
  0.5 * (2 * p1 + (-p0 + p2) * t + (2 * p0 - 5 * p1 + 4 * p2 - p3) * t * t + (-p0 + 3 * p1 - 3 * p2 + p3) * t * t * t);
const tmp = new THREE.Color();
const mix = (a: THREE.Color, b: THREE.Color, k: number): THREE.Color => tmp.copy(a).lerp(b, clamp01(k));
/** Ginger, darker and redder along the back, paler and creamier underneath. */
const coatShade = (v: number): THREE.Color => (v > 0 ? mix(COAT, COAT_DARK, v * v * 0.85) : mix(COAT, CREAM, -v * 0.55));

/**
 * A smooth, closed tube through `stations` (Catmull-Rom between them), with
 * superelliptic cross-sections square to the path, colours painted per vertex and a
 * per-vertex fur length. The path lies in the YZ plane; "up" in each section is the
 * path tangent crossed with +X.
 */
function loft(stations: Station[], paint: Paint, pile: Pile | number = 1, steps = 28, ring = 18): THREE.BufferGeometry {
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
  const fur: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  const X = new THREE.Vector3(1, 0, 0);
  const p = new THREE.Vector3();
  let arc = 0;
  let prev: Station | null = null;
  for (let i = 0; i <= steps; i++) {
    const u = i / steps;
    const [cy, cz, w0, h0] = at(u);
    if (prev) arc += Math.hypot(cy - prev[0], cz - prev[1]);
    prev = [cy, cz, w0, h0];
    // Fur strands are laid out in (along, around) metres on the surface.
    const perim = Math.PI * 2 * Math.sqrt((w0 * w0 + h0 * h0) / 2);
    const [ay, az] = at(Math.max(0, u - 0.01));
    const [by, bz] = at(Math.min(1, u + 0.01));
    const T = new THREE.Vector3(0, by - ay, bz - az).normalize();
    const up = new THREE.Vector3().crossVectors(T, X).normalize();
    // Round the ends off into soft caps.
    const cap = i === 0 || i === steps ? 0.02 : 1;
    const w = Math.max(0.002, w0 * cap);
    const h = Math.max(0.002, h0 * cap);
    for (let j = 0; j < ring; j++) {
      const a = (j / ring) * Math.PI * 2;
      const ca = Math.cos(a);
      const sa = Math.sin(a);
      const sx = Math.sign(ca) * Math.abs(ca) ** 0.85;
      const sy = Math.sign(sa) * Math.abs(sa) ** 0.85;
      p.set(sx * w, cy, cz).addScaledVector(up, sy * h);
      pos.push(p.x, p.y, p.z);
      const c = paint(p, sa, u, sx);
      col.push(c.r, c.g, c.b);
      fur.push(typeof pile === 'number' ? pile : pile(p, sa, u, sx));
      uv.push(arc, (j / ring) * perim);
    }
  }
  for (let i = 0; i < steps; i++) {
    for (let j = 0; j < ring; j++) {
      const a = i * ring + j;
      const b = i * ring + ((j + 1) % ring);
      idx.push(a, b, a + ring, b, b + ring, a + ring);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('fur', new THREE.Float32BufferAttribute(fur, 1));
  geo.setAttribute('furUv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// ---------------------------------------------------------------- fur

let skinMat: THREE.MeshStandardMaterial | null = null;
/** The skin under the coat: the root colour of the hair, a little darker. */
const skin = (): THREE.MeshStandardMaterial => (skinMat ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, color: 0xd8d0c8 }));

let shellMat: THREE.MeshStandardMaterial | null = null;
let earMat: THREE.MeshStandardMaterial | null = null;
/**
 * Shell fur: one instanced draw per part, each instance a layer pushed out along the
 * normal. Strands are cells of 3D noise in the part's own space; a cell survives up to
 * its own random height and thins toward the tip. Layers darken toward the roots and
 * droop a little under their own weight.
 */
function shellMaterial(): THREE.MeshStandardMaterial {
  if (shellMat) return shellMat;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.85 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace(
        '#include <common>',
        `#include <common>
        attribute float fur;
        attribute vec2 furUv;
        varying float vShell;
        varying vec2 vFurP;`,
      )
      .replace(
        '#include <begin_vertex>',
        `#include <begin_vertex>
        vShell = float(gl_InstanceID + 1) / ${SHELLS}.0;
        vFurP = furUv * 300.0;
        float len = 0.0085 * fur * vShell;
        transformed += normalize(objectNormal) * len;
        transformed.y -= len * vShell * 0.45;`,
      );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying float vShell;
        varying vec2 vFurP;
        float furHash(vec2 c) { return fract(sin(dot(c, vec2(12.9898, 78.233))) * 43758.5453); }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec2 cell = floor(vFurP);
          vec2 jit = vec2(furHash(cell + 3.1), furHash(cell + 5.7)) - 0.5;
          vec2 f = fract(vFurP) - 0.5 - jit * 0.4;
          float h = 0.4 + 0.6 * furHash(cell);
          float thin = 1.0 - vShell / h;
          if (thin <= 0.0 || length(f) > 0.12 + 0.55 * thin) discard;
          float tone = 0.9 + 0.2 * furHash(cell + 7.0);
          diffuseColor.rgb *= mix(0.62, 1.1, vShell) * tone;
        }`,
      );
  };
  shellMat = m;
  return m;
}

/** A furred part: the skin mesh plus its instanced fur layers. */
function furred(geo: THREE.BufferGeometry, dynamic = false): THREE.Group {
  const g = new THREE.Group();
  const base = inked(geo, skin());
  const shells = new THREE.InstancedMesh(geo, shellMaterial(), SHELLS);
  shells.castShadow = false;
  shells.receiveShadow = true;
  // Instance matrices stay identity: the shader does the offset.
  if (dynamic) base.frustumCulled = shells.frustumCulled = false;
  g.add(base, shells);
  return g;
}

const ell = (rx: number, ry: number, rz: number, colour: number | THREE.Color, rough = 0.85): THREE.Mesh => {
  const m = inked(new THREE.SphereGeometry(1, 20, 14), toon(colour instanceof THREE.Color ? colour.getHex() : colour, { roughness: rough }));
  m.scale.set(rx, ry, rz);
  return m;
};

/**
 * A soft folded ear hanging flat against the side of the head: a rounded leaf, widest
 * a little below the fold, bulging outward in the middle with the tip lifting away.
 * Two skins: the coat outside, the paler inner ear facing the head.
 */
function earGeometry(len: number, wide: number, side: number): THREE.BufferGeometry {
  const cols = 9;
  const rows = 12;
  const pos: number[] = [];
  const col: number[] = [];
  const fur: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (const face of [0, 1]) {
    for (let r = 0; r <= rows; r++) {
      const v = r / rows;
      const half = wide * 0.5 * Math.sin(Math.PI * (0.12 + 0.88 * v)) ** 0.6 * (1 - 0.25 * v * v);
      for (let c = 0; c <= cols; c++) {
        const u = (c / cols) * 2 - 1;
        const out = 0.012 * (1 - u * u) + v * v * 0.012 - (face ? 0.0035 : 0);
        pos.push(side * (0.004 + out), -v * len, u * half);
        const edge = smooth(0.6, 1, Math.abs(u)) * 0.6 + v * 0.25;
        const cc = face ? mix(EAR_INNER, EAR, 0.35 + edge) : mix(EAR, COAT_DARK.clone().multiplyScalar(0.7), edge);
        col.push(cc.r, cc.g, cc.b);
        fur.push(face ? 0 : 0.45);
        uv.push(v * len, u * half);
      }
    }
  }
  const stride = cols + 1;
  const off = (rows + 1) * stride;
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const a = r * stride + c;
      const d = a + stride;
      idx.push(a, d, a + 1, a + 1, d, d + 1, a + off, a + 1 + off, d + off, a + 1 + off, d + 1 + off, d + off);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setAttribute('fur', new THREE.Float32BufferAttribute(fur, 1));
  geo.setAttribute('furUv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// ---------------------------------------------------------------- the tail

const TAIL_SEGS = 9;
const TAIL_LEN = 0.44;

/** The tail: a lofted otter tail, thick at the root and tapering, re-bent every frame. */
class Tail {
  readonly geo: THREE.BufferGeometry;
  private rest: { ring: number; ox: number; oz: number }[] = [];
  private q: THREE.Quaternion[] = [];
  private p: THREE.Vector3[] = [];

  constructor() {
    const ring = 14;
    const rings = TAIL_SEGS * 2 + 1;
    const pos: number[] = [];
    const col: number[] = [];
    const fur: number[] = [];
    const uv: number[] = [];
    const idx: number[] = [];
    for (let r = 0; r < rings; r++) {
      const s = r / (rings - 1);
      const rad = r === rings - 1 ? 0.004 : lerp(0.036, 0.011, s ** 0.85);
      for (let j = 0; j < ring; j++) {
        const a = (j / ring) * Math.PI * 2;
        this.rest.push({ ring: r, ox: Math.cos(a) * rad, oz: Math.sin(a) * rad * 1.05 });
        pos.push(0, 0, 0);
        // Darker on top, paler under, a lighter flag at the tip.
        const c = mix(mix(COAT, COAT_DARK, Math.max(0, -Math.sin(a)) * 0.5 + 0.15), COAT_LIGHT, smooth(0.75, 1, s) * 0.6);
        col.push(c.r, c.g, c.b);
        fur.push(1.4 + s * 0.7);
        uv.push(s * TAIL_LEN, (j / ring) * Math.PI * 2 * rad);
      }
    }
    for (let r = 0; r < rings - 1; r++) {
      for (let j = 0; j < ring; j++) {
        const a = r * ring + j;
        const b = r * ring + ((j + 1) % ring);
        idx.push(a, a + ring, b, b, a + ring, b + ring);
      }
    }
    this.geo = new THREE.BufferGeometry();
    this.geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    this.geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    this.geo.setAttribute('fur', new THREE.Float32BufferAttribute(fur, 1));
    this.geo.setAttribute('furUv', new THREE.Float32BufferAttribute(uv, 2));
    this.geo.setIndex(idx);
    for (let i = 0; i <= TAIL_SEGS; i++) {
      this.q.push(new THREE.Quaternion());
      this.p.push(new THREE.Vector3());
    }
    this.bend(-0.8, -0.05, () => 0);
  }

  /**
   * Bend: `lift` is the root's angle back from straight up (about X), `curl` how much
   * each joint bends further, and `wag(i)` the sideways angle at joint i.
   */
  bend(lift: number, curl: number, wag: (i: number) => number): void {
    const seg = TAIL_LEN / TAIL_SEGS;
    const e = new THREE.Euler();
    const step = new THREE.Quaternion();
    const acc = new THREE.Quaternion();
    this.p[0].set(0, 0, 0);
    for (let i = 0; i < TAIL_SEGS; i++) {
      e.set(i === 0 ? lift : curl, 0, wag(i));
      step.setFromEuler(e);
      acc.multiply(step);
      this.q[i].copy(acc);
      this.p[i + 1].set(0, seg, 0).applyQuaternion(acc).add(this.p[i]);
    }
    const pos = this.geo.attributes.position as THREE.BufferAttribute;
    const frame = new THREE.Quaternion();
    const v = new THREE.Vector3();
    const centre = new THREE.Vector3();
    for (let k = 0; k < this.rest.length; k++) {
      const { ring, ox, oz } = this.rest[k];
      const joint = ring >> 1;
      if (ring % 2 === 0) {
        // On a joint: halfway between the two segments' turns.
        frame.copy(this.q[Math.max(0, joint - 1)]).slerp(this.q[Math.min(TAIL_SEGS - 1, joint)], 0.5);
        centre.copy(this.p[joint]);
      } else {
        frame.copy(this.q[joint]);
        centre.copy(this.p[joint]).add(this.p[joint + 1]).multiplyScalar(0.5);
      }
      v.set(ox, 0, oz).applyQuaternion(frame).add(centre);
      pos.setXYZ(k, v.x, v.y, v.z);
    }
    pos.needsUpdate = true;
    this.geo.computeVertexNormals();
  }
}

// ---------------------------------------------------------------- poses

/** Joint angles for one pose. Leg angles are relative to the body; `pitch` < 0 lifts the chest. */
interface Pose {
  y: number;
  pitch: number;
  fHip: number;
  fKnee: number;
  hHip: number;
  hKnee: number;
  neck: number;
  head: number;
  tail: number;
}
const STAND: Pose = { y: 0.47, pitch: 0, fHip: 0.02, fKnee: 0.04, hHip: -0.32, hKnee: 0.62, neck: -0.62, head: 0.58, tail: -0.75 };
const SIT: Pose = { y: 0.37, pitch: -0.6, fHip: 0.62, fKnee: 0, hHip: -0.72, hKnee: 2.0, neck: -0.3, head: 0.72, tail: -1.2 };
const LIE: Pose = { y: 0.2, pitch: 0.04, fHip: -1.32, fKnee: 0.1, hHip: -1.2, hKnee: 2.55, neck: -0.25, head: 0.5, tail: -1.55 };
const BOW: Pose = { y: 0.37, pitch: 0.45, fHip: -1.45, fKnee: 0.32, hHip: -0.75, hKnee: 0.62, neck: -0.95, head: 0.95, tail: -0.55 };

export class Dog {
  readonly root = new THREE.Group();
  /** Rises and pitches for the gait and poses; the legs stay planted under it. */
  private torso = new THREE.Group();
  private chest = new THREE.Group();
  private neck = new THREE.Group();
  private head = new THREE.Group();
  private jaw = new THREE.Group();
  private tongue!: THREE.Mesh;
  private eyes: THREE.Object3D[] = [];
  private ears: THREE.Group[] = [];
  private earState = [
    { a: 0, v: 0, b: 0, bv: 0 },
    { a: 0, v: 0, b: 0, bv: 0 },
  ];
  private tailRoot = new THREE.Group();
  private tail = new Tail();
  private legs: Leg[] = [];
  private gait = 0;
  // Pose weights.
  private sitW = 0;
  private lieW = 0;
  private bowW = 0;
  private bowT = 0;
  private idle = 0;
  private hop = 0;
  private tilt = 0;
  private tiltTarget = 0;
  private nextTilt = 2;
  private nextBark = 8 + Math.random() * 10;
  private nextBlink = 2;
  private blinkT = 1;
  private look = 0;
  private lookTarget = 0;
  private lastHeadYaw = 0;
  private wagPhase = 0;
  private mode: Mode = 'free';
  // Following on foot.
  private pos = new THREE.Vector2();
  private facing = 0;
  private speed = 0;
  private placed = false;
  private stuck = 0;
  private wasMoving = false;
  // Fetch.
  /** Her ball (a stitched leather ball). The owner adds it to the scene. */
  readonly ball: THREE.Mesh;
  private fetch: 'none' | 'flying' | 'carry' | 'sniff' | 'dig' = 'none';
  private sniffAt = new THREE.Vector2();
  private sniffDelay = 0;
  private digT = 0;
  /** Seconds left sitting for her treat. */
  private sitHold = 0;
  private ballPos = new THREE.Vector3();
  private ballVel = new THREE.Vector3();
  private ballLastOk = new THREE.Vector2();
  private chaseT = 0;
  private mouth = new THREE.Object3D();
  /** Seconds of extra delight after a pat. */
  private joy = 0;

  constructor() {
    this.ball = inked(new THREE.SphereGeometry(BALL_R, 16, 12), toon(0xb0662e, { roughness: 0.7 }));
    const seam = new THREE.Mesh(new THREE.TorusGeometry(BALL_R * 1.005, BALL_R * 0.08, 4, 24), toon(0xe8dcc0, { roughness: 0.8 }));
    this.ball.add(seam);
    this.ball.visible = false;
    this.root.add(this.torso);
    // About 58 cm at the shoulder.
    this.root.scale.setScalar(1.08);
    this.torso.position.y = STAND.y;
    this.torso.add(this.chest);

    // Body, rump to chest: a sturdy Lab barrel with a shepherd's length and a topline
    // that falls slightly from the withers to the croup. A white bib down the front of
    // the chest, a cream belly, and a longer coat over the shoulders and rump.
    const body: Station[] = [
      [0.035, -0.385, 0.05, 0.05],
      [0.03, -0.345, 0.104, 0.112],
      [0.025, -0.265, 0.13, 0.142],
      [0.025, -0.17, 0.128, 0.14],
      [0.04, -0.07, 0.116, 0.122],
      [0.025, 0.04, 0.134, 0.156],
      [0.008, 0.14, 0.142, 0.176],
      [0.02, 0.23, 0.13, 0.166],
      [0.05, 0.3, 0.104, 0.136],
      [0.07, 0.35, 0.055, 0.07],
    ];
    this.chest.add(
      furred(
        loft(
          body,
          (p, v, _u, side) => {
            const bib = smooth(0.12, 0.27, p.z) * smooth(0.5, -0.1, v) * smooth(1.0, 0.55, Math.abs(side));
            const belly = smooth(-0.45, -0.85, v) * smooth(-0.22, -0.05, p.z);
            return mix(coatShade(v), WHITE, Math.max(bib, belly * 0.85));
          },
          (p, v) => 1 + 0.35 * smooth(0.2, 0.32, p.z) * (v > -0.2 ? 1 : 0.5) + 0.25 * smooth(-0.2, -0.33, p.z) - 0.35 * smooth(-0.5, -0.9, v),
          36,
          22,
        ),
      ),
    );

    // Neck rising from the shoulders, a thick ruff, white at the throat.
    this.neck.position.set(0, 0.075, 0.28);
    this.neck.rotation.x = STAND.neck;
    this.torso.add(this.neck);
    const neck: Station[] = [
      [-0.1, -0.02, 0.09, 0.1],
      [-0.03, -0.012, 0.096, 0.108],
      [0.05, 0.0, 0.088, 0.092],
      [0.14, 0.01, 0.078, 0.08],
      [0.22, 0.02, 0.07, 0.074],
    ];
    // In neck space the path runs up +Y, so the section's "up" is -Z: v > 0 is the nape.
    this.neck.add(furred(loft(neck, (_p, v, _u, side) => mix(coatShade(v), WHITE, smooth(0.05, -0.5, v) * smooth(1.0, 0.45, Math.abs(side))), 1.35, 14, 18)));

    this.buildHead();
    this.buildLegs();

    // Tail: hung from the croup, bent each frame.
    this.tailRoot.position.set(0, 0.075, -0.355);
    this.torso.add(this.tailRoot);
    this.tailRoot.add(furred(this.tail.geo, true));

    this.root.traverse((o) => {
      if (o instanceof THREE.Mesh && !(o instanceof THREE.InstancedMesh)) o.castShadow = true;
    });
  }

  private buildHead(): void {
    this.head.position.set(0, 0.2, 0.012);
    this.head.rotation.x = STAND.head;
    this.head.scale.setScalar(1.12);
    this.neck.add(this.head);
    // A broad Lab skull with a clear stop, a strong muzzle greying white toward the tip
    // and along the lips, and a touch of darker ginger across the forehead.
    const head: Station[] = [
      [0.04, -0.115, 0.03, 0.03],
      [0.04, -0.09, 0.08, 0.078],
      [0.034, -0.04, 0.1, 0.08],
      [0.026, 0.02, 0.096, 0.078],
      [0.012, 0.066, 0.078, 0.07],
      [-0.012, 0.1, 0.064, 0.058],
      [-0.02, 0.15, 0.06, 0.052],
      [-0.02, 0.2, 0.052, 0.044],
      [-0.018, 0.226, 0.038, 0.034],
      [-0.016, 0.238, 0.016, 0.016],
    ];
    this.head.add(
      furred(
        loft(
          head,
          (p, v) => {
            const grey = smooth(0.11, 0.2, p.z) * (v < 0.3 ? 1 : 0.5) + smooth(0.06, 0.13, p.z) * smooth(-0.15, -0.65, v);
            const brow = v > 0.45 && p.z < 0.09 ? (v - 0.45) * 0.9 : 0;
            return mix(mix(COAT, COAT_DARK, brow).clone(), MUZZLE, grey);
          },
          (p) => lerp(0.75, 0.22, smooth(-0.02, 0.15, p.z)),
          30,
          20,
        ),
      ),
    );
    // Flews: the soft upper lips drape over the jaw and turn up at the corners in a smile.
    for (const s of [-1, 1]) {
      const lip = ell(0.02, 0.02, 0.062, MUZZLE, 0.75);
      lip.position.set(s * 0.03, -0.044, 0.155);
      lip.rotation.set(-0.12, s * 0.1, 0);
      this.head.add(lip);
    }
    // A big, wet black nose with nostrils.
    const nose = ell(0.034, 0.025, 0.022, NOSE, 0.22);
    nose.position.set(0, -0.004, 0.238);
    this.head.add(nose);
    for (const s of [-1, 1]) {
      const nostril = ell(0.008, 0.005, 0.004, 0x000000, 0.6);
      nostril.position.set(s * 0.013, -0.01, 0.258);
      this.head.add(nostril);
    }
    const eyeMat = new THREE.MeshPhysicalMaterial({ color: 0x3b220f, roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.05 });
    for (const s of [-1, 1]) {
      // Warm brown eyes, set forward, with dark rims; they blink.
      const eye = new THREE.Group();
      eye.position.set(s * 0.064, 0.03, 0.086);
      eye.rotation.y = s * 0.42;
      const ball = inked(new THREE.SphereGeometry(0.021, 16, 12), eyeMat);
      ball.scale.set(1, 0.9, 0.62);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.0085, 10, 8), toon(0x050302, { roughness: 0.2 }));
      pupil.position.z = 0.009;
      pupil.scale.z = 0.4;
      const rim = new THREE.Mesh(new THREE.TorusGeometry(0.0185, 0.0035, 6, 20), toon(0x2a1a10, { roughness: 0.6 }));
      rim.scale.set(1, 0.88, 1);
      rim.position.z = 0.002;
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.0038, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      glint.position.set(0.006, 0.006, 0.012);
      eye.add(ball, pupil, rim, glint);
      this.head.add(eye);
      this.eyes.push(eye);
      // Folded ears hang from the top corners of the skull and swing on springs.
      const ear = new THREE.Group();
      ear.position.set(s * 0.09, 0.05, -0.03);
      const earGeo = earGeometry(0.15, 0.115, s);
      const flap = new THREE.Mesh(earGeo, earMat ??= new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.95, side: THREE.DoubleSide }));
      flap.castShadow = true;
      const earFur = new THREE.InstancedMesh(earGeo, shellMaterial(), SHELLS);
      ear.add(flap, earFur);
      this.head.add(ear);
      this.ears.push(ear);
    }
    // Open, smiling mouth: a pale lower jaw and a pink tongue lolling out.
    this.jaw.position.set(0, -0.058, 0.08);
    const chin = ell(0.034, 0.016, 0.075, mix(MUZZLE, COAT, 0.25).clone());
    chin.position.set(0, -0.002, 0.06);
    const mouth = ell(0.036, 0.012, 0.07, 0x5a2a2c, 0.6); // the dark inside of the mouth
    mouth.position.set(0, 0.012, 0.07);
    this.tongue = ell(0.031, 0.009, 0.06, TONGUE, 0.3);
    this.tongue.position.set(0.004, 0.014, 0.105);
    this.mouth.position.set(0, 0.014, 0.125);
    this.jaw.add(chin, mouth, this.tongue, this.mouth);
    this.head.add(this.jaw);
  }

  private buildLegs(): void {
    // Legs: a muscled upper leg from the shoulder or hip, a slim lower leg, a paw that
    // stays flat on the ground.
    const legAt: [number, number, number, boolean][] = [
      [-0.07, -0.03, 0.2, true],
      [0.07, -0.03, 0.2, true],
      [-0.074, -0.02, -0.235, false],
      [0.074, -0.02, -0.235, false],
    ];
    for (const [x, y, z, front] of legAt) {
      const side = Math.sign(x);
      const hip = new THREE.Group();
      hip.position.set(x, y, z);
      const U = front ? 0.21 : 0.215;
      const upper: Station[] = front
        ? [[0.1, 0.0, 0.03, 0.04], [0.02, 0.0, 0.054, 0.08], [-0.07, 0.006, 0.047, 0.06], [-0.15, 0.0, 0.035, 0.042], [-U - 0.03, 0.0, 0.026, 0.028]]
        : [[0.11, -0.01, 0.03, 0.05], [0.03, -0.01, 0.062, 0.105], [-0.06, 0.0, 0.058, 0.09], [-0.15, 0.012, 0.04, 0.05], [-U - 0.03, 0.015, 0.026, 0.028]];
      hip.add(furred(loft(upper, (_p, v, u) => mix(coatShade(v * 0.6).clone(), COAT_LIGHT, u * 0.35), (_p, _v, u) => lerp(1.2, 0.6, u), 16, 14)));
      const knee = new THREE.Group();
      knee.position.set(0, -U, front ? 0 : 0.015);
      const L = front ? 0.2 : 0.22;
      const lower: Station[] = [[0.045, 0, 0.026, 0.028], [0.0, 0, 0.031, 0.034], [-0.08, front ? 0.004 : -0.006, 0.026, 0.03], [-L + 0.01, 0.006, 0.026, 0.027], [-L, 0.006, 0.022, 0.022]];
      knee.add(furred(loft(lower, (_p, _v, u) => mix(COAT, COAT_LIGHT, 0.35 + u * 0.4), 0.55, 12, 12)));
      // The paw: a pad and four toes with dark nails, pale like her toes in the photo.
      const paw = new THREE.Group();
      paw.position.set(0, -L, 0.004);
      const toeCol = front ? mix(COAT_LIGHT, CREAM, 0.5).clone() : CREAM.clone();
      const pawBase = ell(0.034, 0.022, 0.04, toeCol);
      pawBase.position.set(0, -0.006, 0.012);
      paw.add(pawBase);
      for (const [tx, tz] of [[-0.021, 0.038], [-0.008, 0.048], [0.008, 0.048], [0.021, 0.038]]) {
        const toe = ell(0.012, 0.012, 0.015, toeCol);
        toe.position.set(tx, -0.014, tz);
        const nail = ell(0.004, 0.005, 0.008, NAIL, 0.3);
        nail.position.set(tx, -0.018, tz + 0.014);
        paw.add(toe, nail);
      }
      const pads = ell(0.026, 0.006, 0.03, PAD, 0.5);
      pads.position.set(0, -0.026, 0.01);
      paw.add(pads);
      knee.add(paw);
      hip.add(knee);
      this.torso.add(hip);
      this.legs.push({ hip, knee, paw, front, side });
    }
  }

  /** In the boat: lying on the floorboards, head up, rocking with the hull. */
  ride(): void {
    this.mode = 'boat';
    this.speed = 0;
  }

  /** Arriving somewhere new: the next follow() puts her at your side. */
  arrive(): void {
    this.placed = false;
    this.fetch = 'none';
    this.ball.visible = false;
  }

  /** Put the dog down at your side (on arriving somewhere new). */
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
   * Throw the ball from (x, y, z) toward heading `facing` (radians, 0 = +Z). She's off
   * after it at once. Returns false while a throw is still being fetched.
   */
  throwBall(x: number, y: number, z: number, facing: number): boolean {
    if (this.fetch !== 'none') return false;
    this.fetch = 'flying';
    this.ball.visible = true;
    this.ballPos.set(x + Math.sin(facing) * 0.4, y, z + Math.cos(facing) * 0.4);
    const v = 9 + Math.random() * 2;
    this.ballVel.set(Math.sin(facing) * v, 4.5, Math.cos(facing) * v);
    this.ballLastOk.set(this.ballPos.x, this.ballPos.z);
    this.ball.position.copy(this.ballPos);
    this.hop = 1;
    this.chaseT = 0;
    return true;
  }

  /**
   * A treat: she sits up and catches it, wags like mad, then (given somewhere to go)
   * puts her nose down and runs to that spot and digs at it until you come over.
   */
  treat(sniff?: { x: number; z: number }): void {
    // Sits nicely for it, then wags her whole body while she crunches it (stefanos).
    this.bark();
    this.joy = 3;
    this.idle = 3;
    this.sitHold = 2.6;
    this.speed = 0;
    if (sniff) {
      this.fetch = 'sniff';
      this.sniffAt.set(sniff.x, sniff.z);
      this.sniffDelay = 2.6;
    }
  }

  /** True while she's busy: a throw is out, or she's off sniffing or digging. */
  get fetching(): boolean {
    return this.fetch !== 'none';
  }

  /** The ball in flight: gravity, bounces, then a roll; it stops at water and walls. */
  private flyBall(dt: number, ground: (x: number, z: number) => number, ok: (x: number, z: number) => boolean): void {
    const b = this.ballPos;
    const v = this.ballVel;
    v.y -= 9.8 * dt;
    b.addScaledVector(v, dt);
    if (!ok(b.x, b.z)) {
      // Into a wall or the sea's edge: it drops dead where it last could lie.
      b.x = this.ballLastOk.x;
      b.z = this.ballLastOk.y;
      v.x *= -0.2;
      v.z *= -0.2;
    } else this.ballLastOk.set(b.x, b.z);
    const g = ground(b.x, b.z) + BALL_R;
    if (b.y < g) {
      b.y = g;
      if (v.y < -1) {
        v.y *= -0.45;
        v.x *= 0.7;
        v.z *= 0.7;
      } else {
        v.y = 0;
        const f = Math.exp(-2.2 * dt);
        v.x *= f;
        v.z *= f;
      }
    }
    this.ball.position.copy(b);
    // Roll: spin about the axis across its travel.
    const sp = Math.hypot(v.x, v.z);
    if (sp > 0.01) this.ball.rotateOnWorldAxis(new THREE.Vector3(v.z / sp, 0, -v.x / sp), (sp * dt) / BALL_R);
  }

  /**
   * Trot after the hero, keeping a spot at their side (`back` metres behind, negative
   * = ahead; `side` metres to their right). `ground` gives the height under a point;
   * `ok` says whether the dog can stand there. During a game of fetch she runs the
   * ball down instead, then brings it back to your feet.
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
    let tx = hx - Math.sin(heroFacing) * back + Math.cos(heroFacing) * side;
    let tz = hz - Math.cos(heroFacing) * back - Math.sin(heroFacing) * side;
    if (!this.placed || Math.hypot(this.pos.x - hx, this.pos.y - hz) > 40) this.place(ok(tx, tz) ? tx : hx, ok(tx, tz) ? tz : hz, heroFacing, ground(hx, hz));
    let maxSpeed = 9;
    let stopAt = 0.35;
    this.sitHold = Math.max(0, this.sitHold - dt);
    if (this.sitHold > 0 && this.fetch !== 'sniff') {
      // Sitting for her treat: stays put whatever you do.
      tx = this.pos.x;
      tz = this.pos.y;
    }
    if (this.fetch === 'flying') this.flyBall(dt, ground, ok);
    if (this.fetch === 'flying') {
      // Run the ball down: aim to arrive mouth-first.
      const bx = this.ballPos.x - this.pos.x;
      const bz = this.ballPos.z - this.pos.y;
      const bd = Math.hypot(bx, bz) || 1;
      tx = this.ballPos.x - (bx / bd) * 0.42;
      tz = this.ballPos.z - (bz / bd) * 0.42;
      maxSpeed = 9.5;
      stopAt = 0.05;
      this.chaseT += dt;
      const resting = Math.hypot(this.ballVel.x, this.ballVel.z) < 2 && this.ballPos.y < ground(this.ballPos.x, this.ballPos.z) + BALL_R + 0.25;
      if ((bd < 0.62 && resting) || this.chaseT > 12) {
        this.fetch = 'carry';
        this.bark();
      }
    } else if (this.fetch === 'sniff') {
      // Eat the treat, then nose down and away to the spot.
      this.sniffDelay -= dt;
      if (this.sniffDelay > 0) {
        tx = this.pos.x;
        tz = this.pos.y;
      } else {
        tx = this.sniffAt.x;
        tz = this.sniffAt.y;
        maxSpeed = 6;
        stopAt = 0.05;
        if (Math.hypot(tx - this.pos.x, tz - this.pos.y) < 0.4) {
          this.fetch = 'dig';
          this.digT = 0;
          this.bark();
        }
      }
    } else if (this.fetch === 'dig') {
      // Digging at the spot, barking now and then, until you come and see.
      tx = this.pos.x;
      tz = this.pos.y;
      this.digT += dt;
      if (this.digT > 2 && Math.random() < dt * 0.4) this.bark();
      if (Math.hypot(hx - this.pos.x, hz - this.pos.y) < 1.6 || this.digT > 30) {
        this.fetch = 'none';
        this.joy = 2;
      }
    } else if (this.fetch === 'carry') {
      // Bring it back and drop it at your feet, facing you.
      tx = hx + Math.sin(heroFacing) * 0.85;
      tz = hz + Math.cos(heroFacing) * 0.85;
      maxSpeed = 7;
      stopAt = 0.3;
      if (Math.hypot(tx - this.pos.x, tz - this.pos.y) < 0.45) {
        this.fetch = 'none';
        this.ball.visible = false; // back in your hand
        this.joy = 2.5;
        this.idle = 3;
        this.bark();
      }
    }
    const dx = tx - this.pos.x;
    const dz = tz - this.pos.y;
    const d = Math.hypot(dx, dz);
    const heroD = Math.hypot(hx - this.pos.x, hz - this.pos.y);
    // Keeps up easily: trots near, gallops when left behind or chasing.
    const want = d < stopAt ? 0 : Math.min(maxSpeed, 1.5 + d * (this.fetch === 'flying' || this.fetch === 'sniff' ? 4 : 2.2));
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
      // Stuck behind something: hop round it to where she's going.
      const now = Math.hypot(tx - this.pos.x, tz - this.pos.y);
      this.stuck = now > d - step * 0.3 && d > 1.5 ? this.stuck + dt : 0;
      if (this.stuck > 1.2) {
        this.stuck = 0;
        if (ok(tx, tz)) this.place(tx, tz, this.facing, ground(tx, tz));
        else this.place(hx, hz, heroFacing, ground(hx, hz));
        this.mode = 'free';
      }
    } else if (heroD > 0.6 && this.fetch === 'none') {
      // Standing by: turn to watch you.
      const face = Math.atan2(hx - this.pos.x, hz - this.pos.y);
      this.facing += Math.atan2(Math.sin(face - this.facing), Math.cos(face - this.facing)) * Math.min(1, dt * 3);
    }
    if (!moved) this.speed = Math.max(0, this.speed - dt * 8);
    this.root.position.set(this.pos.x, ground(this.pos.x, this.pos.y), this.pos.y);
    this.root.rotation.y = this.facing;
    this.update(dt, t, this.speed);
    // Carrying: the ball sits in her mouth.
    if (this.fetch === 'carry') {
      this.root.updateMatrixWorld(true);
      this.mouth.getWorldPosition(this.ballPos);
      this.ball.position.copy(this.ballPos);
    }
  }

  /** Where she stands (ground x, z). */
  get x(): number {
    return this.pos.x;
  }
  get z(): number {
    return this.pos.y;
  }

  /** A pat on the head: she sits up, bounces, barks and wags like mad. */
  pet(): void {
    this.idle = 3;
    this.bowT = 0;
    this.bark();
    this.joy = 2.5;
  }

  /** A happy bark (or two). */
  bark(): void {
    audio.sfx('bark');
    this.hop = 1;
  }

  /** Animate: gait at `speed` m/s, poses when idle, and always wagging and smiling. */
  update(dt: number, t: number, speed = 0): void {
    const moving = speed > 0.3;
    this.idle = moving ? 0 : this.idle + dt;
    // Off she goes again after a rest with a little hop; sometimes a play bow when you stop.
    if (moving && !this.wasMoving && this.mode === 'free') this.hop = Math.max(this.hop, 0.6);
    if (!moving && this.wasMoving && this.mode === 'free' && Math.random() < 0.35) this.bowT = 1.4;
    this.wasMoving = moving;
    this.bowT = Math.max(0, this.bowT - dt);

    // Poses: in the boat she lies down (head up, watching); ashore she sits after a
    // moment's wait and lies down after a long one.
    const boat = this.mode === 'boat';
    const lie = (boat && this.sitHold <= 0) || (!moving && this.idle > 14 && this.sitHold <= 0) ? 1 : 0;
    const sit = (!boat && !moving && this.idle > 2.5 && !lie) || this.sitHold > 0 ? 1 : 0;
    const digging = this.fetch === 'dig';
    const bow = !boat && ((this.bowT > 0 && this.bowT < 1.2) || digging) ? 1 : 0;
    const k = Math.min(1, dt * 3.5);
    this.sitW += (sit - this.sitW) * k;
    this.lieW += (lie - this.lieW) * k;
    this.bowW += (bow - this.bowW) * Math.min(1, dt * 6);
    const ws = this.sitW;
    const wl = this.lieW;
    const wb = this.bowW * (1 - wl);
    const pose = (f: keyof Pose): number => {
      let v = STAND[f];
      v += (SIT[f] - STAND[f]) * ws * (1 - wl);
      v += (LIE[f] - v) * wl;
      v += (BOW[f] - v) * wb;
      return v;
    };

    // Gait: a trot (diagonal pairs) that turns into a bounding gallop when she runs.
    const stride = Math.min(1, speed / 4);
    const gallop = smooth(4.5, 6.5, speed);
    this.gait += dt * (moving ? 5.5 + speed * 1.5 : 0);
    const g = this.gait;
    const pitch = pose('pitch') + (moving ? Math.sin(g) * 0.09 * gallop : 0);
    for (const leg of this.legs) {
      // Trot: front-left with hind-right. Gallop: fronts together, hinds together, half a stride apart.
      const trotPh = leg.front === leg.side < 0 ? 0 : Math.PI;
      const galPh = (leg.front ? 0 : Math.PI) + (leg.side < 0 ? 0 : 0.35);
      const ph = g + lerp(trotPh, galPh, gallop);
      const amp = moving ? (0.32 + 0.3 * stride) * (1 + 0.35 * gallop) : 0;
      const swing = Math.sin(ph) * amp;
      const lift = moving ? Math.max(0, Math.cos(ph)) * (0.55 + 0.35 * stride) : 0;
      if (leg.front && digging) {
        // Scrabbling at the ground: front paws rake in turn, fast.
        const rake = Math.sin(t * 16 + (leg.side < 0 ? 0 : Math.PI));
        leg.hip.rotation.x = pose('fHip') + 0.25 + rake * 0.35;
        leg.knee.rotation.x = pose('fKnee') + 0.4 + Math.max(0, rake) * 0.6;
      } else if (leg.front) {
        leg.hip.rotation.x = pose('fHip') + swing;
        leg.knee.rotation.x = pose('fKnee') + lift;
      } else {
        leg.hip.rotation.x = pose('hHip') + swing;
        leg.knee.rotation.x = pose('hKnee') - lift * 0.55 + Math.max(0, -Math.sin(ph)) * 0.25 * stride;
      }
      // Keep the paw level with the ground (curled under at the lift).
      leg.paw.rotation.x = -(pitch + leg.hip.rotation.x + leg.knee.rotation.x) + (moving ? lift * 0.6 : 0);
    }

    // Body: bob with the stride, little happy hops, breathing, and a wiggle with each wag.
    this.hop = Math.max(0, this.hop - dt * 2.5);
    const hopY = Math.sin(this.hop * Math.PI) * 0.07;
    const bob = moving ? Math.abs(Math.sin(g)) * (0.022 + 0.03 * gallop) * (0.6 + stride) : 0;
    this.torso.position.y = pose('y') + bob + hopY;
    this.torso.rotation.x = pitch;
    this.torso.position.z = -ws * 0.04 * (1 - wl);
    const pantRate = moving ? 15 : 9;
    const breathe = Math.sin(t * pantRate * 0.5);
    this.chest.scale.set(1 + breathe * 0.012, 1 + breathe * 0.015, 1);

    // Head: looks about, cocks to one side now and then, nods with the trot.
    this.nextTilt -= dt;
    if (this.nextTilt <= 0) {
      this.nextTilt = 2 + Math.random() * 4;
      this.tiltTarget = Math.random() < 0.45 ? (Math.random() < 0.5 ? -0.32 : 0.32) : 0;
      this.lookTarget = moving ? 0 : (Math.random() - 0.5) * (boat ? 1.6 : 1.2);
    }
    this.tilt += (this.tiltTarget - this.tilt) * Math.min(1, dt * 5);
    this.look += (this.lookTarget - this.look) * Math.min(1, dt * 3);
    // Nose to the ground when she's on a scent.
    const scent = this.fetch === 'sniff' && moving ? 0.55 : 0;
    this.neck.rotation.x = pose('neck') + (moving ? Math.sin(g * 2) * 0.05 : 0) - pitch * 0.25 * gallop + scent;
    this.neck.rotation.y = this.look * 0.5;
    this.head.rotation.set(pose('head'), this.look * 0.45, this.tilt);
    const headYaw = this.look + this.tilt;
    const headVel = (headYaw - this.lastHeadYaw) / Math.max(dt, 1e-3);
    this.lastHeadYaw = headYaw;

    // Panting: jaw open in a big smile, the tongue bouncing out.
    const pant = Math.sin(t * pantRate);
    this.jaw.rotation.x = this.fetch === 'carry' ? 0.12 : 0.13 + pant * 0.05 + (moving ? 0.05 : 0);
    this.tongue.visible = this.fetch !== 'carry';
    this.tongue.position.z = 0.105 + pant * 0.008;
    this.tongue.scale.z = 0.06 + (moving ? 0.014 : 0.005) * (1 + pant);

    // Blinks.
    this.nextBlink -= dt;
    if (this.nextBlink <= 0) {
      this.nextBlink = 2.5 + Math.random() * 4;
      this.blinkT = 0;
    }
    this.blinkT = Math.min(1, this.blinkT + dt * 7);
    const lid = this.blinkT < 1 ? Math.abs(Math.cos(this.blinkT * Math.PI)) : 1;
    for (const eye of this.eyes) eye.scale.y = 0.12 + 0.88 * lid;

    // Ears on springs: they flop with the stride, stream back at a run, swing as she
    // turns her head, and lift a little when she's excited.
    const h = Math.min(dt, 1 / 30);
    this.ears.forEach((ear, i) => {
      const s = this.earState[i];
      const sgn = i === 0 ? -1 : 1;
      const targetOut = 0.2 + 0.1 * this.hop - this.tilt * sgn * 0.5;
      const targetBack = moving ? -0.25 * stride - 0.45 * gallop : 0.05;
      const kick = (moving ? Math.cos(g * 2) * 9 * stride : 0) + headVel * 0.6 * sgn;
      s.v += ((targetOut - s.a) * 140 - s.v * 9 + kick) * h;
      s.a += s.v * h;
      s.bv += ((targetBack - s.b) * 110 - s.bv * 8 + (moving ? Math.sin(g * 2) * 6 * stride : 0)) * h;
      s.b += s.bv * h;
      ear.rotation.set(s.b, 0, sgn * s.a);
    });

    // The tail: always wagging, harder when she's on the move or excited. Lying down it
    // sweeps side to side along the boards.
    this.joy = Math.max(0, this.joy - dt);
    if (this.joy > 0 && this.hop < 0.2 && Math.random() < dt * 2) this.hop = 0.7;
    const wagRate = 12 + (moving ? 3 : 0) + this.hop * 6 + wb * 4 + (this.joy > 0 ? 6 : 0);
    this.wagPhase += dt * wagRate;
    const wagAmp = (0.5 + this.hop * 0.3 + wb * 0.2 + (this.joy > 0 ? 0.2 : 0)) * (moving ? 0.8 : 1);
    const ph = this.wagPhase;
    this.tail.bend(pose('tail') - (moving ? 0.15 * gallop : 0), -0.06 + wl * 0.04, (i) => Math.sin(ph - i * 0.5) * wagAmp * (i === 0 ? 1 : 0.22 + i * 0.015));
    // The whole rear sways a little with each wag (a happy wiggle).
    this.torso.rotation.y = -Math.sin(ph) * (0.04 + wb * 0.04) * (1 - wl * 0.6);
    this.torso.rotation.z = Math.sin(ph) * 0.015 * (1 - wl);

    // A happy woof now and then.
    this.nextBark -= dt;
    if (this.nextBark <= 0) {
      this.nextBark = 18 + Math.random() * 30;
      this.bark();
    }
  }
}
