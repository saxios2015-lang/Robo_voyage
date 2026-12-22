import * as THREE from 'three';
import { inked, toon } from './toon';
import { audio } from './audio';
import { makeSculpt, mesh, skin, type Prim, type V3 } from './dogbody';

/** Her name (stefanos's dog). */
export const DOG_NAME = 'Penny';

// Penny, the hero's dog (stefanos's own dog): a Labrador mix with a short, sleek ginger
// coat, a white throat and chest, a white muzzle with a thin blaze up between the eyes,
// a dusky chin, half-pricked ears that fold over at the tips, white toes and a tail that
// never stops wagging. She goes everywhere with you: she rides in the boat, trots at
// your side on every island and follows you into the cave. Nothing in the game can hurt
// her, and she is always happy.
//
// Her body is one sculpted, skinned surface (see dogbody.ts) built on a skeleton with
// Labrador proportions, under a short coat of shell fur that lies back along the body.
// The skeleton is animated in code: standing, trotting, galloping, sitting, lying down
// and a play bow, with springy ears, blinking eyes, breathing, panting and wagging.
// Faces +Z like a Person; the root sits on the ground under her paws.

const COAT = new THREE.Color(0xc4824a);
const COAT_DARK = new THREE.Color(0x9c5a2c);
const COAT_LIGHT = new THREE.Color(0xd9a26e);
const CREAM = new THREE.Color(0xecd8b8);
const WHITE = new THREE.Color(0xf4e9d8);
const CHIN = new THREE.Color(0x6e6058);
const LIP = new THREE.Color(0x2a1d18);
const NOSE = new THREE.Color(0x1a1513);
const PAD = new THREE.Color(0x2e2420);
const EAR = new THREE.Color(0xa45e2c);
const EAR_INNER = new THREE.Color(0xb27a58);

const SHELLS = 6;
const FUR_LEN = 0.0058;
const BALL_R = 0.045;

type Mode = 'free' | 'boat';

interface Leg {
  hip: THREE.Bone;
  knee: THREE.Bone;
  paw: THREE.Bone;
  front: boolean;
  side: number;
}

const clamp01 = (x: number): number => Math.min(1, Math.max(0, x));
const smooth = (a: number, b: number, x: number): number => {
  const t = clamp01((x - a) / (b - a));
  return t * t * (3 - 2 * t);
};
const lerp = (a: number, b: number, k: number): number => a + (b - a) * k;
const tmp = new THREE.Color();
const mix = (a: THREE.Color, b: THREE.Color, k: number): THREE.Color => tmp.copy(a).lerp(b, clamp01(k));

// ---------------------------------------------------------------- skeleton

/** Bone indices in the skeleton. */
const B = { torso: 0, chest: 1, neck: 2, head: 3, jaw: 4, legs: 5, tail: 17, lipL: 26, lipR: 27 } as const;
const TAIL_SEGS = 9;
/** The upper lips' corners (head space, x mirrored): they draw back and up in a smile. */
const LIP_AT: V3 = [0.017, -0.014, 0.11];
const isTail = (b: number): boolean => b >= B.tail && b < B.tail + TAIL_SEGS;
const isFace = (b: number): boolean => b === B.head || b === B.jaw || b === B.lipL || b === B.lipR;
const TAIL_SEG = 0.046;
/** Where the four legs join the body (torso space): front left, front right, hind left, hind right. */
const LEG_AT: [number, number, number, boolean][] = [
  [-0.078, -0.02, 0.21, true],
  [0.078, -0.02, 0.21, true],
  [-0.072, 0.03, -0.24, false],
  [0.072, 0.03, -0.24, false],
];
// Segment lengths: shoulder to elbow, elbow to wrist; hip to stifle, stifle to hock.
const ARM = 0.134;
const FOREARM = 0.207;
const THIGH = 0.198;
const SHIN = 0.157;
const NECK_LEN = 0.095;
const JAW_AT: V3 = [0, -0.009, 0.085];
const EYE_AT: V3 = [0.033, 0.044, 0.112];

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
  /** Extra tilt of the hind feet: lying or sitting she rests on her hocks. */
  hPaw: number;
}
// Standing square like a Lab: the upper arm laid back to the elbow under the chest, the
// forearm straight down; the thigh forward to the stifle, the shin back to the hock.
const STAND: Pose = { y: 0.424, pitch: 0.03, fHip: 0.43, fKnee: -0.46, hHip: -0.2, hKnee: 0.7, neck: 0.56, head: -0.58, tail: -2.85, hPaw: 0 };
const SIT: Pose = { y: 0.27, pitch: -0.7, fHip: 0.85, fKnee: -0.15, hHip: -0.4, hKnee: 2.6, neck: 0.85, head: 0.0, tail: -1.25, hPaw: -1.4 };
const LIE: Pose = { y: 0.14, pitch: 0.04, fHip: 0.75, fKnee: -2.3, hHip: -1.45, hKnee: 2.85, neck: 1.0, head: -0.9, tail: -1.55, hPaw: -1.45 };
const BOW: Pose = { y: 0.31, pitch: 0.4, fHip: 0.6, fKnee: -2.1, hHip: -0.6, hKnee: 1.05, neck: 1.2, head: -1.25, tail: -0.55, hPaw: 0 };

// ---------------------------------------------------------------- the sculpt

const P = (bone: number, c: V3, r: V3, k = 0.02, rot?: V3): Prim => ({ kind: 'ell', bone, c, r, k, rot });
const C = (bone: number, a: V3, b: V3, ra: number, rb: number, k = 0.02): Prim => ({ kind: 'cone', bone, a, b, ra, rb, k });
const S = (bone: number, c: V3, r: V3, k = 0.006): Prim => ({ kind: 'ell', bone, c, r, k, sub: true });
/** A rounded box: half extents `r`, corner radius `rr`. */
const B_ = (bone: number, c: V3, r: V3, rr: number, k = 0.02): Prim => ({ kind: 'ell', bone, c, r, k, box: rr });

/** Her masses, bone by bone. Units are metres before the root's scale. */
function sculpt(): Prim[] {
  const t = B.chest;
  const n = B.neck;
  const h = B.head;
  const j = B.jaw;
  const out: Prim[] = [
    // Body: a well-sprung rib cage whose brisket reaches the elbows, laid-back shoulder
    // blades, a short strong loin with a tuck-up under it, and a broad croup.
    P(t, [0, 0.0, 0.08], [0.096, 0.128, 0.19], 0.05),
    P(t, [0, -0.04, 0.17], [0.062, 0.075, 0.055], 0.05),
    P(t, [-0.04, 0.05, 0.15], [0.02, 0.055, 0.042], 0.06, [-0.55, 0, 0.1]),
    P(t, [0.04, 0.05, 0.15], [0.02, 0.055, 0.042], 0.06, [-0.55, 0, -0.1]),
    P(t, [0, 0.03, -0.12], [0.084, 0.092, 0.15], 0.07),
    P(t, [0, -0.03, -0.03], [0.082, 0.078, 0.13], 0.07),
    P(t, [0, 0.055, -0.235], [0.088, 0.07, 0.09], 0.05),
    P(t, [-0.05, 0.02, -0.25], [0.046, 0.08, 0.075], 0.04),
    P(t, [0.05, 0.02, -0.25], [0.046, 0.08, 0.075], 0.04),
    // Neck: strong and clean, set into the shoulders, rising forward to the head.
    C(n, [0, -0.08, -0.01], [0, NECK_LEN, -0.005], 0.086, 0.066, 0.06),
    P(n, [0, 0.04, 0.02], [0.052, 0.07, 0.05], 0.05),
    P(n, [0, 0.03, -0.028], [0.05, 0.085, 0.045], 0.05),
    P(t, [0, 0.08, 0.16], [0.056, 0.04, 0.065], 0.06),
    // Head: a broad skull and a muzzle of the same length on parallel planes, joined by a
    // moderate stop; cheeks, brows, soft hanging upper lips and a big leather nose.
    P(h, [0, 0.036, 0.04], [0.062, 0.05, 0.058], 0.03),
    P(h, [0, 0.062, 0.035], [0.05, 0.026, 0.05], 0.03),
    P(h, [-0.028, 0.016, 0.07], [0.02, 0.022, 0.03], 0.035),
    P(h, [0.028, 0.016, 0.07], [0.02, 0.022, 0.03], 0.035),
    P(h, [-0.028, 0.056, 0.094], [0.022, 0.013, 0.022], 0.035),
    P(h, [-0.025, 0.028, 0.088], [0.016, 0.016, 0.026], 0.03),
    P(h, [-0.027, -0.006, 0.088], [0.014, 0.013, 0.02], 0.03),
    P(h, [0.028, 0.056, 0.094], [0.022, 0.013, 0.022], 0.035),
    P(h, [0.025, 0.028, 0.088], [0.016, 0.016, 0.026], 0.03),
    P(h, [0.027, -0.006, 0.088], [0.014, 0.013, 0.02], 0.03),
    // Muzzle: a soft box, nearly as deep at the nose as at the stop and squared off in
    // front, meeting the cheeks at a clear edge (measured against her photos as ratios of
    // the eye spacing: ~0.8 wide at the nose, ~1.0 at the mouth corners, ~0.7 deep).
    B_(h, [0, 0.006, 0.132], [0.026, 0.02, 0.04], 0.014, 0.012),
    B_(h, [0, 0.01, 0.103], [0.033, 0.024, 0.02], 0.016, 0.014),
    // Upper lips: soft flews hanging below the line of the jaw, covering it at the sides,
    // and a full lip under the nose.
    P(B.lipL, [0, 0, 0.02], [0.0125, 0.0115, 0.032], 0.012),
    P(B.lipR, [0, 0, 0.02], [0.0125, 0.0115, 0.032], 0.012),
    P(h, [0, -0.012, 0.155], [0.018, 0.011, 0.013], 0.012),
    // A big leather nose.
    P(h, [0, 0.016, 0.171], [0.0165, 0.0115, 0.011], 0.008),
    // Lower jaw (hinged at the mouth corners, open as she pants): tucked inside the upper
    // lips, its underside level with the muzzle, ending in a deep, blunt chin.
    P(j, [0, -0.005, 0.0], [0.028, 0.0105, 0.028], 0.02),
    B_(j, [0, -0.0075, 0.032], [0.021, 0.0095, 0.032], 0.008, 0.014),
  ];
  // Legs.
  LEG_AT.forEach(([, , , front], i) => {
    const hip = B.legs + i * 3;
    const knee = hip + 1;
    const paw = hip + 2;
    if (front) {
      out.push(
        P(hip, [0, 0.02, 0.0], [0.022, 0.04, 0.03], 0.05),
        C(hip, [0, 0, 0], [0, -ARM, 0], 0.04, 0.03, 0.03),
        P(hip, [0, -0.075, -0.024], [0.024, 0.046, 0.026], 0.04),
        P(knee, [0, 0.0, -0.02], [0.024, 0.026, 0.024], 0.02),
        C(knee, [0, 0, 0], [0, -FOREARM, 0.004], 0.023, 0.016, 0.02),
        P(knee, [0, -0.045, 0.004], [0.022, 0.05, 0.021], 0.025),
        C(paw, [0, 0, 0], [0, -0.04, 0.014], 0.016, 0.017, 0.012),
        P(paw, [0, -0.052, 0.028], [0.028, 0.017, 0.033], 0.012),
      );
      for (const [x, z] of [[-0.016, 0.052], [-0.006, 0.059], [0.006, 0.059], [0.016, 0.052]]) out.push(P(paw, [x, -0.058, z], [0.0105, 0.011, 0.012], 0.008));
    } else {
      out.push(
        P(hip, [0, -0.05, 0.005], [0.046, 0.092, 0.072], 0.05),
        C(hip, [0, 0, 0], [0, -THIGH, 0], 0.045, 0.03, 0.03),
        P(knee, [0, -0.05, -0.024], [0.027, 0.055, 0.03], 0.025),
        C(knee, [0, 0, 0], [0, -SHIN, 0], 0.026, 0.015, 0.02),
        P(paw, [0, 0.004, -0.012], [0.011, 0.016, 0.011], 0.02),
        C(paw, [0, 0, -0.006], [0, -0.1, 0.012], 0.015, 0.015, 0.014),
        P(paw, [0, -0.113, 0.028], [0.027, 0.017, 0.031], 0.012),
      );
      for (const [x, z] of [[-0.015, 0.05], [-0.005, 0.056], [0.005, 0.056], [0.015, 0.05]]) out.push(P(paw, [x, -0.119, z], [0.01, 0.0105, 0.0115], 0.008));
    }
  });
  // An otter tail: thick at the root and tapering to the tip.
  for (let i = 0; i < TAIL_SEGS; i++) {
    const s = i / TAIL_SEGS;
    out.push(C(B.tail + i, [0, 0, 0], [0, TAIL_SEG, 0], lerp(0.028, 0.01, s), lerp(0.028, 0.01, s + 1 / TAIL_SEGS), 0.03));
  }
  // Carved out: the eye sockets, the nostrils and the gap of the open mouth.
  for (const s of [-1, 1]) {
    out.push(S(h, [s * EYE_AT[0], EYE_AT[1], EYE_AT[2]], [0.0118, 0.0082, 0.0098], 0.005));
    out.push(S(h, [s * 0.0075, 0.011, 0.181], [0.0048, 0.0032, 0.004], 0.002));
  }
  
  return out;
}

// ---------------------------------------------------------------- materials

const furHead = `
  attribute float fur;
  attribute vec3 flow;
  varying vec3 vFurP;
  uniform float uShell;`;

let skinMat: THREE.MeshStandardMaterial | null = null;
/** The skin under the coat (the hair's own colour, its roots) and the leather of nose and pads. */
function skinMaterial(): THREE.MeshStandardMaterial {
  if (skinMat) return skinMat;
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 });
  m.onBeforeCompile = (sh) => {
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nattribute float gloss;\nvarying float vGloss;')
      .replace('#include <begin_vertex>', '#include <begin_vertex>\nvGloss = gloss;');
    sh.fragmentShader = sh.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying float vGloss;')
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor = mix(roughnessFactor, 0.38, vGloss);\ndiffuseColor.rgb *= 0.86 + 0.14 * vGloss;');
  };
  skinMat = m;
  return m;
}

/**
 * Shell fur: the body drawn again a few times, each layer pushed out along the normal
 * and combed back along the lie of the coat. Strands are cells of a fine 3D lattice
 * taken at the bind-pose surface, so each strand stays put through every layer and
 * every pose; a strand survives up to its own random height and thins to the tip.
 */
const shellMats: THREE.MeshStandardMaterial[] = [];
function shellMaterial(i: number): THREE.MeshStandardMaterial {
  if (shellMats[i]) return shellMats[i];
  const m = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.66 });
  const shell = (i + 1) / SHELLS;
  m.onBeforeCompile = (sh) => {
    sh.uniforms.uShell = { value: shell };
    sh.vertexShader = sh.vertexShader.replace('#include <common>', `#include <common>${furHead}`).replace(
      '#include <begin_vertex>',
      `#include <begin_vertex>
      vFurP = position * 420.0;
      float len = ${FUR_LEN.toFixed(4)} * fur * uShell;
      transformed += normalize(normal) * len * 0.75 + flow * len * 1.4;
      transformed.y -= len * uShell * 0.3;`,
    );
    sh.fragmentShader = sh.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        uniform float uShell;
        varying vec3 vFurP;
        float furHash(vec3 c) { return fract(sin(dot(c, vec3(12.9898, 78.233, 37.719))) * 43758.5453); }`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec3 cell = floor(vFurP);
          vec3 f = fract(vFurP) - 0.5;
          float h = 0.35 + 0.65 * furHash(cell);
          float thin = 1.0 - uShell / h;
          if (thin <= 0.0 || length(f) > 0.18 + 0.5 * thin) discard;
          diffuseColor.rgb *= mix(0.72, 1.1, uShell) * (0.84 + 0.32 * furHash(cell + 7.0));
        }`,
      );
  };
  m.customProgramCacheKey = () => 'penny-fur';
  shellMats[i] = m;
  return m;
}

const ell = (rx: number, ry: number, rz: number, colour: number | THREE.Color, rough = 0.85): THREE.Mesh => {
  const m = inked(new THREE.SphereGeometry(1, 20, 14), toon(colour instanceof THREE.Color ? colour.getHex() : colour, { roughness: rough }));
  m.scale.set(rx, ry, rz);
  return m;
};

/**
 * Her ears, as in stefanos's photos: half-pricked "rose" ears set high on the skull.
 * The lower part stands up and out, then the top half folds over outward and down so
 * the tip hangs beside the eye. A broad base tapering to a rounded tip, cupped at the
 * base, with a little thickness at the rim. Two skins: the coat outside, the paler
 * inner ear.
 */
function earGeometry(len: number, wide: number, side: number): THREE.BufferGeometry {
  const cols = 14;
  const rows = 26;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  // The base lifts up and a little out; the fold hinges across the ear so the top half
  // drops forward and out, its tip hanging beside the brow.
  const be = 0.55;
  const Up = new THREE.Vector3(side * Math.sin(be), Math.cos(be), -0.05).normalize();
  const Wd = new THREE.Vector3(side * Math.cos(be), -Math.sin(be), 0.25).normalize();
  const N = new THREE.Vector3(side * 0.55, -0.2, 1).normalize();
  const spine: THREE.Vector3[] = [];
  const norm: THREE.Vector3[] = [];
  const along: THREE.Vector3[] = [];
  const fur: number[] = [];
  const flow: number[] = [];
  const p = new THREE.Vector3();
  for (let r = 0; r <= rows; r++) {
    const v = r / rows;
    const th = 0.1 + 2.2 * smooth(0.1, 0.6, v);
    const dir = Up.clone().multiplyScalar(Math.cos(th)).addScaledVector(N, Math.sin(th));
    spine.push(p.clone());
    along.push(dir.clone());
    norm.push(Up.clone().multiplyScalar(-Math.sin(th)).addScaledVector(N, Math.cos(th)));
    p.addScaledVector(dir, len / rows);
  }
  for (const face of [0, 1]) {
    for (let r = 0; r <= rows; r++) {
      const v = r / rows;
      const tip = v > 0.55 ? Math.sqrt(Math.max(0, 1 - ((v - 0.55) / 0.45) ** 2)) : 1;
      const half = wide * 0.5 * tip * (0.85 + 0.15 * smooth(0, 0.15, v)) * (1 - 0.15 * v) + 0.0006;
      for (let c = 0; c <= cols; c++) {
        const u = (c / cols) * 2 - 1;
        const cup = -0.01 * u * u * (1 - 0.6 * smooth(0.3, 0.7, v));
        // The leather is thicker toward the base and the middle.
        const thick = (face ? 1 : -1) * 0.0055 * (1 - 0.3 * v) * Math.pow(Math.max(0, 1 - u * u), 0.3) * Math.min(1, tip * 3);
        const q = spine[r].clone().addScaledVector(Wd, u * half).addScaledVector(norm[r], cup + thick);
        pos.push(q.x, q.y, q.z);
        // The same short coat as her head, lying down the ear toward the tip.
        fur.push((face ? 0.75 : 0.35) * (1 - smooth(0.6, 0.9, Math.abs(u))) * (1 - smooth(0.8, 0.97, v)));
        flow.push(along[r].x, along[r].y, along[r].z);
        const edge = smooth(0.6, 1, Math.abs(u)) * 0.35 + smooth(0.5, 1, v) * 0.35;
        const cc = face ? mix(EAR_INNER, EAR, 0.4 + edge) : mix(mix(COAT, EAR, smooth(0.0, 0.4, v)).clone(), COAT_DARK.clone().multiplyScalar(0.75), edge);
        col.push(cc.r, cc.g, cc.b);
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
  geo.setAttribute('flow', new THREE.Float32BufferAttribute(flow, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

/**
 * Her tongue, measured from the rooftop and bench photos: a spatula, about 1.4 noses wide at its
 * widest and a little narrower where it leaves the mouth, with a centre crease, both halves raised,
 * softly wavy edges and a broad round tip. It lies on the floor of the mouth, bends over the front
 * teeth, rests against the chin and drifts a little to one side as it hangs.
 */
function tongueGeometry(): THREE.BufferGeometry {
  // The midline in (y, z): along the floor of the mouth, over the lip and down the chin.
  const ctrl = [
    new THREE.Vector3(0, 0.003, 0.02),
    new THREE.Vector3(0, 0.002, 0.06),
    new THREE.Vector3(0, 0.0, 0.095),
    new THREE.Vector3(0, -0.007, 0.111),
    new THREE.Vector3(0, -0.018, 0.117),
    // The jaw is tipped open, so leaning these forward in its frame makes the tip hang plumb.
    new THREE.Vector3(0, -0.03, 0.119),
    new THREE.Vector3(0, -0.041, 0.125),
    new THREE.Vector3(0, -0.049, 0.129),
    new THREE.Vector3(0, -0.054, 0.132),
  ];
  const curve = new THREE.CatmullRomCurve3(ctrl, false, 'centripetal');
  const pts = curve.getSpacedPoints(28);
  const n = pts.length;
  // Half-width along the length (s = 0 at the root, 1 at the tip).
  const half = (s: number) => {
    const body = 1.12 * (0.0145 + 0.0035 * smooth(0.1, 0.45, s) - 0.0015 * smooth(0.45, 0.58, s) * (1 - smooth(0.58, 0.8, s))
      + 0.006 * smooth(0.6, 0.86, s));
    // A plain, even round at the end (a little fuller than a semicircle, so it doesn't read as a point).
    const t = 0.96 * Math.max(0, (s - 0.86) / 0.14);
    return body * Math.max(0.06, Math.pow(1 - Math.pow(t, 2.6), 1 / 2.6));
  };
  const cols = 14;
  const pos: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const back = new THREE.Color(0xc4607a);
  const front = new THREE.Color(0xec9aa8);
  const c = new THREE.Color();
  for (let r = 0; r < n; r++) {
    const s = r / (n - 1);
    const { y, z } = pts[r];
    const p2 = pts[Math.min(n - 1, r + 1)];
    const p0 = pts[Math.max(0, r - 1)];
    const ty = p2.y - p0.y;
    const tz = p2.z - p0.z;
    const tl = Math.hypot(ty, tz) || 1;
    const ny = tz / tl;
    const nz = -ty / tl;
    const hang = smooth(0.45, 1, s);
    const drift = 0.002 * hang; // leans very slightly to one side, hanging straight
    const w = half(s);
    c.copy(back).lerp(front, smooth(0.1, 0.6, s));
    for (const face of [0, 1]) {
      for (let k = 0; k <= cols; k++) {
        const u = (k / cols) * 2 - 1;
        const au = Math.abs(u);
        // Both halves raised either side of a centre crease, thinning to the edges.
        const crease = 0.0011 * Math.exp(-(u * u) / 0.06) * (1 - smooth(0.75, 0.95, s));
        const raise = 0.0006 * Math.sin(Math.PI * au);
        const bulk = 1 + 0.5 * Math.exp(-((s - 0.42) ** 2) / 0.02);
        const top = (0.0058 * Math.pow(1 - u * u, 0.5) + raise - crease) * bulk;
        const th = face ? -0.0045 * Math.pow(1 - u * u, 0.5) * bulk : top;
        // Edges curl up a touch, with a soft wave.
        const curl = (0.0015 * au * au * au + 0.0004 * au * Math.sin(s * 40)) * (1 - smooth(0.6, 0.85, s));
        const ww = w * (1 + 0.015 * Math.sin(s * 31) * (1 - smooth(0.55, 0.75, s)));
        pos.push(u * ww + drift, y + ny * (th + curl), z + nz * (th + curl));
        col.push(c.r, c.g, c.b);
      }
    }
  }
  const row = (cols + 1) * 2;
  for (let r = 0; r < n - 1; r++) {
    for (let k = 0; k < cols; k++) {
      for (const face of [0, 1]) {
        const a = r * row + face * (cols + 1) + k;
        const d = a + row;
        if (face) idx.push(a, a + 1, d, a + 1, d + 1, d);
        else idx.push(a, d, a + 1, a + 1, d, d + 1);
      }
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

// ---------------------------------------------------------------- her body, built once

let bodyCache: THREE.BufferGeometry | null = null;

/**
 * Mesh, skin and paint the sculpt in the bind pose. `boneRoot` are the bones' matrices
 * in root space; the result is shared by every Penny in the game.
 */
function buildBody(boneRoot: THREE.Matrix4[]): THREE.BufferGeometry {
  if (bodyCache) return bodyCache;
  const s = makeSculpt(sculpt(), boneRoot);
  const m = mesh(s, new THREE.Vector3(-0.2, -0.01, -0.72), new THREE.Vector3(0.2, 0.74, 0.62), 0.0062);
  const sk = skin(s, m.pos);
  const n = m.pos.length / 3;
  const inv = boneRoot.map((b) => b.clone().invert());
  const col = new Float32Array(n * 3);
  const fur = new Float32Array(n);
  const gloss = new Float32Array(n);
  const flow = new Float32Array(n * 3);
  const p = new THREE.Vector3();
  const nrm = new THREE.Vector3();
  const f = new THREE.Vector3();
  const dir = new THREE.Vector3();
  const local = (b: number): THREE.Vector3 => p.clone().applyMatrix4(inv[b]);
  // The lie of the coat in each bone's space: back along the body, down the neck and
  // legs, back over the skull, out along the tail.
  const lie = (b: number): THREE.Vector3 => {
    if (b === B.torso || b === B.chest) dir.set(0, -0.35, -1);
    else if (b === B.neck) dir.set(0, -1, -0.2);
    else if (b === B.head) dir.set(0, 0.1, -1);
    else if (b === B.jaw) dir.set(0, -0.3, -1);
    else if (b === B.lipL || b === B.lipR) dir.set(0, 0.1, -1);
    else if (isTail(b)) dir.set(0, 1, 0);
    else dir.set(0, -1, 0);
    return dir.normalize().transformDirection(boneRoot[b]);
  };
  for (let v = 0; v < n; v++) {
    p.set(m.pos[v * 3], m.pos[v * 3 + 1], m.pos[v * 3 + 2]);
    nrm.set(m.nrm[v * 3], m.nrm[v * 3 + 1], m.nrm[v * 3 + 2]);
    const b0 = sk.index[v * 4];
    let c = COAT.clone();
    let pile = 1;
    let gl = 0;
    // Body: darker and redder along the back, pale underneath; a white bib down the chest.
    const tq = local(B.chest);
    c = mix(c, COAT_DARK, smooth(0.05, 0.13, tq.y) * 0.55).clone();
    if (b0 <= B.chest) c = mix(c, CREAM, smooth(-0.07, -0.13, tq.y) * smooth(0.12, -0.05, tq.z) * 0.6).clone();
    if (b0 <= B.neck || (b0 < B.tail && b0 >= B.legs && sk.index[v * 4 + 1] <= B.neck && sk.weight[v * 4 + 1] > 0.3)) {
      const nq = local(B.neck);
      if (b0 === B.neck) c = mix(COAT, COAT_DARK, smooth(-0.01, -0.04, nq.z) * 0.4).clone();
      // A white bib down the chest, running up the throat; soft-edged everywhere.
      const bib = smooth(0.12, 0.2, tq.z) * smooth(0.06, -0.02, tq.y) * smooth(-0.14, -0.06, tq.y) * smooth(0.045, 0.015, Math.abs(tq.x));
      const throat = smooth(0.0, 0.03, nq.z) * smooth(0.042, 0.016, Math.abs(nq.x)) * smooth(0.17, 0.09, nq.y) * smooth(-0.08, -0.02, nq.y);
      c = mix(c, WHITE, Math.max(bib, throat) * 0.92).clone();
      if (b0 === B.neck) pile = 1.1;
    }
    if (isFace(b0)) {
      const hq = local(B.head);
      c = COAT.clone();
      // Forehead a touch darker, small dark brow marks over the eyes; white only on top
      // of the muzzle round the nose, fading back into ginger, and a faint thin stripe.
      c = mix(c, COAT_DARK, smooth(0.05, 0.08, hq.y) * smooth(0.1, 0.05, hq.z) * 0.3).clone();
      const ax = Math.abs(hq.x);
      for (const s2 of [-1, 1]) {
        const bm = Math.hypot((hq.x - s2 * 0.026) / 1.4, hq.y - 0.062, hq.z - 0.098);
        c = mix(c, COAT_DARK.clone().multiplyScalar(0.7), smooth(0.011, 0.004, bm) * 0.6).clone();
      }
      // Muzzle sides darker and dusky toward the lips, as in her photos.
      c = mix(c, COAT_DARK, smooth(0.11, 0.15, hq.z) * smooth(0.012, -0.004, hq.y) * 0.5).clone();
      const topWhite = smooth(0.105, 0.14, hq.z) * smooth(0.004, 0.022, hq.y) * smooth(0.02, 0.008, ax);
      const blaze = smooth(0.1, 0.13, hq.z) * smooth(0.04, 0.05, hq.y) * smooth(0.004, 0.0015, ax) * 0.45;
      c = mix(c, WHITE, Math.max(topWhite * 0.9, blaze)).clone();
      // Grey-white lips and chin.
      const lipsGrey = smooth(0.12, 0.15, hq.z) * smooth(-0.004, -0.016, hq.y) * (0.75 + 0.25 * Math.sin(hq.x * 900) * Math.sin(hq.z * 1300));
      c = mix(c, mix(CHIN, WHITE, 0.45).clone(), lipsGrey * 0.85).clone();
      if (b0 === B.jaw) {
        // Ginger at the sides like the rest of the face, fading to white at the chin,
        // with a dark rim along the lower lip.
        const jq = local(B.jaw);
        const white = Math.min(1, smooth(0.045, 0.066, jq.z) * 0.6 + smooth(0.012, 0.003, Math.abs(jq.x)) * smooth(-0.014, -0.02, jq.y) * smooth(0.0, 0.04, jq.z) * 0.4);
        c = mix(mix(COAT, COAT_DARK, 0.25).clone(), mix(CHIN, WHITE, 0.6).clone(), white).clone();
        c = mix(c, LIP, smooth(-0.001, 0.003, jq.y) * smooth(0.01, 0.03, jq.z) * 0.9).clone();
      }
      // The mouth closes to a thin dark line that turns up at the corners.
      const lineY = -0.0235 + 0.12 * Math.max(0, 0.125 - hq.z);
      const lip = hq.z > 0.1 && b0 !== B.jaw ? smooth(0.005, 0.0015, Math.abs(hq.y - lineY)) * smooth(0.1, 0.112, hq.z) : 0;
      c = mix(c, LIP, lip).clone();
      // Soft dark lids round the eyes.
      for (const s2 of [-1, 1]) {
        const e = Math.hypot((hq.x - s2 * EYE_AT[0]) / 1.25, hq.y - EYE_AT[1], hq.z - EYE_AT[2]);
        c = mix(c, LIP, smooth(0.017, 0.0095, e) * 0.8).clone();
      }
      pile = lerp(0.55, 0.15, smooth(0.09, 0.17, hq.z)) * (1 - lip);
      if (b0 === B.jaw) pile = lerp(0.6, 0.35, smooth(0.03, 0.07, local(B.jaw).z));
      // The nose: black leather, a little wet.
      const nose = Math.hypot(hq.x / 0.019, (hq.y - 0.016) / 0.0135, (hq.z - 0.171) / 0.0135);
      if (nose < 1.25) {
        const k = smooth(1.25, 1.0, nose);
        c = mix(c, NOSE, k).clone();
        gl = k;
        pile *= 1 - k;
      }
    }
    if (b0 >= B.legs && b0 < B.tail) {
      const leg = Math.floor((b0 - B.legs) / 3);
      const front = LEG_AT[leg][3];
      const pq = local(B.legs + leg * 3 + 2);
      const ground = front ? -0.07 : -0.132;
      c = mix(c, COAT_LIGHT, 0.12).clone();
      // White toes; dark pads underneath.
      const toes = smooth(ground + 0.04, ground + 0.025, pq.y) * smooth(-0.005, 0.015, pq.z);
      c = mix(c, WHITE, toes).clone();
      const pad = smooth(ground + 0.008, ground + 0.002, pq.y);
      c = mix(c, PAD, pad).clone();
      pile = lerp(0.8, 0.4, smooth(ground + 0.1, ground + 0.03, pq.y)) * (1 - pad);
      gl = pad * 0.3;
    }
    if (isTail(b0)) {
      const s2 = (b0 - B.tail) / TAIL_SEGS;
      // Darker along the top, paler under (the tail hangs back from the croup, so its
      // top faces back and up); a slight feather under the tip half.
      const up = nrm.y * 0.7 - nrm.z * 0.7;
      c = mix(COAT, COAT_DARK, smooth(0, 0.7, up) * 0.4).clone();
      c = mix(c, COAT_LIGHT, smooth(0, -0.7, up) * 0.5).clone();
      pile = 1.1 + smooth(0.3, 0.8, s2) * smooth(0, -0.6, up) * 0.9;
    }
    col[v * 3] = c.r;
    col[v * 3 + 1] = c.g;
    col[v * 3 + 2] = c.b;
    fur[v] = pile;
    gloss[v] = gl;
    // The lie of the coat, blended over the vertex's bones and laid flat on the skin.
    f.set(0, 0, 0);
    for (let k = 0; k < 4; k++) {
      const w = sk.weight[v * 4 + k];
      if (w > 0) f.addScaledVector(lie(sk.index[v * 4 + k]), w);
    }
    f.addScaledVector(nrm, -f.dot(nrm)).normalize();
    flow[v * 3] = f.x;
    flow[v * 3 + 1] = f.y;
    flow[v * 3 + 2] = f.z;
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.BufferAttribute(m.pos, 3));
  geo.setAttribute('normal', new THREE.BufferAttribute(m.nrm, 3));
  geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
  geo.setAttribute('fur', new THREE.BufferAttribute(fur, 1));
  geo.setAttribute('gloss', new THREE.BufferAttribute(gloss, 1));
  geo.setAttribute('flow', new THREE.BufferAttribute(flow, 3));
  geo.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(sk.index, 4));
  geo.setAttribute('skinWeight', new THREE.Float32BufferAttribute(sk.weight, 4));
  geo.setIndex(new THREE.BufferAttribute(m.index, 1));
  geo.computeBoundingSphere();
  bodyCache = geo;
  return geo;
}

export class Dog {
  readonly root = new THREE.Group();
  /** Rises and pitches for the gait and poses; the legs stay planted under it. */
  private torso = new THREE.Bone();
  private chest = new THREE.Bone();
  private neck = new THREE.Bone();
  private head = new THREE.Bone();
  private jaw = new THREE.Bone();
  private lips = [new THREE.Bone(), new THREE.Bone()];
  private tongue = new THREE.Group();
  private eyes: THREE.Object3D[] = [];
  private ears: THREE.Group[] = [];
  private earState = [
    { a: 0, v: 0, b: 0, bv: 0 },
    { a: 0, v: 0, b: 0, bv: 0 },
  ];
  private tailBones: THREE.Bone[] = [];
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
  private panting = 0;

  constructor() {
    this.ball = inked(new THREE.SphereGeometry(BALL_R, 16, 12), toon(0xb0662e, { roughness: 0.7 }));
    const seam = new THREE.Mesh(new THREE.TorusGeometry(BALL_R * 1.005, BALL_R * 0.08, 4, 24), toon(0xe8dcc0, { roughness: 0.8 }));
    this.ball.add(seam);
    this.ball.visible = false;
    // About 56 cm at the withers.
    this.root.scale.setScalar(1.08);

    // The skeleton.
    this.root.add(this.torso);
    this.torso.add(this.chest);
    this.neck.position.set(0, 0.07, 0.2);
    this.torso.add(this.neck);
    this.head.position.set(0, NECK_LEN, 0);
    // A broad Lab head.
    this.head.scale.setScalar(1.5);
    this.neck.add(this.head);
    this.jaw.position.set(...JAW_AT);
    this.head.add(this.jaw);
    const bones: THREE.Bone[] = [this.torso, this.chest, this.neck, this.head, this.jaw];
    for (const [x, y, z, front] of LEG_AT) {
      const hip = new THREE.Bone();
      hip.position.set(x, y, z);
      const knee = new THREE.Bone();
      knee.position.set(0, front ? -ARM : -THIGH, 0);
      const paw = new THREE.Bone();
      paw.position.set(0, front ? -FOREARM : -SHIN, 0);
      hip.add(knee);
      knee.add(paw);
      this.torso.add(hip);
      this.legs.push({ hip, knee, paw, front, side: Math.sign(x) });
      bones.push(hip, knee, paw);
    }
    let parent: THREE.Object3D = this.torso;
    for (let i = 0; i < TAIL_SEGS; i++) {
      const b = new THREE.Bone();
      if (i === 0) b.position.set(0, 0.075, -0.31);
      else b.position.set(0, TAIL_SEG, 0);
      parent.add(b);
      this.tailBones.push(b);
      bones.push(b);
      parent = b;
    }

    // The corners of the upper lips, last so the other bone numbers stay put.
    this.lips.forEach((b, i) => {
      b.position.set((i ? 1 : -1) * LIP_AT[0], LIP_AT[1], LIP_AT[2]);
      this.head.add(b);
      bones.push(b);
    });

    // Bind pose: standing, mouth a little open, tail low.
    this.torso.position.y = STAND.y;
    this.neck.rotation.x = STAND.neck;
    this.head.rotation.x = STAND.head;
    // Sculpted with the mouth open, so the lips are separate surfaces that can part;
    // at rest the jaw swings up and closes them.
    this.jaw.rotation.x = 0.6;
    for (const leg of this.legs) {
      leg.hip.rotation.x = leg.front ? STAND.fHip : STAND.hHip;
      leg.knee.rotation.x = leg.front ? STAND.fKnee : STAND.hKnee;
      leg.paw.rotation.x = -(leg.hip.rotation.x + leg.knee.rotation.x);
    }
    this.bendTail(STAND.tail, 0.06, () => 0);
    this.root.updateMatrixWorld(true);
    const rootInv = this.root.matrixWorld.clone().invert();
    const boneRoot = bones.map((b) => rootInv.clone().multiply(b.matrixWorld));
    const geo = buildBody(boneRoot);
    const skeleton = new THREE.Skeleton(bones);
    const body = new THREE.SkinnedMesh(geo, skinMaterial());
    body.castShadow = true;
    body.receiveShadow = true;
    body.frustumCulled = false;
    this.root.add(body);
    body.bind(skeleton);
    for (let i = 0; i < SHELLS; i++) {
      const sh = new THREE.SkinnedMesh(geo, shellMaterial(i));
      sh.frustumCulled = false;
      sh.receiveShadow = true;
      this.root.add(sh);
      sh.bind(skeleton);
    }

    this.buildFace();
  }

  /** Bend the tail: `lift` is the root's angle back from straight up, `curl` each joint's further bend, `wag(i)` the sideways swing. */
  private bendTail(lift: number, curl: number, wag: (i: number) => number): void {
    this.tailBones.forEach((b, i) => b.rotation.set(i === 0 ? lift : curl, 0, wag(i)));
  }

  private buildFace(): void {
    // Eyes: dark brown, almond-shaped, set forward in their sockets; they blink.
    const eyeMat = new THREE.MeshPhysicalMaterial({ color: 0x24120a, roughness: 0.2, clearcoat: 1, clearcoatRoughness: 0.04 });
    for (const s of [-1, 1]) {
      const eye = new THREE.Group();
      eye.position.set(s * EYE_AT[0], EYE_AT[1], EYE_AT[2] - 0.002);
      eye.rotation.set(0.05, s * 0.32, s * -0.12);
      const ball = new THREE.Mesh(new THREE.SphereGeometry(0.0108, 16, 12), eyeMat);
      ball.scale.set(1.18, 0.78, 0.72);
      const pupil = new THREE.Mesh(new THREE.SphereGeometry(0.0058, 10, 8), toon(0x050302, { roughness: 0.15 }));
      pupil.position.z = 0.0058;
      pupil.scale.z = 0.35;
      const glint = new THREE.Mesh(new THREE.SphereGeometry(0.0013, 6, 4), new THREE.MeshBasicMaterial({ color: 0xffffff }));
      glint.position.set(0.003, 0.0022, 0.0078);
      eye.add(ball, pupil, glint);
      this.head.add(eye);
      this.eyes.push(eye);
      // Half-pricked ears set high on the skull; the folded tips bounce on springs.
      const ear = new THREE.Group();
      ear.position.set(s * 0.05, 0.062, 0.03);
      const earGeo = earGeometry(0.11, 0.082, s);
      const flap = new THREE.Mesh(earGeo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, side: THREE.DoubleSide }));
      flap.castShadow = true;
      ear.add(flap);
      // Furred like the rest of her, so the ears read as coat rather than leather.
      for (let i = 0; i < SHELLS; i++) ear.add(new THREE.Mesh(earGeo, shellMaterial(i)));
      this.head.add(ear);
      this.ears.push(ear);
    }
    // Inside the mouth: dark gums and palate, with the tongue lolling out over the lip.
    const palate = ell(0.02, 0.004, 0.03, 0x3a1a1c, 0.6);
    palate.position.set(0, -0.007, 0.118);
    this.head.add(palate);
    const floor = ell(0.02, 0.0035, 0.036, 0x3a1a1c, 0.6);
    floor.position.set(0, 0.002, 0.03);
    const tongue = new THREE.Mesh(tongueGeometry(), new THREE.MeshPhysicalMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -4, polygonOffsetUnits: -16, roughness: 0.5, clearcoat: 0.25, clearcoatRoughness: 0.35, side: THREE.DoubleSide }));
    tongue.scale.set(1, 0.62, 0.78);
    this.tongue.add(tongue);
    this.mouth.position.set(0, 0.004, 0.08);
    this.jaw.add(floor, this.tongue, this.mouth);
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
      leg.paw.rotation.x = -(pitch + leg.hip.rotation.x + leg.knee.rotation.x) + (moving ? lift * 0.6 : 0) + (leg.front ? 0 : pose('hPaw'));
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

    // Panting after a run or when she's excited: jaw open, the tongue bouncing out.
    // Standing about, her mouth rests nearly shut.
    const pant = Math.sin(t * pantRate);
    const happy = moving || this.joy > 0 || Math.sin(t * 0.21) + Math.sin(t * 0.13) > 0.3;
    this.panting = Math.max(0, Math.min(1, this.panting + dt * (happy ? 1.2 : -0.6)));
    const open = this.panting;
    this.jaw.rotation.x = this.fetch === 'carry' ? 0.12 : -0.035 + open * (0.62 + pant * 0.06);
    // A smile: the lip corners draw back and lift as the mouth opens.
    const grin = this.fetch === 'carry' ? 0.2 : open;
    this.lips.forEach((b, i) => {
      const sx = i ? 1 : -1;
      b.position.set(sx * (LIP_AT[0] + 0.008 * grin), LIP_AT[1] + 0.016 * grin, LIP_AT[2] - 0.022 * grin);
      b.rotation.set(0.2 * grin, sx * 0.25 * grin, 0);
    });
    const out = smooth(0.45, 0.9, open);
    this.tongue.visible = this.fetch !== 'carry' && out > 0.02;
    this.tongue.rotation.x = (pant * 0.05 + (moving ? 0.06 : 0)) * out;
    this.tongue.position.set(0, 0.005 - 0.004 * (1 - out), -0.009 - 0.033 * (1 - out));
    this.tongue.scale.setScalar(0.72 + 0.12 * out + (moving ? 0.06 : 0.02) * (1 + pant) * out);

    // Blinks.
    this.nextBlink -= dt;
    if (this.nextBlink <= 0) {
      this.nextBlink = 2.5 + Math.random() * 4;
      this.blinkT = 0;
    }
    this.blinkT = Math.min(1, this.blinkT + dt * 7);
    const lid = this.blinkT < 1 ? Math.abs(Math.cos(this.blinkT * Math.PI)) : 1;
    for (const eye of this.eyes) eye.scale.y = 0.1 + 0.9 * lid;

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
      // Half-pricked ears: the base stands firm, so the swing is a smaller bob than a hound's.
      ear.rotation.set(s.b * 0.4, 0, sgn * ((s.a - 0.2) * 0.5));
    });

    // The tail: always wagging, harder when she's on the move or excited. Lying down it
    // sweeps side to side along the boards.
    this.joy = Math.max(0, this.joy - dt);
    if (this.joy > 0 && this.hop < 0.2 && Math.random() < dt * 2) this.hop = 0.7;
    const wagRate = 12 + (moving ? 3 : 0) + this.hop * 6 + wb * 4 + (this.joy > 0 ? 6 : 0);
    this.wagPhase += dt * wagRate;
    const wagAmp = (0.5 + this.hop * 0.3 + wb * 0.2 + (this.joy > 0 ? 0.2 : 0)) * (moving ? 0.8 : 1);
    const ph = this.wagPhase;
    // Standing she carries it low with the tip curving up; sitting or lying it trails out.
    this.bendTail(pose('tail') + (moving ? 0.3 - 0.15 * gallop : 0), lerp(0.06, -0.06, Math.max(ws, wl)) + wl * 0.04, (i) => Math.sin(ph - i * 0.5) * wagAmp * (i === 0 ? 1 : 0.22 + i * 0.015));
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
