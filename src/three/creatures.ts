import * as THREE from 'three';
import { volleyChance } from '../data/legs';
import type { LegData, Pirate, Sharks, Siren, WhalePod } from '../data/legs';
import { audio } from './audio';
import { inked, grainTexture, woodTexture } from './toon';
import { waveHeight, type SeaState } from './water';
import { S, rock } from './world';

// Life at sea on the later crossings: whales that breach under the boat, sirens
// whose song drags the bow toward their rock, a pirate sloop that fires its cannon,
// and sharks that circle and ram a boat with fish in the hold.
//
// Everything is simulated in map px like the rest of the sea (see main.ts), and
// drawn in world metres (px * S). Main hands in a small host so this file can hurt
// the boat, steer it and show banners without knowing about the rest of the game.

export interface LifeHost {
  /** Live boat position and velocity in map px (main mutates them in place). */
  pos: THREE.Vector2;
  vel: THREE.Vector2;
  heading(): number;
  /** Turn the bow by this many radians. */
  turn(rad: number): void;
  /** The player is at the oars (not capsized, landing or on the title screen). */
  sailing(): boolean;
  /** Fish in the hold right now. */
  hold(): number;
  lookout(): boolean;
  /** Half the boat's length and beam, map px: a cannonball that lands on the hull hits. */
  hullSize?(): { half: number; beam: number };
  /** Knock a plank off (if not just hit), rock the boat, and say why. */
  /** `heavy` marks a pirate's shot or ram; it costs one plank like any other hit (stefanos). */
  hit(banner: string, tilt: number, heavy?: boolean): void;
  banner(text: string, ms: number): void;
  splash(at: THREE.Vector3, k: number): void;
  /** Your guns sent a pirate to the bottom. */
  /** `by`: the escort ship whose guns did it, if not yours. */
  sunk?(big: boolean, by?: string): void;
  shake(k: number): void;
  /** Sheltered from wind and side seas (between the crevice cliffs). */
  sheltered?(): boolean;
}

/** What the chart needs to draw creatures where they are right now. */
export interface LifeMarks {
  sharks: { x: number; y: number }[];
  pirates: { x: number; y: number; dir: number; range: number }[];
}

// ------------------------------------------------------------------ art

let puffTex: THREE.CanvasTexture | null = null;
function puff(): THREE.CanvasTexture {
  if (puffTex) return puffTex;
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
  g.addColorStop(0, 'rgba(255,255,255,1)');
  g.addColorStop(0.5, 'rgba(255,255,255,0.55)');
  g.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, 64, 64);
  puffTex = new THREE.CanvasTexture(c);
  return puffTex;
}

/** A humpback about 14 m long, lying along +z (nose at +z), pale underneath. */
function whaleMesh(): THREE.Group {
  const g = new THREE.Group();
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 24; i++) {
    const s = i / 24; // 0 = tail stock, 1 = nose
    // Slim tail stock, deep chest two-thirds along, rounded head closing to a point.
    const r = 1.9 * Math.pow(Math.sin(Math.PI * Math.pow(s, 0.7)), 0.6);
    pts.push(new THREE.Vector2(s < 0.5 ? Math.max(0.22, r) : r, (s - 0.5) * 14));
  }
  const geo = new THREE.LatheGeometry(pts, 20);
  geo.rotateX(Math.PI / 2); // length along z
  geo.scale(1, 0.82, 1);
  // Dark back, pale grooved belly.
  const p = geo.attributes.position;
  const cols: number[] = [];
  const back = new THREE.Color(0x3a4956);
  const belly = new THREE.Color(0xb9c2c4);
  for (let i = 0; i < p.count; i++) {
    const y = p.getY(i);
    const k = THREE.MathUtils.smoothstep(-y, 0.2, 1.2);
    const c = back.clone().lerp(belly, k * (Math.sin(p.getX(i) * 9) > 0.3 ? 0.85 : 1));
    cols.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  const skin = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.45, metalness: 0.05, map: grainTexture('#8a9096', 18, 'whale') });
  g.add(inked(geo, skin));
  const dark = new THREE.MeshStandardMaterial({ color: 0x232c33, roughness: 0.5 });
  // Tail flukes.
  const fluke = new THREE.Shape();
  fluke.moveTo(0, 0);
  fluke.bezierCurveTo(1.6, -0.6, 3.4, -1.8, 3.8, -2.6);
  fluke.bezierCurveTo(2.6, -2.1, 1.2, -2.2, 0, -1.4);
  fluke.bezierCurveTo(-1.2, -2.2, -2.6, -2.1, -3.8, -2.6);
  fluke.bezierCurveTo(-3.4, -1.8, -1.6, -0.6, 0, 0);
  const fg = new THREE.ExtrudeGeometry(fluke, { depth: 0.18, bevelEnabled: false });
  fg.rotateX(Math.PI / 2);
  const tail = inked(fg, dark);
  tail.position.set(0, 0, -6.9);
  g.add(tail);
  // Long pectoral flippers, the humpback's mark.
  for (const side of [-1, 1]) {
    const f = inked(new THREE.BoxGeometry(4.2, 0.14, 0.9), skin);
    f.geometry.translate(2.1, 0, 0);
    f.position.set(side * 1.3, -0.6, 3.2);
    f.rotation.set(0, side > 0 ? 0.5 : Math.PI - 0.5, side * -0.5);
    g.add(f);
  }
  // A small dorsal hump.
  const fin = inked(new THREE.ConeGeometry(0.35, 0.7, 6), dark);
  fin.position.set(0, 1.45, -2.6);
  fin.rotation.x = -0.6;
  g.add(fin);
  return g;
}

/** A shark: a dorsal fin cutting the water, and the dark shape of its body just under. */
function sharkMesh(): THREE.Group {
  const g = new THREE.Group();
  const s = new THREE.Shape();
  s.moveTo(-0.45, 0);
  s.bezierCurveTo(-0.2, 0.4, 0.05, 0.75, 0.35, 0.95);
  s.bezierCurveTo(0.25, 0.6, 0.3, 0.25, 0.5, 0);
  s.lineTo(-0.45, 0);
  const fg = new THREE.ExtrudeGeometry(s, { depth: 0.06, bevelEnabled: false });
  fg.translate(0, -0.15, -0.03);
  fg.rotateY(-Math.PI / 2); // fin points along +z
  const fin = inked(fg, new THREE.MeshStandardMaterial({ color: 0x3a434b, roughness: 0.4 }));
  fin.name = 'fin';
  g.add(fin);
  // Body seen through the water: a long dark shadow.
  const body = new THREE.Mesh(
    new THREE.CircleGeometry(1, 24),
    new THREE.MeshBasicMaterial({ map: puff(), color: 0x0a1820, transparent: true, opacity: 0.6, depthWrite: false }),
  );
  body.rotation.x = -Math.PI / 2;
  body.scale.set(0.55, 2.0, 1);
  body.position.set(0, -0.05, -0.2);
  body.name = 'shadow';
  g.add(body);
  // A thin wake off the fin.
  const wake = new THREE.Mesh(
    new THREE.PlaneGeometry(0.5, 2.2),
    new THREE.MeshBasicMaterial({ map: puff(), color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false }),
  );
  wake.rotation.x = -Math.PI / 2;
  wake.position.set(0, 0.02, -1.1);
  wake.name = 'wake';
  g.add(wake);
  return g;
}

/** A rock with three pale singers on it, glowing faintly in the murk. */
function sirenRock(seed: number): { g: THREE.Group; singers: THREE.Object3D[]; light: THREE.PointLight } {
  const g = rock(4.2, seed);
  const skin = new THREE.MeshStandardMaterial({ color: 0xcfe6e2, roughness: 0.5, emissive: 0x7fd8d0, emissiveIntensity: 0.55 });
  const hair = new THREE.MeshStandardMaterial({ color: 0x2b4a44, roughness: 0.7, emissive: 0x153a34, emissiveIntensity: 0.4 });
  const tailMat = new THREE.MeshStandardMaterial({ color: 0x3f7f78, roughness: 0.35, metalness: 0.3, emissive: 0x1a4a44, emissiveIntensity: 0.5 });
  const singers: THREE.Object3D[] = [];
  const spots: [number, number, number, number][] = [
    [0, 4.6, 0, 0],
    [2.0, 3.2, 1.4, 1.2],
    [-2.1, 3.0, 0.9, -1.4],
  ];
  for (const [x, y, z, a] of spots) {
    const f = new THREE.Group();
    const body = inked(new THREE.CapsuleGeometry(0.28, 0.75, 4, 10), skin);
    body.position.y = 0.75;
    const tail = inked(new THREE.ConeGeometry(0.32, 1.3, 10), tailMat);
    tail.position.set(0, 0.05, 0.4);
    tail.rotation.x = Math.PI / 2 + 0.4;
    const head = inked(new THREE.SphereGeometry(0.24, 14, 10), skin);
    head.position.y = 1.5;
    const locks = inked(new THREE.ConeGeometry(0.3, 1.1, 10, 1, true), hair);
    locks.position.set(0, 1.15, -0.08);
    locks.rotation.x = Math.PI + 0.15;
    const arm = inked(new THREE.CapsuleGeometry(0.07, 0.6, 3, 6), skin);
    arm.position.set(0.3, 1.2, 0.1);
    arm.rotation.z = -2.3;
    f.add(body, tail, head, locks, arm);
    f.position.set(x, y, z);
    f.rotation.y = a;
    f.scale.setScalar(1.6);
    g.add(f);
    singers.push(f);
  }
  const light = new THREE.PointLight(0x9ff0e8, 6, 30, 1.6);
  light.position.set(0, 6, 0);
  g.add(light);
  return { g, singers, light };
}

/** A single-masted sloop about 12 m long with a black sail, bow along +z. */
function sloopMesh(sailColour = 0x1b1a1c): THREE.Group {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0xb0a090, roughness: 0.8, map: woodTexture('#4a3020', 10, 'sloop'), bumpMap: woodTexture('#4a3020', 10, 'sloop'), bumpScale: 1.5 });
  const trim = new THREE.MeshStandardMaterial({ color: 0x7a1c16, roughness: 0.7 });
  const iron = new THREE.MeshStandardMaterial({ color: 0x1d1d1f, roughness: 0.4, metalness: 0.7 });
  const sail = new THREE.MeshStandardMaterial({ color: sailColour, roughness: 1, side: THREE.DoubleSide });
  // Hull: a box with its plan pinched to a bow and its sheer swept up at the ends.
  const geo = new THREE.BoxGeometry(3.4, 2.0, 12, 4, 2, 16);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i) / 6; // -1 stern .. 1 bow
    let x = p.getX(i);
    let y = p.getY(i);
    const plan = z > 0 ? 1 - Math.pow(z, 1.8) * 0.95 : 1 - Math.pow(-z, 3) * 0.35;
    const keel = y < 0 ? 1 - (-y / 1.0) * 0.55 : 1;
    x *= plan * keel;
    if (y > 0) y += Math.pow(Math.abs(z), 2) * 0.7;
    p.setXYZ(i, x, y, p.getZ(i));
  }
  geo.computeVertexNormals();
  const hull = inked(geo, wood);
  hull.position.y = 0.3;
  g.add(hull);
  const rail = inked(new THREE.BoxGeometry(3.0, 0.18, 9.5), trim);
  rail.position.set(0, 1.35, -0.6);
  g.add(rail);
  // Mast, boom and a gaff mainsail, plus a jib.
  const mast = inked(new THREE.CylinderGeometry(0.13, 0.18, 12, 8), wood);
  mast.position.set(0, 7, 1);
  g.add(mast);
  const boom = inked(new THREE.CylinderGeometry(0.09, 0.09, 6.5, 6), wood);
  boom.rotation.x = Math.PI / 2;
  boom.position.set(0, 2.6, -2.1);
  g.add(boom);
  const main = new THREE.Shape();
  main.moveTo(0, 0);
  main.lineTo(-6.2, 0);
  main.lineTo(-4.8, 7.2);
  main.lineTo(0, 9.2);
  main.lineTo(0, 0);
  const ms = new THREE.Mesh(new THREE.ShapeGeometry(main), sail);
  ms.rotation.y = -Math.PI / 2;
  ms.position.set(0.05, 2.7, 1);
  ms.castShadow = true;
  g.add(ms);
  const jib = new THREE.Shape();
  jib.moveTo(0, 0);
  jib.lineTo(5.2, 0);
  jib.lineTo(0, 9);
  jib.lineTo(0, 0);
  const js = new THREE.Mesh(new THREE.ShapeGeometry(jib), sail);
  js.rotation.y = -Math.PI / 2;
  js.position.set(0, 2.2, 1.2);
  g.add(js);
  // A ragged pennant at the masthead.
  const pen = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 0.5), new THREE.MeshStandardMaterial({ color: 0x8a1010, side: THREE.DoubleSide, roughness: 1 }));
  pen.position.set(0, 12.8, 0.2);
  pen.rotation.y = Math.PI / 2;
  pen.name = 'pennant';
  g.add(pen);
  // Cannon poking out of both sides.
  for (const side of [-1, 1]) {
    for (const z of [-2.5, 1.5]) {
      const c = inked(new THREE.CylinderGeometry(0.16, 0.2, 1.2, 8), iron);
      c.rotation.z = Math.PI / 2;
      c.position.set(side * 1.75, 1.0, z);
      g.add(c);
    }
  }
  return g;
}

/**
 * A big pirate ship: the sloop's hull scaled up into a two-masted, high-sided
 * raider, with a red-black mainsail, a foremast, and a row of gunports.
 */
function warshipMesh(): THREE.Group {
  const g = sloopMesh(0x2a0e0c);
  const ms = g.children.find((o) => (o as THREE.Mesh).geometry instanceof THREE.ShapeGeometry) as THREE.Mesh | undefined;
  if (ms) {
    // A foremast with its own sail.
    const fore = ms.clone();
    fore.position.set(0.05, 2.4, 4.2);
    fore.scale.setScalar(0.72);
    g.add(fore);
    const mast = inked(new THREE.CylinderGeometry(0.11, 0.15, 9, 8), new THREE.MeshStandardMaterial({ color: 0x3c2716, roughness: 0.8 }));
    mast.position.set(0, 5.6, 4.2);
    g.add(mast);
  }
  // A high castle at the stern, and more guns down each side.
  const castle = inked(new THREE.BoxGeometry(3.0, 1.6, 2.6), new THREE.MeshStandardMaterial({ color: 0x3a2414, roughness: 0.8 }));
  castle.position.set(0, 2.1, -4.4);
  g.add(castle);
  const iron = new THREE.MeshStandardMaterial({ color: 0x1d1d1f, roughness: 0.4, metalness: 0.7 });
  for (const side of [-1, 1]) {
    for (const z of [-4, -0.5, 3]) {
      const c = inked(new THREE.CylinderGeometry(0.16, 0.2, 1.2, 8), iron);
      c.rotation.z = Math.PI / 2;
      c.position.set(side * 1.7, 0.6, z);
      g.add(c);
    }
  }
  g.scale.setScalar(2.4);
  return g;
}

// ------------------------------------------------------------------ state

interface Breach {
  x: number;
  y: number;
  dir: number;
  t: number;
  hitDone: boolean;
  splashDone: boolean;
}

interface Pod {
  h: WhalePod;
  next: number;
  breach: Breach | null;
  whale: THREE.Group;
  ring: THREE.Mesh;
  bubbles: THREE.Points;
  spout: THREE.Sprite;
  spoutT: number;
  warned: boolean;
}

interface SirenRock {
  h: Siren;
  singers: THREE.Object3D[];
  light: THREE.PointLight;
  nextSong: number;
  warned: boolean;
}

interface Ball {
  from: THREE.Vector3;
  tx: number;
  ty: number;
  t: number;
  m: THREE.Mesh;
}

/** A pirate as your escort ships see her. */
export interface Raider {
  h: Pirate;
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Seconds left chasing the player; 0 when she isn't after you. */
  chase: number;
  /** -1 while afloat. */
  sink: number;
}

/** An escort ship as the pirates see her (see fleet.ts). */
export interface Consort {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** The pirate she is fighting. */
  foe: Raider | null;
  /** The pirate still after her once she has broken off, if any. */
  hunter: Raider | null;
  /** A cannonball came aboard. */
  struck(): void;
}

interface Sloop extends Raider {
  h: Pirate;
  x: number;
  /** Where she is north-south (map px): on her beat, h.y, unless she has given chase. */
  y: number;
  dir: number;
  /** Her own line across the sea: h.y, offset when several hunt together. */
  beatY: number;
  /** Where she starts on her beat, and which side of the boat she takes in a chase. */
  x0: number;
  slot: number;
  /** Seconds left chasing the boat, after it came too close; 0 when beating back and forth. */
  chase: number;
  /** Her gunner's read of you at the last broadside, and how tight her aim has got (1 = first shot). */
  aim?: { heading: number; pace: number; k: number };
  /** A ram run under way (s left), or, when negative, seconds before she tries again. */
  ram: number;
  vx: number;
  vy: number;
  g: THREE.Group;
  reload: number;
  warned: boolean;
  smoke: { s: THREE.Sprite; life: number }[];
  /** Shot from your guns she can still take, and seconds since she began to sink (-1 while afloat). */
  hp: number;
  sink: number;
  nextSmoke: number;
}

/** One of your own shot in flight, from a big ship's broadside. */
interface Shot {
  from: THREE.Vector3;
  tx: number;
  ty: number;
  t: number;
  m: THREE.Mesh;
  /** The escort ship that fired it, if it wasn't you. */
  by?: string;
}

interface Shark {
  g: THREE.Group;
  /** Position in map px. */
  x: number;
  y: number;
  a: number;
  r: number;
  speed: number;
  heading: number;
  /** A run at the boat in progress, 0..1. */
  ram: number;
}

interface School {
  h: Sharks;
  sharks: Shark[];
  cx: number;
  cy: number;
  nextRam: number;
  warned: boolean;
  hungryWarned: boolean;
  nextHum: number;
}

/** Column of white water left by a cannonball or a falling whale. */
interface Plume {
  s: THREE.Sprite;
  life: number;
  max: number;
  size: number;
}

interface Duellist {
  g: THREE.Group;
  hits: number;
  /** Seconds since it began to sink, or -1 while afloat. */
  sink: number;
  nextSmoke: number;
  /** When and where the winner broke off to sail away. */
  endT?: number;
  endAng?: number;
}

interface DuelShot {
  from: THREE.Vector3;
  to: THREE.Vector3;
  t: number;
  m: THREE.Mesh;
  target: Duellist;
  hit: boolean;
}

/** A drifting puff of smoke, a flash or a flame. */
interface Puff {
  s: THREE.Sprite;
  life: number;
  max: number;
  rise: number;
  grow: number;
  alpha: number;
}

/** Collision radius of a siren rock, in px. */
const SIREN_ROCK = 16;
/** Whales come up this close to the boat to hit it, in px. */
const WHALE_HIT = 26;
/** Cannonballs hit within this many px of the boat. */
const BALL_HIT = 13;
/** A boat inside this fraction of the cannon range makes the sloop give chase. */
const CHASE_START = 1.15;
/**
 * Once she has seen you she follows you the whole way (stefanos): she never gives
 * up and can't be shaken off, only outrun for a while.
 */
const CHASE_TIME = Infinity;
/** A chasing pirate sails at a steady 85% of your own speed, on every leg (stefanos, Dec 22). */
const CHASE_SHARE = 0.85;
/** Pirate sighting and gun range, 10% under the leg figures (stefanos). */
const RANGE_SCALE = 0.9;
/** Slowest a chaser creeps (px/s), so a boat lying still is still caught. */
const CHASE_CREEP = 10;
/** Every pirate on patrol goes 15% slower than the figures here (stefanos); rams are exempt. */
const PIRATE_PACE = 0.85;
/** Slowest a ram run goes (px/s), so a boat lying dead in the water can still be rammed. */
const RAM_CREEP = 20;
/** A chaser this close (px) may go for a ram. */
const RAM_START = 320;
/** Seconds a ram run lasts, and her speed then as a share of your best (stefanos: 1.05). */
const RAM_TIME = 3.5;
const RAM_SHARE = 1.05;
/** Seconds between chances to ram. */
const RAM_REST = 7;
/**
 * Odds she takes a chance to ram. stefanos: 10% ram, 90% cannon, so a run of 3.5 s
 * comes about once in 35 s of close chase (3.5p / (3.5p + 7) = 0.1 gives p = 0.22).
 */
const RAM_CHANCE = 0.22;
/** Further off than this many cannon ranges, a chaser crowds on sail to catch up. */
const CHASE_FAR = 1.6;
/** Her speed then, as a share of yours: she still gains nothing on a boat rowing flat out, but never drops out of sight. */
const CHASE_CATCHUP = 0.97;
/**
 * Gunnery (stefanos, Dec 22: too inaccurate; right under her guns she must always hit).
 * Inside CLOSE_GUNS of her range she lays the gun dead on where you'll be. Further out her
 * shot scatters, but each broadside at a boat holding its course and speed falls nearer
 * than the last (RANGE_IN); a real turn or change of speed throws her aim off again.
 */
const CLOSE_GUNS = 0.35;
/** Past this share of her range she only fires a warning: wide, and she doesn't range in. */
const FAR_GUNS = 0.75;
const RANGE_IN = 0.55;
/** A turn this big (rad) or a change of speed this big (share) between broadsides spoils her aim. */
const AIM_TURN = 0.35;
const AIM_PACE = 0.3;
/** An escort ship this close (px) that is fighting a pirate keeps that pirate off you. */
const FOE_RANGE = 420;
/** Slowest a pirate goes while she fights an escort (px/s), and how far off her beam she lies. */
const FOE_PACE = 45;
const FOE_BERTH = 130;
/** A ball that lands this close (px) to an escort ship hits her. */
const CONSORT_HIT = 26;
/** Seconds a cannonball is in the air. */
const FLIGHT = 1.5;
/** Seconds between the balls of one volley. */
const BALL_GAP = 0.25;
/** Your own guns: how far they carry (px), and seconds their shot is in the air. */
export const GUN_RANGE = 340;
const SHOT_FLIGHT = 1.1;
/** Seconds between one gun and the next down a side. */
const GUN_GAP = 0.09;
/** Shot it takes to sink a sloop, and a great pirate ship. */
const SLOOP_HP = 4;
const BIG_HP = 10;
/** Your shot strike home within this many px of her middle. */
const SLOOP_TARGET = 20;
const BIG_TARGET = 34;
/** Seconds the sharks chase a fish thrown back instead of the boat. */
const DISTRACT = 10;

export class SeaLife {
  private pods: Pod[] = [];
  private sirens: SirenRock[] = [];
  private sloops: Sloop[] = [];
  private balls: Ball[] = [];
  private shots: Shot[] = [];
  private schools: School[] = [];
  private plumes: Plume[] = [];
  private distracted = 0;
  private bait = { x: 0, y: 0 };
  private scene: THREE.Scene;
  /** The distant pirate battle on this leg, if any. Scenery: it can't touch the boat. */
  private duel: { x: number; y: number; t: number; ships: Duellist[]; shots: DuelShot[]; next: number; turn: number; volley: number; warned: boolean } | null = null;
  private puffs: Puff[] = [];
  /** Your escort ships, if any are with you (set by fleet.ts). */
  consorts: Consort[] = [];

  constructor(scene: THREE.Scene) {
    this.scene = scene;
  }

  /** Build the creatures for a leg. `add` puts objects in the scene for this leg only. Returns rock foam to animate. */
  load(leg: LegData, add: (o: THREE.Object3D) => void): THREE.Object3D[] {
    this.clearTransient();
    this.pods = [];
    this.sirens = [];
    this.sloops = [];
    this.schools = [];
    this.duel = null;
    if (leg.battle) {
      const ships: Duellist[] = [0x1b1a1c, 0x5a1712].map((c) => {
        const g = sloopMesh(c);
        g.scale.setScalar(1.6);
        add(g);
        return { g, hits: 0, sink: -1, nextSmoke: 0 };
      });
      this.duel = { x: leg.battle.x, y: leg.battle.y, t: 0, ships, shots: [], next: 2, turn: 0, volley: 0, warned: false };
    }
    const foam: THREE.Object3D[] = [];
    let seed = 40;
    for (const h of leg.hazards) {
      if (h.kind === 'whale') {
        const whale = whaleMesh();
        whale.visible = false;
        const ring = new THREE.Mesh(
          new THREE.RingGeometry(0.75, 1, 40),
          new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0, depthWrite: false }),
        );
        ring.rotation.x = -Math.PI / 2;
        const pts = new Float32Array(90 * 3);
        const bubbles = new THREE.Points(
          new THREE.BufferGeometry().setAttribute('position', new THREE.BufferAttribute(pts, 3)),
          new THREE.PointsMaterial({ color: 0xffffff, size: 0.35, map: puff(), transparent: true, opacity: 0, depthWrite: false }),
        );
        const spout = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff(), color: 0xf2f6f8, transparent: true, opacity: 0, depthWrite: false }));
        add(whale);
        add(ring);
        add(bubbles);
        add(spout);
        this.pods.push({ h, next: 2 + Math.random() * 2, breach: null, whale, ring, bubbles, spout, spoutT: 0, warned: false });
      } else if (h.kind === 'siren') {
        const r = sirenRock(seed++);
        r.g.position.set(h.x * S, -0.2, h.y * S);
        const f = r.g.getObjectByName('foam');
        if (f) foam.push(f);
        add(r.g);
        this.sirens.push({ h, singers: r.singers, light: r.light, nextSong: 0, warned: false });
      } else if (h.kind === 'pirate') {
        // A pack works the same beat a little apart, so you can't slip past all of them.
        // One ship fewer in every pack (stefanos), but never none.
        const n = Math.max(1, (h.count ?? 1) - 1);
        for (let i = 0; i < n; i++) {
          const g = h.big ? warshipMesh() : sloopMesh();
          g.rotation.y = Math.PI / 2;
          add(g);
          const off = i - (n - 1) / 2;
          const beatY = h.y + off * 150;
          const x0 = h.x0 + ((h.x1 - h.x0) * (i + 0.5)) / n;
          const dir = i % 2 ? -1 : 1;
          this.sloops.push({ h, x: x0, y: beatY, beatY, x0, slot: off, dir, chase: 0, ram: -4 - i * 2, vx: dir * h.speed * PIRATE_PACE, vy: 0, g, reload: 2 + i * 1.7, warned: false, smoke: [], hp: h.big ? BIG_HP : SLOOP_HP, sink: -1, nextSmoke: 0 });
        }
      } else if (h.kind === 'sharks') {
        const sharks: Shark[] = [];
        for (let i = 0; i < h.count; i++) {
          const g = sharkMesh();
          add(g);
          const a = (i / h.count) * Math.PI * 2;
          const r = h.radius * (0.35 + Math.random() * 0.4);
          sharks.push({ g, x: h.x + Math.cos(a) * r, y: h.y + Math.sin(a) * r, a, r, speed: 0.22 + Math.random() * 0.12, heading: 0, ram: 0 });
        }
        this.schools.push({ h, sharks, cx: h.x, cy: h.y, nextRam: 6, warned: false, hungryWarned: false, nextHum: 0 });
      }
    }
    return foam;
  }

  /** Back to the start of the leg: no breach, shell or attack under way. */
  reset(): void {
    this.clearTransient();
    this.distracted = 0;
    this.pace = 0;
    this.lastPos = null;
    for (const p of this.pods) {
      p.breach = null;
      p.whale.visible = false;
      p.next = 3;
      p.warned = false;
    }
    for (const s of this.sirens) s.warned = false;
    for (const s of this.sloops) {
      s.reload = 2 + Math.abs(s.slot) * 1.7;
      s.warned = false;
      s.chase = 0;
      s.ram = -4;
      s.vx = s.dir * s.h.speed * PIRATE_PACE;
      s.vy = 0;
      s.y = s.beatY;
      s.x = s.x0;
      s.hp = s.h.big ? BIG_HP : SLOOP_HP;
      s.sink = -1;
      s.g.visible = true;
    }
    for (const sc of this.schools) {
      sc.cx = sc.h.x;
      sc.cy = sc.h.y;
      sc.nextRam = 6;
      sc.warned = false;
      sc.hungryWarned = false;
      for (const sh of sc.sharks) sh.ram = 0;
    }
  }

  /** A fish went over the side at (x, y): sharks chase it for a while instead of the boat. */
  distract(x: number, y: number): boolean {
    const near = this.schools.some((sc) => Math.hypot(sc.cx - x, sc.cy - y) < sc.h.radius + 200);
    if (!near) return false;
    this.distracted = DISTRACT;
    this.bait = { x, y };
    for (const sc of this.schools) for (const sh of sc.sharks) sh.ram = 0;
    return true;
  }

  marks(): LifeMarks {
    return {
      sharks: this.schools.flatMap((sc) => sc.sharks.map((s) => ({ x: s.x, y: s.y }))),
      pirates: this.sloops.filter((s) => s.sink < 0).map((s) => ({ x: s.x, y: s.y, dir: s.vx >= 0 ? 1 : -1, range: s.h.range * RANGE_SCALE })),
    };
  }

  /**
   * The pirate your guns would fire on: the nearest one in range that lies off either
   * beam (`bears`), or else the nearest in range at all.
   */
  target(x: number, y: number, heading: number): { side: 'left' | 'right'; bears: boolean; x: number; y: number; vx: number; vy: number; d: number } | null {
    let best: ReturnType<SeaLife['target']> = null;
    for (const s of this.sloops) {
      if (s.sink >= 0) continue;
      const d = Math.hypot(s.x - x, s.y - y);
      if (d > GUN_RANGE) continue;
      const off = Math.sin(Math.atan2(s.x - x, -(s.y - y)) - heading);
      const bears = Math.abs(off) > 0.5;
      if (!best || (bears && !best.bears) || (bears === best.bears && d < best.d)) best = { side: off > 0 ? 'right' : 'left', bears, x: s.x, y: s.y, vx: s.vx, vy: s.vy, d };
    }
    return best;
  }

  /** Pirates that have seen you and are after you, still afloat. */
  raiders(): Raider[] {
    return this.sloops.filter((s) => s.sink < 0 && s.chase > 0);
  }

  /** How far (px) a ball landing at (x, y) is from your hull: 0 on the planks, measured along the keel. */
  private missBy(host: LifeHost, x: number, y: number): number {
    const bp = host.pos;
    const size = host.hullSize?.();
    if (!size) return Math.hypot(x - bp.x, y - bp.y);
    const h = host.heading();
    const fx = Math.sin(h);
    const fy = -Math.cos(h);
    const rx = x - bp.x;
    const ry = y - bp.y;
    const along = Math.max(0, Math.abs(rx * fx + ry * fy) - size.half);
    const across = Math.max(0, Math.abs(rx * fy - ry * fx) - size.beam);
    return Math.hypot(along, across);
  }

  /** Fire a broadside from these muzzles (world space) at a target. A steadier crew (`aim` below 1) scatters less. `by`: the escort firing. */
  broadside(muzzles: THREE.Vector3[], at: { x: number; y: number; vx: number; vy: number; d: number }, aim: number, by?: string): void {
    const spread = (18 + 40 * (at.d / GUN_RANGE)) * aim;
    // Each gun is laid for where she'll be when its shot comes down.
    muzzles.forEach((from, i) => {
      const lead = SHOT_FLIGHT + i * GUN_GAP;
      this.shoot(from, i, at.x + at.vx * lead, at.y + at.vy * lead, spread, by);
    });
  }

  /** Fire these guns straight out along (dx, dy) with nothing to aim at. They still hit a pirate they happen to land on. */
  volley(muzzles: THREE.Vector3[], dx: number, dy: number, aim: number): void {
    const reach = GUN_RANGE * 0.7;
    muzzles.forEach((from, i) => this.shoot(from, i, from.x / S + dx * reach, from.z / S + dy * reach, 30 * aim));
  }

  /** The i-th gun of a side goes off: a ball bound for about (x, y) in map px, a flash and smoke. */
  private shoot(from: THREE.Vector3, i: number, x: number, y: number, spread: number, by?: string): void {
    const g = () => (Math.random() + Math.random() + Math.random() - 1.5) * spread;
    const m = new THREE.Mesh(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.4, metalness: 0.6 }));
    m.position.copy(from);
    m.visible = false;
    this.scene.add(m);
    // The guns go off one after another down the side.
    const wait = i * GUN_GAP;
    this.shots.push({ from, tx: x + g(), ty: y + g(), t: -wait, m, by });
    const out = new THREE.Vector3(x * S - from.x, 0, y * S - from.z).normalize();
    window.setTimeout(() => {
      this.puff(from.x + out.x * 0.5, from.y, from.z + out.z * 0.5, 0xffc070, 2.6, 0.16, 0, 0, 1, true);
      for (let k = 0; k < 2; k++) this.puff(from.x + out.x * (1 + k * 1.3), from.y + 0.1 + k * 0.2, from.z + out.z * (1 + k * 1.3), 0xe4dfd6, 1.7 + k * 0.8, 2.6 + k * 0.5, 0.5, 0.45, 0.75);
    }, wait * 1000);
  }

  private tickShots(dt: number, t: number, sea: SeaState, host: LifeHost): void {
    for (const b of this.shots) {
      b.t += dt;
      if (b.t < 0) continue;
      b.m.visible = true;
      const k = Math.min(1, b.t / SHOT_FLIGHT);
      const wx = b.tx * S;
      const wz = b.ty * S;
      b.m.position.set(b.from.x + (wx - b.from.x) * k, b.from.y * (1 - k) + 1.2 * k + Math.sin(k * Math.PI) * 3.5, b.from.z + (wz - b.from.z) * k);
      if (k < 1) continue;
      this.scene.remove(b.m);
      const s = this.sloops.find((o) => o.sink < 0 && Math.hypot(o.x - b.tx, o.y - b.ty) < (o.h.big ? BIG_TARGET : SLOOP_TARGET));
      if (!s) {
        this.plume(wx, waveHeight(wx, wz, t, sea), wz, 2.4, 1.1);
        continue;
      }
      const y = s.g.position.y + (s.h.big ? 4 : 2);
      const px = (wx + s.g.position.x) / 2;
      const pz = (wz + s.g.position.z) / 2;
      this.puff(px, y, pz, 0xffa040, 3.2, 0.35, 1, 0.5, 1, true);
      this.puff(px, y + 0.6, pz, 0x4a4038, 3, 2.4, 1.6, 0.3, 0.7);
      audio.sfx('rockHit', { strength: 0.7 });
      s.hp -= 1;
      if (s.hp <= 0) {
        s.sink = 0;
        host.sunk?.(!!s.h.big, b.by);
      }
    }
    this.shots = this.shots.filter((b) => b.t < SHOT_FLIGHT);
  }

  /** Holed and going down: she stops, heels over, burns and slides under by the stern. */
  private sinkSloop(s: Sloop, dt: number, t: number, sea: SeaState): void {
    if (!s.g.visible) return;
    s.sink += dt;
    s.vx *= Math.exp(-dt);
    s.vy *= Math.exp(-dt);
    s.x += s.vx * dt;
    s.y += s.vy * dt;
    const k = Math.min(1, s.sink / 9);
    const x = s.x * S;
    const z = s.y * S;
    const size = s.h.big ? 2.4 : 1;
    s.g.position.set(x, waveHeight(x, z, t, sea) - 0.4 - k * k * 15 * size, z);
    s.g.rotation.x = -0.55 * k;
    s.g.rotation.z = 0.5 * k;
    s.nextSmoke -= dt;
    if (s.nextSmoke <= 0 && k < 0.8) {
      s.nextSmoke = 0.22;
      const a = Math.random() * 6;
      this.puff(x + Math.cos(a) * 2 * size, 1.5 + Math.random() * 2 * size, z + Math.sin(a) * 2 * size, 0xff9a3a, 2.2 * size, 0.5, 2, 0.4, 0.9, true);
      this.puff(x + Math.cos(a) * 2 * size, 3 * size, z + Math.sin(a) * 2 * size, 0x3a3532, 3 * size, 3.5, 2.6, 0.35, 0.65);
    }
    if (k >= 1) {
      s.g.visible = false;
      this.plume(x, waveHeight(x, z, t, sea), z, 5 * size, 2);
    }
  }

  /** Siren rocks are solid: the caller treats them like rocks. */
  rocks(): { x: number; y: number; r: number }[] {
    return this.sirens.map((s) => ({ x: s.h.x, y: s.h.y, r: SIREN_ROCK }));
  }

  tick(dt: number, t: number, sea: SeaState, host: LifeHost): void {
    const on = host.sailing();
    this.distracted = Math.max(0, this.distracted - dt);
    this.tickWhales(dt, t, sea, host, on);
    this.tickSirens(dt, t, host, on);
    this.tickPirates(dt, t, sea, host, on);
    this.tickShots(dt, t, sea, host);
    this.tickSharks(dt, t, sea, host, on);
    this.tickDuel(dt, t, sea, host, on);
    for (const p of this.puffs) {
      p.life -= dt;
      p.s.position.y += p.rise * dt;
      p.s.scale.multiplyScalar(1 + p.grow * dt);
      (p.s.material as THREE.SpriteMaterial).opacity = Math.max(0, p.life / p.max) * p.alpha;
      if (p.life <= 0) this.scene.remove(p.s);
    }
    this.puffs = this.puffs.filter((p) => p.life > 0);
    // White water columns settle back into the sea.
    for (const p of this.plumes) {
      p.life -= dt;
      const k = 1 - p.life / p.max;
      p.s.scale.set(p.size * (0.6 + k * 0.6), p.size * (1.6 - k * 0.9), 1);
      p.s.position.y -= dt * p.size * 0.15;
      (p.s.material as THREE.SpriteMaterial).opacity = Math.max(0, 1 - k) * 0.9;
      if (p.life <= 0) this.scene.remove(p.s);
    }
    this.plumes = this.plumes.filter((p) => p.life > 0);
  }

  // -------------------------------------------------------------- whales

  private tickWhales(dt: number, t: number, sea: SeaState, host: LifeHost, on: boolean): void {
    const bp = host.pos;
    for (const pod of this.pods) {
      const h = pod.h;
      const d = Math.hypot(h.x - bp.x, h.y - bp.y);
      if (on && !pod.warned && d < h.radius + 350) {
        pod.warned = true;
        host.banner(host.lookout() ? 'Lookout: whales! Watch for rings of bubbles.' : 'Whales! Rings of bubbles mean one is coming up.', 2800);
        audio.sfx('whale', { strength: 0.8 });
      }
      // Breach only while the boat is near enough to see it.
      if (!pod.breach && d < h.radius + 900) {
        pod.next -= dt;
        if (pod.next <= 0) {
          const [lo, hi] = h.every;
          pod.next = lo + Math.random() * (hi - lo);
          let x: number;
          let y: number;
          if (on && d < h.radius + 200 && Math.random() < 0.6) {
            // Right where the boat will be: row clear of the ring!
            const a = Math.random() * Math.PI * 2;
            const off = 6 + Math.random() * 22;
            x = bp.x + host.vel.x * 2.2 + Math.cos(a) * off;
            y = bp.y + host.vel.y * 2.2 + Math.sin(a) * off;
          } else {
            const a = Math.random() * Math.PI * 2;
            const r = Math.sqrt(Math.random()) * h.radius;
            x = h.x + Math.cos(a) * r;
            y = h.y + Math.sin(a) * r;
          }
          pod.breach = { x, y, dir: Math.random() * Math.PI * 2, t: 0, hitDone: false, splashDone: false };
          if (on && d < h.radius + 200) audio.sfx('whale', { strength: 0.5, pan: Math.sin(Math.atan2(x - bp.x, -(y - bp.y)) - host.heading()) * 0.8 });
        }
      }
      const b = pod.breach;
      const ringMat = pod.ring.material as THREE.MeshBasicMaterial;
      const bubMat = pod.bubbles.material as THREE.PointsMaterial;
      if (!b) {
        ringMat.opacity = 0;
        bubMat.opacity = 0;
        pod.whale.visible = false;
      } else {
        b.t += dt;
        const wx = b.x * S;
        const wz = b.y * S;
        const sy = waveHeight(wx, wz, t, sea);
        // 0 - 2.5 s: bubbles boil up in a widening ring.
        const warn = Math.min(1, b.t / 2.5);
        pod.ring.position.set(wx, sy + 0.12, wz);
        pod.ring.scale.setScalar(1.5 + warn * 4.5);
        ringMat.opacity = b.t < 2.5 ? 0.25 + 0.5 * warn : Math.max(0, 0.75 - (b.t - 2.5));
        const pts = pod.bubbles.geometry.attributes.position as THREE.BufferAttribute;
        for (let i = 0; i < pts.count; i++) {
          const a = i * 2.39996 + t * 0.6;
          const rr = (1.5 + warn * 4.5) * (0.4 + ((i * 37) % 60) / 100);
          pts.setXYZ(i, wx + Math.cos(a) * rr, sy + 0.15 + Math.abs(Math.sin(t * 6 + i)) * 0.25, wz + Math.sin(a) * rr);
        }
        pts.needsUpdate = true;
        bubMat.opacity = b.t < 3 ? 0.9 * warn : 0;
        // 2.5 - 6 s: the whale bursts up, hangs, and crashes down on its side.
        const u = (b.t - 2.5) / 3.5;
        if (u >= 0 && u <= 1) {
          pod.whale.visible = true;
          const fx = Math.sin(b.dir);
          const fz = -Math.cos(b.dir);
          const along = (u - 0.35) * 9;
          pod.whale.position.set(wx + fx * along, sy - 8.5 + 14 * Math.sin(Math.PI * Math.min(1, u * 1.1)), wz + fz * along);
          pod.whale.rotation.set(0, 0, 0);
          pod.whale.rotation.order = 'YXZ';
          pod.whale.rotation.y = -b.dir + Math.PI;
          pod.whale.rotation.x = -(1.15 - u * 2.1);
          pod.whale.rotation.z = u * 1.4;
        } else pod.whale.visible = false;
        if (!b.hitDone && b.t >= 2.5) {
          b.hitDone = true;
          audio.sfx('blow', { strength: Math.max(0.3, 1 - Math.hypot(b.x - bp.x, b.y - bp.y) / 900) });
          this.plume(wx, sy, wz, 5, 1.6);
          if (on && Math.hypot(b.x - bp.x, b.y - bp.y) < WHALE_HIT) {
            const away = Math.atan2(bp.x - b.x, bp.y - b.y);
            host.vel.x += Math.sin(away) * 14;
            host.vel.y += Math.cos(away) * 14;
            host.hit('A whale burst up under the boat!', 45);
          } else if (on && Math.hypot(b.x - bp.x, b.y - bp.y) < WHALE_HIT * 2.5) {
            host.shake(0.6);
            host.splash(new THREE.Vector3(wx, sy, wz), 1.5);
          }
        }
        if (!b.splashDone && u >= 0.8) {
          b.splashDone = true;
          const fx = Math.sin(b.dir);
          const fz = -Math.cos(b.dir);
          this.plume(wx + fx * 4, sy, wz + fz * 4, 7, 2.2);
          audio.sfx('waveHit', { strength: Math.max(0.15, 0.8 - Math.hypot(b.x - bp.x, b.y - bp.y) / 900) });
          pod.spoutT = 0;
        }
        if (b.t > 6.5) pod.breach = null;
      }
      // Between breaches a spout shows where the pod is, seen from far off.
      pod.spoutT += dt;
      const sm = pod.spout.material as THREE.SpriteMaterial;
      if (!pod.breach && d < h.radius + 1400) {
        const cyc = pod.spoutT % 7;
        if (cyc < 1.8) {
          const k = cyc / 1.8;
          const sx = (h.x + Math.cos(pod.spoutT * 0.13) * h.radius * 0.5) * S;
          const sz = (h.y + Math.sin(pod.spoutT * 0.13) * h.radius * 0.5) * S;
          pod.spout.position.set(sx, 2 + k * 3, sz);
          pod.spout.scale.set(2 + k * 3, 4 + k * 4, 1);
          sm.opacity = Math.sin(k * Math.PI) * 0.8;
        } else sm.opacity = 0;
      } else sm.opacity = 0;
    }
  }

  // -------------------------------------------------------------- sirens

  private tickSirens(dt: number, t: number, host: LifeHost, on: boolean): void {
    const bp = host.pos;
    for (const s of this.sirens) {
      const h = s.h;
      const dx = h.x - bp.x;
      const dy = h.y - bp.y;
      const d = Math.hypot(dx, dy) || 1;
      // They sway and the glow breathes as they sing.
      s.singers.forEach((f, i) => (f.rotation.z = Math.sin(t * 0.9 + i * 2) * 0.12));
      s.light.intensity = 5 + Math.sin(t * 1.3) * 2;
      if (!on) continue;
      if (d < h.radius + 220 && t > s.nextSong) {
        s.nextSong = t + 3.2;
        const rel = Math.atan2(dx, -dy) - host.heading();
        audio.sfx('siren', { pan: Math.max(-1, Math.min(1, Math.sin(rel))), strength: 0.5 + 0.8 * Math.max(0, 1 - d / (h.radius + 220)) });
      }
      if (d < h.radius) {
        if (!s.warned) {
          s.warned = true;
          host.banner('Sirens! Their song drags your bow toward the rock. Row against it!', 3200);
        }
        // Turn the bow toward the rock, harder the closer the boat is. One-sided
        // rowing (about 0.6 rad/s) can just beat it, even at the rock.
        const k = 1 - d / h.radius;
        const want = Math.atan2(dx, -dy);
        let diff = want - host.heading();
        diff = Math.atan2(Math.sin(diff), Math.cos(diff));
        const rate = 0.5 * Math.pow(k, 0.7);
        host.turn(THREE.MathUtils.clamp(diff, -rate * dt, rate * dt));
        // And the water itself draws a little toward them.
        host.vel.x += (dx / d) * 3 * k * dt;
        host.vel.y += (dy / d) * 3 * k * dt;
      } else if (d > h.radius + 400) s.warned = false;
    }
  }

  // -------------------------------------------------------------- pirates

  /** Your speed over the last second or two (px/s), which chasing pirates key off. */
  private pace = 0;
  private lastPos: { x: number; y: number } | null = null;

  private tickPirates(dt: number, t: number, sea: SeaState, host: LifeHost, on: boolean): void {
    const bp = host.pos;
    // Your speed over the ground: currents and gusts carry the boat without touching its
    // velocity, so read it from how far you really moved (a head current slows the chase too).
    const moved = this.lastPos && dt > 0 ? Math.hypot(bp.x - this.lastPos.x, bp.y - this.lastPos.y) / dt : host.vel.length();
    this.lastPos = { x: bp.x, y: bp.y };
    const ground = Math.min(moved, host.vel.length() + 80);
    this.pace += (ground - this.pace) * (1 - Math.exp(-1.5 * dt));
    for (const s of this.sloops) {
      const h = s.h;
      if (s.sink >= 0) {
        for (const m of s.smoke) this.scene.remove(m.s);
        s.smoke = [];
        this.sinkSloop(s, dt, t, sea);
        continue;
      }
      // Badly holed, she trails smoke.
      if (s.hp <= (h.big ? BIG_HP : SLOOP_HP) / 2) {
        s.nextSmoke -= dt;
        if (s.nextSmoke <= 0) {
          s.nextSmoke = 0.5;
          this.puff(s.x * S, h.big ? 6 : 3, s.y * S, 0x4a4540, h.big ? 5 : 2.6, 3, 2, 0.4, 0.55);
        }
      }
      // Left far astern she crowds on sail and keeps you in sight (stefanos: pirates must keep coming).
      const far = Math.hypot(s.x - bp.x, s.y - bp.y) > h.range * RANGE_SCALE * CHASE_FAR;
      // Keyed to how fast you are going now, not your best: slowed by a current, a whirlpool or
      // the wind, she slows too, so outside a ram she never outpaces you (stefanos).
      // stefanos (Dec 22): a steady 85% of your pace on every leg; only a ram goes faster than you.
      const chaseSpeed = Math.max(CHASE_CREEP, this.pace * (far ? CHASE_CATCHUP : CHASE_SHARE));
      // Pass too close and she comes about and follows you for the rest of the crossing.
      const near = Math.hypot(s.x - bp.x, s.y - bp.y);
      if (on && s.chase === 0 && near < h.range * RANGE_SCALE * CHASE_START * (h.sight ?? 1)) {
        // One sighting brings the whole pack about.
        const pack = this.sloops.filter((o) => o.h === h && o.chase === 0);
        for (const o of pack) {
          o.chase = CHASE_TIME;
          o.warned = true;
        }
        host.banner(h.big ? 'The great pirate ship has seen you and is coming about. Row!' : pack.length > 1 ? 'The pirates have seen you! The whole pack is coming about. Row!' : 'The pirates have seen you! They are coming about to give chase. Row!', 3000);
        audio.sfx('cannon', { strength: 0.5 });
      }
      // An escort ship that has taken her on holds her attention: she fights that ship, not you.
      const foe = s.chase > 0 ? this.consorts.find((c) => (c.foe === s || c.hunter === s) && Math.hypot(c.x - s.x, c.y - s.y) < FOE_RANGE) : undefined;
      if (foe) {
        s.chase -= dt;
        s.ram = -RAM_REST;
        const side = Math.sign(s.x - foe.x) || 1;
        const dx = foe.x + side * FOE_BERTH - s.x;
        const dy = foe.y - s.y;
        const dd = Math.hypot(dx, dy) || 1;
        // Running from her, a holed escort is slow enough to be kept in range.
        const sp = Math.max(chaseSpeed, FOE_PACE, foe.hunter === s ? Math.hypot(foe.vx, foe.vy) * 1.2 : 0) * Math.min(1, dd / 60) * PIRATE_PACE;
        s.vx += ((dx / dd) * sp - s.vx) * (1 - Math.exp(-0.7 * dt));
        s.vy += ((dy / dd) * sp - s.vy) * (1 - Math.exp(-0.7 * dt));
        if (!on) s.chase = 0;
      } else if (s.chase > 0) {
        s.chase -= dt;
        // Steer for a point off the boat's beam, close enough for a sure shot.
        // In a pack each takes her own station round you: off either beam, and astern.
        const side = s.slot === 0 ? Math.sign(s.x - bp.x) || 1 : Math.sign(s.slot);
        // Within striking distance, now and then she puts her helm over and comes straight
        // for you to ram, only a touch faster than you: turn away and she may miss.
        const gap = Math.hypot(s.x - bp.x, s.y - bp.y);
        if (s.ram < 0) {
          s.ram += dt;
          if (s.ram >= 0) s.ram = gap >= RAM_START ? -1 : Math.random() < RAM_CHANCE ? RAM_TIME : -RAM_REST;
          if (s.ram > 0) host.banner(h.big ? 'The pirate ship is coming about to ram you! Turn hard!' : 'A pirate sloop is bearing down to ram! Turn hard!', 2200);
        } else if (s.ram > 0) {
          s.ram -= dt;
          if (s.ram <= 0) s.ram = -RAM_REST;
        }
        const ramming = s.ram > 0;
        // Ramming, she aims a little ahead of where you are going.
        const tx = ramming ? bp.x + host.vel.x * 0.5 : bp.x + side * (90 + Math.abs(s.slot) * 40);
        const ty = ramming ? bp.y + host.vel.y * 0.5 : bp.y + (s.slot === 0 ? 0 : 70);
        const dx = tx - s.x;
        const dy = ty - s.y;
        const dd = Math.hypot(dx, dy) || 1;
        // A ram runs at a true 1.05x your pace; a chase at its share of your pace (patrols take the 15% cut).
        const sp = ramming ? Math.max(RAM_CREEP, this.pace * RAM_SHARE) : chaseSpeed * Math.min(1, dd / 60);
        const steer = ramming ? 2.2 : 0.7;
        s.vx += ((dx / dd) * sp - s.vx) * (1 - Math.exp(-steer * dt));
        s.vy += ((dy / dd) * sp - s.vy) * (1 - Math.exp(-steer * dt));
        // Off the water (landed, capsized): back to her beat.
        if (!on) s.chase = 0;
      } else {
        // Back to her beat: sail across, drifting back to her line.
        if (s.x > h.x1) s.dir = -1;
        if (s.x < h.x0) s.dir = 1;
        s.vx += (s.dir * h.speed * PIRATE_PACE - s.vx) * (1 - Math.exp(-0.6 * dt));
        s.vy += (THREE.MathUtils.clamp((s.beatY - s.y) * 0.3, -h.speed * PIRATE_PACE, h.speed * PIRATE_PACE) - s.vy) * (1 - Math.exp(-0.6 * dt));
      }
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      const wx = s.x * S;
      const wz = s.y * S;
      // Turn smoothly toward where she is heading.
      if (Math.hypot(s.vx, s.vy) > 1) {
        const want = Math.atan2(s.vx, s.vy);
        let turn = want - s.g.rotation.y;
        turn = Math.atan2(Math.sin(turn), Math.cos(turn));
        s.g.rotation.y += turn * (1 - Math.exp(-1.2 * dt));
      }
      s.g.position.set(wx, waveHeight(wx, wz, t, sea) - 0.4, wz);
      s.g.rotation.z = Math.sin(t * 0.7) * 0.05;
      s.g.rotation.x = Math.sin(t * 0.5 + 1) * 0.03;
      const pen = s.g.getObjectByName('pennant');
      if (pen) pen.rotation.x = Math.sin(t * 6) * 0.3;
      for (const m of s.smoke) {
        m.life -= dt;
        m.s.position.y += dt * 1.2;
        m.s.scale.multiplyScalar(1 + dt * 0.6);
        (m.s.material as THREE.SpriteMaterial).opacity = Math.max(0, m.life / 2.5) * 0.8;
        if (m.life <= 0) this.scene.remove(m.s);
      }
      s.smoke = s.smoke.filter((m) => m.life > 0);
      if (!on) continue;
      const d = near;
      if (!s.warned && d < h.range * RANGE_SCALE + 300) {
        for (const o of this.sloops) if (o.h === h) o.warned = true;
        host.banner(
          h.big
            ? 'A great pirate ship, guns run out! Three shots at a time. Keep moving!'
            : host.lookout()
              ? 'Lookout: pirate sloop! Keep out of cannon shot.'
              : 'A pirate sloop! Slip past while it sails away from you.',
          3000,
        );
      }
      // Rammed by the sloop itself.
      if (Math.hypot(s.x - bp.x, s.y - bp.y) < (h.big ? 48 : 30)) {
        // Shoved off her bow, and she sheers off before coming round again.
        const dx = bp.x - s.x;
        const dy = bp.y - s.y;
        const dd = Math.hypot(dx, dy) || 1;
        host.vel.x += (dx / dd) * (h.big ? 70 : 40);
        host.vel.y += (dy / dd) * (h.big ? 70 : 40);
        if (s.ram > 0) s.ram = -RAM_REST;
        host.hit(h.big ? 'Run down by the pirate ship!' : 'Run down by the pirate sloop!', 30, true);
      }
      s.reload -= dt;
      const at = foe ?? bp;
      const dAt = foe ? Math.hypot(s.x - foe.x, s.y - foe.y) : d;
      if (dAt < h.range * RANGE_SCALE && s.reload <= 0) {
        // The big ship fires a broadside of three: a wider spread, a little slower to reload.
        // Slower to reload than before (stefanos: they hit too often).
        s.reload = h.big ? 10 : 8;
        const shots = h.big ? 3 : 1;
        // The gunner leads you: he lays the gun where you'll be if you hold your course and speed.
        const lead = foe ? { x: foe.vx * FLIGHT, y: foe.vy * FLIGHT } : { x: host.vel.x * FLIGHT, y: host.vel.y * FLIGHT };
        const reach = dAt / (h.range * RANGE_SCALE);
        let spread: number;
        if (foe) spread = (16 + 22 * reach) * (h.big ? 1.6 : 1);
        else {
          // Ranging in: held course and speed since her last broadside, and she shoots closer.
          const pace = Math.hypot(host.vel.x, host.vel.y);
          const turned = s.aim ? Math.abs(Math.atan2(Math.sin(host.heading() - s.aim.heading), Math.cos(host.heading() - s.aim.heading))) : Infinity;
          const sped = s.aim ? Math.abs(pace - s.aim.pace) / Math.max(20, s.aim.pace) : Infinity;
          const held = turned < AIM_TURN && sped < AIM_PACE;
          const k = held && s.aim ? s.aim.k * RANGE_IN : 1;
          s.aim = { heading: host.heading(), pace, k };
          spread = reach < CLOSE_GUNS ? 0 : reach > FAR_GUNS ? 75 + 80 * (reach - FAR_GUNS) : (10 + 46 * (reach - CLOSE_GUNS)) * k * (h.big ? 1.25 : 1);
        }
        const gx = () => (Math.random() + Math.random() + Math.random() - 1.5) * spread;
        const side = Math.sign(at.y - s.y) || 1;
        // With a hit chance by distance, the dice say first whether this volley finds a boat that holds
        // its course: one ball then falls on the hull and the rest clear of it, wider the further off. A turn still dodges it.
        const sure = !foe && h.hitChance ? (Math.random() < volleyChance(h.hitChance, dAt) ? Math.floor(Math.random() * shots) : -1) : null;
        for (let k = 0; k < shots; k++) {
          let tx = at.x + lead.x + gx();
          let ty = at.y + lead.y + gx();
          if (sure !== null) {
            const flight = FLIGHT + k * BALL_GAP;
            const a = Math.random() * Math.PI * 2;
            const off = k === sure ? 0 : (host.hullSize?.().half ?? 0) + BALL_HIT + 8 + Math.sqrt(Math.random()) * (40 + 200 * reach);
            tx = bp.x + host.vel.x * flight + Math.cos(a) * off;
            ty = bp.y + host.vel.y * flight + Math.sin(a) * off;
          }
          const from = new THREE.Vector3(wx + (k - 1) * 3 * (h.big ? 1 : 0), h.big ? 3 : 1.4, wz + side * (h.big ? 4.5 : 2));
          const m = new THREE.Mesh(new THREE.SphereGeometry(0.22, 10, 8), new THREE.MeshStandardMaterial({ color: 0x111111, roughness: 0.4, metalness: 0.6 }));
          m.position.copy(from);
          this.scene.add(m);
          this.balls.push({ from, tx, ty, t: -k * BALL_GAP, m });
        }
        const rel = Math.atan2(s.x - bp.x, -(s.y - bp.y)) - host.heading();
        audio.sfx('cannon', { pan: Math.max(-1, Math.min(1, Math.sin(rel))), strength: Math.max(0.4, 1 - d / 900) });
        for (let i = 0; i < 3; i++) {
          const sp = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff(), color: 0xd8d4cc, transparent: true, opacity: 0.8, depthWrite: false }));
          sp.position.set(wx + (Math.random() - 0.5), 1.6 + i * 0.4, wz + side * (2.5 + i * 0.6));
          sp.scale.setScalar(2 + i * 0.6);
          this.scene.add(sp);
          s.smoke.push({ s: sp, life: 2.5 });
        }
      }
    }
    // Shot in flight: a high arc, then a splash, or the hull.
    for (const b of this.balls) {
      b.t += dt;
      const k = Math.min(1, b.t / FLIGHT);
      const tx = b.tx * S;
      const tz = b.ty * S;
      b.m.position.set(b.from.x + (tx - b.from.x) * k, b.from.y * (1 - k) + Math.sin(k * Math.PI) * 9, b.from.z + (tz - b.from.z) * k);
      if (k >= 1) {
        this.scene.remove(b.m);
        const sy = waveHeight(tx, tz, t, sea);
        const struck = this.consorts.find((c) => Math.hypot(b.tx - c.x, b.ty - c.y) < CONSORT_HIT);
        if (struck) {
          this.puff(tx, sy + 3, tz, 0xffa040, 3, 0.35, 1, 0.5, 1, true);
          this.puff(tx, sy + 3.6, tz, 0x4a4038, 3, 2.4, 1.6, 0.3, 0.7);
          struck.struck();
          continue;
        }
        this.plume(tx, sy, tz, 2.2, 1.1);
        const miss = this.missBy(host, b.tx, b.ty);
        if (on && miss < BALL_HIT) host.hit('A cannonball smashed into the boat!', 20, true);
        else if (on && miss < BALL_HIT * 3) {
          host.shake(0.35);
          audio.sfx('waveHit', { strength: 0.35 });
        }
      }
    }
    this.balls = this.balls.filter((b) => b.t < FLIGHT);
  }

  // -------------------------------------------------------------- sharks

  private tickSharks(dt: number, t: number, sea: SeaState, host: LifeHost, on: boolean): void {
    const bp = host.pos;
    for (const sc of this.schools) {
      const h = sc.h;
      const dHome = Math.hypot(h.x - bp.x, h.y - bp.y);
      const inside = on && dHome < h.radius;
      // They circle their patch of sea, close round a boat in it, and swarm a thrown fish.
      let tx = h.x;
      let ty = h.y;
      let ring = 1;
      if (this.distracted > 0 && Math.hypot(this.bait.x - h.x, this.bait.y - h.y) < h.radius + 200) {
        tx = this.bait.x;
        ty = this.bait.y;
        ring = 0.12;
      } else if (inside) {
        tx = bp.x;
        ty = bp.y;
        ring = 0.2;
      }
      const follow = 1 - Math.exp(-0.5 * dt);
      sc.cx += (tx - sc.cx) * follow;
      sc.cy += (ty - sc.cy) * follow;
      if (inside && !sc.warned) {
        sc.warned = true;
        host.banner('Sharks! Fins all round the boat.', 2400);
        audio.sfx('shark', { strength: 0.8 });
      }
      if (!inside && dHome > h.radius + 300) {
        sc.warned = false;
        sc.hungryWarned = false;
      }
      if (inside && t > sc.nextHum) {
        sc.nextHum = t + 4;
        audio.sfx('shark', { strength: 0.5 });
      }
      // With fish aboard, one of them makes a run at the boat now and then.
      if (inside && this.distracted <= 0) {
        if (host.hold() > 0) {
          if (!sc.hungryWarned) {
            sc.hungryWarned = true;
            host.banner('They smell your catch! Throw a fish back (X) or row clear.', 3000);
          }
          sc.nextRam -= dt;
          if (sc.nextRam <= 0 && !sc.sharks.some((s) => s.ram > 0)) {
            sc.nextRam = 5 + Math.random() * 3;
            const sh = sc.sharks[Math.floor(Math.random() * sc.sharks.length)];
            sh.ram = 0.001;
          }
        } else if (!sc.hungryWarned) {
          sc.hungryWarned = true;
          host.banner('Nothing in the hold for them: they only circle. Keep rowing.', 2600);
        }
      }
      for (const sh of sc.sharks) {
        let gx: number;
        let gy: number;
        if (sh.ram > 0) {
          // A straight run at the hull, then away under the keel.
          sh.ram += dt / 1.6;
          gx = bp.x;
          gy = bp.y;
          const d = Math.hypot(gx - sh.x, gy - sh.y);
          if (d < 10 && sh.ram < 1) {
            sh.ram = 1;
            if (on && this.distracted <= 0 && host.hold() > 0) {
              host.hit('A shark rammed the boat!', 25);
              audio.sfx('shark', { strength: 1 });
            }
          }
          if (sh.ram >= 1) {
            sh.ram = 0;
            sh.a += Math.PI;
          }
        } else {
          sh.a += sh.speed * dt * (ring < 1 ? 2.2 : 1);
          const r = sh.r * ring + (ring < 1 ? 26 : 0);
          gx = sc.cx + Math.cos(sh.a) * r;
          gy = sc.cy + Math.sin(sh.a) * r;
        }
        const dx = gx - sh.x;
        const dy = gy - sh.y;
        const d = Math.hypot(dx, dy) || 1;
        const v = Math.min(d, (sh.ram > 0 ? 55 : 30) * dt + d * 0.6 * dt);
        sh.x += (dx / d) * v;
        sh.y += (dy / d) * v;
        if (v > 0.01) {
          const want = Math.atan2(dx, -dy);
          let diff = want - sh.heading;
          diff = Math.atan2(Math.sin(diff), Math.cos(diff));
          sh.heading += diff * (1 - Math.exp(-4 * dt));
        }
        const wx = sh.x * S;
        const wz = sh.y * S;
        sh.g.position.set(wx, waveHeight(wx, wz, t, sea) + 0.05, wz);
        sh.g.rotation.y = -sh.heading + Math.PI;
        const fin = sh.g.getObjectByName('fin');
        if (fin) fin.rotation.z = Math.sin(t * 3 + sh.a) * 0.08;
      }
    }
  }

  // -------------------------------------------------------------- the distant battle

  /**
   * Two pirate ships circle each other far off the route and trade broadsides:
   * flashes, smoke, splashes and the boom rolling in late. One takes a beating,
   * burns, and goes down; the other sails away. It never involves the boat.
   */
  private tickDuel(dt: number, t: number, sea: SeaState, host: LifeHost, on: boolean): void {
    const d = this.duel;
    if (!d) return;
    const bp = host.pos;
    const dist = Math.hypot(d.x - bp.x, d.y - bp.y);
    // The fight plays out only while it can be seen, so the player doesn't miss it.
    const live = dist < 2400;
    if (live) d.t += dt;
    const cx = d.x * S;
    const cz = d.y * S;
    const [a, b] = d.ships;
    const over = a.sink >= 0 || b.sink >= 0;
    d.ships.forEach((sh, i) => {
      const winner = over && sh.sink < 0;
      let ang = d.t * 0.045 + i * Math.PI;
      let R = 26;
      let x = cx + Math.cos(ang) * R;
      let z = cz + Math.sin(ang) * R;
      let yaw = Math.atan2(-Math.sin(ang), Math.cos(ang));
      if (winner) {
        // Sails off north-west, out of sight.
        const k = Math.max(0, d.t - (sh.endT ??= d.t));
        ang = sh.endAng ??= ang;
        R = 26;
        x = cx + Math.cos(ang) * R - k * 4;
        z = cz + Math.sin(ang) * R - k * 2.5;
        yaw = Math.atan2(-4, -2.5);
      }
      const y = waveHeight(x, z, t, sea) - 0.6;
      sh.g.position.set(x, y, z);
      sh.g.rotation.order = 'YXZ';
      sh.g.rotation.set(0, yaw, 0);
      sh.g.rotation.z = Math.sin(t * 0.7 + i) * 0.05;
      if (sh.sink >= 0) {
        if (live) sh.sink += dt;
        const k = Math.min(1, sh.sink / 30);
        sh.g.rotation.z = 0.15 + k * 0.6;
        sh.g.rotation.x = k * 0.35;
        sh.g.position.y = y - k * k * 26;
        sh.g.visible = k < 1;
      }
      // Damage shows: smoke from the deck, then fire.
      if (live && sh.hits >= 3 && sh.g.visible) {
        sh.nextSmoke -= dt;
        if (sh.nextSmoke <= 0) {
          sh.nextSmoke = 0.22;
          const p = sh.g.position;
          this.puff(p.x + (Math.random() - 0.5) * 4, p.y + 3, p.z + (Math.random() - 0.5) * 4, 0x2a2624, 5, 6, 2.4, 0.15, 0.8);
          if (sh.hits >= 7) this.puff(p.x + (Math.random() - 0.5) * 3, p.y + 2.2, p.z + (Math.random() - 0.5) * 3, 0xff8a2a, 3.5, 0.7, 1.5, 0.6, 0.9, true);
        }
      }
    });
    if (!live) return;
    if (on && !d.warned && dist < 1900) {
      d.warned = true;
      const rel = Math.atan2(d.x - bp.x, -(d.y - bp.y)) - host.heading();
      const side = Math.sin(rel) > 0 ? 'right' : 'left';
      host.banner(`Cannon fire off to your ${side}! Two pirate ships are fighting.`, 3200);
    }
    // Broadsides, turn about: three guns in quick succession.
    if (!over) {
      d.next -= dt;
      if (d.next <= 0) {
        const shooter = d.ships[d.turn];
        const target = d.ships[1 - d.turn];
        const from = shooter.g.position.clone();
        const toTarget = target.g.position.clone().sub(from).setY(0).normalize();
        const muzzle = from.clone().addScaledVector(toTarget, 3).add(new THREE.Vector3((Math.random() - 0.5) * 8, 2.2, (Math.random() - 0.5) * 8));
        this.puff(muzzle.x, muzzle.y, muzzle.z, 0xffd08a, 7, 0.22, 0, 0, 1, true);
        this.puff(muzzle.x, muzzle.y, muzzle.z, 0xe8e2d8, 5, 4.5, 1, 0.16, 0.85);
        const hit = Math.random() < 0.5;
        const to = target.g.position.clone().add(
          hit ? new THREE.Vector3((Math.random() - 0.5) * 5, 1, (Math.random() - 0.5) * 5) : new THREE.Vector3((Math.random() - 0.5) * 26, 0, (Math.random() - 0.5) * 26),
        );
        const m = new THREE.Mesh(new THREE.SphereGeometry(0.35, 8, 6), new THREE.MeshBasicMaterial({ color: 0x111111 }));
        m.position.copy(muzzle);
        this.scene.add(m);
        d.shots.push({ from: muzzle, to, t: 0, m, target, hit });
        // The boom arrives late from that far off, and faint.
        const rel = Math.atan2(d.x - bp.x, -(d.y - bp.y)) - host.heading();
        const delay = Math.min(1.5, dist * S / 340);
        setTimeout(() => audio.sfx('cannon', { pan: Math.max(-1, Math.min(1, Math.sin(rel))), strength: Math.max(0.15, 0.5 - dist / 5000) }), delay * 1000);
        d.volley++;
        if (d.volley >= 3) {
          d.volley = 0;
          d.turn = 1 - d.turn;
          d.next = 2 + Math.random() * 2;
        } else d.next = 0.25 + Math.random() * 0.2;
      }
    }
    for (const sh of d.shots) {
      sh.t += dt;
      const k = Math.min(1, sh.t / 1.4);
      sh.m.position.lerpVectors(sh.from, sh.to, k);
      sh.m.position.y += Math.sin(k * Math.PI) * 6;
      if (k >= 1) {
        this.scene.remove(sh.m);
        if (sh.hit && sh.target.sink < 0) {
          sh.target.hits++;
          // Splinters and a burst of flame.
          this.puff(sh.to.x, sh.to.y + 1, sh.to.z, 0xffa040, 3, 0.35, 1, 0.5, 1, true);
          this.puff(sh.to.x, sh.to.y + 1.5, sh.to.z, 0x3a3330, 4, 3.5, 2, 0.15, 0.7);
          // The red-sailed ship loses the fight.
          if (sh.target === b && sh.target.hits >= 11) sh.target.sink = 0;
          if (sh.target === a && sh.target.hits >= 7) sh.target.hits = 6;
        } else {
          this.plume(sh.to.x, waveHeight(sh.to.x, sh.to.z, t, sea), sh.to.z, 3, 1.2);
        }
      }
    }
    d.shots = d.shots.filter((sh) => sh.t < 1.4);
  }

  private puff(x: number, y: number, z: number, colour: number, size: number, life: number, rise: number, grow: number, alpha: number, glow = false): void {
    const s = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: puff(), color: colour, transparent: true, opacity: alpha, depthWrite: false, blending: glow ? THREE.AdditiveBlending : THREE.NormalBlending, fog: !glow }),
    );
    s.position.set(x, y, z);
    s.scale.setScalar(size);
    this.scene.add(s);
    this.puffs.push({ s, life, max: life, rise, grow, alpha });
  }

  private plume(x: number, y: number, z: number, size: number, life: number): void {
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: puff(), color: 0xffffff, transparent: true, opacity: 0.9, depthWrite: false }));
    s.position.set(x, y + size * 0.6, z);
    s.scale.set(size * 0.6, size * 1.6, 1);
    this.scene.add(s);
    this.plumes.push({ s, life, max: life, size });
  }

  private clearTransient(): void {
    for (const b of this.balls) this.scene.remove(b.m);
    for (const p of this.plumes) this.scene.remove(p.s);
    for (const s of this.sloops) for (const m of s.smoke) this.scene.remove(m.s);
    for (const s of this.sloops) s.smoke = [];
    for (const p of this.puffs) this.scene.remove(p.s);
    if (this.duel) for (const sh of this.duel.shots) this.scene.remove(sh.m);
    if (this.duel) this.duel.shots = [];
    for (const b of this.shots) this.scene.remove(b.m);
    this.shots = [];
    this.balls = [];
    this.plumes = [];
    this.puffs = [];
  }
}
