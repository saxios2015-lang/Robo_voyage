import * as THREE from 'three';
import { GLTFLoader, type GLTF } from 'three/addons/loaders/GLTFLoader.js';
import * as SkeletonUtils from 'three/addons/utils/SkeletonUtils.js';
import { COLOURS, toon } from './toon';

// Rigged, animated people built from Quaternius's CC0 kits (Universal Base Characters,
// Modular Character Outfits and the Universal Animation Library; see
// public/models/characters/LICENSE.md). Everyone is about 1.85 units tall and faces +Z;
// rotate the root to turn. A Person is usable at once: its model streams in and appears
// a moment later.

export type HairStyle = 'parted' | 'buzzed' | 'long' | 'buns' | 'none';

export interface Look {
  shirt: string;
  trousers?: string;
  hair: number;
  skin?: number;
  hat?: 'straw' | 'cap' | 'none';
  hatColour?: number;
  apron?: number;
  body?: 'male' | 'female';
  hairStyle?: HairStyle;
  /** No boots: bare feet and bare shins below the trousers. */
  barefoot?: boolean;
  beard?: boolean;
}

/** The player: red shirt, dark hair and a navy cap. */
/** The player, a shipwreck survivor: sun-bleached linen, bare feet, unkempt hair and beard. */
export const HERO_LOOK: Look = { shirt: '#e6dcc4', hair: 0x3a2414, hat: 'none', beard: true, hairStyle: 'long', barefoot: true };

/** Where the seat is, relative to a sitting person's root (feet on the floor). */
export const SIT_HIP = { y: 0.46, z: -0.34 };

const hex = (css: string): number => parseInt(css.replace('#', ''), 16);

/** Crew members who are women; everyone else in data/crew.ts is a man. */
const WOMEN = new Set(['mara', 'ines', 'wren', 'catarina', 'filipa']);

/** A hired hand's look from the crew data (css colours). */
export function crewLook(c: { id?: string; look: { shirt: string; hair: string; skin: string } }): Look {
  const female = !!c.id && WOMEN.has(c.id);
  const old = hex(c.look.hair) > 0xc00000; // white or fair hair
  return {
    shirt: c.look.shirt,
    hair: hex(c.look.hair),
    skin: hex(c.look.skin),
    hat: 'none',
    body: female ? 'female' : 'male',
    hairStyle: female ? (c.id === 'ines' ? 'long' : 'buns') : old ? 'buzzed' : 'parted',
    beard: !female && (old || c.id === 'bo'),
  };
}

// ------------------------------------------------------------------ assets

const BASE = 'models/characters/';
const loader = new GLTFLoader();
const files = new Map<string, Promise<GLTF>>();
const gltf = (name: string): Promise<GLTF> => {
  let p = files.get(name);
  if (!p) {
    p = loader.loadAsync(BASE + name);
    files.set(name, p);
  }
  return p;
};
const textures = new Map<string, THREE.Texture>();
const skinTexture = (name: string): THREE.Texture => {
  let t = textures.get(name);
  if (!t) {
    t = new THREE.TextureLoader().load(BASE + name);
    t.flipY = false;
    t.colorSpace = THREE.SRGBColorSpace;
    textures.set(name, t);
  }
  return t;
};

/** The animation clips, by the names the game uses. */
const CLIPS = {
  idle: 'Idle_Loop',
  walk: 'Walk_Loop',
  run: 'Jog_Fwd_Loop',
  sit: 'Sitting_Idle_Loop',
  sitTalk: 'Sitting_Talking_Loop',
  talk: 'Idle_Talking_Loop',
  arms: 'Idle_FoldArms_Loop',
  rail: 'Idle_Rail_Loop',
  dig: 'Fixing_Kneeling',
  crouch: 'Crouch_Idle_Loop',
  pick: 'PickUp_Table',
  cast: 'OverhandThrow',
  harvest: 'Farm_Harvest',
  chest: 'Chest_Open',
  yes: 'Yes',
} as const;
export type Pose = keyof typeof CLIPS;
/** Jog_Fwd_Loop covers about 5.4 units a second. */
const RUN_SPEED = 5.4;

let clipsP: Promise<Map<string, THREE.AnimationClip>> | null = null;
const clips = (): Promise<Map<string, THREE.AnimationClip>> => (clipsP ??= gltf('anims.glb').then((g) => new Map(g.animations.map((c) => [c.name, c]))));

/** Start fetching the shared files early so the first people appear quickly. */
export function preloadPeople(): Promise<unknown> {
  return Promise.all([clips(), gltf('body_male.glb'), gltf('body_female.glb'), gltf('outfit_male_peasant.glb'), gltf('outfit_female_peasant.glb')]);
}

/** Rebind a part's skinned meshes onto the body's bones (same skeleton, matched by name). */
function attachPart(body: THREE.Object3D, part: THREE.Object3D): void {
  const bones = new Map<string, THREE.Bone>();
  let host: THREE.Object3D = body;
  body.traverse((o) => {
    if ((o as THREE.Bone).isBone) bones.set(o.name, o as THREE.Bone);
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) host = o.parent ?? body;
  });
  const meshes: THREE.SkinnedMesh[] = [];
  part.traverse((o) => {
    if ((o as THREE.SkinnedMesh).isSkinnedMesh) meshes.push(o as THREE.SkinnedMesh);
  });
  for (const m of meshes) {
    const skel = new THREE.Skeleton(
      m.skeleton.bones.map((b) => bones.get(b.name) ?? b),
      m.skeleton.boneInverses,
    );
    host.add(m);
    m.bind(skel, m.bindMatrix);
  }
}

/** Blend matrix taking a skinned vertex from its geometry to world space in the current pose. */
function skinMatrix(m: THREE.SkinnedMesh, i: number, out: THREE.Matrix4): THREE.Matrix4 {
  const idx = m.geometry.getAttribute('skinIndex');
  const w = m.geometry.getAttribute('skinWeight');
  const acc = new THREE.Matrix4().set(0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0);
  const bm = new THREE.Matrix4();
  for (let k = 0; k < 4; k++) {
    const weight = w.getComponent(i, k);
    if (!weight) continue;
    const j = idx.getComponent(i, k);
    bm.multiplyMatrices(m.skeleton.bones[j].matrixWorld, m.skeleton.boneInverses[j]);
    for (let e = 0; e < 16; e++) acc.elements[e] += bm.elements[e] * weight;
  }
  // world = matrixWorld * bindMatrixInverse * blend * bindMatrix; bones are already in world space.
  return out.multiplyMatrices(acc, m.bindMatrix);
}

/**
 * The base body is complete under its clothes, and its skin pokes through them. Push
 * the skin that lies under cloth (cloth a little way out along its normal, or just
 * inside it) back below the cloth, so the outfit always wins without leaving holes.
 * Both are compared as posed by the shared skeleton, since the kits bind in different poses.
 */
const dressedBodies = new Map<string, THREE.BufferGeometry>();
function hideCoveredSkin(root: THREE.Object3D, cacheKey: string, barefoot = false): void {
  let body: THREE.SkinnedMesh | null = null;
  const cloth: THREE.Vector3[] = [];
  const clothes: THREE.SkinnedMesh[] = [];
  root.updateMatrixWorld(true);
  const M = new THREE.Matrix4();
  root.traverse((o) => {
    const m = o as THREE.SkinnedMesh;
    if (!m.isSkinnedMesh) return;
    const name = (m.material as THREE.Material).name;
    if (/Superhero/.test(name)) body = m;
    else if (/Peasant/.test(name)) clothes.push(m);
  });
  const b = body as THREE.SkinnedMesh | null;
  if (!b || !clothes.length) return;
  // The result depends only on the body and outfit, so work it out once per pair.
  const done = dressedBodies.get(cacheKey);
  if (done) {
    b.geometry = done;
    return;
  }
  for (const m of clothes) {
    // Sample the cloth surface every couple of centimetres (its triangles can be large).
    const pos = m.geometry.getAttribute('position');
    const idx = m.geometry.getIndex();
    const pts = Array.from({ length: pos.count }, (_, i) => new THREE.Vector3().fromBufferAttribute(pos, i).applyMatrix4(skinMatrix(m, i, M)));
    const tris = idx ? idx.count : pos.count;
    for (let t = 0; t < tris; t += 3) {
      const a = pts[idx ? idx.getX(t) : t],
        b = pts[idx ? idx.getX(t + 1) : t + 1],
        c = pts[idx ? idx.getX(t + 2) : t + 2];
      const steps = Math.min(12, Math.ceil(Math.max(a.distanceTo(b), b.distanceTo(c), c.distanceTo(a)) / 0.02));
      for (let i = 0; i <= steps; i++)
        for (let j = 0; j <= steps - i; j++) {
          const u = i / steps,
            v = j / steps;
          cloth.push(
            new THREE.Vector3()
              .addScaledVector(a, 1 - u - v)
              .addScaledVector(b, u)
              .addScaledVector(c, v),
          );
        }
    }
  }
  const CELL = 0.05;
  const grid = new Map<string, THREE.Vector3[]>();
  const key = (x: number, y: number, z: number) => `${x},${y},${z}`;
  for (const p of cloth) {
    const k = key(Math.floor(p.x / CELL), Math.floor(p.y / CELL), Math.floor(p.z / CELL));
    (grid.get(k) ?? grid.set(k, []).get(k)!).push(p);
  }
  // Fingers, neck and face are thin or bare: only ever nudge them.
  const thin = b.skeleton.bones.map((bone) => /hand|index|middle|ring|pinky|thumb|neck|Head/.test(bone.name));
  const geo = b.geometry.clone();
  const pos = geo.getAttribute('position') as THREE.BufferAttribute;
  const nor = geo.getAttribute('normal');
  const joints = geo.getAttribute('skinIndex');
  const weights = geo.getAttribute('skinWeight');
  const inv = new THREE.Matrix4();
  const nm = new THREE.Matrix3();
  const v = new THREE.Vector3();
  const n = new THREE.Vector3();
  const d = new THREE.Vector3();
  for (let i = 0; i < pos.count; i++) {
    let top = 0;
    for (let k = 1; k < 4; k++) if (weights.getComponent(i, k) > weights.getComponent(i, top)) top = k;
    const deep = thin[joints.getComponent(i, top)] ? 0.012 : 0.08;
    skinMatrix(b, i, M);
    v.fromBufferAttribute(pos, i).applyMatrix4(M);
    n.fromBufferAttribute(nor, i).applyMatrix3(nm.getNormalMatrix(M)).normalize();
    const cx = Math.floor(v.x / CELL),
      cy = Math.floor(v.y / CELL),
      cz = Math.floor(v.z / CELL);
    let deepest = Infinity;
    for (let dx = -2; dx <= 2; dx++)
      for (let dy = -2; dy <= 2; dy++)
        for (let dz = -2; dz <= 2; dz++) {
          for (const p of grid.get(key(cx + dx, cy + dy, cz + dz)) ?? []) {
            d.subVectors(p, v);
            const along = d.dot(n);
            if (along < -deep || along > 0.09) continue;
            if (d.lengthSq() - along * along < 0.03 * 0.03) deepest = Math.min(deepest, along);
          }
        }
    if (deepest === Infinity) continue;
    // Sink the skin to just under the cloth.
    v.addScaledVector(n, Math.max(-deep, Math.min(0, deepest) - 0.008)).applyMatrix4(inv.copy(M).invert());
    pos.setXYZ(i, v.x, v.y, v.z);
  }
  pos.needsUpdate = true;
  // Boots cover the feet completely; drop the bare feet so toes never poke out.
  const foot = b.skeleton.bones.map((bone) => /foot|ball/.test(bone.name));
  const index = geo.getIndex();
  if (index && !barefoot) {
    const footVert = (i: number) => {
      let top = 0;
      for (let k = 1; k < 4; k++) if (weights.getComponent(i, k) > weights.getComponent(i, top)) top = k;
      return foot[joints.getComponent(i, top)];
    };
    const keep: number[] = [];
    for (let t = 0; t < index.count; t += 3) {
      const a = index.getX(t),
        c = index.getX(t + 1),
        e = index.getX(t + 2);
      if (!(footVert(a) && footVert(c) && footVert(e))) keep.push(a, c, e);
    }
    geo.setIndex(keep);
  }
  b.geometry = geo;
  dressedBodies.set(cacheKey, geo);
}

/** One assembled character per body/outfit/hair combination; people clone it. */
const templates = new Map<string, Promise<THREE.Object3D>>();
function template(look: Look): Promise<THREE.Object3D> {
  const body = look.body ?? 'male';
  const outfit = 'peasant';
  const hair = look.hairStyle ?? (body === 'female' ? 'buns' : 'parted');
  const key = `${body}|${outfit}|${hair}|${look.beard ? 1 : 0}|${look.barefoot ? 1 : 0}`;
  let p = templates.get(key);
  if (!p) {
    const hairFile: Record<HairStyle, string | null> = {
      parted: 'hair_simpleparted.glb',
      buzzed: 'hair_buzzed.glb',
      long: 'hair_long.glb',
      buns: 'hair_buns.glb',
      none: null,
    };
    const parts = [`outfit_${body}_${outfit}.glb`, hairFile[hair], look.beard ? 'hair_beard.glb' : null].filter((f): f is string => !!f);
    p = Promise.all([gltf(`body_${body}.glb`), ...parts.map(gltf)]).then(([b, ...ps]) => {
      const root = SkeletonUtils.clone(b.scene);
      for (const part of ps) attachPart(root, SkeletonUtils.clone(part.scene));
      if (look.barefoot) {
        const boots: THREE.Object3D[] = [];
        root.traverse((o) => {
          if (/_Feet$/.test(o.name)) boots.push(o);
        });
        for (const o of boots) o.removeFromParent();
      }
      hideCoveredSkin(root, `${body}|${outfit}|${look.barefoot ? 'bare' : 'boots'}`, look.barefoot);
      // Drop the parts' own (now unused) armatures so animation binds to one set of bones.
      const extra: THREE.Object3D[] = [];
      const seen = new Set<string>();
      root.traverse((o) => {
        if (!(o as THREE.Bone).isBone || (o.parent && (o.parent as THREE.Bone).isBone)) return;
        if (seen.has(o.name)) extra.push(o);
        seen.add(o.name);
      });
      for (const o of extra) o.removeFromParent();
      return root;
    });
    templates.set(key, p);
  }
  return p;
}

// ------------------------------------------------------------------ props

function hatMesh(kind: 'straw' | 'cap', colour: number): THREE.Group {
  const g = new THREE.Group();
  const mat = toon(colour, { roughness: 0.95 });
  if (kind === 'straw') {
    const brim = new THREE.Mesh(new THREE.CylinderGeometry(0.27, 0.28, 0.015, 28), mat);
    const crown = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.12, 0.11, 18), mat);
    crown.position.y = 0.06;
    const band = new THREE.Mesh(new THREE.CylinderGeometry(0.121, 0.121, 0.025, 18), toon(0x5a3a22, { roughness: 0.8 }));
    band.position.y = 0.02;
    g.add(brim, crown, band);
  } else {
    const cap = new THREE.Mesh(new THREE.SphereGeometry(0.118, 20, 10, 0, Math.PI * 2, 0, Math.PI * 0.45), mat);
    cap.scale.set(1, 0.8, 1.08);
    const peak = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.11, 0.012, 16, 1, false, -Math.PI / 2, Math.PI), mat);
    peak.position.set(0, 0.0, 0.07);
    peak.rotation.x = 0.12;
    g.add(cap, peak);
  }
  g.traverse((o) => (o.castShadow = true));
  return g;
}

/** A hand trowel for digging in the sand, held in the right hand. */
/** An arming sword of about 1400: straight double-edged blade, cross guard, wheel pommel. Grip along +Y, blade down -Y. */
export function swordMesh(): THREE.Group {
  const g = new THREE.Group();
  const steel = toon(0xc9ccd2, { roughness: 0.25, metalness: 0.9 });
  const grip = new THREE.Mesh(new THREE.CylinderGeometry(0.012, 0.012, 0.07, 8), toon(0x3a2416, { roughness: 0.8 }));
  const pommel = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.012, 12), steel);
  pommel.rotation.z = Math.PI / 2;
  pommel.position.y = 0.04;
  const guard = new THREE.Mesh(new THREE.BoxGeometry(0.11, 0.012, 0.016), steel);
  guard.position.y = -0.04;
  const blade = new THREE.Mesh(new THREE.BoxGeometry(0.026, 0.3, 0.005), steel);
  blade.position.y = -0.195;
  const tip = new THREE.Mesh(new THREE.ConeGeometry(0.0185, 0.04, 4), steel);
  tip.rotation.x = Math.PI;
  tip.rotation.y = Math.PI / 4;
  tip.scale.set(1, 1, 0.27);
  tip.position.y = -0.365;
  g.add(grip, pommel, guard, blade, tip);
  // The hand bones are small: scale to a blade about 80 cm long against the body.
  g.scale.setScalar(2.2);
  return g;
}

function spadeMesh(): THREE.Group {
  const g = new THREE.Group();
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.018, 0.016, 0.13, 8), toon(0x8a6236, { roughness: 0.7 }));
  const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.006, 0.006, 0.06, 6), toon(0x6d6d70, { roughness: 0.4, metalness: 0.8 }));
  neck.position.y = -0.09;
  const blade = new THREE.Mesh(
    new THREE.SphereGeometry(0.06, 12, 8, 0, Math.PI, 0, Math.PI * 0.6),
    toon(0x7a7a7e, { roughness: 0.35, metalness: 0.85, side: THREE.DoubleSide }),
  );
  blade.scale.set(0.9, 1.9, 0.5);
  blade.rotation.x = Math.PI;
  blade.position.y = -0.12;
  g.add(handle, neck, blade);
  g.traverse((o) => (o.castShadow = true));
  return g;
}

/** A light fishing rod for the islands, held in the right hand. */
function rodMesh(): THREE.Group {
  const g = new THREE.Group();
  const handle = new THREE.Mesh(new THREE.CylinderGeometry(0.02, 0.02, 0.35, 8), toon(0xb08a5a, { roughness: 0.9 }));
  const blank = new THREE.Mesh(new THREE.CylinderGeometry(0.005, 0.014, 2.0, 6), toon(0x2a2a2a, { roughness: 0.35 }));
  blank.position.y = 1.15;
  const reel = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.035, 12), toon(0x9a9a9a, { roughness: 0.3, metalness: 0.8 }));
  reel.rotation.z = Math.PI / 2;
  reel.position.set(0.04, 0.05, 0);
  g.add(handle, blank, reel);
  g.traverse((o) => (o.castShadow = true));
  return g;
}

// ------------------------------------------------------------------ person

/** Bones that lean and arm IK rotate on top of the animation. */
const POSED_BONES = ['spine_01', 'spine_02', 'spine_03', 'upperarm_l', 'lowerarm_l', 'upperarm_r', 'lowerarm_r'];

const _v = new THREE.Vector3();
const _w = new THREE.Vector3();
const _q = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();

export class Person {
  readonly root = new THREE.Group();
  /** Fires once the model has loaded and is in the scene graph. */
  ready: Promise<void>;
  private model: THREE.Object3D | null = null;
  private mixer: THREE.AnimationMixer | null = null;
  private actions = new Map<Pose, THREE.AnimationAction>();
  private current: Pose | null = null;
  private bones = new Map<string, THREE.Bone>();
  /** Pose asked for since the last update (dig, crouch, sit...). */
  private want: Pose | null = null;
  /** The pose an NPC rests in when nothing else is going on. */
  private rest: Pose = 'idle';
  private lean = 0;
  private reach: Partial<Record<'left' | 'right', THREE.Vector3 | THREE.Object3D>> = {};
  /** How far each arm follows its reach rather than the clip, 0..1. */
  private reachWeight = { left: 1, right: 1 };
  private spade: THREE.Group | null = null;
  private rod: THREE.Group | null = null;
  private holding: 'spade' | 'rod' | null = null;
  private wielded: THREE.Group | null = null;
  private seated = false;
  /** The clip's pose for the bones that lean and IK bend each frame. */
  private basePose = new Map<THREE.Bone, THREE.Quaternion>();

  constructor(private look: Look) {
    this.ready = Promise.all([template(look), clips()]).then(([tpl, cl]) => this.build(tpl, cl));
  }

  private build(tpl: THREE.Object3D, cl: Map<string, THREE.AnimationClip>): void {
    const model = SkeletonUtils.clone(tpl);
    const look = this.look;
    const female = look.body === 'female';
    const shadows = this.root.userData.noShadow !== true;
    model.traverse((o) => {
      if ((o as THREE.Bone).isBone) this.bones.set(o.name, o as THREE.Bone);
      const m = o as THREE.SkinnedMesh;
      if (!m.isMesh) return;
      m.castShadow = shadows;
      m.receiveShadow = true;
      m.frustumCulled = false;
      const src = m.material as THREE.MeshStandardMaterial;
      const mat = src.clone();
      m.material = mat;
      const name = src.name;
      if (/Superhero/.test(name)) {
        // Skin: pick the lighter or darker texture, then nudge toward the asked-for tone.
        const tone = new THREE.Color(look.skin ?? COLOURS.skin);
        const hsl = tone.getHSL({ h: 0, s: 0, l: 0 });
        const dark = hsl.l < 0.5;
        mat.map = skinTexture(`skin_${female ? 'female' : 'male'}_${dark ? 'dark' : 'light'}.webp`);
        mat.color.setHSL(0.07, 0.15, dark ? 0.85 + (hsl.l - 0.35) : 0.9 + (hsl.l - 0.7) * 0.5);
      } else if (/Hair/.test(name)) {
        // The hair texture is a mid brown; tint it, lightening for fair or white hair.
        const c = new THREE.Color(look.hair);
        const l = c.getHSL({ h: 0, s: 0, l: 0 }).l;
        mat.color.copy(c).multiplyScalar(l > 0.6 ? 2.2 : 1.6);
        if (l > 0.6) mat.emissive.copy(c).multiplyScalar(0.12);
        mat.alphaTest = Math.max(mat.alphaTest, 0.4);
        mat.transparent = false;
      } else if (/Peasant/.test(name)) {
        mat.vertexColors = false;
        // One outfit texture, washed toward the shirt colour so people look different.
        mat.color.set(0xffffff).lerp(new THREE.Color(look.shirt), 0.6).multiplyScalar(1.2);
      }
    });
    this.model = model;
    this.root.add(model);

    const head = this.bones.get('Head');
    if (head && look.hat && look.hat !== 'none') {
      // Place the hat in the bind pose, then let the head carry it.
      model.updateMatrixWorld(true);
      const top = head.getWorldPosition(new THREE.Vector3());
      const hat = hatMesh(look.hat, look.hatColour ?? 0xc8b07a);
      this.root.add(hat);
      this.root.updateMatrixWorld(true);
      hat.position.copy(this.root.worldToLocal(top)).add(new THREE.Vector3(0, look.hat === 'straw' ? 0.19 : 0.16, look.hat === 'straw' ? -0.01 : 0.01));
      hat.updateMatrixWorld(true);
      head.attach(hat);
    }

    this.mixer = new THREE.AnimationMixer(model);
    for (const [pose, clipName] of Object.entries(CLIPS) as [Pose, string][]) {
      const clip = cl.get(clipName);
      if (!clip) continue;
      const a = this.mixer.clipAction(clip);
      if (pose === 'cast' || pose === 'pick' || pose === 'chest' || pose === 'yes') {
        a.setLoop(THREE.LoopOnce, 1);
        a.clampWhenFinished = true;
      }
      this.actions.set(pose, a);
    }
    this.play(this.seated ? 'sit' : this.rest, 0);
  }

  /** Cross-fade to a pose. */
  play(pose: Pose, fade = 0.25): void {
    if (pose === this.current) {
      const a = this.actions.get(pose);
      if (a && (a.isRunning() || a.loop !== THREE.LoopOnce)) return;
    }
    const next = this.actions.get(pose);
    if (!next) return;
    const prev = this.current ? this.actions.get(this.current) : null;
    next.reset().setEffectiveWeight(1).play();
    if (prev && prev !== next && fade > 0) next.crossFadeFrom(prev, fade, true);
    else if (prev && prev !== next) prev.stop();
    this.current = pose;
  }

  /** The pose this person returns to when idle (e.g. 'arms' for a shipwright). */
  setRest(pose: Pose): void {
    this.rest = pose;
  }

  /** Walk or run while `moving` at `speed` units a second, otherwise the rest pose. */
  update(dt: number, moving: boolean, _t = 0, speed = RUN_SPEED): void {
    if (!this.mixer) return;
    const want = this.want;
    this.want = null;
    let pose: Pose;
    if (moving) pose = speed > 2.5 ? 'run' : 'walk';
    else if (want) pose = want;
    else if (this.seated) pose = 'sit';
    else if (this.holding === 'rod') pose = 'rail';
    else pose = this.rest;
    // Let one-off moves (a cast, a cheer) finish unless the person walks off.
    const cur = this.current ? this.actions.get(this.current) : null;
    if (!moving && cur && cur.loop === THREE.LoopOnce && cur.isRunning()) pose = this.current!;
    this.play(pose, pose === 'run' || this.current === 'run' ? 0.15 : 0.3);
    const a = this.actions.get(pose);
    if (a) a.timeScale = pose === 'run' ? speed / RUN_SPEED : pose === 'walk' ? speed / 1.0 : 1;
    if (this.spade) this.spade.visible = this.holding === 'spade';
    // The mixer only writes a bone when its animated value changes, so a held pose would
    // keep last frame's lean and IK and they would pile up (the body spun round). Put the
    // clip's pose back first, let the mixer run, then remember it before bending.
    for (const [bone, q] of this.basePose) bone.quaternion.copy(q);
    this.mixer.update(dt);
    for (const name of POSED_BONES) {
      const bone = this.bones.get(name);
      if (!bone) continue;
      let q = this.basePose.get(bone);
      if (!q) this.basePose.set(bone, (q = new THREE.Quaternion()));
      q.copy(bone.quaternion);
    }
    this.applyLean();
    this.applyReach();
  }

  /** Dig with a spade (call every frame while digging). */
  dig(_t?: number): void {
    this.want = 'dig';
    this.hold('spade');
  }

  /** Crouch toward the ground (picking up clams). */
  crouch(amount: number): void {
    if (amount > 0.05) this.want = 'crouch';
  }

  /** Seated on a thwart; `lean` (radians, + forward) bends the back with the stroke. */
  sit(lean = 0): void {
    this.seated = true;
    this.lean = lean;
  }

  /** Stand up again after sit(). */
  stand(): void {
    this.seated = false;
    this.lean = 0;
    this.reach = {};
  }

  /**
   * Keep a hand on a point: a world position, or an object whose world position is read
   * each frame after the animation runs (an oar grip). null lets the clip drive the arm.
   * `weight` below 1 blends between the two, to raise or lower the arm smoothly.
   */
  reachFor(side: 'left' | 'right', target: THREE.Vector3 | THREE.Object3D | null, weight = 1): void {
    this.reachWeight[side] = weight;
    if (target) this.reach[side] = target;
    else delete this.reach[side];
  }

  /** Where a hand's grip is now, in the world (roughly there while the model loads). */
  handAt(side: 'left' | 'right', out: THREE.Vector3): THREE.Vector3 {
    this.root.updateMatrixWorld(true);
    const s = side === 'left' ? 'l' : 'r';
    const palm = this.bones.get(`middle_01_${s}`) ?? this.bones.get(`hand_${s}`);
    return palm ? palm.getWorldPosition(out) : this.root.localToWorld(out.set(side === 'left' ? 0.3 : -0.3, 0.9, 0.1));
  }

  /** Is a job under way that takes both hands? */
  get handsFull(): boolean {
    return this.holding === 'rod' || this.current === 'dig' || (this.current === 'chest' && !!this.actions.get('chest')?.isRunning());
  }

  /** Cast and hold a rod (island fishing), or put it away. */
  fish(on: boolean): void {
    if (on) {
      this.hold('rod');
      this.play('cast', 0.15);
    } else this.hold(null);
  }

  /** Put a prop in the right hand (a sword), or null to put it away. Call once the model is ready. */
  wield(prop: THREE.Group | null): void {
    this.wielded?.parent?.removeFromParent();
    this.wielded = prop ? this.toHand(prop, 'hand_r', new THREE.Euler(0, 0, 0)) : null;
  }

  /** Play a one-off gesture such as 'chest' or 'yes'. */
  gesture(pose: Pose): void {
    this.play(pose, 0.15);
  }

  private hold(what: 'spade' | 'rod' | null): void {
    if (what === 'spade' && this.holding !== 'spade') {
      if (this.holding !== 'rod') this.holding = 'spade';
      if (!this.spade) this.spade = this.toHand(spadeMesh(), 'hand_r', new THREE.Euler(0, 0, 0));
    }
    if (what === 'rod') {
      this.holding = 'rod';
      if (!this.rod) this.rod = this.toHand(rodMesh(), 'hand_r', new THREE.Euler(0, 0, 0));
      this.rod.visible = true;
      if (this.spade) this.spade.visible = false;
    }
    if (what === null) {
      if (this.holding === 'rod' && this.rod) this.rod.visible = false;
      this.holding = null;
    }
  }

  /**
   * Parent a prop to a hand bone. The prop's +Y runs along the grip; it is aligned with the
   * hand's palm in the bind pose.
   */
  private toHand(prop: THREE.Group, boneName: string, extra: THREE.Euler): THREE.Group {
    const hand = this.bones.get(boneName);
    if (!hand) return prop;
    const wrapper = new THREE.Group();
    wrapper.add(prop);
    prop.rotation.copy(extra);
    hand.add(wrapper);
    // Grip axis: across the palm, from the index knuckle toward the pinky knuckle.
    const idx = this.bones.get(boneName.replace('hand', 'index_01'));
    const pinky = this.bones.get(boneName.replace('hand', 'pinky_01'));
    const mid = this.bones.get(boneName.replace('hand', 'middle_01'));
    if (idx && pinky && mid) {
      const across = pinky.position.clone().sub(idx.position).normalize();
      const fwd = mid.position.clone().normalize();
      // Centre the grip in the curled fingers: past the knuckles and toward the palm.
      const palmN = new THREE.Vector3().crossVectors(fwd, across).normalize();
      wrapper.position
        .copy(mid.position)
        .multiplyScalar(1.15)
        .addScaledVector(palmN, boneName.endsWith('_r') ? -0.03 : 0.03);
      const m = new THREE.Matrix4().makeBasis(new THREE.Vector3().crossVectors(across.clone().negate(), fwd).normalize(), across.clone().negate(), fwd);
      wrapper.quaternion.setFromRotationMatrix(m);
    }
    return prop;
  }

  /** Bend the back forward or back by this.lean, spread over the spine. */
  private applyLean(): void {
    if (!this.lean || !this.model) return;
    this.root.updateMatrixWorld(true);
    const axis = _v.set(1, 0, 0).transformDirection(this.root.matrixWorld);
    for (const name of ['spine_01', 'spine_02', 'spine_03']) {
      const b = this.bones.get(name);
      if (!b || !b.parent) continue;
      // World-space rotation about the person's left-right axis, applied in the bone's frame.
      b.parent.getWorldQuaternion(_q);
      const localAxis = _w.copy(axis).applyQuaternion(_q.invert()).normalize();
      _q2.setFromAxisAngle(localAxis, this.lean / 3);
      b.quaternion.premultiply(_q2);
    }
  }

  /** Two-bone IK: aim upper and lower arm so the hand lands on the target. */
  private applyReach(): void {
    if (!this.model || (!this.reach.left && !this.reach.right)) return;
    this.model.updateMatrixWorld(true);
    for (const side of ['left', 'right'] as const) {
      const goal = this.reach[side];
      if (!goal) continue;
      const target = (goal as THREE.Object3D).isObject3D ? (goal as THREE.Object3D).getWorldPosition(new THREE.Vector3()) : (goal as THREE.Vector3);
      const s = side === 'left' ? 'l' : 'r';
      const upper = this.bones.get(`upperarm_${s}`);
      const lower = this.bones.get(`lowerarm_${s}`);
      const hand = this.bones.get(`hand_${s}`);
      if (!upper || !lower || !hand) continue;
      const clipUpper = upper.quaternion.clone();
      const clipLower = lower.quaternion.clone();
      const S = upper.getWorldPosition(new THREE.Vector3());
      const E = lower.getWorldPosition(new THREE.Vector3());
      const H = hand.getWorldPosition(new THREE.Vector3());
      const a = S.distanceTo(E);
      const b = E.distanceTo(H);
      const toT = target.clone().sub(S);
      const d = Math.min(Math.max(toT.length(), Math.abs(a - b) + 1e-3), a + b - 1e-3);
      const dir = toT.normalize();
      // Elbows bend outward and down.
      this.root.updateMatrixWorld(true);
      const out = new THREE.Vector3(side === 'left' ? 1 : -1, -0.6, -0.2).transformDirection(this.root.matrixWorld);
      const pole = out.sub(dir.clone().multiplyScalar(out.dot(dir))).normalize();
      const cosA = (a * a + d * d - b * b) / (2 * a * d);
      const elbow = S.clone()
        .addScaledVector(dir, a * cosA)
        .addScaledVector(pole, a * Math.sqrt(Math.max(0, 1 - cosA * cosA)));
      this.aimBone(upper, E, elbow);
      upper.updateMatrixWorld(true);
      const E2 = lower.getWorldPosition(new THREE.Vector3());
      const H2 = hand.getWorldPosition(new THREE.Vector3());
      this.aimBone(lower, H2, S.clone().addScaledVector(dir, d), E2);
      const w = this.reachWeight[side];
      if (w < 1) {
        upper.quaternion.copy(clipUpper.slerp(upper.quaternion, w));
        lower.quaternion.copy(clipLower.slerp(lower.quaternion, w));
        upper.updateMatrixWorld(true);
      }
      lower.updateMatrixWorld(true);
    }
  }

  /** Rotate `bone` so that the point `from` (world, on its chain) swings to `to`. */
  private aimBone(bone: THREE.Bone, from: THREE.Vector3, to: THREE.Vector3, pivot?: THREE.Vector3): void {
    const p = pivot ?? bone.getWorldPosition(new THREE.Vector3());
    const v1 = from.clone().sub(p).normalize();
    const v2 = to.clone().sub(p).normalize();
    const rot = new THREE.Quaternion().setFromUnitVectors(v1, v2);
    const world = bone.getWorldQuaternion(new THREE.Quaternion());
    const parentQ = bone.parent!.getWorldQuaternion(new THREE.Quaternion());
    bone.quaternion.copy(parentQ.invert().multiply(rot.multiply(world)));
  }
}

// Start fetching the shared files as soon as the game loads.
void preloadPeople();
