import * as THREE from 'three';
import { waveHeight, type SeaState } from './water';

// A giant squid that glides past beneath the boat: a set piece near the end of
// a crossing. The sea surface is opaque, so the squid is drawn as a murky,
// soft-edged shape that rides just on the surface and follows the waves; with
// the fog and a dark halo around it, it reads as something huge seen down
// through the water. Its arms trail and ripple as it swims mantle-first.

/** One limb or body part: a strip along a centreline from s = 0 to 1. */
interface Strip {
  /** Centreline point (u forward along the body, v to the side) at s. */
  at: (s: number, t: number) => [number, number];
  /** Half-width at s. */
  w: (s: number) => number;
  segs: number;
  /** Darkness at the centre, 0..1. */
  ink: number;
}

const ARM_COUNT = 8;
const BODY = new THREE.Color(0x7a2a36);
/** Body plan is laid out in metres for a ~25 m animal; this scales the whole squid. */
const SIZE = 1.3;

function strips(): Strip[] {
  const out: Strip[] = [];
  // Mantle: head at u = 0, pointed tail at u = 8.5, with a diamond fin near the tail.
  out.push({
    at: (s) => [s * 8.5, 0],
    w: (s) => {
      const mantle = s < 0.3 ? 1.25 + s * 1.5 : 1.7 * Math.pow(1 - (s - 0.3) / 0.7, 0.8);
      const fin = s > 0.62 ? 2.4 * Math.sin(((s - 0.62) / 0.38) * Math.PI) * (1 - (s - 0.62) / 0.6) : 0;
      return Math.max(0.05, mantle + fin);
    },
    segs: 26,
    ink: 1,
  });
  // Head and eyes region.
  out.push({ at: (s) => [-1.6 + s * 1.8, 0], w: (s) => 1.05 + 0.2 * Math.sin(s * Math.PI), segs: 6, ink: 1 });
  // Eight arms spreading back from the head, rippling.
  for (let i = 0; i < ARM_COUNT; i++) {
    const spread = (i / (ARM_COUNT - 1) - 0.5) * 2; // -1..1
    const len = 5.2 + (1 - Math.abs(spread)) * 1.4;
    out.push({
      at: (s, t) => [
        -1.5 - s * len,
        spread * (0.5 + s * 1.6) + Math.sin(t * 2.1 - s * 4.2 + i * 1.3) * 0.55 * s,
      ],
      w: (s) => 0.34 * (1 - s) + 0.03,
      segs: 14,
      ink: 0.9,
    });
  }
  // Two long feeding tentacles with clubs at the ends.
  for (const side of [-1, 1]) {
    out.push({
      at: (s, t) => [
        -1.5 - s * 13.5,
        side * (0.25 + s * 0.9) + Math.sin(t * 1.5 - s * 3.1 + side) * 0.9 * s,
      ],
      w: (s) => (s > 0.84 ? 0.16 + 0.26 * Math.sin(((s - 0.84) / 0.16) * Math.PI) : 0.13),
      segs: 28,
      ink: 0.85,
    });
  }
  return out;
}

function haloTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const g = c.getContext('2d')!;
  const grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.55, 'rgba(255,255,255,0.45)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = grd;
  g.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export class DeepSquid {
  readonly group = new THREE.Group();
  private readonly strips = strips();
  private readonly body: THREE.Mesh;
  private readonly halo: THREE.Mesh;
  private readonly pos: THREE.BufferAttribute;
  private readonly col: THREE.BufferAttribute;
  private readonly bodyMat: THREE.MeshBasicMaterial;
  private readonly haloMat: THREE.MeshBasicMaterial;
  /** Where it is (world x/z, metres) and which way it swims. */
  private x = 0;
  private z = 0;
  /**
   * Its position relative to the boat. It swims along this path while the path
   * travels with the boat, so it always crosses just ahead of the bow, even
   * while the player keeps rowing.
   */
  private rx = 0;
  private rz = 0;
  private dx = 1;
  private dz = 0;
  private speed = 3.6;
  private t = 0;
  private dur = 0;
  active = false;

  constructor() {
    let verts = 0;
    let tris = 0;
    for (const st of this.strips) {
      verts += (st.segs + 1) * 3;
      tris += st.segs * 4;
    }
    const geo = new THREE.BufferGeometry();
    this.pos = new THREE.BufferAttribute(new Float32Array(verts * 3), 3);
    this.pos.setUsage(THREE.DynamicDrawUsage);
    this.col = new THREE.BufferAttribute(new Float32Array(verts * 4), 4);
    const index: number[] = [];
    let base = 0;
    for (const st of this.strips) {
      for (let i = 0; i <= st.segs; i++) {
        // Left edge, centre, right edge: the centre is dark, the edges fade out.
        const k = base + i * 3;
        const edgeFade = 0.45 * st.ink;
        for (let j = 0; j < 3; j++) {
          this.col.setXYZW(k + j, BODY.r, BODY.g, BODY.b, j === 1 ? st.ink : edgeFade);
        }
        if (i < st.segs) {
          const n = k + 3;
          index.push(k, n, k + 1, k + 1, n, n + 1, k + 1, n + 1, k + 2, k + 2, n + 1, n + 2);
        }
      }
      base += (st.segs + 1) * 3;
    }
    geo.setAttribute('position', this.pos);
    geo.setAttribute('color', this.col);
    geo.setIndex(index);
    this.bodyMat = new THREE.MeshBasicMaterial({
      vertexColors: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      polygonOffset: true,
      polygonOffsetFactor: -2,
      polygonOffsetUnits: -2,
      side: THREE.DoubleSide,
    });
    this.body = new THREE.Mesh(geo, this.bodyMat);
    this.body.frustumCulled = false;
    this.body.renderOrder = 2;
    // A broad dark murk around the whole animal: the deep shadow it casts.
    this.haloMat = new THREE.MeshBasicMaterial({ map: haloTexture(), color: 0x04121a, transparent: true, opacity: 0, depthWrite: false, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
    this.halo = new THREE.Mesh(new THREE.PlaneGeometry(1, 1, 12, 4), this.haloMat);
    this.halo.frustumCulled = false;
    this.halo.renderOrder = 1;
    this.group.add(this.halo, this.body);
    this.group.visible = false;
  }

  /**
   * Send it across in front of and under a boat at (bx, bz) heading `heading`
   * (0 = north, clockwise). It crosses from `side` (-1 port, 1 starboard).
   */
  start(bx: number, bz: number, heading: number, side: -1 | 1 = -1): void {
    const fx = Math.sin(heading);
    const fz = -Math.cos(heading);
    // Starboard of the boat in world x/z.
    const rx = -fz;
    const rz = fx;
    // Swim across the bow, angled slightly back toward the boat so it passes under it.
    const dirX = -side * rx - fx * 0.3;
    const dirZ = -side * rz - fz * 0.3;
    const len = Math.hypot(dirX, dirZ);
    this.dx = dirX / len;
    this.dz = dirZ / len;
    // Start far enough off that the trailing tentacles are hidden too, and
    // aim the line so the mantle crosses just ahead of the bow.
    const reach = 42;
    this.rx = fx * 9 - this.dx * reach;
    this.rz = fz * 9 - this.dz * reach;
    this.x = bx + this.rx;
    this.z = bz + this.rz;
    this.speed = 3.6;
    this.dur = (reach * 2 + 14) / this.speed;
    this.t = 0;
    this.active = true;
    this.group.visible = true;
  }

  /** Distance (metres) from the mantle to a point, for nearby effects. */
  distanceTo(x: number, z: number): number {
    return Math.hypot(x - (this.x + this.dx * 4), z - (this.z + this.dz * 4));
  }

  /** `bx`, `bz`: the boat's world position this frame. */
  update(dt: number, elapsed: number, sea: SeaState, bx: number, bz: number): void {
    if (!this.active) return;
    this.t += dt;
    if (this.t >= this.dur) {
      this.active = false;
      this.group.visible = false;
      return;
    }
    // A slow pulse of jet swimming: surges, then glides.
    const surge = 1 + 0.45 * Math.sin(this.t * 1.4);
    this.rx += this.dx * this.speed * surge * dt;
    this.rz += this.dz * this.speed * surge * dt;
    this.x = bx + this.rx;
    this.z = bz + this.rz;
    // Rises out of the dark, then sinks away again.
    const k = this.t / this.dur;
    const vis = Math.min(1, k / 0.12) * Math.min(1, (1 - k) / 0.22);
    this.bodyMat.opacity = 0.92 * vis;
    this.haloMat.opacity = 0.65 * vis;

    const fx = this.dx;
    const fz = this.dz;
    const sx = -fz;
    const sz = fx;
    const t = elapsed;
    let base = 0;
    for (const st of this.strips) {
      for (let i = 0; i <= st.segs; i++) {
        const s = i / st.segs;
        const [u0, v0] = st.at(s, t);
        const u = u0 * SIZE;
        const v = v0 * SIZE;
        // Direction along the strip for its sideways normal.
        const e = 1 / st.segs;
        const [u2, v2] = st.at(Math.min(1, s + e), t);
        const [u1, v1] = st.at(Math.max(0, s - e), t);
        let tu = u2 - u1;
        let tv = v2 - v1;
        const tl = Math.hypot(tu, tv) || 1;
        tu /= tl;
        tv /= tl;
        // Mantle breathes a little.
        const w = SIZE * st.w(s) * (st.ink === 1 ? 1 + 0.06 * Math.sin(this.t * 1.4) : 1);
        for (let j = 0; j < 3; j++) {
          const off = (j - 1) * w;
          const lu = u - tv * off;
          const lv = v + tu * off;
          const wx = this.x + fx * lu + sx * lv;
          const wz = this.z + fz * lu + sz * lv;
          this.pos.setXYZ(base + i * 3 + j, wx, waveHeight(wx, wz, elapsed, sea) + 0.05, wz);
        }
      }
      base += (st.segs + 1) * 3;
    }
    this.pos.needsUpdate = true;

    // Halo: a long soft ellipse from the tail to the tentacle tips, draped on the waves.
    const hp = this.halo.geometry.attributes.position as THREE.BufferAttribute;
    const cu = -3 * SIZE;
    const L = 30 * SIZE;
    const W = 9 * SIZE;
    const g = this.halo.geometry as THREE.PlaneGeometry;
    const cols = g.parameters.widthSegments + 1;
    for (let i = 0; i < hp.count; i++) {
      const a = (i % cols) / (cols - 1) - 0.5;
      const b = Math.floor(i / cols) / g.parameters.heightSegments - 0.5;
      const lu = cu + a * L;
      const lv = b * W;
      const wx = this.x + fx * lu + sx * lv;
      const wz = this.z + fz * lu + sz * lv;
      hp.setXYZ(i, wx, waveHeight(wx, wz, elapsed, sea) + 0.03, wz);
    }
    hp.needsUpdate = true;
  }

  stop(): void {
    this.active = false;
    this.group.visible = false;
  }
}
