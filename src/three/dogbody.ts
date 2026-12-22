import * as THREE from 'three';

// Penny's body as one sculpted, skinned surface.
//
// The shape is a signed distance field: anatomical masses (rib cage, shoulder blades,
// loin, croup, thighs, upper arms, forearms, paws, skull, cheeks, muzzle, lips, nose...)
// placed on the bones of her skeleton in its standing pose and blended together with
// smooth unions, with the eye sockets, nostrils and the gap of her open mouth carved
// out. The field is meshed once (surface nets on a narrow band, a few hundred ms at
// most) and every vertex is skinned to the bones whose masses it lies on, so the joints
// bend smoothly. Proportions follow the Labrador standard (elbow at half the height at
// the withers, brisket to the elbow, body a touch longer than tall, skull and muzzle of
// equal length on parallel planes) and stefanos's photos of Penny.

export type V3 = [number, number, number];

/** One mass of the sculpt, in its bone's own space. */
export type Prim =
  | { kind: 'ell'; bone: number; c: V3; r: V3; rot?: V3; k?: number; sub?: boolean; box?: number }
  | { kind: 'cone'; bone: number; a: V3; b: V3; ra: number; rb: number; k?: number; sub?: boolean };

interface Placed {
  bone: number;
  sub: boolean;
  k: number;
  /** Root space -> primitive space. */
  inv: THREE.Matrix4;
  kind: 'ell' | 'cone';
  /** Corner radius when the mass is a rounded box (r = half extents) rather than an ellipsoid. */
  box: number;
  r: THREE.Vector3;
  a: THREE.Vector3;
  b: THREE.Vector3;
  ra: number;
  rb: number;
  lo: THREE.Vector3;
  hi: THREE.Vector3;
}

const smin = (a: number, b: number, k: number): number => {
  if (k <= 0) return Math.min(a, b);
  const h = Math.max(k - Math.abs(a - b), 0) / k;
  return Math.min(a, b) - h * h * k * 0.25;
};
const smax = (a: number, b: number, k: number): number => -smin(-a, -b, k);

const q = new THREE.Vector3();
function sdEll(p: THREE.Vector3, r: THREE.Vector3): number {
  const ax = p.x / r.x;
  const ay = p.y / r.y;
  const az = p.z / r.z;
  const k0 = Math.sqrt(ax * ax + ay * ay + az * az);
  const bx = ax / r.x;
  const by = ay / r.y;
  const bz = az / r.z;
  const k1 = Math.sqrt(bx * bx + by * by + bz * bz);
  return k1 < 1e-9 ? -Math.min(r.x, r.y, r.z) : (k0 * (k0 - 1)) / k1;
}
function sdBox(p: THREE.Vector3, b: THREE.Vector3, rr: number): number {
  const qx = Math.abs(p.x) - b.x + rr;
  const qy = Math.abs(p.y) - b.y + rr;
  const qz = Math.abs(p.z) - b.z + rr;
  const out = Math.hypot(Math.max(qx, 0), Math.max(qy, 0), Math.max(qz, 0));
  return out + Math.min(Math.max(qx, qy, qz), 0) - rr;
}
const ba = new THREE.Vector3();
const pa = new THREE.Vector3();
function sdCone(p: THREE.Vector3, a: THREE.Vector3, b: THREE.Vector3, ra: number, rb: number): number {
  // A capsule whose radius runs from ra to rb (good enough for the gentle tapers here).
  ba.subVectors(b, a);
  pa.subVectors(p, a);
  const t = Math.min(1, Math.max(0, pa.dot(ba) / ba.lengthSq()));
  return pa.addScaledVector(ba, -t).length() - (ra + (rb - ra) * t);
}

export interface Sculpt {
  /** Signed distance at a root-space point. */
  sdf(x: number, y: number, z: number): number;
  /** Per-primitive distances (unions only) for skin weights. */
  dists(x: number, y: number, z: number, out: Float32Array): void;
  /** Bone of each union primitive. */
  bones: number[];
  count: number;
}

export function makeSculpt(prims: Prim[], boneRoot: THREE.Matrix4[]): Sculpt {
  const placed: Placed[] = prims.map((p) => {
    const m = new THREE.Matrix4().copy(boneRoot[p.bone]);
    let lo: THREE.Vector3;
    let hi: THREE.Vector3;
    const pl: Placed = {
      bone: p.bone,
      sub: !!p.sub,
      k: p.k ?? 0.02,
      inv: new THREE.Matrix4(),
      kind: p.kind,
      box: p.kind === 'ell' ? p.box ?? 0 : 0,
      r: new THREE.Vector3(),
      a: new THREE.Vector3(),
      b: new THREE.Vector3(),
      ra: 0,
      rb: 0,
      lo: new THREE.Vector3(),
      hi: new THREE.Vector3(),
    };
    if (p.kind === 'ell') {
      const local = new THREE.Matrix4().compose(new THREE.Vector3(...p.c), new THREE.Quaternion().setFromEuler(new THREE.Euler(...(p.rot ?? [0, 0, 0]))), new THREE.Vector3(1, 1, 1));
      m.multiply(local);
      pl.r.set(...p.r);
      const R = Math.max(...p.r);
      const c = new THREE.Vector3().setFromMatrixPosition(m);
      lo = c.clone().subScalar(R);
      hi = c.clone().addScalar(R);
    } else {
      pl.a.set(...p.a);
      pl.b.set(...p.b);
      pl.ra = p.ra;
      pl.rb = p.rb;
      const A = pl.a.clone().applyMatrix4(m);
      const B = pl.b.clone().applyMatrix4(m);
      const R = Math.max(p.ra, p.rb);
      lo = A.clone().min(B).subScalar(R);
      hi = A.clone().max(B).addScalar(R);
    }
    pl.inv.copy(m).invert();
    // Bounds widened by the blend radius, so far-away masses can be skipped.
    pl.lo.copy(lo).subScalar(pl.k + 0.01);
    pl.hi.copy(hi).addScalar(pl.k + 0.01);
    return pl;
  });
  const unions = placed.filter((p) => !p.sub);
  const subs = placed.filter((p) => p.sub);
  const one = (p: Placed, x: number, y: number, z: number): number => {
    q.set(x, y, z).applyMatrix4(p.inv);
    return p.kind === 'ell' ? (p.box > 0 ? sdBox(q, p.r, p.box) : sdEll(q, p.r)) : sdCone(q, p.a, p.b, p.ra, p.rb);
  };
  // A coarse grid over the whole sculpt listing, per cell, the masses that can matter
  // there (any mass further than MARGIN can't change a distance under MARGIN).
  const MARGIN = 0.05;
  const G = 0.04;
  const lo = new THREE.Vector3(Infinity, Infinity, Infinity);
  const hi = new THREE.Vector3(-Infinity, -Infinity, -Infinity);
  for (const p of placed) {
    lo.min(p.lo);
    hi.max(p.hi);
  }
  lo.subScalar(MARGIN);
  hi.addScalar(MARGIN);
  const gx = Math.ceil((hi.x - lo.x) / G);
  const gy = Math.ceil((hi.y - lo.y) / G);
  const gz = Math.ceil((hi.z - lo.z) / G);
  const cellU: Placed[][] = [];
  const cellS: Placed[][] = [];
  for (let k = 0; k < gz; k++)
    for (let j = 0; j < gy; j++)
      for (let i = 0; i < gx; i++) {
        const x0 = lo.x + i * G;
        const y0 = lo.y + j * G;
        const z0 = lo.z + k * G;
        const near = (p: Placed) =>
          p.lo.x - MARGIN < x0 + G && p.hi.x + MARGIN > x0 && p.lo.y - MARGIN < y0 + G && p.hi.y + MARGIN > y0 && p.lo.z - MARGIN < z0 + G && p.hi.z + MARGIN > z0;
        cellU.push(unions.filter(near));
        cellS.push(subs.filter(near));
      }
  const cellOf = (x: number, y: number, z: number): number => {
    const i = Math.floor((x - lo.x) / G);
    const j = Math.floor((y - lo.y) / G);
    const k = Math.floor((z - lo.z) / G);
    if (i < 0 || j < 0 || k < 0 || i >= gx || j >= gy || k >= gz) return -1;
    return i + gx * (j + gy * k);
  };
  return {
    sdf(x, y, z) {
      const c = cellOf(x, y, z);
      if (c < 0) return MARGIN;
      let d = MARGIN;
      for (const p of cellU[c]) d = smin(d, one(p, x, y, z), p.k);
      for (const p of cellS[c]) d = smax(d, -one(p, x, y, z), p.k);
      return d;
    },
    dists(x, y, z, out) {
      for (let i = 0; i < unions.length; i++) out[i] = one(unions[i], x, y, z);
    },
    bones: unions.map((p) => p.bone),
    count: unions.length,
  };
}

export interface Meshed {
  pos: Float32Array;
  nrm: Float32Array;
  index: Uint32Array;
}

/**
 * Surface nets over [lo, hi] at cell size h: a vertex in each cell the surface passes
 * through (at the mean of its edge crossings, then pulled onto the surface), and a quad
 * across each grid edge that changes sign. Only cells near the surface are sampled.
 */
export function mesh(s: Sculpt, lo: THREE.Vector3, hi: THREE.Vector3, h: number): Meshed {
  const nx = Math.ceil((hi.x - lo.x) / h) + 1;
  const ny = Math.ceil((hi.y - lo.y) / h) + 1;
  const nz = Math.ceil((hi.z - lo.z) / h) + 1;
  const N = nx * ny * nz;
  const val = new Float32Array(N).fill(NaN);
  const id = (i: number, j: number, k: number) => i + nx * (j + ny * k);
  // Coarse pass: which blocks of 4x4x4 cells are near the surface.
  const B = 4;
  const bx = Math.ceil((nx - 1) / B);
  const by = Math.ceil((ny - 1) / B);
  const bz = Math.ceil((nz - 1) / B);
  const reach = h * B * 0.9;
  const sample = (i: number, j: number, k: number): number => {
    const n = id(i, j, k);
    let v = val[n];
    if (Number.isNaN(v)) {
      v = s.sdf(lo.x + i * h, lo.y + j * h, lo.z + k * h);
      val[n] = v;
    }
    return v;
  };
  for (let K = 0; K < bz; K++)
    for (let J = 0; J < by; J++)
      for (let I = 0; I < bx; I++) {
        const ci = Math.min(nx - 1, I * B + B / 2);
        const cj = Math.min(ny - 1, J * B + B / 2);
        const ck = Math.min(nz - 1, K * B + B / 2);
        const d = s.sdf(lo.x + ci * h, lo.y + cj * h, lo.z + ck * h);
        if (Math.abs(d) > reach * 1.05) continue;
        for (let k = K * B; k <= Math.min(nz - 1, K * B + B); k++)
          for (let j = J * B; j <= Math.min(ny - 1, J * B + B); j++)
            for (let i = I * B; i <= Math.min(nx - 1, I * B + B); i++) sample(i, j, k);
      }
  // Vertices.
  const vid = new Int32Array((nx - 1) * (ny - 1) * (nz - 1)).fill(-1);
  const cid = (i: number, j: number, k: number) => i + (nx - 1) * (j + (ny - 1) * k);
  const pos: number[] = [];
  const corner = new Float32Array(8);
  const edges = [
    [0, 1], [2, 3], [4, 5], [6, 7],
    [0, 2], [1, 3], [4, 6], [5, 7],
    [0, 4], [1, 5], [2, 6], [3, 7],
  ];
  const off = (c: number): V3 => [c & 1, (c >> 1) & 1, (c >> 2) & 1];
  for (let k = 0; k < nz - 1; k++)
    for (let j = 0; j < ny - 1; j++)
      for (let i = 0; i < nx - 1; i++) {
        let neg = 0;
        let ok = true;
        for (let c = 0; c < 8; c++) {
          const [a, b, d] = off(c);
          const v = val[id(i + a, j + b, k + d)];
          if (Number.isNaN(v)) {
            ok = false;
            break;
          }
          corner[c] = v;
          if (v < 0) neg++;
        }
        if (!ok || neg === 0 || neg === 8) continue;
        let sx = 0;
        let sy = 0;
        let sz = 0;
        let n = 0;
        for (const [e0, e1] of edges) {
          const v0 = corner[e0];
          const v1 = corner[e1];
          if (v0 < 0 === v1 < 0) continue;
          const t = v0 / (v0 - v1);
          const a = off(e0);
          const b = off(e1);
          sx += a[0] + (b[0] - a[0]) * t;
          sy += a[1] + (b[1] - a[1]) * t;
          sz += a[2] + (b[2] - a[2]) * t;
          n++;
        }
        vid[cid(i, j, k)] = pos.length / 3;
        pos.push(lo.x + (i + sx / n) * h, lo.y + (j + sy / n) * h, lo.z + (k + sz / n) * h);
      }
  // Quads across sign-changing edges.
  const idx: number[] = [];
  const quad = (a: number, b: number, c: number, d: number, flip: boolean) => {
    if (a < 0 || b < 0 || c < 0 || d < 0) return;
    if (flip) idx.push(a, c, b, a, d, c);
    else idx.push(a, b, c, a, c, d);
  };
  for (let k = 1; k < nz - 1; k++)
    for (let j = 1; j < ny - 1; j++)
      for (let i = 1; i < nx - 1; i++) {
        const v0 = val[id(i, j, k)];
        if (Number.isNaN(v0)) continue;
        const neg = v0 < 0;
        if (i < nx - 1) {
          const v1 = val[id(i + 1, j, k)];
          if (!Number.isNaN(v1) && v1 < 0 !== neg)
            quad(vid[cid(i, j - 1, k - 1)], vid[cid(i, j, k - 1)], vid[cid(i, j, k)], vid[cid(i, j - 1, k)], !neg);
        }
        if (j < ny - 1) {
          const v1 = val[id(i, j + 1, k)];
          if (!Number.isNaN(v1) && v1 < 0 !== neg)
            quad(vid[cid(i - 1, j, k - 1)], vid[cid(i - 1, j, k)], vid[cid(i, j, k)], vid[cid(i, j, k - 1)], !neg);
        }
        if (k < nz - 1) {
          const v1 = val[id(i, j, k + 1)];
          if (!Number.isNaN(v1) && v1 < 0 !== neg)
            quad(vid[cid(i - 1, j - 1, k)], vid[cid(i, j - 1, k)], vid[cid(i, j, k)], vid[cid(i - 1, j, k)], !neg);
        }
      }
  // Pull each vertex onto the surface and take the field's gradient as its normal.
  const P = new Float32Array(pos);
  const Nn = new Float32Array(pos.length);
  const e = h * 0.35;
  for (let v = 0; v < P.length; v += 3) {
    let x = P[v];
    let y = P[v + 1];
    let z = P[v + 2];
    for (let it = 0; it < 2; it++) {
      const d = s.sdf(x, y, z);
      let gx = s.sdf(x + e, y, z) - s.sdf(x - e, y, z);
      let gy = s.sdf(x, y + e, z) - s.sdf(x, y - e, z);
      let gz = s.sdf(x, y, z + e) - s.sdf(x, y, z - e);
      const gl = Math.hypot(gx, gy, gz) || 1;
      gx /= gl;
      gy /= gl;
      gz /= gl;
      const step = Math.max(-h * 0.5, Math.min(h * 0.5, d));
      x -= gx * step;
      y -= gy * step;
      z -= gz * step;
      Nn[v] = gx;
      Nn[v + 1] = gy;
      Nn[v + 2] = gz;
    }
    P[v] = x;
    P[v + 1] = y;
    P[v + 2] = z;
  }
  return { pos: P, nrm: Nn, index: new Uint32Array(idx) };
}

/** Skin weights: each vertex follows the bones of the masses it sits on, blended softly. */
export function skin(s: Sculpt, pos: Float32Array, soft = 0.012): { index: Uint16Array; weight: Float32Array } {
  const n = pos.length / 3;
  const index = new Uint16Array(n * 4);
  const weight = new Float32Array(n * 4);
  const d = new Float32Array(s.count);
  const acc = new Map<number, number>();
  for (let v = 0; v < n; v++) {
    s.dists(pos[v * 3], pos[v * 3 + 1], pos[v * 3 + 2], d);
    let dmin = Infinity;
    for (let i = 0; i < s.count; i++) dmin = Math.min(dmin, d[i]);
    acc.clear();
    for (let i = 0; i < s.count; i++) {
      const w = Math.exp(-(d[i] - dmin) / soft);
      if (w < 1e-3) continue;
      // A bone's pull is its nearest mass, not the sum of them, so a bone sculpted from
      // many small pieces (the head) doesn't swamp one made of a few (the jaw).
      acc.set(s.bones[i], Math.max(acc.get(s.bones[i]) ?? 0, w));
    }
    const top = [...acc.entries()].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const sum = top.reduce((t, [, w]) => t + w, 0);
    top.forEach(([b, w], k) => {
      index[v * 4 + k] = b;
      weight[v * 4 + k] = w / sum;
    });
  }
  return { index, weight };
}
