import * as THREE from 'three';
import { COLOURS, inked, paintedTexture, toon, woodTexture } from './toon';
import { HERO_LOOK, Person, SIT_HIP, type Look } from './people';
import { Dog } from './dog';

// A wooden rowboat with one rower facing the stern (rowers face backwards),
// so the chase camera sees them pull. Faces -Z; about 4.2 units long.

export type Side = 'left' | 'right';

const LEN = 4.2;
const BEAM = 1.6;
const DEPTH = 0.72;
/** Where the dog stands (body z), between the rower's feet and the first aft thwart. */
const DOG_Z = 0.55;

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
  /** The hero's dog rides along (the player's boat; not boats moored at the quay). */
  dog?: boolean;
}

/**
 * How each grade is built. Every grade is longer (and a little beamier) than the one
 * before. `seats` are world z of the hired hands' thwarts; `mast` puts a square sail
 * forward of the player, as on a coble or balinger around 1400.
 */
interface HullPlan {
  stretch: number;
  widen: number;
  paint: string;
  seats: number[];
  mast?: { z: number; h: number; yard: number };
  /** Tarred hides rather than painted planks (the currach). */
  hide?: boolean;
  /** Big ships: more masts (fore to aft), castles fore and aft, high bulwarks, guns, banners. */
  ship?: ShipPlan;
}
interface Mast {
  z: number;
  h: number;
  yard: number;
  /** Fighting top (a round platform near the masthead). */
  top?: boolean;
}
interface ShipPlan {
  masts: Mast[];
  /** Bulwark height above the gunwale (m). */
  bulwark: number;
  /** Stern castle: how far forward it reaches (t, 0 bow .. 1 stern) and its height; tiers stack. */
  stern: { t: number; h: number; tiers: number };
  /** Forecastle: how far aft it reaches (t) and its height. */
  fore: { t: number; h: number };
  /** Gun ports along each side. */
  guns: number;
  /** Sail colour stripe and banner colour. */
  stripe: string;
  banner: string;
  /** Painted shields along the rails. */
  shields?: boolean;
  bowsprit?: number;
}
const HULLS: Record<number, HullPlan> = {
  1: { stretch: 1, widen: 1, paint: '#2f5d6e', seats: [] },
  2: { stretch: 1.3, widen: 1, paint: '#7a3428', seats: [1.1, 2.08] },
  3: { stretch: 1.55, widen: 1.06, paint: '#2a221d', seats: [1.15, 2.3], hide: true },
  4: { stretch: 1.75, widen: 1.12, paint: '#4a5d3a', seats: [1.2, 2.45], mast: { z: -1.75, h: 5.2, yard: 3.0 } },
  5: { stretch: 2.15, widen: 1.18, paint: '#5a2f22', seats: [0.75, 1.65, 2.55, 3.4], mast: { z: -2.2, h: 6.6, yard: 3.8 } },
  // The sailing ships (stefanos: they must look the part). Crew stand in pairs on deck.
  6: {
    stretch: 2.7, widen: 1.75, paint: '#4a3020', seats: [0.9, 1.9, 2.9], mast: { z: -2.4, h: 10, yard: 5.6 },
    ship: { masts: [{ z: -2.4, h: 10, yard: 5.6, top: true }], bulwark: 0.55, stern: { t: 0.8, h: 0.9, tiers: 1 }, fore: { t: 0.16, h: 1.0 }, guns: 0, stripe: 'rgba(30,60,140,0.55)', banner: '#2a4a9a' },
  },
  7: {
    stretch: 3.1, widen: 2.0, paint: '#3a2818', seats: [0.9, 1.9, 2.9, 3.9], mast: { z: -2.6, h: 11.5, yard: 6.4 },
    ship: { masts: [{ z: -5.0, h: 7, yard: 3.6 }, { z: -1.2, h: 12, yard: 6.6, top: true }], bulwark: 0.65, stern: { t: 0.8, h: 0.9, tiers: 1 }, fore: { t: 0.17, h: 1.2 }, guns: 0, stripe: 'rgba(40,110,60,0.55)', banner: '#2a7a3a' },
  },
  8: {
    stretch: 3.5, widen: 2.2, paint: '#2e1f14', seats: [0.6, 1.5, 2.4, 3.3, 4.2, 5.1], mast: { z: -2.4, h: 13, yard: 7 },
    ship: { masts: [{ z: -5.6, h: 9, yard: 4.6, top: true }, { z: -1.4, h: 14, yard: 7.4, top: true }, { z: 4.4, h: 7, yard: 3.2 }], bulwark: 0.75, stern: { t: 0.8, h: 0.9, tiers: 2 }, fore: { t: 0.2, h: 1.6 }, guns: 4, stripe: 'rgba(150,30,30,0.6)', banner: '#b8282a', bowsprit: 3.2 },
  },
  9: {
    stretch: 4.0, widen: 2.5, paint: '#1e1a1c', seats: [0.4, 1.3, 2.2, 3.1, 4.0, 4.9, 5.8, 6.7], mast: { z: -2.4, h: 15, yard: 8 },
    ship: { masts: [{ z: -6.6, h: 11, yard: 5.4, top: true }, { z: -1.6, h: 17, yard: 9, top: true }, { z: 3.6, h: 10, yard: 4.6, top: true }, { z: 6.4, h: 7, yard: 3 }], bulwark: 0.85, stern: { t: 0.8, h: 1.0, tiers: 2 }, fore: { t: 0.22, h: 2.0 }, guns: 7, stripe: 'rgba(170,25,30,0.7)', banner: '#c0202a', shields: true, bowsprit: 4.2 },
  },
};
export function hullPlan(grade: number): HullPlan {
  return HULLS[Math.min(9, Math.max(1, grade))];
}

/** A point on the hull skin: t along (0 bow, 1 stern), f down the side (0 gunwale, 1 keel), side -1/1. */
function hullPoint(t: number, f: number, side: number): THREE.Vector3 {
  const { half, sheer } = station(t);
  const a = (Math.PI / 2) * f;
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  const full = Math.max(0.25, half / (BEAM / 2));
  return new THREE.Vector3(side * ca ** 0.75 * half, sheer - sa ** 0.65 * DEPTH * (0.45 + 0.55 * full), -LEN / 2 + t * LEN);
}

/** One clinker strake edge: a thin lap running the length of the hull. */
function strake(side: number, f: number): THREE.TubeGeometry {
  const pts: THREE.Vector3[] = [];
  for (let i = 1; i <= 23; i++) {
    const p = hullPoint(i / 24, f, side);
    p.x += side * 0.012;
    pts.push(p);
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 40, 0.018, 4, false);
}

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
  private crewOars: (OarSet | null)[] = [];
  private rod = new THREE.Group();
  private rodHands = [new THREE.Object3D(), new THREE.Object3D()];
  private rodTip = new THREE.Object3D();
  private line: THREE.Line;
  private bob: THREE.Mesh;
  private fishingOn = false;
  /** Anchor at the rower's hips on the forward thwart; carries the rod when fishing. */
  private rower: THREE.Group;
  private hero: Person;
  /** The hero's dog, standing on the floorboards just aft of the rower's feet. */
  readonly dog: Dog | null = null;
  private time = 0;
  private lean = 0;
  /** Overall length in world units: longer boats push the chase camera back. */
  readonly length: number;
  private sails: { mesh: THREE.Mesh; base: Float32Array }[] = [];
  private banners: { mesh: THREE.Mesh; base: Float32Array }[] = [];
  private sailFull = false;
  private sailBelly = 0;
  private swing: Record<Side, number> = { left: 1, right: 1 };
  private lastSwing: Record<Side, number> = { left: 1, right: 1 };
  /** Called with a blade's world position when it enters (1) or leaves (0.6) the water. */
  onDip: ((pos: THREE.Vector3, strength: number) => void) | null = null;

  constructor(opts: BoatOptions = {}) {
    this.root.add(this.body);
    const grade = opts.grade ?? 1;
    const plan = hullPlan(grade);
    const stretch = plan.stretch;
    this.length = LEN * stretch;
    // The hull, its ribs and thwarts are stretched along the keel for longer boats.
    const hull = new THREE.Group();
    hull.scale.set(plan.widen, 1, stretch);
    this.body.add(hull);

    const paint = paintedTexture(plan.paint);
    const outer = inked(hullGeometry(0), toon(0xffffff, { map: paint, roughness: plan.hide ? 0.45 : 0.75 }));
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
    // Clinker planking: each strake overlaps the one below. A currach shows lashed hide seams instead.
    const lap = toon(plan.hide ? 0x14100d : COLOURS.woodDark, { roughness: 0.7 });
    for (const f of plan.hide ? [0.3, 0.62] : [0.18, 0.36, 0.54, 0.72]) for (const side of [-1, 1]) hull.add(inked(strake(side, f), lap));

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
    const thwarts = grade === 1 ? [-0.55, 0.85, 1.6] : [-0.55 / stretch, ...plan.seats.map((z) => z / stretch), (plan.seats[plan.seats.length - 1] + 0.7) / stretch];
    for (const z of thwarts) {
      if (z > LEN / 2 - 0.25) continue;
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
      pivot.position.set(sgn * st.half * plan.widen, st.sheer + 0.08, z);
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
    // Big ships seat their hands in pairs, port and starboard.
    const pairs = !!plan.ship;
    (opts.crew ?? []).slice(0, plan.seats.length * (pairs ? 2 : 1)).forEach((c, i) => {
      const seatZ = plan.seats[pairs ? i >> 1 : i];
      const seatX = pairs ? (i % 2 ? 1 : -1) * 0.42 * plan.widen : 0;
      const p = new Person(c.look);
      p.sit();
      p.root.position.set(seatX, DEPTH * 0.62 + 0.03 - SIT_HIP.y, seatZ - SIT_HIP.z);
      this.body.add(p.root);
      this.crew.push(p);
      this.crewOars.push(c.rowing && stretch > 1 ? mkOarSet(seatZ + 0.57) : null);
    });

    if (plan.ship) this.buildShip(plan, plan.ship);
    else if (plan.mast) this.rig(plan.mast);

    // The rower: sits on the forward thwart facing aft (+Z), hands on the oar grips.
    this.rower = new THREE.Group();
    this.rower.position.set(0, DEPTH * 0.62 + 0.03, -0.62);
    this.body.add(this.rower);
    this.hero = new Person(HERO_LOOK);
    this.hero.sit();
    this.hero.root.position.set(0, DEPTH * 0.62 + 0.03 - SIT_HIP.y, -0.55 - SIT_HIP.z);
    this.body.add(this.hero.root);

    if (opts.dog) {
      // Stands across the boat between your feet and the next thwart, looking out to
      // starboard with its tail wagging over the port side.
      this.dog = new Dog();
      this.dog.ride();
      this.dog.root.position.set(0.05, 0.12, DOG_Z);
      this.dog.root.rotation.y = Math.PI / 2;
      this.body.add(this.dog.root);
    }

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

  /** A mast stepped forward of the rower with a square sail on a yard, braced round to a reach. */
  private rig(m: { z: number; h: number; yard: number; top?: boolean }, stripe = 'rgba(150,40,30,0.55)', dropShare = 0.58, x = 0): void {
    const spar = toon(0xffffff, { map: woodTexture('#8a6238', 3, 'spar'), roughness: 0.6 });
    const mast = inked(new THREE.CylinderGeometry(0.06, 0.1, m.h, 8), spar);
    mast.position.set(x, m.h / 2 + 0.1, m.z);
    mast.scale.setScalar(1);
    if (m.h > 8) (mast.geometry as THREE.CylinderGeometry).scale(m.h / 8, 1, m.h / 8);
    this.body.add(mast);
    if (m.top) {
      const top = inked(new THREE.CylinderGeometry(0.55, 0.4, 0.45, 12, 1, true), toon(0x5a3a22, { roughness: 0.7, side: THREE.DoubleSide }));
      top.position.set(x, m.h - 0.9, m.z);
      this.body.add(top);
    }
    const yardG = new THREE.Group();
    yardG.position.set(x, m.h - 0.35 - (m.top ? 1.2 : 0), m.z);
    // Braced about 40 degrees off the keel so the sail draws on a reach and the bow stays in view.
    yardG.rotation.y = 0.7;
    this.body.add(yardG);
    const yard = inked(new THREE.CylinderGeometry(0.045, 0.045, m.yard + 0.3, 6), spar);
    yard.rotation.z = Math.PI / 2;
    yardG.add(yard);
    // The sail: undyed wool canvas with a few seams, bellied forward by the wind.
    const drop = m.h * dropShare;
    const geo = new THREE.PlaneGeometry(m.yard, drop, 10, 8);
    geo.translate(0, -drop / 2 - 0.05, 0);
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const ctx = c.getContext('2d')!;
    ctx.fillStyle = '#d8c7a2';
    ctx.fillRect(0, 0, 128, 128);
    ctx.fillStyle = 'rgba(120,70,40,0.35)';
    for (let x = 0; x < 128; x += 21) ctx.fillRect(x, 0, 2, 128);
    ctx.fillStyle = stripe;
    ctx.fillRect(0, 40, 128, 14);
    const sail = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ map: new THREE.CanvasTexture(c), roughness: 1, side: THREE.DoubleSide }));
    sail.castShadow = true;
    yardG.add(sail);
    this.sails.push({ mesh: sail, base: Float32Array.from(geo.attributes.position.array as Float32Array) });
  }

  /**
   * A cog, hulk, carrack or great ship of about 1400-1420: high bulwarks, a castle at the
   * stern (tiered on the big ones) and a forecastle over the bow, masts with fighting tops,
   * a bowsprit, gun ports and banners at the mastheads.
   */
  private buildShip(plan: HullPlan, sp: ShipPlan): void {
    const { stretch, widen } = plan;
    const at = (t: number) => {
      const st = station(t);
      return { half: st.half * widen, sheer: st.sheer, z: (-LEN / 2 + t * LEN) * stretch };
    };
    const planks = toon(0xffffff, { map: paintedTexture(plan.paint), roughness: 0.75, side: THREE.DoubleSide });
    const castleWood = toon(0xffffff, { map: woodTexture('#7a5234', 5, 'castle'), roughness: 0.7 });
    const timber = toon(0xffffff, { map: woodTexture('#6b4426', 3, 'rail'), roughness: 0.55 });
    const trim = toon(0xc9a24a, { roughness: 0.4, metalness: 0.6 });
    // High bulwarks: a planked wall rising from each gunwale, bow to stern.
    for (const side of [-1, 1]) {
      const pos: number[] = [];
      const idx: number[] = [];
      const n = 30;
      for (let i = 0; i <= n; i++) {
        const t = 0.03 + (i / n) * 0.96;
        const p = at(t);
        const rise = sp.bulwark * (1 + 0.5 * (1 - t) ** 3);
        pos.push(side * p.half, p.sheer - 0.02, p.z, side * p.half * 1.02, p.sheer + rise, p.z);
        if (i < n) idx.push(i * 2, i * 2 + 1, i * 2 + 2, i * 2 + 1, i * 2 + 3, i * 2 + 2);
      }
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      g.setAttribute('uv', new THREE.Float32BufferAttribute(pos.map((_, k) => (k % 3 === 2 ? 0 : 0)).slice(0, (pos.length / 3) * 2), 2));
      g.setIndex(idx);
      g.computeVertexNormals();
      this.body.add(inked(g, planks));
      // A gilded wale along the top, and a timber one at the waterline.
      const railPts: THREE.Vector3[] = [];
      const walePts: THREE.Vector3[] = [];
      for (let i = 0; i <= 20; i++) {
        const t = 0.03 + (i / 20) * 0.96;
        const p = at(t);
        railPts.push(new THREE.Vector3(side * p.half * 1.02, p.sheer + sp.bulwark * (1 + 0.5 * (1 - t) ** 3), p.z));
        walePts.push(new THREE.Vector3(side * (p.half + 0.03), p.sheer - 0.12, p.z));
      }
      this.body.add(inked(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(railPts), 40, 0.06, 5, false), trim));
      this.body.add(inked(new THREE.TubeGeometry(new THREE.CatmullRomCurve3(walePts), 40, 0.08, 5, false), timber));
      // Gun ports: dark squares with a muzzle in each.
      for (let k = 0; k < sp.guns; k++) {
        const t = 0.25 + (k + 0.5) * (0.45 / sp.guns);
        const p = at(t);
        const port = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.32, 0.42), toon(0x120c08, { roughness: 1 }));
        port.position.set(side * (p.half * 1.02 + 0.02), p.sheer + sp.bulwark * 0.45, p.z);
        const gun = inked(new THREE.CylinderGeometry(0.08, 0.1, 0.55, 8), toon(0x2a2a2e, { roughness: 0.4, metalness: 0.8 }));
        gun.rotation.z = Math.PI / 2;
        gun.position.set(side * (p.half * 1.02 + 0.2), p.sheer + sp.bulwark * 0.45, p.z);
        this.body.add(port, gun);
      }
      // Painted shields hung along the waist.
      if (sp.shields) {
        const colours = [0xb8282a, 0xe8d8b0, 0x2a3a8a, 0xc9a24a];
        for (let k = 0; k < 9; k++) {
          const t = 0.24 + k * 0.055;
          const p = at(t);
          const sh = inked(new THREE.CircleGeometry(0.24, 14), toon(colours[k % 4], { roughness: 0.6, side: THREE.DoubleSide }));
          sh.rotation.y = side * Math.PI / 2;
          sh.position.set(side * (p.half * 1.02 + 0.04), p.sheer + sp.bulwark * 0.8, p.z);
          this.body.add(sh);
        }
      }
    }
    // The stern castle: tiered decks, each a little narrower, with a crenellated rail.
    const sternEnd = at(0.995);
    const sternStart = at(sp.stern.t);
    let base = sternStart.sheer + sp.bulwark * 0.2;
    for (let tier = 0; tier < sp.stern.tiers; tier++) {
      const shrink = 1 - tier * 0.12;
      const len = (sternEnd.z - sternStart.z) * (1 - tier * 0.18);
      const w = (sternStart.half + sternEnd.half) * shrink;
      const h = sp.stern.h * (tier ? 0.75 : 1);
      const box = inked(new THREE.BoxGeometry(w, h, len), castleWood);
      box.position.set(0, base + h / 2, sternEnd.z - len / 2 + 0.1);
      this.body.add(box);
      this.crenellate(w, len, base + h, sternEnd.z - len / 2 + 0.1, timber);
      // Windows in the stern.
      for (const wx of [-0.3, 0, 0.3]) {
        const win = new THREE.Mesh(new THREE.PlaneGeometry(0.22, h * 0.3), new THREE.MeshBasicMaterial({ color: 0xffb860 }));
        win.position.set(wx * w, base + h * 0.55, sternEnd.z + 0.11);
        this.body.add(win);
      }
      base += h;
    }
    // The forecastle: a triangular deck over the bow, on struts.
    const bow = at(0.02);
    const foreEnd = at(sp.fore.t);
    const shape = new THREE.Shape();
    shape.moveTo(-foreEnd.half * 1.05, 0);
    shape.lineTo(foreEnd.half * 1.05, 0);
    shape.lineTo(0.15, -(foreEnd.z - bow.z) - 1.2);
    shape.lineTo(-0.15, -(foreEnd.z - bow.z) - 1.2);
    shape.closePath();
    const foreGeo = new THREE.ExtrudeGeometry(shape, { depth: sp.fore.h, bevelEnabled: false });
    foreGeo.rotateX(-Math.PI / 2);
    const fore = inked(foreGeo, castleWood);
    const foreY = Math.max(bow.sheer, foreEnd.sheer) + sp.bulwark * 0.6;
    fore.position.set(0, foreY, foreEnd.z);
    this.body.add(fore);
    // Bowsprit.
    if (sp.bowsprit) {
      const spar = toon(0xffffff, { map: woodTexture('#8a6238', 3, 'spar'), roughness: 0.6 });
      const bs = inked(new THREE.CylinderGeometry(0.08, 0.14, sp.bowsprit, 8), spar);
      bs.rotation.x = -Math.PI / 2 + 0.35;
      bs.position.set(0, foreY + sp.fore.h * 0.6, bow.z - sp.bowsprit * 0.4);
      this.body.add(bs);
    }
    // Masts and sails, set high so the bow stays in view; a banner flies from each masthead.
    for (const m of sp.masts) {
      this.rig(m, sp.stripe, 0.42);
      const bg = new THREE.PlaneGeometry(1.6 + m.h * 0.08, 0.4, 8, 1);
      bg.translate((1.6 + m.h * 0.08) / 2, 0, 0);
      const banner = new THREE.Mesh(bg, toon(new THREE.Color(sp.banner).getHex(), { roughness: 0.8, side: THREE.DoubleSide }));
      banner.position.set(0, m.h + 0.05, m.z);
      banner.rotation.y = Math.PI / 2;
      this.body.add(banner);
      this.banners.push({ mesh: banner, base: Float32Array.from(bg.attributes.position.array as Float32Array) });
    }
  }

  /** A battlemented rail round a castle deck. */
  private crenellate(w: number, len: number, y: number, z: number, mat: THREE.Material): void {
    const step = 0.36;
    for (const side of [-1, 1]) {
      for (let k = 0; k * step < len; k += 2) {
        const merlon = inked(new THREE.BoxGeometry(0.12, 0.32, step), mat);
        merlon.position.set(side * (w / 2 - 0.06), y + 0.16, z - len / 2 + k * step + step / 2);
        this.body.add(merlon);
      }
    }
    for (const end of [-1, 1]) {
      for (let k = 0; k * step < w; k += 2) {
        const merlon = inked(new THREE.BoxGeometry(step, 0.32, 0.12), mat);
        merlon.position.set(-w / 2 + k * step + step / 2, y + 0.16, z + end * (len / 2 - 0.06));
        this.body.add(merlon);
      }
    }
  }

  /** Fill the sail (a sailor has it set and the boat is under way), or let it hang and flap. */
  setSail(full: boolean): void {
    this.sailFull = full;
  }

  private updateSail(dt: number, t: number): void {
    this.sailBelly += ((this.sailFull ? 1 : 0.15) - this.sailBelly) * Math.min(1, dt * 1.5);
    for (const { mesh, base } of this.sails) {
      const pos = mesh.geometry.attributes.position as THREE.BufferAttribute;
      const w = (mesh.geometry as THREE.PlaneGeometry).parameters.width;
      const h = (mesh.geometry as THREE.PlaneGeometry).parameters.height;
      const deep = Math.max(1, w / 3.8);
      for (let i = 0; i < pos.count; i++) {
        const x = base[i * 3];
        const y = base[i * 3 + 1];
        const u = x / w + 0.5;
        const v = -y / h;
        const belly = Math.sin(u * Math.PI) * Math.sin(Math.min(1, v * 1.2) * Math.PI * 0.85) * 0.75 * deep * this.sailBelly;
        const flap = (1 - this.sailBelly) * Math.sin(t * 7 + u * 6 + v * 3) * 0.12 * deep * v;
        pos.setZ(i, -(belly + flap));
      }
      pos.needsUpdate = true;
      mesh.geometry.computeVertexNormals();
    }
    // Banners stream and ripple from the mastheads.
    for (const { mesh, base } of this.banners) {
      const pos = mesh.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = base[i * 3];
        pos.setZ(i, Math.sin(t * 6 - x * 2.2) * 0.12 * x);
      }
      pos.needsUpdate = true;
    }
  }

  private stowRod(): void {
    this.body.add(this.rod);
    // On the floorboards beside the rower's feet, under the thwarts.
    this.rod.position.set(0.32, 0.22, 1.45);
    this.rod.rotation.set(-Math.PI / 2, 0, 0.03);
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
    this.time += dt;
    this.dog?.update(dt, this.time);
    this.updateSail(dt, t);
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
    this.lean += (lean - this.lean) * Math.min(1, dt * 12);
    // Hands follow the oar grips, or the rod when fishing. Facing the stern, the rower's
    // left hand is on the boat's starboard (+X, 'right') oar.
    this.body.updateMatrixWorld(true);
    this.hero.sit(this.lean + 0.15);
    this.hero.reachFor('left', this.fishingOn ? this.rodHands[0] : this.oarSets[0].grips.right);
    this.hero.reachFor('right', this.fishingOn ? this.rodHands[1] : this.oarSets[0].grips.left);
    this.hero.update(dt, false);
    this.crew.forEach((c, i) => {
      c.sit(this.lean + 0.15);
      // Hired rowers pull their own pair of oars.
      const set = this.crewOars[i];
      c.reachFor('left', set ? set.grips.right : null);
      c.reachFor('right', set ? set.grips.left : null);
      c.update(dt, false);
    });
  }
}
