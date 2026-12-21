import * as THREE from 'three';
import { COLOURS, inked, paintedTexture, toon, woodTexture } from './toon';
import { HERO_LOOK, Person, SIT_HIP, type Look } from './people';
import { Dog } from './dog';
import { ShipModel } from './ship';
import { fitOut, SMALL_CRAFT, type Pennant, type Rig } from './smallcraft';
import type { CrewStat } from '../data/crew';

// A wooden rowboat with one rower facing the stern (rowers face backwards),
// so the chase camera sees them pull. Faces -Z; about 4.2 units long.

export type Side = 'left' | 'right';

const LEN = 4.2;
const BEAM = 1.6;
const DEPTH = 0.72;
/** Where the dog stands (body z), between the rower's feet and the first aft thwart. */
const DOG_Z = 0.55;

/** Half-width, sheer height and hull depth at t (0 = bow, 1 = stern), before a longer boat's stretch. */
export interface Station {
  half: number;
  sheer: number;
  deep: number;
}
/** A hull's lines: her width, sheer and depth at each station, and how far the stem rakes forward. */
export interface Lines {
  at: (t: number) => Station;
  rake: number;
}

/** The plain rowing boat (cock-boat, two-seat rowboat, currach). */
const PLAIN: Lines = {
  at: (t) => {
    const w = t < 0.45 ? Math.sin((t / 0.45) * Math.PI * 0.5) ** 0.75 : 1 - (t - 0.45) * 0.38;
    const half = (BEAM / 2) * Math.max(0.03, w);
    return { half, sheer: DEPTH * (1 + 0.38 * (1 - t) ** 3), deep: DEPTH * (0.45 + 0.55 * Math.max(0.25, half / (BEAM / 2))) };
  },
  rake: 0,
};

function hullGeometry(inset: number, lines: Lines): THREE.BufferGeometry {
  const stations = 28;
  const ring = 13;
  const pos: number[] = [];
  const uv: number[] = [];
  const idx: number[] = [];
  for (let i = 0; i <= stations; i++) {
    const t = i / stations;
    const z = -LEN / 2 + t * LEN;
    const { half, sheer, deep } = lines.at(t);
    const h = Math.max(0.03, half - inset);
    for (let j = 0; j < ring; j++) {
      const a = (j / (ring - 1)) * Math.PI;
      // Flatter bottom, rounder bilge: a superellipse cross-section.
      const ca = -Math.cos(a);
      const sa = Math.sin(a);
      const x = Math.sign(ca) * Math.abs(ca) ** 0.75 * h;
      const f = Math.abs(sa) ** 0.65;
      const y = sheer - f * (deep - inset);
      pos.push(x, y, z + lines.rake * (1 - t) ** 6 * f);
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

function gunwale(side: number, lines: Lines): THREE.TubeGeometry {
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 24; i++) {
    const t = i / 24;
    const { half, sheer } = lines.at(t);
    pts.push(new THREE.Vector3(side * half, sheer + 0.02, -LEN / 2 + t * LEN));
  }
  return new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts), 48, 0.05, 6, false);
}

/**
 * The hull's open top at the gunwales. Drawn first into the stencil buffer only,
 * so the sea is not drawn inside the boat (see the water material).
 */
function hullMask(lines: Lines): THREE.Mesh {
  const pos: number[] = [];
  const idx: number[] = [];
  const n = 28;
  for (let i = 0; i <= n; i++) {
    const t = i / n;
    const { half, sheer } = lines.at(t);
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
  crew?: { look: Look; rowing: boolean; stat?: CrewStat }[];
  /** The hero's dog rides along (the player's boat; not boats moored at the quay). */
  dog?: boolean;
}

/**
 * How each grade is built. Every grade is longer (and a little beamier) than the one
 * before. `seats` are world z of the hired hands' thwarts. The coble and balinger have
 * their own lines, paint, rig and fittings: see smallcraft.ts.
 */
interface HullPlan {
  stretch: number;
  widen: number;
  paint: string;
  seats: number[];
  /** Tarred hides rather than painted planks (the currach). */
  hide?: boolean;
}
const HULLS: Record<number, HullPlan> = {
  1: { stretch: 1, widen: 1, paint: '#2f5d6e', seats: [] },
  2: { stretch: 1.3, widen: 1, paint: '#7a3428', seats: [1.1, 2.08] },
  3: { stretch: 1.55, widen: 1.06, paint: '#2a221d', seats: [1.15, 2.3], hide: true },
  4: { stretch: 1.75, widen: 1.12, paint: '#4a5d3a', seats: [1.2, 2.45] },
  5: { stretch: 2.15, widen: 1.18, paint: '#5a2f22', seats: [0.75, 1.65, 2.55, 3.4] },
};
/** The small boats only: grades 6 and up are ships (ship.ts). */
function hullPlan(grade: number): HullPlan {
  return HULLS[Math.min(5, Math.max(1, grade))];
}

/** A point on the hull skin: t along (0 bow, 1 stern), f down the side (0 gunwale, 1 keel), side -1/1. */
function hullPoint(t: number, f: number, side: number, lines: Lines): THREE.Vector3 {
  const { half, sheer, deep } = lines.at(t);
  const a = (Math.PI / 2) * f;
  const ca = Math.cos(a);
  const sa = Math.sin(a);
  return new THREE.Vector3(side * ca ** 0.75 * half, sheer - sa ** 0.65 * deep, -LEN / 2 + t * LEN + lines.rake * (1 - t) ** 6 * sa ** 0.65);
}

/** One clinker strake edge: a thin lap running the length of the hull. */
function strake(side: number, f: number, lines: Lines): THREE.TubeGeometry {
  const pts: THREE.Vector3[] = [];
  for (let i = 1; i <= 23; i++) {
    const p = hullPoint(i / 24, f, side, lines);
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
  private line!: THREE.Line;
  private bob!: THREE.Mesh;
  private fishingOn = false;
  /** Anchor at the rower's hips on the forward thwart; carries the rod when fishing. */
  private rower!: THREE.Group;
  private hero!: Person;
  /** The hero's dog, standing on the floorboards just aft of the rower's feet. */
  dog: Dog | null = null;
  /** The big sailing ships (grades 6-9); null for the boats you row. */
  readonly ship: ShipModel | null = null;
  private idle = 9;
  /** How she is being sailed this frame (ships only): sail set, how full, wind off the bow, wheel. */
  readonly trim = { set: 0, fill: 0, wind: 0, wheel: 0 };
  private time = 0;
  private lean = 0;
  /** Overall length in world units: longer boats push the chase camera back. */
  readonly length: number;
  /** Overall beam in world units. */
  readonly beam: number;
  /** Length that counts when she hits a rock (a big ship is let off a little). */
  readonly hitLength: number;
  private sails: Rig[] = [];
  private pennants: Pennant[] = [];
  private sailFull = false;
  private sailBelly = 0;
  /** How far the sail is let down, 0..1. Moored boats leave theirs hanging. */
  private sailDown = 1;
  private sailWant = 1;
  private swing: Record<Side, number> = { left: 1, right: 1 };
  private lastSwing: Record<Side, number> = { left: 1, right: 1 };
  /** Called with a blade's world position when it enters (1) or leaves (0.6) the water. */
  onDip: ((pos: THREE.Vector3, strength: number) => void) | null = null;

  constructor(opts: BoatOptions = {}) {
    this.root.add(this.body);
    const grade = opts.grade ?? 1;
    if (grade >= 6) {
      this.ship = new ShipModel(grade);
      this.length = this.ship.plan.length;
      this.beam = this.ship.plan.beam;
      this.hitLength = this.ship.plan.hitLength;
      this.body.add(this.ship.group);
    } else {
      const plan = hullPlan(grade);
      this.length = this.hitLength = LEN * plan.stretch;
      this.beam = BEAM * plan.widen;
      this.buildBoat(plan, grade, opts);
    }
    this.boardHero(opts);
  }

  /** A rowing or small sailing boat: hull, thwarts, oars, hired hands and a mast. */
  private buildBoat(plan: HullPlan, grade: number, opts: BoatOptions): void {
    const stretch = plan.stretch;
    const craft = SMALL_CRAFT[grade];
    const lines = craft?.lines ?? PLAIN;
    // The hull, its ribs and thwarts are stretched along the keel for longer boats.
    const hull = new THREE.Group();
    hull.scale.set(plan.widen, 1, stretch);
    this.body.add(hull);

    const paint = craft ? craft.paint() : paintedTexture(plan.paint);
    const outer = inked(hullGeometry(0, lines), toon(0xffffff, { map: paint, roughness: plan.hide ? 0.45 : 0.75 }));
    const innerTex = woodTexture('#9a6a3e', 7, 'inner');
    const inner = inked(hullGeometry(0.05, lines), toon(0xffffff, { map: innerTex, roughness: 0.6, side: THREE.BackSide }));
    // Transom board.
    const { half, sheer, deep } = lines.at(1);
    const drop = craft ? deep / 0.9 : DEPTH;
    const transomShape = new THREE.Shape();
    transomShape.moveTo(-half, sheer);
    transomShape.quadraticCurveTo(-half, sheer - drop * 0.85, 0, sheer - drop * 0.9);
    transomShape.quadraticCurveTo(half, sheer - drop * 0.85, half, sheer);
    transomShape.lineTo(-half, sheer);
    const transom = inked(new THREE.ShapeGeometry(transomShape), toon(0xffffff, { map: craft ? paintedTexture(plan.paint) : paint, side: THREE.DoubleSide }));
    transom.position.z = LEN / 2 - 0.01;
    hull.add(outer, inner, transom, hullMask(lines));

    const rail = toon(0xffffff, { map: woodTexture('#6b4426', 3, 'rail'), roughness: 0.5 });
    hull.add(inked(gunwale(-1, lines), rail), inked(gunwale(1, lines), rail));
    // Clinker planking: each strake overlaps the one below. A currach shows lashed hide seams instead.
    const lap = toon(plan.hide ? 0x14100d : COLOURS.woodDark, { roughness: 0.7 });
    for (const f of plan.hide ? [0.3, 0.62] : [0.18, 0.36, 0.54, 0.72]) for (const side of [-1, 1]) hull.add(inked(strake(side, f, lines), lap));

    // Floorboards, ribs and thwarts.
    const plank = toon(0xffffff, { map: woodTexture('#b0804c', 4, 'floor'), roughness: 0.65 });
    // Floorboards: a few planks laid fore and aft over the bilge.
    for (const x of [-0.27, -0.09, 0.09, 0.27]) {
      const board = inked(new THREE.BoxGeometry(0.16, 0.04, LEN * (Math.abs(x) > 0.2 ? 0.55 : 0.72)), plank);
      board.position.set(x, Math.abs(x) > 0.2 ? 0.16 : 0.11, 0.15);
      hull.add(board);
    }
    for (let i = craft ? 2 : 1; i < 9; i++) {
      const t = i / 9;
      const st = lines.at(t);
      const rib = inked(new THREE.TorusGeometry(st.half * 0.92, 0.025, 4, 12, Math.PI), toon(COLOURS.woodDark, { roughness: 0.6 }));
      rib.rotation.z = Math.PI;
      rib.scale.y = (st.sheer - 0.05) / (st.half * 0.92);
      rib.position.set(0, st.sheer - 0.02, -LEN / 2 + t * LEN);
      hull.add(rib);
    }
    const thwarts = grade === 1 ? [-0.55, 0.85, 1.6] : [-0.55 / stretch, ...plan.seats.map((z) => z / stretch), (plan.seats[plan.seats.length - 1] + 0.7) / stretch];
    for (const z of thwarts) {
      if (z > LEN / 2 - 0.25) continue;
      const st = lines.at((z + LEN / 2) / LEN);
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
      const st = lines.at((z / stretch + LEN / 2) / LEN);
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
    (opts.crew ?? []).slice(0, plan.seats.length).forEach((c, i) => {
      const seatZ = plan.seats[i];
      const p = new Person(c.look);
      p.sit();
      p.root.position.set(0, DEPTH * 0.62 + 0.03 - SIT_HIP.y, seatZ - SIT_HIP.z);
      this.body.add(p.root);
      this.crew.push(p);
      this.crewOars.push(c.rowing && stretch > 1 ? mkOarSet(seatZ + 0.57) : null);
    });

    if (craft) {
      const fit = fitOut(craft, (t) => {
        const st = lines.at(t);
        return { half: st.half * plan.widen, sheer: st.sheer, z: (t - 0.5) * LEN * stretch };
      });
      this.body.add(fit.group);
      this.sails.push(fit.sail);
      this.pennants = fit.pennants;
    }
  }

  /** You, Penny and the fishing rod: at the oars of a boat, or at the wheel of a ship with the hands at their stations. */
  private boardHero(opts: BoatOptions): void {
    const ship = this.ship;
    // The rower: sits on the forward thwart facing aft (+Z), hands on the oar grips.
    this.rower = new THREE.Group();
    this.hero = new Person(HERO_LOOK);
    if (ship) {
      this.rower.position.copy(ship.rail).add(new THREE.Vector3(0.1, 0.95, 0));
      this.hero.root.position.copy(ship.helm);
      this.hero.root.rotation.y = Math.PI;
      for (const c of opts.crew ?? []) {
        const at = ship.station(c.stat ?? 'sailing');
        const p = new Person(c.look);
        p.setRest(at.pose);
        p.root.position.set(at.x, at.y, at.z);
        p.root.rotation.y = at.face;
        if (at.rope) {
          p.reachFor('left', at.rope);
          p.reachFor('right', at.rope);
        }
        this.body.add(p.root);
        this.crew.push(p);
      }
    } else {
      this.rower.position.set(0, DEPTH * 0.62 + 0.03, -0.62);
      this.hero.sit();
      this.hero.root.position.set(0, DEPTH * 0.62 + 0.03 - SIT_HIP.y, -0.55 - SIT_HIP.z);
    }
    this.body.add(this.rower, this.hero.root);

    if (opts.dog) {
      // Stands across the boat between your feet and the next thwart, looking out to
      // starboard with its tail wagging over the port side.
      this.dog = new Dog();
      this.dog.ride();
      if (ship) this.dog.root.position.copy(ship.dogSpot);
      else this.dog.root.position.set(0.05, 0.12, DOG_Z);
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

  /** Let a small boat's sail down to draw, or haul it up to the yard. */
  setSail(full: boolean): void {
    this.sailFull = full;
    this.sailWant = full ? 1 : 0;
  }

  private updateSail(dt: number, t: number): void {
    this.sailBelly += ((this.sailFull ? 1 : 0.15) - this.sailBelly) * Math.min(1, dt * 1.5);
    this.sailDown += (this.sailWant - this.sailDown) * Math.min(1, dt * 2.5);
    const down = 0.1 + 0.9 * this.sailDown;
    for (const { mesh, deep, base, cols } of this.sails) {
      const pos = mesh.geometry.attributes.position as THREE.BufferAttribute;
      const uv = mesh.geometry.attributes.uv as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const u = uv.getX(i);
        const v = 1 - uv.getY(i);
        const belly = Math.sin(u * Math.PI) * Math.sin(Math.min(1, v * 1.2) * Math.PI * 0.85) * 0.75 * deep * this.sailBelly;
        const flap = (1 - this.sailBelly) * Math.sin(t * 7 + u * 6 + v * 3) * 0.12 * deep * v;
        // Hauled up, every part of the cloth gathers toward the yard above it.
        const top = base[(i % cols) * 3 + 1];
        pos.setY(i, top + (base[i * 3 + 1] - top) * down);
        pos.setZ(i, -(belly + flap) * down);
      }
      pos.needsUpdate = true;
      mesh.geometry.computeVertexNormals();
    }
    for (const { mesh, base } of this.pennants) {
      const pos = mesh.geometry.attributes.position as THREE.BufferAttribute;
      for (let i = 0; i < pos.count; i++) {
        const x = base[i * 3];
        pos.setY(i, base[i * 3 + 1] - x * 0.08 + Math.sin(t * 4.2 - x * 2) * 0.05 * x);
        pos.setZ(i, Math.sin(t * 5.6 - x * 2.6) * 0.11 * Math.min(1.6, x));
      }
      pos.needsUpdate = true;
      mesh.geometry.computeVertexNormals();
    }
  }

  private stowRod(): void {
    this.body.add(this.rod);
    if (this.ship) {
      // Lashed along the rail of the top deck.
      this.rod.position.copy(this.ship.rail).add(new THREE.Vector3(0.12, 0.1, 0.4));
      this.rod.rotation.set(-Math.PI / 2, 0, 0);
      return;
    }
    // On the floorboards beside the rower's feet, under the thwarts.
    this.rod.position.set(0.32, 0.22, 1.45);
    this.rod.rotation.set(-Math.PI / 2, 0, 0.03);
  }

  /** Pick the rod up and hold the line out over the side, or put it back down. */
  setFishing(on: boolean): void {
    this.fishingOn = on;
    this.line.visible = this.bob.visible = on;
    if (this.ship) {
      // Leave the wheel for the rail to fish over the side.
      this.hero.root.position.copy(on ? this.ship.rail : this.ship.helm);
      this.hero.root.rotation.y = on ? Math.PI / 2 : Math.PI;
    }
    if (!on) return this.stowRod();
    this.rower.add(this.rod);
    // Held in both hands at the chest, tip out over the right side and up.
    if (this.ship) this.rod.position.set(0.28, 0.25, 0);
    else this.rod.position.set(0.12, 0.3, 0.3);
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
    this.idle = 0;
  }

  /** A broadside: the guns on that side leap back. Returns where each one's muzzle is, in the world. */
  fire(side: Side): THREE.Vector3[] {
    if (!this.ship) return [];
    this.body.updateMatrixWorld(true);
    const at = this.ship.muzzles[side].map((m) => m.getWorldPosition(new THREE.Vector3()));
    this.ship.recoil(side);
    return at;
  }

  /** Where her lantern hangs, in the world. */
  lampAt(): THREE.Vector3 {
    return this.ship ? this.body.localToWorld(this.ship.lampAt.clone()) : this.root.position.clone().add(new THREE.Vector3(0, 2.2, 0));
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
        for (const b of this.ship ? this.ship.blades[side] : this.oarSets.map((o) => o.blades[side])) this.onDip(b.getWorldPosition(new THREE.Vector3()), s >= 0.7 ? 0.6 : 1);
      }
      this.lastSwing[side] = s;
    }
    this.idle += dt;
    this.time += dt;
    if (this.ship) {
      this.ship.update(dt, t, { swing: this.swing, idle: this.idle, ...this.trim });
      this.animateShip(dt);
    } else {
      this.animateBody(dt, exhausted);
      this.updateSail(dt, t);
    }
    this.dog?.update(dt, this.time);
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

  /** You at the wheel (or the rail, fishing), and the hands at their work. */
  private animateShip(dt: number): void {
    this.body.updateMatrixWorld(true);
    const grips = this.ship!.grips;
    this.hero.setRest(this.fishingOn ? 'rail' : 'idle');
    // Facing forward, the hero's left hand is to port.
    this.hero.reachFor('left', this.fishingOn ? this.rodHands[0] : grips.left);
    this.hero.reachFor('right', this.fishingOn ? this.rodHands[1] : grips.right);
    this.hero.update(dt, false);
    for (const c of this.crew) c.update(dt, false);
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
