import * as THREE from 'three';
import { COLOURS, grainTexture, inked, paintedTexture, toon, woodTexture } from './toon';
import { Person, type Look } from './people';

// A wooden rowboat with one rower facing the stern (rowers face backwards),
// so the chase camera sees them pull. Faces -Z; about 4.2 units long.

export type Side = 'left' | 'right';

const LEN = 4.2;
const BEAM = 1.6;
const DEPTH = 0.72;

/** Hull half-width and sheer height at t (0 = bow, 1 = stern). */
function station(t: number): { half: number; sheer: number } {
  const w = t < 0.45 ? Math.sin((t / 0.45) * Math.PI * 0.5) ** 0.75 : 1 - (t - 0.45) * 0.38;
  return { half: (BEAM / 2) * Math.max(0.03, w), sheer: DEPTH * (1 + 0.38 * (1 - t) ** 3) };
}

function hullGeometry(inset: number): THREE.BufferGeometry {
  const stations = 28;
  const ring = 13;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= stations; i++) {
    const t = i / stations;
    const z = -LEN / 2 + t * LEN;
    const { half, sheer } = station(t);
    const h = Math.max(0.03, half - inset);
    for (let j = 0; j < ring; j++) {
      const a = (j / (ring - 1)) * Math.PI;
      // Flatter bottom, rounder bilge: a superellipse cross-section.
      const ca = -Math.cos(a);
      const sa = Math.sin(a);
      const x = Math.sign(ca) * Math.abs(ca) ** 0.75 * h;
      const full = Math.max(0.25, half / (BEAM / 2));
      const y = sheer - Math.abs(sa) ** 0.65 * (DEPTH * (0.45 + 0.55 * full) - inset);
      pos.push(x, y, z);
      uv.push(t * 3, j / (ring - 1));
    }
  }
  for (let i = 0; i < stations; i++) {
    for (let j = 0; j < ring - 1; j++) {
      const a = i * ring + j;
      const b = a + ring;
      idx.push(a, a + 1, b, b, a + 1, b + 1);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function gunwale(side: number): THREE.TubeGeometry {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    const { half, sheer } = station(t);
    pts.push(new THREE.Vector3(side * half, sheer + 0.02, -LEN / 2 + t * LEN));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.05, 6, false);
}

/**
 * The hull's open top at the gunwales. Drawn first into the stencil buffer only,
 * so the sea is not drawn inside the boat (see the water material).
 */
function hullMask(): THREE.Mesh {
  const pos: number[] = [];
  const idx: number[] = [];
  const n = 28;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const { half, sheer } = station(t);
    const z = -LEN / 2 + t * LEN;
    pos.push(-half, sheer, z, half, sheer, z);
    if (i < n) {
      const a = i * 2;
      idx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(idx);
  const m = new THREE.Mesh(
    g,
    new THREE.MeshBasicMaterial({
      colorWrite: false,
      depthWrite: false,
      side: THREE.DoubleSide,
      stencilWrite: true,
      stencilRef: 1,
      stencilFunc: THREE.AlwaysStencilFunc,
      stencilZPass: THREE.ReplaceStencilOp,
    }),
  );
  m.renderOrder = -10;
  m.name = 'hull-mask';
  return m;
}

export interface BoatOptions {
  /** Ship grade (data/ships.ts). Grade 2 is a longer two-seat rowboat. */
  grade?: number;
  /** Hired hands, seated aft of the player. Rowers get their own pair of oars. */
  crew?: { look: Look; rowing: boolean }[];
}

const PAINT: Record<number, string> = { 1: '#2f5d6e', 2: '#7a3428' };

interface OarSet {
  pivots: Record<Side, THREE.Group>;
  grips: Record<Side, THREE.Object3D>;
  blades: Record<Side, THREE.Object3D>;
}

export class BoatModel {
  readonly root = new THREE.Group(); // positioned and yawed by the game
  readonly body = new THREE.Group(); // pitch and roll for waves and tilt
  private oarSets: OarSet[] = [];
  private crew: Person[] = [];
  private rod = new THREE.Group();
  private rodHands = [new THREE.Object3D(), new THREE.Object3D()];
  private rodTip = new THREE.Object3D();
  private line: THREE.Line;
  private bob: THREE.Mesh;
  private fishingOn = false;
  private rower: THREE.Group;
  private torso: THREE.Group;
  private arms: Record<Side, { upper: THREE.Mesh; shoulder: THREE.Vector3 }>;
  private swing: Record<Side, number> = { left: 1, right: 1 };
  private lastSwing: Record<Side, number> = { left: 1, right: 1 };
  /** Called with a blade's world position when it enters (1) or leaves (0.6) the water. */
  onDip: ((pos: THREE.Vector3, strength: number) => void) | null = null;

  constructor(opts: BoatOptions = {}) {
    this.root.add(this.body);
    const grade = opts.grade ?? 1;
    const stretch = grade >= 2 ? 1.3 : 1;
    // The hull, its ribs and thwarts are stretched along the keel for longer boats.
    const hull = new THREE.Group();
    hull.scale.z = stretch;
    this.body.add(hull);

    const paint = paintedTexture(PAINT[grade] ?? PAINT[1]);
    const outer = inked(hullGeometry(0), toon(0xffffff, { map: paint, roughness: 0.75 }));
    const innerTex = woodTexture('#9a6a3e', 7, 'inner');
    const inner = inked(hullGeometry(0.05), toon(0xffffff, { map: innerTex, roughness: 0.6, side: THREE.BackSide }));
    // Transom board.
    const { half, sheer } = station(1);
    const transomShape = new THREE.Shape();
    transomShape.moveTo(-half, sheer);
    transomShape.quadraticCurveTo(-half, sheer - DEPTH * 0.85, 0, sheer - DEPTH * 0.9);
    transomShape.quadraticCurveTo(half, sheer - DEPTH * 0.85, half, sheer);
    transomShape.lineTo(-half, sheer);
    const transom = inked(new THREE.ShapeGeometry(transomShape), toon(0xffffff, { map: paint, side: THREE.DoubleSide }));
    transom.position.z = LEN / 2 - 0.01;
    hull.add(outer, inner, transom, hullMask());

    const rail = toon(0xffffff, { map: woodTexture('#6b4426', 3, 'rail'), roughness: 0.5 });
    hull.add(inked(gunwale(-1), rail), inked(gunwale(1), rail));

    // Floorboards, ribs and thwarts.
    const plank = toon(0xffffff, { map: woodTexture('#b0804c', 4, 'floor'), roughness: 0.65 });
    // Floorboards: a few planks laid fore and aft over the bilge.
    for (const x of [-0.27, -0.09, 0.09, 0.27]) {
      const board = inked(new THREE.BoxGeometry(0.16, 0.04, LEN * (Math.abs(x) > 0.2 ? 0.55 : 0.72)), plank);
      board.position.set(x, Math.abs(x) > 0.2 ? 0.16 : 0.11, 0.15);
      hull.add(board);
    }
    for (let i = 1; i < 9; i++) {
      const t = i / 9;
      const st = station(t);
      const rib = inked(new THREE.TorusGeometry(st.half * 0.92, 0.025, 4, 12, Math.PI), toon(COLOURS.woodDark, { roughness: 0.6 }));
      rib.rotation.z = Math.PI;
      rib.scale.y = (st.sheer - 0.05) / (st.half * 0.92);
      rib.position.set(0, st.sheer - 0.02, -LEN / 2 + t * LEN);
      hull.add(rib);
    }
    for (const z of [-0.55, 0.85, 1.6]) {
      const st = station((z + LEN / 2) / LEN);
      const thwart = inked(new THREE.BoxGeometry(st.half * 1.9, 0.06, 0.3), plank);
      thwart.position.set(0, DEPTH * 0.62, z);
      hull.add(thwart);
    }

    // Oars pivot in bronze rowlocks on each gunwale.
    const oarWood = toon(0xffffff, { map: woodTexture('#c8a272', 2, 'oar'), roughness: 0.45 });
    const bronze = toon(0x8a6a3a, { roughness: 0.35, metalness: 0.8 });
    const mkOar = (side: Side, z: number, grips: Record<Side, THREE.Object3D>, blades: Record<Side, THREE.Object3D>) => {
      const pivot = new THREE.Group();
      const sgn = side === 'left' ? -1 : 1;
      const st = station((z / stretch + LEN / 2) / LEN);
      pivot.position.set(sgn * st.half, st.sheer + 0.08, z);
      const lock = inked(new THREE.TorusGeometry(0.07, 0.018, 6, 12, Math.PI), bronze);
      lock.rotation.y = Math.PI / 2;
      pivot.add(lock);
      const shaft = inked(new THREE.CylinderGeometry(0.035, 0.045, 3.0, 8), oarWood);
      shaft.rotation.z = Math.PI / 2;
      shaft.position.x = sgn * 1.05;
      const blade = inked(new THREE.BoxGeometry(0.85, 0.025, 0.2), oarWood);
      blade.position.x = sgn * 2.75;
      blades[side].position.x = sgn * 2.9;
      pivot.add(blades[side]);
      const loom = inked(new THREE.CylinderGeometry(0.05, 0.05, 0.4, 8), toon(0xddd5c3, { roughness: 0.9 }));
      loom.rotation.z = Math.PI / 2;
      loom.position.x = sgn * 0.15;
      const grip = inked(new THREE.CylinderGeometry(0.04, 0.04, 0.26, 8), toon(COLOURS.woodDark, { roughness: 0.5 }));
      grip.rotation.z = Math.PI / 2;
      grip.position.x = sgn * -0.48;
      grips[side].position.set(sgn * -0.42, 0, 0);
      pivot.add(shaft, blade, loom, grip, grips[side]);
      this.body.add(pivot);
      return pivot;
    };
    const mkOarSet = (z: number): OarSet => {
      const grips = { left: new THREE.Object3D(), right: new THREE.Object3D() };
      const blades = { left: new THREE.Object3D(), right: new THREE.Object3D() };
      const set = { grips, blades, pivots: { left: mkOar('left', z, grips, blades), right: mkOar('right', z, grips, blades) } };
      this.oarSets.push(set);
      return set;
    };
    mkOarSet(-0.05);

    // Hired hands sit on the thwarts aft of the player, also facing the stern.
    (opts.crew ?? []).slice(0, 2).forEach((c, i) => {
      const seatZ = (i === 0 ? 0.85 : 1.6) * stretch;
      const p = new Person(c.look);
      p.sit();
      p.root.position.set(0, DEPTH * 0.62 + 0.03, seatZ);
      this.body.add(p.root);
      this.crew.push(p);
      if (c.rowing && stretch > 1) mkOarSet(seatZ + 0.57);
    });

    // The rower: sits on the forward thwart facing aft (+Z).
    this.rower = new THREE.Group();
    this.rower.position.set(0, DEPTH * 0.62 + 0.03, -0.62);
    this.torso = new THREE.Group();
    this.rower.add(this.torso);
    const shirt = toon(0xffffff, { map: grainTexture('#7d2b26', 18, 'shirt', 64), roughness: 0.95 });
    const trousers = toon(0xffffff, { map: grainTexture('#3b4a5c', 18, 'trousers', 64), roughness: 0.95 });
    const skin = toon(COLOURS.skin, { roughness: 0.7 });
    // Thighs forward toward the stern, shins down to the floor.
    for (const x of [-0.13, 0.13]) {
      const thigh = inked(new THREE.CapsuleGeometry(0.085, 0.36, 4, 8), trousers);
      thigh.rotation.x = Math.PI / 2;
      thigh.position.set(x, 0.07, 0.25);
      const shin = inked(new THREE.CapsuleGeometry(0.07, 0.34, 4, 8), trousers);
      shin.position.set(x, -0.18, 0.5);
      this.rower.add(thigh, shin);
    }
    const chest = inked(new THREE.CapsuleGeometry(0.2, 0.32, 4, 12), shirt);
    chest.scale.set(1.05, 1, 0.7);
    chest.position.y = 0.36;
    const neck = inked(new THREE.CylinderGeometry(0.06, 0.07, 0.1, 8), skin);
    neck.position.y = 0.68;
    const head = inked(new THREE.SphereGeometry(0.14, 20, 16), skin);
    head.scale.set(0.9, 1.08, 1);
    head.position.y = 0.84;
    const hair = inked(new THREE.SphereGeometry(0.148, 18, 12, 0, Math.PI * 2, 0, Math.PI * 0.55), toon(COLOURS.hair, { roughness: 0.9 }));
    hair.position.set(0, 0.87, -0.01);
    hair.rotation.x = -0.25;
    const capMat = toon(0x283646, { roughness: 0.9 });
    const cap = inked(new THREE.SphereGeometry(0.155, 18, 10, 0, Math.PI * 2, 0, Math.PI * 0.42), capMat);
    cap.position.set(0, 0.9, 0);
    const brim = inked(new THREE.CylinderGeometry(0.1, 0.12, 0.015, 12, 1, false, -Math.PI / 2, Math.PI), capMat);
    brim.position.set(0, 0.93, 0.1);
    brim.rotation.x = 0.1;
    const nose = inked(new THREE.ConeGeometry(0.025, 0.06, 6), skin);
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, 0.83, 0.14);
    this.torso.add(chest, neck, head, hair, cap, brim, nose);
    for (const x of [-0.05, 0.05]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.014, 6, 6), toon(0x1a1a1a, { roughness: 0.2 }));
      eye.position.set(x, 0.86, 0.125);
      this.torso.add(eye);
    }
    // Arms: one capsule from the shoulder to the oar grip, re-aimed every frame.
    const mkArm = (side: Side) => {
      const sgn = side === 'left' ? -1 : 1;
      const upper = inked(new THREE.CapsuleGeometry(0.06, 1, 4, 8), shirt);
      const hand = inked(new THREE.SphereGeometry(0.06, 8, 6), skin);
      hand.position.y = 0.5;
      upper.add(hand);
      this.rower.add(upper);
      return { upper, shoulder: new THREE.Vector3(sgn * 0.22, 0.56, 0) };
    };
    this.arms = { left: mkArm('left'), right: mkArm('right') };
    this.body.add(this.rower);

    // A fishing rod stowed along the floorboards; the rower picks it up to fish.
    const cork = toon(0xb08a5a, { roughness: 0.9 });
    const blank = toon(0x2a2a2a, { roughness: 0.35 });
    const handle = inked(new THREE.CylinderGeometry(0.03, 0.03, 0.45, 8), cork);
    handle.position.y = 0.22;
    const rodBlank = inked(new THREE.CylinderGeometry(0.006, 0.02, 2.2, 6), blank);
    rodBlank.position.y = 0.45 + 1.1;
    const reel = inked(new THREE.CylinderGeometry(0.05, 0.05, 0.04, 12), toon(0x9a9a9a, { roughness: 0.3, metalness: 0.8 }));
    reel.rotation.z = Math.PI / 2;
    reel.position.set(0.05, 0.38, 0);
    this.rodHands[0].position.y = 0.1;
    this.rodHands[1].position.y = 0.34;
    this.rodTip.position.y = 2.65;
    this.rod.add(handle, rodBlank, reel, this.rodTip, ...this.rodHands);
    this.line = new THREE.Line(new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]), new THREE.LineBasicMaterial({ color: 0xeeeeee, transparent: true, opacity: 0.7 }));
    this.line.frustumCulled = false;
    this.bob = new THREE.Mesh(new THREE.SphereGeometry(0.05, 10, 8), toon(0xd8342c, { roughness: 0.4 }));
    this.line.visible = this.bob.visible = false;
    this.body.add(this.line, this.bob);
    this.stowRod();
  }

  private stowRod(): void {
    this.body.add(this.rod);
    this.rod.position.set(0.45, DEPTH * 0.62 + 0.06, 1.45);
    this.rod.rotation.set(-Math.PI / 2 + 0.05, 0, 0.04);
  }

  /** Pick the rod up and hold the line out over the side, or put it back down. */
  setFishing(on: boolean): void {
    this.fishingOn = on;
    this.line.visible = this.bob.visible = on;
    if (!on) return this.stowRod();
    this.rower.add(this.rod);
    // Held in both hands at the chest, tip out over the right side and up.
    this.rod.position.set(0.12, 0.3, 0.3);
    this.rod.rotation.set(0.5, 0, -1.05);
  }

  /** The line hangs from the tip down to the water, `waterY` in world units. */
  private updateLine(t: number): void {
    const tip = this.rodTip.getWorldPosition(new THREE.Vector3());
    const bobY = this.body.parent ? this.root.position.y + 0.32 + Math.sin(t * 2.2) * 0.03 : tip.y - 1;
    const end = new THREE.Vector3(tip.x, bobY, tip.z);
    const a = this.body.worldToLocal(tip.clone());
    const b = this.body.worldToLocal(end.clone());
    (this.line.geometry as THREE.BufferGeometry).setFromPoints([a, b]);
    this.bob.position.copy(b);
  }

  stroke(side: Side): void {
    this.swing[side] = 0;
  }

  /** Animate oars, body lean and arms. `exhausted` slows the rower's motion. */
  update(dt: number, t: number, exhausted: boolean): void {
    for (const side of ['left', 'right'] as Side[]) {
      const sgn = side === 'left' ? -1 : 1;
      this.swing[side] = Math.min(1, this.swing[side] + dt / (exhausted ? 0.75 : 0.45));
      const s = this.swing[side];
      for (const set of this.oarSets) this.swingOar(set.pivots[side], sgn, s, t);
      // Blades bite into the water at the catch and come out at the release.
      const prev = this.lastSwing[side];
      if (this.onDip && ((prev < 0.06 && s >= 0.06) || (prev < 0.7 && s >= 0.7))) {
        for (const set of this.oarSets) this.onDip(set.blades[side].getWorldPosition(new THREE.Vector3()), s >= 0.7 ? 0.6 : 1);
      }
      this.lastSwing[side] = s;
    }
    this.animateBody(dt, exhausted);
    if (this.fishingOn) this.updateLine(t);
  }

  private swingOar(pivot: THREE.Group, sgn: number, s: number, t: number): void {
    {
      if (s < 1) {
        // Catch toward the bow, drive the blade aft through the water, then lift and recover.
        const drive = Math.sin(Math.min(1, s / 0.7) * Math.PI * 0.5);
        const recover = s > 0.7 ? (s - 0.7) / 0.3 : 0;
        pivot.rotation.y = sgn * (0.75 - 1.4 * drive);
        // Blade down in the water through the drive, lifted clear on the recovery.
        pivot.rotation.z = sgn * (s < 0.7 ? -0.3 : -0.3 + 0.1 * recover + 0.42 * Math.sin(recover * Math.PI));
      } else {
        // At rest the blades lie on the water.
        pivot.rotation.y = sgn * 0.1;
        pivot.rotation.z = sgn * -0.2 + Math.sin(t * 1.5 + sgn) * 0.015;
      }
    }
  }

  private animateBody(dt: number, exhausted: boolean): void {
    const effort = Math.min(this.swing.left, this.swing.right);
    // Lean back on the drive, forward on the recovery; slump when out of breath.
    const lean =
      effort < 1
        ? -0.35 * Math.sin(Math.min(1, effort / 0.7) * Math.PI * 0.5) + (effort > 0.7 ? 0.35 * ((effort - 0.7) / 0.3) : 0)
        : exhausted
          ? 0.3
          : 0;
    this.torso.rotation.x += (lean - this.torso.rotation.x) * Math.min(1, dt * 12);
    for (const c of this.crew) c.sit(this.torso.rotation.x);

    // Aim each arm from the (leaning) shoulder at its oar's grip.
    this.body.updateMatrixWorld(true);
    const shoulder = new THREE.Vector3();
    const grip = new THREE.Vector3();
    const xAxis = new THREE.Vector3(1, 0, 0);
    const yAxis = new THREE.Vector3(0, 1, 0);
    for (const side of ['left', 'right'] as Side[]) {
      const arm = this.arms[side];
      shoulder.copy(arm.shoulder).applyAxisAngle(xAxis, this.torso.rotation.x);
      if (this.fishingOn) this.rodHands[side === 'left' ? 0 : 1].getWorldPosition(grip);
      else this.oarSets[0].grips[side].getWorldPosition(grip);
      this.rower.worldToLocal(grip);
      const dir = grip.sub(shoulder);
      const len = Math.max(0.2, dir.length());
      arm.upper.position.copy(shoulder).addScaledVector(dir, 0.5);
      arm.upper.quaternion.setFromUnitVectors(yAxis, dir.normalize());
      arm.upper.scale.set(1, len / 1.12, 1);
    }
  }
}
