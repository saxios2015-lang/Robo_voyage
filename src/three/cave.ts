import * as THREE from 'three';
import { audio } from './audio';
import { isTouch, keyButton, baseFov } from './mobile';
import { HERO_LOOK, Person, swordMesh } from './people';
import { Dog } from './dog';
import { post } from './post';
import { grainTexture } from './toon';
import { rock } from './world';

// The treasure cave at the end of the Devil's Crevice (stefanos): a torch-lit tunnel
// into a chamber where a hoard is guarded by five skeletons. Walk with WASD (or tap
// where to go), swing a sword with Space (or the SWORD button), E to open the chest
// or row back out. You have a health bar; the skeletons cut you down if you let them.

export interface CaveOptions {
  sword: boolean;
  /** The hoard was taken on an earlier visit. */
  looted: boolean;
}

export interface CaveResult {
  treasure: number;
  ko: boolean;
}

/** Hero walk speed (m/s), turn rate (rad/s), sword reach (m) and its arc (rad either side). */
const WALK = 4.2;
const TURN = 2.8;
const REACH = 3.2;
const ARC = 1.3;
/** A swing turns you toward the nearest skeleton within this range (m). */
const AIM = 4.5;
/** Damage per hit: steel breaks bone fast; bare fists do it, slowly. */
const SWORD_HIT = 2;
const FIST_HIT = 1;
const SWING_COOL = 0.6;
/** Skeletons: walk speed, hit points, wake range, how far they strike, damage. */
const SK_SPEED = 2.7;
const SK_HP = 4;
const SK_WAKE = 11;
const SK_REACH = 1.9;
const SK_DAMAGE = 14;
/** The shield (comes with the sword): hold Q to parry blows from the front, within this angle (rad). */
const PARRY_ARC = 1.5;
export const HOARD = 3000;

/** Tunnel half-width and length, chamber centre and radius (metres). */
const TUN_HALF = 2.6;
const TUN_LEN = 31;
const CH_Z = -43;
const CH_R = 12.5;

interface Skel {
  g: THREE.Group;
  parts: { arm: THREE.Group; fore: THREE.Group; armL: THREE.Group; legL: THREE.Group; legR: THREE.Group; skull: THREE.Mesh };
  bones: THREE.Mesh[];
  x: number;
  z: number;
  yaw: number;
  hp: number;
  state: 'guard' | 'chase' | 'windup' | 'strike' | 'recover' | 'dead';
  t: number;
  walk: number;
  flash: number;
  kx: number;
  kz: number;
  debris: { m: THREE.Object3D; v: THREE.Vector3; spin: THREE.Vector3 }[];
}

const boneMat = new THREE.MeshStandardMaterial({ color: 0xe6dcc0, roughness: 0.72, emissive: 0x000000 });
const darkMat = new THREE.MeshBasicMaterial({ color: 0x050403 });
const eyeMat = new THREE.MeshBasicMaterial({ color: 0xff5a2a });
const rustMat = new THREE.MeshStandardMaterial({ color: 0x7a6a5a, roughness: 0.5, metalness: 0.7 });

function skeletonMesh(): { g: THREE.Group; parts: Skel['parts']; bones: THREE.Mesh[] } {
  const g = new THREE.Group();
  const bones: THREE.Mesh[] = [];
  const bone = (geo: THREE.BufferGeometry, parent: THREE.Object3D, x: number, y: number, z: number, mat: THREE.Material = boneMat) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    parent.add(m);
    bones.push(m);
    return m;
  };
  const rod = (len: number, r = 0.035) => new THREE.CylinderGeometry(r, r * 0.85, len, 6);
  // Pelvis and spine.
  bone(new THREE.TorusGeometry(0.13, 0.04, 6, 12), g, 0, 0.98, 0).rotation.x = Math.PI / 2;
  bone(rod(0.5, 0.03), g, 0, 1.25, 0);
  // Ribs: rings narrowing up the chest.
  for (let i = 0; i < 4; i++) {
    const r = bone(new THREE.TorusGeometry(0.15 - i * 0.012, 0.018, 5, 14), g, 0, 1.24 + i * 0.075, 0.02);
    r.rotation.x = Math.PI / 2 + 0.15;
    r.scale.set(1.15, 0.8, 1);
  }
  // Skull with dark sockets and ember eyes, and a hanging jaw.
  const skull = bone(new THREE.SphereGeometry(0.13, 14, 10), g, 0, 1.72, 0);
  skull.scale.set(0.95, 1.05, 1.1);
  for (const s of [-1, 1]) {
    const sock = new THREE.Mesh(new THREE.SphereGeometry(0.038, 8, 6), darkMat);
    sock.position.set(s * 0.048, 0.01, 0.105);
    skull.add(sock);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.013, 6, 4), eyeMat);
    eye.position.set(s * 0.048, 0.01, 0.13);
    skull.add(eye);
  }
  const jaw = new THREE.Mesh(new THREE.BoxGeometry(0.15, 0.04, 0.1), boneMat);
  jaw.position.set(0, -0.11, 0.05);
  skull.add(jaw);
  // A rag of a bandana: these were pirates once.
  const rag = new THREE.Mesh(new THREE.SphereGeometry(0.136, 12, 6, 0, Math.PI * 2, 0, Math.PI * 0.42), new THREE.MeshStandardMaterial({ color: 0x6a1a14, roughness: 0.95 }));
  rag.position.y = 0.012;
  skull.add(rag);
  // Arms: shoulder pivots, with a forearm pivot at the elbow.
  const arm = (side: number) => {
    const sh = new THREE.Group();
    sh.position.set(side * 0.21, 1.5, 0);
    g.add(sh);
    bone(rod(0.3), sh, 0, -0.15, 0);
    const fore = new THREE.Group();
    fore.position.y = -0.3;
    sh.add(fore);
    bone(rod(0.28, 0.028), fore, 0, -0.14, 0);
    bone(new THREE.SphereGeometry(0.04, 6, 5), fore, 0, -0.3, 0);
    return { sh, fore };
  };
  const right = arm(1);
  const left = arm(-1);
  // A rusted cutlass in the right hand, pointing forward along the forearm.
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.03, 0.7, 0.006), rustMat);
  blade.position.set(0, -0.62, 0.04);
  right.fore.add(blade);
  // Legs: hip pivots.
  const leg = (side: number) => {
    const hip = new THREE.Group();
    hip.position.set(side * 0.1, 0.95, 0);
    g.add(hip);
    bone(rod(0.45, 0.04), hip, 0, -0.23, 0);
    bone(rod(0.45, 0.032), hip, 0, -0.68, 0);
    bone(new THREE.BoxGeometry(0.08, 0.04, 0.18), hip, 0, -0.92, 0.05);
    return hip;
  };
  const legL = leg(-1);
  const legR = leg(1);
  return { g, parts: { arm: right.sh, fore: right.fore, armL: left.sh, legL, legR, skull }, bones };
}

/** Lumpy instanced rock for the walls, cheap enough for a phone. */
function wallRocks(spots: { x: number; z: number; r: number; tall: number }[]): THREE.InstancedMesh {
  const proto = rock(1, 77, false, 3).children[0] as THREE.Mesh;
  const im = new THREE.InstancedMesh(proto.geometry, proto.material, spots.length);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  spots.forEach((s, i) => {
    q.setFromEuler(new THREE.Euler(0, i * 2.1, 0));
    m.compose(new THREE.Vector3(s.x, s.r * 0.2, s.z), q, new THREE.Vector3(s.r, s.r * s.tall, s.r));
    im.setMatrixAt(i, m);
  });
  im.receiveShadow = true;
  return im;
}

function torch(): THREE.Group {
  const g = new THREE.Group();
  const stick = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.05, 0.7, 6), new THREE.MeshStandardMaterial({ color: 0x3a2414, roughness: 0.9 }));
  stick.rotation.z = 0.35;
  g.add(stick);
  const flame = new THREE.Mesh(new THREE.ConeGeometry(0.1, 0.32, 8), new THREE.MeshBasicMaterial({ color: 0xffb040 }));
  flame.position.set(-0.13, 0.42, 0);
  flame.name = 'flame';
  g.add(flame);
  return g;
}

export class CaveMode {
  readonly scene = new THREE.Scene();
  readonly camera: THREE.PerspectiveCamera;
  private hero = new Person(HERO_LOOK);
  private dog = new Dog();
  private heroPos = new THREE.Vector2(0, -1);
  private yaw = Math.PI;
  private camYaw = Math.PI;
  private hp = 100;
  private skels: Skel[] = [];
  private chest: THREE.Group;
  private lid: THREE.Group;
  private gold: THREE.Group;
  private opened = false;
  private keys = new Set<string>();
  private target: THREE.Vector2 | null = null;
  private swingCool = 0;
  private arc: THREE.Mesh;
  private arcT = 0;
  /** Time into the current swing (s), or -1 when not swinging: raise overhead, then chop down. */
  private swingT = -1;
  private handGoal = new THREE.Vector3();
  private arcPivot = new THREE.Group();
  private lights: { l: THREE.PointLight; base: number; flame: THREE.Object3D }[] = [];
  private lantern = new THREE.PointLight(0xffc888, 22, 14, 1.3);
  private ui: HTMLElement | null = null;
  private hpBar: HTMLElement | null = null;
  /** A round wooden buckler on the left arm; raised in front while Q is held. */
  private shield = shieldMesh();
  private shieldUp = 0;
  private msg: HTMLElement | null = null;
  private prompt: HTMLElement | null = null;
  private opts: CaveOptions = { sword: false, looted: false };
  private done: ((r: CaveResult) => void) | null = null;
  private ending = 0;
  private result: CaveResult = { treasure: 0, ko: false };
  private hurtT = 0;
  private time = 0;
  private floor: THREE.Mesh;
  private ray = new THREE.Raycaster();
  private onKeyDown = (e: KeyboardEvent) => this.key(e, true);
  private onKeyUp = (e: KeyboardEvent) => this.key(e, false);
  private onTap = (e: PointerEvent) => this.tap(e);

  constructor(private renderer: THREE.WebGLRenderer) {
    this.camera = new THREE.PerspectiveCamera(baseFov(), window.innerWidth / window.innerHeight, 0.1, 200);
    this.scene.background = new THREE.Color(0x030305);
    this.scene.fog = new THREE.FogExp2(0x0a0806, 0.022);
    this.scene.add(new THREE.HemisphereLight(0x6a7890, 0x2a2018, 1.3));
    // A lantern's glow round the hero, so you can always see what's coming.
    this.lantern.position.set(0, 2.4, 0);
    this.hero.root.add(this.lantern);
    // Floor: damp stone and sand.
    const floorMat = new THREE.MeshStandardMaterial({ color: 0x6e6252, roughness: 0.95, map: grainTexture('#6e6252', 30, 'cavefloor') });
    (floorMat.map as THREE.Texture).repeat.set(12, 12);
    this.floor = new THREE.Mesh(new THREE.PlaneGeometry(60, 80), floorMat);
    this.floor.rotation.x = -Math.PI / 2;
    this.floor.position.set(0, 0, -30);
    this.floor.receiveShadow = true;
    this.scene.add(this.floor);
    // Sea water at the mouth, where the boat is.
    const water = new THREE.Mesh(new THREE.PlaneGeometry(14, 10), new THREE.MeshStandardMaterial({ color: 0x0c2230, roughness: 0.15, metalness: 0.4 }));
    water.rotation.x = -Math.PI / 2;
    water.position.set(0, 0.03, 5.5);
    this.scene.add(water);
    // Daylight beyond the mouth.
    const day = new THREE.Mesh(new THREE.PlaneGeometry(16, 12), new THREE.MeshBasicMaterial({ color: 0x9fb4c4 }));
    day.position.set(0, 4, 11);
    day.rotation.y = Math.PI;
    this.scene.add(day);
    const boat = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.5, 3.4), new THREE.MeshStandardMaterial({ color: 0x6a4a2a, roughness: 0.8 }));
    boat.position.set(0, 0.15, 4.2);
    this.scene.add(boat);
    // Walls: the tunnel's two sides, the chamber's ring, and boulders round the mouth.
    const spots: { x: number; z: number; r: number; tall: number }[] = [];
    for (let z = 2; z > -TUN_LEN; z -= 1.6) {
      for (const s of [-1, 1]) spots.push({ x: s * (TUN_HALF + 1.3 + Math.random() * 0.4), z, r: 1.6 + Math.random() * 0.6, tall: 2.6 + Math.random() });
    }
    for (let a = 0; a < Math.PI * 2; a += 0.17) {
      if (Math.abs(Math.atan2(Math.sin(a), Math.cos(a)) - Math.PI / 2) < 0.24) continue; // tunnel opening (toward +z)
      spots.push({ x: Math.cos(a) * (CH_R + 1.8), z: CH_Z + Math.sin(a) * (CH_R + 1.8), r: 2.4 + Math.random(), tall: 2.8 + Math.random() });
    }
    this.scene.add(wallRocks(spots));
    // A low rock ceiling over everything.
    const roof = new THREE.Mesh(new THREE.PlaneGeometry(60, 80), new THREE.MeshStandardMaterial({ color: 0x2a2620, roughness: 1, side: THREE.DoubleSide }));
    roof.rotation.x = Math.PI / 2;
    roof.position.set(0, 7.5, -30);
    this.scene.add(roof);
    // Torches along the tunnel and round the chamber (a few lights, the rest just flames).
    const torches: [number, number, boolean][] = [
      [-TUN_HALF + 0.1, -6, true],
      [TUN_HALF - 0.1, -17, true],
      [-TUN_HALF + 0.1, -27, false],
      [-CH_R + 0.6, CH_Z, true],
      [CH_R - 0.6, CH_Z, true],
      [0, CH_Z - CH_R + 0.6, true],
    ];
    for (const [x, z, lit] of torches) {
      const t = torch();
      t.position.set(x, 1.9, z);
      t.rotation.y = x < 0 ? Math.PI : 0;
      this.scene.add(t);
      if (lit) {
        const l = new THREE.PointLight(0xff9a3a, 55, 22, 1.4);
        l.position.set(x * 0.92, 2.3, z);
        this.scene.add(l);
        this.lights.push({ l, base: 55, flame: t.getObjectByName('flame')! });
      }
    }
    // The hoard: a chest on a heap of coin at the back of the chamber.
    this.chest = new THREE.Group();
    const wood = new THREE.MeshStandardMaterial({ color: 0x5a3a1e, roughness: 0.8 });
    const iron = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, metalness: 0.8, roughness: 0.4 });
    const box = new THREE.Mesh(new THREE.BoxGeometry(1.4, 0.8, 0.9), wood);
    box.position.y = 0.4;
    this.chest.add(box);
    for (const x of [-0.5, 0.5]) {
      const band = new THREE.Mesh(new THREE.BoxGeometry(0.1, 0.84, 0.94), iron);
      band.position.set(x, 0.42, 0);
      this.chest.add(band);
    }
    this.lid = new THREE.Group();
    this.lid.position.set(0, 0.8, -0.45);
    const lidMesh = new THREE.Mesh(new THREE.CylinderGeometry(0.45, 0.45, 1.4, 14, 1, false, 0, Math.PI), wood);
    lidMesh.rotation.z = Math.PI / 2;
    lidMesh.position.z = 0.45;
    this.lid.add(lidMesh);
    this.chest.add(this.lid);
    const goldMat = new THREE.MeshStandardMaterial({ color: 0xffc94a, metalness: 1, roughness: 0.25, emissive: 0x6a4400, emissiveIntensity: 0.7 });
    this.gold = new THREE.Group();
    for (let i = 0; i < 70; i++) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.07, 0.07, 0.015, 10), goldMat);
      const a = Math.random() * Math.PI * 2;
      const r = Math.random() * 1.8;
      c.position.set(Math.cos(a) * r, 0.02 + Math.max(0, 0.35 - r * 0.2) * Math.random(), Math.sin(a) * r + 0.6);
      c.rotation.set(Math.random(), Math.random(), Math.random());
      this.gold.add(c);
    }
    const inside = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.1, 0.7), goldMat);
    inside.position.y = 0.76;
    this.gold.add(inside);
    this.chest.add(this.gold);
    const glow = new THREE.PointLight(0xffc060, 6, 7, 1.6);
    glow.position.set(0, 1.2, 0.8);
    this.chest.add(glow);
    this.chest.position.set(0, 0, CH_Z - 7);
    this.scene.add(this.chest);
    // Bones and old wreck timber scattered about.
    for (let i = 0; i < 14; i++) {
      const b = new THREE.Mesh(new THREE.CylinderGeometry(0.03, 0.03, 0.4, 5), boneMat);
      const a = Math.random() * Math.PI * 2;
      const r = 3 + Math.random() * 8;
      b.position.set(Math.cos(a) * r, 0.03, CH_Z + Math.sin(a) * r);
      b.rotation.set(Math.PI / 2, 0, Math.random() * 3);
      this.scene.add(b);
    }
    // The sword's swing: a pale crescent that flashes in front of you.
    this.arc = new THREE.Mesh(
      new THREE.RingGeometry(0.7, 2.1, 24, 1, -0.6, Math.PI / 2 + 0.9),
      new THREE.MeshBasicMaterial({ color: 0xdfeaff, transparent: true, opacity: 0, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }),
    );
    // A vertical crescent in the plane of up and forward: overhead round to the front.
    this.arc.rotation.y = -Math.PI / 2;
    this.arcPivot.add(this.arc);
    this.scene.add(this.arcPivot);
    this.hero.root.traverse((o) => (o.castShadow = true));
    this.scene.add(this.hero.root, this.dog.root);
  }

  private seaExposure = 0.62;

  enter(opts: CaveOptions, done: (r: CaveResult) => void): void {
    this.seaExposure = this.renderer.toneMappingExposure;
    this.opts = opts;
    this.done = done;
    this.hp = 100;
    this.ending = 0;
    this.result = { treasure: 0, ko: false };
    this.heroPos.set(0, 1.2);
    this.yaw = Math.PI;
    this.dog.arrive();
    this.camYaw = Math.PI;
    this.target = null;
    this.keys.clear();
    this.swingT = -1;
    this.hero.reachFor('right', null);
    this.opened = opts.looted;
    this.lid.rotation.x = this.opened ? -1.9 : 0;
    this.gold.visible = !opts.looted;
    for (const s of this.skels) this.scene.remove(s.g, ...s.debris.map((d) => d.m));
    this.skels = [];
    if (!opts.looted) {
      // Five guardians round the hoard.
      for (let i = 0; i < 5; i++) {
        const a = -Math.PI / 2 + (i - 2) * 0.62;
        const { g, parts, bones } = skeletonMesh();
        const x = Math.cos(a) * 5.5;
        const z = CH_Z - 3 + Math.sin(a) * -5.5;
        g.position.set(x, 0, z);
        this.scene.add(g);
        this.skels.push({ g, parts, bones, x, z, yaw: 0, hp: SK_HP, state: 'guard', t: Math.random() * 3, walk: 0, flash: 0, kx: 0, kz: 0, debris: [] });
      }
    }
    void this.hero.ready.then(() => this.hero.wield(this.opts.sword ? swordMesh() : null));
    this.hero.root.add(this.shield);
    this.shield.visible = opts.sword;
    this.buildUi();
    window.addEventListener('keydown', this.onKeyDown);
    window.addEventListener('keyup', this.onKeyUp);
    this.renderer.domElement.addEventListener('pointerdown', this.onTap);
    this.say(opts.looted ? 'The cave is quiet now. Only bones remain.' : opts.sword ? 'Torchlight, and something moving in the dark. Sword and shield ready: Space to swing, hold Q to parry.' : 'Torchlight, and something moving in the dark. No sword: fists will have to do. Space to punch.', 4200);
    audio.sfx('deep');
  }

  /** The way out has begun: too late for the menu. */
  get leaving(): boolean {
    return this.ending > 0;
  }

  leave(): void {
    this.renderer.toneMappingExposure = this.seaExposure;
    window.removeEventListener('keydown', this.onKeyDown);
    window.removeEventListener('keyup', this.onKeyUp);
    this.renderer.domElement.removeEventListener('pointerdown', this.onTap);
    this.ui?.remove();
    this.ui = null;
  }

  resize(): void {
    this.camera.fov = baseFov();
    this.camera.aspect = window.innerWidth / window.innerHeight;
    this.camera.updateProjectionMatrix();
  }

  private buildUi(): void {
    this.ui?.remove();
    const ui = document.createElement('div');
    ui.id = 'hud';
    ui.className = 'cave-hud';
    ui.innerHTML = `
      <style>
        .cave-hud .hpbox { position: fixed; left: 50%; transform: translateX(-50%); top: calc(10px + env(safe-area-inset-top)); width: 220px; padding: 8px 12px; border-radius: 10px; background: rgba(16,14,12,0.7); color: #f3e6cc; font: 600 11px system-ui, sans-serif; letter-spacing: 1px; z-index: 6; }
        .cave-hud .hpbar { margin-top: 5px; height: 12px; border-radius: 6px; background: rgba(255,255,255,0.12); overflow: hidden; }
        .cave-hud .hpfill { height: 100%; width: 100%; background: linear-gradient(90deg, #b3261e, #e8573a); transition: width 0.15s; }
        .cave-hud .foes { margin-top: 6px; opacity: 0.85; }
        .cave-hud .cmsg { position: fixed; left: 50%; top: 26%; transform: translateX(-50%); width: min(560px, 88vw); text-align: center; font: italic 600 22px Georgia, serif; color: #fbf0d6; text-shadow: 0 2px 8px #000; pointer-events: none; opacity: 0; transition: opacity 0.3s; z-index: 6; }
        .cave-hud .cprompt { position: fixed; left: 50%; bottom: calc(120px + env(safe-area-inset-bottom)); transform: translateX(-50%); padding: 8px 16px; border-radius: 10px; background: rgba(16,14,12,0.75); color: #fbf0d6; font: 600 14px system-ui, sans-serif; display: none; z-index: 6; }
        .cave-hud .help { position: fixed; right: 14px; bottom: 14px; padding: 8px 12px; border-radius: 10px; background: rgba(16,14,12,0.6); color: #e8dcc0; font: 12px/1.6 system-ui, sans-serif; z-index: 6; }
        html.touch .cave-hud .help { display: none; }
        #hud.cave-hud .tbtn.shieldb { right: calc(120px + env(safe-area-inset-right)); bottom: calc(40px + env(safe-area-inset-bottom)); width: 76px; height: 76px; font-size: 12px; background: rgba(90,70,40,0.85); }
        #hud.cave-hud .tbtn.swordb { right: calc(22px + env(safe-area-inset-right)); bottom: calc(40px + env(safe-area-inset-bottom)); width: 86px; height: 86px; font-size: 13px; background: rgba(150,40,30,0.85); }
        #hud.cave-hud .tbtn.useb { right: calc(120px + env(safe-area-inset-right)); bottom: calc(40px + env(safe-area-inset-bottom)); width: 60px; height: 60px; }
        #hud.cave-hud .tbtn.logb { top: calc(12px + env(safe-area-inset-top)) !important; bottom: auto !important; right: calc(14px + env(safe-area-inset-right)) !important; }
        #hud.cave-hud .tbtn.menub { top: calc(64px + env(safe-area-inset-top)); right: calc(14px + env(safe-area-inset-right)); left: auto; }
        .cave-hud .fade { position: fixed; inset: 0; background: #000; opacity: 0; pointer-events: none; transition: opacity 1.2s; z-index: 7; }
      </style>
      <div class="hpbox">HEALTH<div class="hpbar"><div class="hpfill"></div></div><div class="foes"></div></div>
      <div class="cmsg"></div>
      <div class="cprompt"></div>
      <div class="help">W/S walk · A/D turn · Space swing (turns to nearest) · Q hold shield · E open / row out · L log · Esc save, exit</div>
      <div class="fade"></div>`;
    if (isTouch) ui.append(keyButton('Space', this.opts.sword ? 'SWORD' : 'PUNCH', 'swordb'), ...(this.opts.sword ? [keyButton('KeyQ', 'SHIELD', 'shieldb')] : []), keyButton('KeyE', 'USE', 'useb'), keyButton('KeyL', 'LOG', 'logb'), keyButton('Escape', 'MENU', 'menub'));
    document.body.append(ui);
    this.ui = ui;
    this.hpBar = ui.querySelector('.hpfill');
    this.msg = ui.querySelector('.cmsg');
    this.prompt = ui.querySelector('.cprompt');
  }

  private msgTimer = 0;
  private say(text: string, ms: number): void {
    if (!this.msg) return;
    this.msg.textContent = text;
    this.msg.style.opacity = '1';
    window.clearTimeout(this.msgTimer);
    this.msgTimer = window.setTimeout(() => this.msg && (this.msg.style.opacity = '0'), ms);
  }

  private key(e: KeyboardEvent, down: boolean): void {
    if (down) this.keys.add(e.code);
    else this.keys.delete(e.code);
    if (!down || e.repeat || this.ending) return;
    if (e.code === 'Space' || e.code === 'KeyK') {
      e.preventDefault();
      this.swing();
    } else if (e.code === 'KeyE' || e.code === 'Enter') this.use();
  }

  /** Tap the floor to walk there; tap a skeleton within reach to swing at it. */
  private tap(e: PointerEvent): void {
    if (this.ending) return;
    const r = this.renderer.domElement.getBoundingClientRect();
    const ndc = new THREE.Vector2(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.ray.setFromCamera(ndc, this.camera);
    const hit = this.ray.intersectObject(this.floor)[0];
    if (!hit) return;
    const foe = this.alive().find((s) => Math.hypot(s.x - hit.point.x, s.z - hit.point.z) < 1.4);
    if (foe && Math.hypot(foe.x - this.heroPos.x, foe.z - this.heroPos.y) < AIM) return this.swing();
    this.target = new THREE.Vector2(hit.point.x, hit.point.z);
  }

  private walkable(x: number, z: number): boolean {
    if (z <= 2.4 && z >= -TUN_LEN && Math.abs(x) < TUN_HALF) return true;
    return Math.hypot(x, z - CH_Z) < CH_R && !(Math.hypot(x - this.chest.position.x, z - this.chest.position.z) < 1.1);
  }

  private nearChest(): boolean {
    return Math.hypot(this.heroPos.x - this.chest.position.x, this.heroPos.y - (this.chest.position.z + 0.3)) < 2.6;
  }

  private alive(): Skel[] {
    return this.skels.filter((s) => s.state !== 'dead');
  }

  private use(): void {
    if (this.heroPos.y > 0.2) return this.finish(false);
    if (this.nearChest() && !this.opened) {
      if (this.alive().length) return this.say('The guardians won\'t let you near it while they stand!', 2200);
      this.opened = true;
      this.result.treasure = HOARD;
      audio.sfx('treasure');
      this.say(`The pirates' hoard! ${HOARD} coin in gold and silver. Now get it out of here.`, 4200);
    }
  }

  private swing(): void {
    if (this.swingCool > 0) return;
    this.swingCool = SWING_COOL;
    this.swingT = 0;
    audio.sfx('cast');
    // Turn to face the nearest skeleton in range, so a swing can't whiff on a turned shoulder.
    let near: Skel | null = null;
    let best = AIM;
    for (const s of this.alive()) {
      const d = Math.hypot(s.x - this.heroPos.x, s.z - this.heroPos.y);
      if (d < best) { best = d; near = s; }
    }
    if (near) this.yaw = Math.atan2(near.x - this.heroPos.x, near.z - this.heroPos.y);
  }

  /** The chop lands: every skeleton in reach and in front of you takes the blow. */
  private strike(): void {
    this.arcT = 0.16;
    const fx = Math.sin(this.yaw);
    const fz = Math.cos(this.yaw);
    for (const s of this.alive()) {
      const dx = s.x - this.heroPos.x;
      const dz = s.z - this.heroPos.y;
      const d = Math.hypot(dx, dz);
      if (d > REACH) continue;
      const ang = Math.acos(THREE.MathUtils.clamp((dx * fx + dz * fz) / Math.max(0.01, d), -1, 1));
      if (ang > ARC) continue;
      // Knock it back; steel breaks bone in 2 blows, bare fists in 4.
      s.kx = (dx / Math.max(0.01, d)) * 2.5;
      s.kz = (dz / Math.max(0.01, d)) * 2.5;
      if (s.state === 'guard') s.state = 'chase';
      s.hp -= this.opts.sword ? SWORD_HIT : FIST_HIT;
      if (!this.opts.sword && s.hp > 0 && s.hp % 2 === 0) this.say('Bare fists crack bone, slowly. A sword (tackle shop, Ben\'s Island) would cut them down in 2.', 2200);
      s.flash = 0.18;
      audio.sfx('rockHit');
      if (s.hp <= 0) this.kill(s);
    }
  }

  private kill(s: Skel): void {
    s.state = 'dead';
    audio.sfx('dig');
    // Fall apart: every bone flies off on its own and clatters to the floor.
    s.g.updateMatrixWorld(true);
    for (const b of s.bones) {
      const wp = new THREE.Vector3();
      const wq = new THREE.Quaternion();
      const ws = new THREE.Vector3();
      b.matrixWorld.decompose(wp, wq, ws);
      this.scene.attach(b);
      s.debris.push({ m: b, v: new THREE.Vector3((Math.random() - 0.5) * 3, 1 + Math.random() * 2.5, (Math.random() - 0.5) * 3), spin: new THREE.Vector3(Math.random() * 8, Math.random() * 8, Math.random() * 8) });
    }
    this.scene.remove(s.g);
    const left = this.alive().length;
    this.say(left ? `One down. ${left} left.` : 'The last of them falls apart. The hoard is yours: E to open the chest.', 2400);
  }

  /** Shield up: Q held, and you have the sword (the shield comes with it). */
  private parrying(): boolean {
    return this.opts.sword && this.keys.has('KeyQ');
  }

  /** Angle between where you face and the skeleton (rad). */
  private facing(s: Skel): number {
    const dx = s.x - this.heroPos.x;
    const dz = s.z - this.heroPos.y;
    const d = Math.max(0.01, Math.hypot(dx, dz));
    return Math.acos(THREE.MathUtils.clamp((dx * Math.sin(this.yaw) + dz * Math.cos(this.yaw)) / d, -1, 1));
  }

  private hurt(n: number): void {
    this.hp = Math.max(0, this.hp - n);
    this.hurtT = 0.3;
    audio.sfx('rockHit');
    if (this.hp <= 0 && !this.ending) {
      this.say('You are cut down...', 3000);
      this.finish(true);
    }
  }

  private finish(ko: boolean): void {
    if (this.ending) return;
    this.ending = 1.6;
    this.result.ko = ko;
    if (ko) this.result.treasure = 0;
    audio.sfx(ko ? 'capsize' : 'oar');
    const f = this.ui?.querySelector('.fade') as HTMLElement | null;
    if (f) f.style.opacity = '1';
  }

  update(dt: number): void {
    this.time += dt;
    if (this.ending) {
      this.ending -= dt;
      if (this.ending <= 0) {
        this.ending = 0;
        const done = this.done;
        this.done = null;
        this.leave();
        done?.(this.result);
      }
      this.hero.update(dt, false);
      return;
    }
    this.swingCool = Math.max(0, this.swingCool - dt);
    this.hurtT = Math.max(0, this.hurtT - dt);
    // Walk: W/S forward and back, A/D turn; or walk to a tapped spot.
    const k = this.keys;
    let turn = (k.has('KeyA') || k.has('ArrowLeft') ? 1 : 0) - (k.has('KeyD') || k.has('ArrowRight') ? 1 : 0);
    let fwd = (k.has('KeyW') || k.has('ArrowUp') ? 1 : 0) - (k.has('KeyS') || k.has('ArrowDown') ? 1 : 0);
    if (turn || fwd) this.target = null;
    else if (this.target) {
      const dx = this.target.x - this.heroPos.x;
      const dz = this.target.y - this.heroPos.y;
      if (Math.hypot(dx, dz) < 0.3) this.target = null;
      else {
        const want = Math.atan2(dx, dz);
        const diff = Math.atan2(Math.sin(want - this.yaw), Math.cos(want - this.yaw));
        this.yaw += THREE.MathUtils.clamp(diff, -TURN * 2 * dt, TURN * 2 * dt);
        fwd = Math.abs(diff) < 1 ? 1 : 0;
        turn = 0;
      }
    }
    this.yaw += turn * TURN * dt;
    let moving = false;
    if (fwd) {
      const sp = WALK * fwd * (fwd < 0 ? 0.6 : 1);
      const nx = this.heroPos.x + Math.sin(this.yaw) * sp * dt;
      const nz = this.heroPos.y + Math.cos(this.yaw) * sp * dt;
      if (this.walkable(nx, nz)) this.heroPos.set(nx, nz);
      else if (this.walkable(nx, this.heroPos.y)) this.heroPos.x = nx;
      else if (this.walkable(this.heroPos.x, nz)) this.heroPos.y = nz;
      moving = true;
    }
    this.hero.root.position.set(this.heroPos.x, 0, this.heroPos.y);
    this.hero.root.rotation.y = this.yaw;
    // Overhead chop: the sword hand rises above the head (0.22 s), then hacks down in
    // front (0.12 s), when the blow lands, and the arm eases back (0.2 s).
    if (this.swingT >= 0) {
      const t0 = this.swingT;
      this.swingT += dt;
      const t = this.swingT;
      const UP = 0.22;
      const DOWN = 0.12;
      if (t0 < UP + DOWN && t >= UP + DOWN) this.strike();
      if (t > UP + DOWN + 0.2) {
        this.swingT = -1;
        this.hero.reachFor('right', null);
      } else {
        // Hero-local: x right(-), y up, z forward. Raised: high and a little behind the head.
        const raised = [-0.18, 2.15, -0.15];
        const low = [-0.12, 0.85, 0.65];
        let k: number;
        if (t < UP) k = 0;
        else if (t < UP + DOWN) k = (t - UP) / DOWN;
        else k = 1;
        const e = k * k * (3 - 2 * k);
        const lift = t < UP ? t / UP : 1;
        const rest = [-0.25, 1.05, 0.2];
        const from = t < UP ? rest.map((v, j) => v + (raised[j] - v) * lift) : raised;
        const p = from.map((v, j) => v + (low[j] - v) * e);
        this.handGoal.set(p[0], p[1], p[2]);
        this.hero.root.updateMatrixWorld(true);
        this.hero.reachFor('right', this.hero.root.localToWorld(this.handGoal));
      }
    }
    this.hero.update(dt, moving, this.time, WALK);
    // Your dog comes too (nothing in here can hurt it).
    // It trots a little ahead in the tunnel, so it isn't between you and the camera.
    this.dog.follow(dt, this.time, this.heroPos.x, this.heroPos.y, this.yaw, () => 0, (x, z) => this.walkable(x, z), -0.9, 0.6);
    // The skeletons.
    for (const s of this.skels) this.tickSkel(s, dt);
    // Torches flicker.
    for (const t of this.lights) {
      const f = 0.82 + 0.18 * Math.sin(this.time * 13 + t.base) * Math.sin(this.time * 7.3 + t.base * 2);
      t.l.intensity = t.base * f;
      t.flame.scale.setScalar(0.85 + 0.3 * f);
    }
    // The open chest's lid swings up; the gold goes with you.
    if (this.opened) {
      this.lid.rotation.x += (-1.9 - this.lid.rotation.x) * (1 - Math.exp(-4 * dt));
      if (this.result.treasure && this.gold.visible && this.lid.rotation.x < -1.7) this.gold.visible = false;
    }
    // Sword arc flash.
    this.arcT = Math.max(0, this.arcT - dt);
    (this.arc.material as THREE.MeshBasicMaterial).opacity = this.arcT * 3;
    this.arcPivot.position.set(this.heroPos.x, 1.35, this.heroPos.y);
    this.arcPivot.rotation.y = this.yaw;
    // Shield: rests on the left arm, swings up in front of the chest while parrying.
    const up = this.parrying() ? 1 : 0;
    this.shieldUp += (up - this.shieldUp) * (1 - Math.exp(-18 * dt));
    const u = this.shieldUp;
    this.shield.position.set(0.32 - 0.28 * u, 1.0 + 0.3 * u, 0.12 + 0.3 * u);
    this.shield.rotation.set(0, -1.2 * (1 - u), 0);
    // HUD.
    if (this.hpBar) this.hpBar.style.width = `${this.hp}%`;
    const foes = this.ui?.querySelector('.foes');
    if (foes) foes.textContent = this.skels.length ? `GUARDIANS ${this.alive().length}/${this.skels.length}` : '';
    let p = '';
    if (this.heroPos.y > 0.2) p = isTouch ? 'USE: row back out' : 'E: row back out';
    else if (this.nearChest() && !this.opened) p = this.alive().length ? 'Defeat the guardians first' : isTouch ? 'USE: open the chest' : 'E: open the chest';
    if (this.prompt) {
      this.prompt.textContent = p;
      this.prompt.style.display = p ? 'block' : 'none';
    }
  }

  private tickSkel(s: Skel, dt: number): void {
    // Bones of the fallen fall and settle.
    for (const d of s.debris) {
      if (d.v.lengthSq() === 0) continue;
      d.v.y -= 9.8 * dt;
      d.m.position.addScaledVector(d.v, dt);
      d.m.rotation.x += d.spin.x * dt;
      d.m.rotation.y += d.spin.y * dt;
      d.m.rotation.z += d.spin.z * dt;
      if (d.m.position.y < 0.05) {
        d.m.position.y = 0.05;
        d.v.set(0, 0, 0);
      }
    }
    if (s.state === 'dead') return;
    s.t += dt;
    const dx = this.heroPos.x - s.x;
    const dz = this.heroPos.y - s.z;
    const d = Math.hypot(dx, dz);
    const face = Math.atan2(dx, dz);
    // Knockback slides it away, then it comes on again.
    s.x += s.kx * dt;
    s.z += s.kz * dt;
    s.kx *= Math.exp(-6 * dt);
    s.kz *= Math.exp(-6 * dt);
    let walking = false;
    if (s.state === 'guard') {
      if (d < SK_WAKE) {
        // They guard the hoard together: when one rises, they all do.
        for (const o of this.alive()) if (o.state === 'guard') o.state = 'chase';
        audio.sfx('deep');
        this.say('The bones rise! All five of them!', 2000);
      }
    } else if (s.state === 'chase') {
      s.yaw = face;
      if (d > SK_REACH * 0.8) {
        const nx = s.x + (dx / d) * SK_SPEED * dt;
        const nz = s.z + (dz / d) * SK_SPEED * dt;
        // Keep clear of each other.
        const crowd = this.skels.some((o) => o !== s && o.state !== 'dead' && Math.hypot(o.x - nx, o.z - nz) < 0.8);
        if (!crowd && this.walkable(nx, nz)) {
          s.x = nx;
          s.z = nz;
        }
        walking = true;
      } else {
        s.state = 'windup';
        s.t = 0;
      }
    } else if (s.state === 'windup') {
      s.yaw = face;
      if (s.t > 0.45) {
        s.state = 'strike';
        s.t = 0;
        // The blow lands if you're still in front of it.
        if (d < SK_REACH + 0.3) {
          if (this.parrying() && this.facing(s) < PARRY_ARC) {
            // Blocked: bone rings off the shield and the skeleton staggers back.
            audio.sfx('rockHit');
            s.kx = ((s.x - this.heroPos.x) / Math.max(0.01, d)) * 3;
            s.kz = ((s.z - this.heroPos.y) / Math.max(0.01, d)) * 3;
            s.state = 'recover';
            s.t = -0.6;
            this.say('Parried!', 900);
          } else this.hurt(SK_DAMAGE);
        }
        else audio.sfx('oarWeak');
      }
    } else if (s.state === 'strike') {
      if (s.t > 0.2) {
        s.state = 'recover';
        s.t = 0;
      }
    } else if (s.state === 'recover') {
      if (s.t > 0.8) s.state = 'chase';
    }
    s.g.position.set(s.x, 0, s.z);
    s.g.rotation.y = s.yaw;
    // Pose: a shambling walk; the sword arm cocks back, then hacks down.
    if (walking) s.walk += dt * 7;
    const sw = Math.sin(s.walk) * (walking ? 0.6 : 0.05);
    s.parts.legL.rotation.x = sw;
    s.parts.legR.rotation.x = -sw;
    s.parts.armL.rotation.x = -sw * 0.7;
    const arm = s.state === 'windup' ? -2.6 * Math.min(1, s.t / 0.4) : s.state === 'strike' ? -2.6 + 3.2 * Math.min(1, s.t / 0.12) : s.state === 'recover' ? 0.6 * (1 - Math.min(1, s.t / 0.8)) : sw * 0.5 - 0.3;
    s.parts.arm.rotation.x = arm;
    s.parts.fore.rotation.x = s.state === 'windup' ? -0.6 : -0.4;
    s.parts.skull.rotation.z = Math.sin(s.t * 3) * 0.12;
    s.g.position.y = s.state === 'guard' ? Math.max(0, Math.sin(s.t * 1.3)) * 0.02 : Math.abs(Math.sin(s.walk)) * 0.05;
    // A struck skeleton jolts.
    s.flash = Math.max(0, s.flash - dt);
    s.g.scale.setScalar(s.flash > 0 ? 1.07 : 1);
  }

  render(): void {
    // Chase camera: behind and above the hero, swinging round after them.
    const diff = Math.atan2(Math.sin(this.yaw - this.camYaw), Math.cos(this.yaw - this.camYaw));
    this.camYaw += diff * 0.12;
    const back = 4.6;
    const cx = this.heroPos.x - Math.sin(this.camYaw) * back;
    const cz = this.heroPos.y - Math.cos(this.camYaw) * back;
    this.camera.position.set(cx, 2.7 + (this.hurtT > 0 ? (Math.random() - 0.5) * 0.15 : 0), cz);
    this.camera.lookAt(this.heroPos.x + Math.sin(this.camYaw) * 2, 1.3, this.heroPos.y + Math.cos(this.camYaw) * 2);
    this.renderer.toneMappingExposure = 1.15;
    post(this.renderer).setMood(0, 0.4);
    post(this.renderer).render(this.scene, this.camera);
  }

  /** Testing helper: skeleton states and the hero's health. */
  debugState(): Record<string, unknown> {
    return { hp: this.hp, x: this.heroPos.x, z: this.heroPos.y, skels: this.skels.map((s) => `${s.state}:${s.hp}`), opened: this.opened, treasure: this.result.treasure };
  }

  /** Testing helper: stand the hero somewhere. */
  place(x: number, z: number, yaw: number): void {
    this.heroPos.set(x, z);
    this.yaw = yaw;
    this.camYaw = yaw;
  }
}

/** A round wooden buckler with an iron boss and rim, faced forward (+z). */
function shieldMesh(): THREE.Group {
  const g = new THREE.Group();
  const wood = new THREE.Mesh(new THREE.CylinderGeometry(0.3, 0.3, 0.04, 24), new THREE.MeshStandardMaterial({ color: 0x7a4f2a, roughness: 0.8 }));
  wood.rotation.x = Math.PI / 2;
  const iron = new THREE.MeshStandardMaterial({ color: 0x8c8f96, roughness: 0.35, metalness: 0.85 });
  const rim = new THREE.Mesh(new THREE.TorusGeometry(0.3, 0.018, 8, 32), iron);
  const boss = new THREE.Mesh(new THREE.SphereGeometry(0.07, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), iron);
  boss.rotation.x = Math.PI / 2;
  boss.position.z = 0.02;
  g.add(wood, rim, boss);
  return g;
}
