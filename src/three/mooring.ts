import * as THREE from 'three';
import type { BoatModel } from './boat';
import type { ShipModel } from './ship';
import { waveHeight, type SeaState } from './water';

// Boats left at an island: ships riding at anchor, small boats at the edge of the beach.
// They float on the drawn sea like the boat you sail, and settle on the sand when it draws back.

/** Every hull is built to float with the sea this far above its own origin (see WL in ship.ts). */
const AFLOAT = 0.32;
/**
 * From the beach you look at a ship from low down, where the hull turning in under her makes her
 * seem to hover. At anchor she lies this share of her freeboard deeper.
 */
const LADEN = 0.6;
/** How far a small boat's keel beds into the sand. */
const BEDDED = 0.45;

/** Points round a ship's waterline, and the rings of the collar: how far out (m), how white, how strong. */
const ROUND = 56;
const RINGS = [
  { out: -0.25, white: 0.8, alpha: 0.6 },
  { out: 0.12, white: 0.55, alpha: 0.5 },
  { out: 0.4, white: 0.02, alpha: 0.5 },
  { out: 1.8, white: 0, alpha: 0 },
];

/** Where a ship meets the sea: a broken line of foam and her shade on the water. Follows the waves. */
function collarMesh(): THREE.Mesh {
  const colour: number[] = [];
  const idx: number[] = [];
  RINGS.forEach(({ white, alpha }, k) => {
    for (let i = 0; i <= ROUND; i++) {
      const lap = 0.65 + 0.35 * Math.sin((i % ROUND) * 2.4) * Math.sin((i % ROUND) * 0.9 + 1);
      const w = white * lap;
      colour.push(0.01 + w * 0.8, 0.03 + w * 0.84, 0.05 + w * 0.86, alpha);
      if (k === 0 || i === ROUND) continue;
      const o = k * (ROUND + 1) + i;
      const n = o - ROUND - 1;
      idx.push(n, n + 1, o, o, n + 1, o + 1);
    }
  });
  const count = RINGS.length * (ROUND + 1);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(new Float32Array(count * 3), 3));
  geo.setAttribute('normal', new THREE.Float32BufferAttribute(Array.from({ length: count }, () => [0, 1, 0]).flat(), 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colour, 4));
  geo.setIndex(idx);
  const mesh = new THREE.Mesh(
    geo,
    // Like the sea itself, never drawn inside a hull (see the hull mask in ship.ts).
    new THREE.MeshLambertMaterial({ vertexColors: true, transparent: true, depthWrite: false, side: THREE.DoubleSide, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.NotEqualStencilFunc }),
  );
  mesh.frustumCulled = false;
  return mesh;
}

export class Mooring {
  /** Positioned and yawed by whoever moors her. */
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly collar: THREE.Mesh | null = null;
  private readonly ship: boolean;
  private readonly length: number;
  private readonly beam: number;
  private readonly reach: number;
  private readonly wide: number;
  private readonly deep: number;

  constructor(boat: BoatModel | ShipModel) {
    const small = 'body' in boat;
    this.ship = !small || !!boat.ship;
    const { length, beam } = small ? boat : boat.plan;
    this.length = length;
    this.beam = beam;
    // Measured at the same points as the boats at sea: a big ship spans the waves (syncBoat in main.ts).
    this.reach = length * (this.ship ? 0.32 : 0.4);
    this.wide = this.ship ? beam * 0.6 : beam * 0.5;
    const ship = small ? boat.ship : boat;
    this.deep = AFLOAT + (ship ? ship.plan.freeboard * LADEN : 0);
    this.body.add(small ? boat.root : boat.group);
    this.root.add(this.body);
    if (this.ship) this.root.add((this.collar = collarMesh()));
  }

  /** Ride the sea at time `t`. `groundY` is the height of the sand. */
  float(t: number, sea: SeaState, groundY: (x: number, z: number) => number): void {
    const { x, z } = this.root.position;
    const yaw = this.root.rotation.y;
    // The bow points down -Z, turned by the yaw; starboard is a quarter turn from it.
    const fx = -Math.sin(yaw);
    const fz = -Math.cos(yaw);
    const at = (ahead: number, out: number): number => {
      const px = x + fx * ahead - fz * out;
      const pz = z + fz * ahead + fx * out;
      const y = waveHeight(px, pz, t, sea) - this.deep;
      return this.ship ? y : Math.max(y, groundY(px, pz) - BEDDED);
    };
    const fore = at(this.reach, 0);
    const aft = at(-this.reach, 0);
    const mid = at(0, 0);
    this.root.position.y = this.ship ? mid * 0.4 + (fore + aft) * 0.3 : Math.max(mid, (fore + aft) / 2);
    const lean = at(0, this.wide) - at(0, -this.wide);
    this.body.rotation.x = Math.atan((fore - aft) / (this.reach * 2)) * (this.ship ? 0.8 : 1);
    this.body.rotation.z = Math.atan(lean / (this.wide * 2)) * (this.ship ? 0.5 : 0.8);
    if (this.collar) this.lay(this.collar, t, sea);
  }

  /** Spread the collar round her on the sea as it is now. */
  private lay(collar: THREE.Mesh, t: number, sea: SeaState): void {
    const pos = collar.geometry.attributes.position as THREE.BufferAttribute;
    const { x, y, z } = this.root.position;
    const c = Math.cos(this.root.rotation.y);
    const s = Math.sin(this.root.rotation.y);
    RINGS.forEach(({ out }, k) => {
      for (let i = 0; i <= ROUND; i++) {
        // Squarer than an ellipse, like her hull.
        const a = (i / ROUND) * Math.PI * 2;
        const ca = Math.cos(a);
        const sa = Math.sin(a);
        const lx = Math.sign(ca) * Math.abs(ca) ** 0.75 * (this.beam / 2 + out);
        const lz = Math.sign(sa) * Math.abs(sa) ** 0.75 * (this.length / 2 + out);
        pos.setXYZ(k * (ROUND + 1) + i, lx, waveHeight(x + lx * c + lz * s, z - lx * s + lz * c, t, sea) + 0.06 - y, lz);
      }
    });
    pos.needsUpdate = true;
  }
}
