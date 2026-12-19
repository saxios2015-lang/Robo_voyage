import * as THREE from 'three';
import { COLOURS, inked, toon } from './toon';

// A chunky cartoon rowboat with one rower facing the stern (rowers face backwards),
// so the chase camera sees their face. The model faces -Z; length about 4 units.

export type Side = 'left' | 'right';

function hullGeometry(len: number, beam: number, depth: number): THREE.BufferGeometry {
  // Loft a U-shaped cross-section along the keel: pointed bow, square transom.
  const stations = 14;
  const ring = 9;
  const pos: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= stations; i++) {
    const t = i / stations; // 0 = bow, 1 = stern
    const z = -len / 2 + t * len;
    const w = t < 0.45 ? Math.sin((t / 0.45) * Math.PI * 0.5) ** 0.8 : 1 - (t - 0.45) * 0.35;
    const half = (beam / 2) * Math.max(0.04, w);
    const sheer = depth * (1 + 0.35 * (1 - t) ** 3); // bow rises a little
    for (let j = 0; j < ring; j++) {
      const a = (j / (ring - 1)) * Math.PI; // 0..pi, left gunwale to right gunwale
      const x = -Math.cos(a) * half;
      const y = sheer - Math.sin(a) * depth * (0.5 + 0.5 * Math.max(0.2, w));
      pos.push(x, y, z);
    }
  }
  for (let i = 0; i < stations; i++) {
    for (let j = 0; j < ring - 1; j++) {
      const a = i * ring + j;
      const b = a + ring;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  // Transom: fan from the middle of the last ring.
  const last = stations * ring;
  const cx = pos.length / 3;
  pos.push(0, depth * 0.6, len / 2);
  for (let j = 0; j < ring - 1; j++) idx.push(cx, last + j + 1, last + j);
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

export class BoatModel {
  readonly root = new THREE.Group(); // positioned and yawed by the game
  readonly body = new THREE.Group(); // pitch and roll for waves and tilt
  private oarPivots: Record<Side, THREE.Group>;
  private rowerTorso: THREE.Group;
  private swing: Record<Side, number> = { left: 1, right: 1 };

  constructor() {
    this.root.add(this.body);
    const len = 4.2;
    const beam = 1.7;
    const depth = 0.75;

    const hullGeo = hullGeometry(len, beam, depth);
    // Double-sided so the inside of the hull is drawn too.
    const outer = inked(hullGeo, new THREE.MeshToonMaterial({ color: COLOURS.wood, side: THREE.DoubleSide }), 0.08);
    const floor = new THREE.Mesh(new THREE.BoxGeometry(beam * 0.55, 0.08, len * 0.72), toon(COLOURS.woodLight));
    floor.position.set(0, depth * 0.2, 0.15);
    this.body.add(outer, floor);

    // Thwarts (the seats).
    for (const z of [-0.6, 0.8]) {
      const thwart = inked(new THREE.BoxGeometry(beam * 0.88, 0.1, 0.36), toon(COLOURS.woodDark), 0.04);
      thwart.position.set(0, depth * 0.62, z);
      this.body.add(thwart);
    }

    // The rower sits on the forward thwart facing aft (+Z), toward the camera.
    this.rowerTorso = new THREE.Group();
    this.rowerTorso.position.set(0, depth * 0.62, -0.55);
    const torso = inked(new THREE.CapsuleGeometry(0.32, 0.45, 4, 10), toon(COLOURS.shirt), 0.05);
    torso.position.y = 0.5;
    const head = inked(new THREE.SphereGeometry(0.33, 16, 12), toon(COLOURS.skin), 0.05);
    head.position.y = 1.18;
    const hair = new THREE.Mesh(new THREE.SphereGeometry(0.35, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.5), toon(COLOURS.hair));
    hair.position.y = 1.22;
    hair.rotation.x = -0.35;
    const eyeMat = toon(COLOURS.ink);
    for (const x of [-0.11, 0.11]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.055, 8, 6), eyeMat);
      eye.position.set(x, 1.22, 0.3);
      this.rowerTorso.add(eye);
    }
    const nose = new THREE.Mesh(new THREE.SphereGeometry(0.06, 8, 6), toon(0xf0a878));
    nose.position.set(0, 1.12, 0.33);
    // A big bandana knot makes the silhouette read from behind and in front.
    const band = new THREE.Mesh(new THREE.TorusGeometry(0.31, 0.06, 6, 16), toon(COLOURS.roof));
    band.position.y = 1.32;
    band.rotation.x = Math.PI / 2 - 0.35;
    this.rowerTorso.add(torso, head, hair, nose, band);
    this.body.add(this.rowerTorso);

    // Oars pivot at the oarlocks on each gunwale.
    const mkOar = (side: Side) => {
      const pivot = new THREE.Group();
      const sgn = side === 'left' ? -1 : 1;
      pivot.position.set(sgn * beam * 0.47, depth * 0.95, -0.2);
      const shaft = inked(new THREE.CylinderGeometry(0.05, 0.05, 3.2, 6), toon(COLOURS.woodLight), 0.03);
      shaft.rotation.z = Math.PI / 2;
      shaft.position.x = sgn * 1.0;
      const blade = inked(new THREE.BoxGeometry(0.75, 0.06, 0.3), toon(COLOURS.shirt), 0.03);
      blade.position.x = sgn * 2.45;
      const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.3, 6), toon(COLOURS.woodDark));
      grip.rotation.z = Math.PI / 2;
      grip.position.x = sgn * -0.55;
      pivot.add(shaft, blade, grip);
      this.body.add(pivot);
      return pivot;
    };
    this.oarPivots = { left: mkOar('left'), right: mkOar('right') };
  }

  stroke(side: Side): void {
    this.swing[side] = 0;
  }

  /** Animate oars and rower. `dt` in seconds; `exhausted` slows the rower's motion. */
  update(dt: number, t: number, exhausted: boolean): void {
    for (const side of ['left', 'right'] as Side[]) {
      const sgn = side === 'left' ? -1 : 1;
      this.swing[side] = Math.min(1, this.swing[side] + dt / (exhausted ? 0.7 : 0.4));
      const s = this.swing[side];
      const pivot = this.oarPivots[side];
      if (s < 1) {
        // Blade in the water sweeping toward the stern, then lifted back.
        const sweep = Math.sin(s * Math.PI * 0.5);
        pivot.rotation.y = sgn * (0.7 - 1.3 * sweep);
        pivot.rotation.z = sgn * (s < 0.75 ? 0.32 : 0.32 - (s - 0.75) * 1.6);
      } else {
        pivot.rotation.y = sgn * 0.15;
        pivot.rotation.z = sgn * -0.08 + Math.sin(t * 2 + sgn) * 0.02;
      }
    }
    const effort = Math.min(this.swing.left, this.swing.right);
    this.rowerTorso.rotation.x = effort < 1 ? -0.35 * Math.sin(effort * Math.PI) : exhausted ? 0.25 : 0;
  }
}
