import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { COLOURS, grainTexture, inked, toon, woodTexture } from './toon';
import type { IslandData } from '../data/islands';

// Sea legs are authored in the 2D map units of src/data (px, y grows south).
// The 3D world uses x = px * S, z = py * S.
export const S = 0.25;
/** Island map tile size in world units. */
export const ISLE_TILE = 6;

/** Physically based daytime sky, also used to light the scene (environment map). */
export function sky(scene: THREE.Scene, renderer: THREE.WebGLRenderer, sunDir: THREE.Vector3): Sky {
  const s = new Sky();
  s.scale.setScalar(10000);
  const u = s.material.uniforms;
  u.turbidity.value = 3.5;
  u.rayleigh.value = 1.4;
  u.mieCoefficient.value = 0.004;
  u.mieDirectionalG.value = 0.85;
  u.sunPosition.value.copy(sunDir);
  scene.add(s);

  // Bake the sky into an environment map so wood, skin and rock pick up its light.
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new THREE.Scene();
  const envSky = new Sky();
  envSky.scale.setScalar(10000);
  const eu = envSky.material.uniforms;
  for (const k of ['turbidity', 'rayleigh', 'mieCoefficient', 'mieDirectionalG'] as const) eu[k].value = u[k].value;
  eu.sunPosition.value.copy(sunDir);
  envScene.add(envSky);
  scene.environment = pmrem.fromScene(envScene, 0.02).texture;
  scene.environmentIntensity = 0.7;
  pmrem.dispose();
  return s;
}

/** Soft, sunlit cumulus as camera-facing sprites far out on the horizon. */
export function clouds(): THREE.Group {
  const c = document.createElement('canvas');
  c.width = 256;
  c.height = 128;
  const ctx = c.getContext('2d')!;
  let seed = 7;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 26; i++) {
    const x = 40 + rnd() * 176;
    const y = 50 + rnd() * 40 - Math.abs(x - 128) * 0.15;
    const r = 18 + rnd() * 26;
    const g = ctx.createRadialGradient(x, y - r * 0.3, r * 0.1, x, y, r);
    g.addColorStop(0, 'rgba(255,255,255,0.95)');
    g.addColorStop(0.6, 'rgba(240,244,248,0.6)');
    g.addColorStop(1, 'rgba(220,228,236,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 256, 128);
  }
  // Flat, slightly grey base.
  const base = ctx.createLinearGradient(0, 70, 0, 110);
  base.addColorStop(0, 'rgba(0,0,0,0)');
  base.addColorStop(1, 'rgba(150,165,185,0.35)');
  ctx.globalCompositeOperation = 'source-atop';
  ctx.fillStyle = base;
  ctx.fillRect(0, 0, 256, 128);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const g = new THREE.Group();
  for (let i = 0; i < 18; i++) {
    const m = new THREE.SpriteMaterial({ map: tex, fog: false, depthWrite: false, transparent: true, opacity: 0.85 });
    const sp = new THREE.Sprite(m);
    const a = (i / 18) * Math.PI * 2 + rnd() * 0.3;
    const d = 1300 + rnd() * 500;
    sp.position.set(Math.cos(a) * d, 90 + rnd() * 160, Math.sin(a) * d);
    const w = 260 + rnd() * 300;
    sp.scale.set(w, w * 0.4, 1);
    g.add(sp);
  }
  return g;
}

/** A weathered sea rock: noisy icosphere, darker and wet near the waterline, with a foam ring. */
export function rock(r: number, seed: number, withFoam = true): THREE.Group {
  const g = new THREE.Group();
  const geo = new THREE.IcosahedronGeometry(r, 3);
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  const colours: number[] = [];
  const dark = new THREE.Color(0x2e2c2a);
  const mid = new THREE.Color(COLOURS.rock);
  const light = new THREE.Color(0x9a948a);
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    const n = Math.sin(v.x * 2.1 + seed) * Math.cos(v.z * 1.7 - seed) * 0.18 + Math.sin(v.y * 4.3 + v.x * 3.1 + seed * 2) * 0.07;
    v.multiplyScalar(1 + n);
    v.y *= v.y > 0 ? 1.15 : 0.6;
    p.setXYZ(i, v.x, v.y, v.z);
    const h = (v.y / r + 0.3) * 1.4;
    const c = h < 0.25 ? dark : mid.clone().lerp(light, Math.min(1, Math.max(0, h - 0.4)));
    colours.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geo.computeVertexNormals();
  const mat = new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.9, map: grainTexture('#8a8680', 40, 'rock') });
  const m = inked(geo, mat);
  m.rotation.y = seed;
  g.add(m);
  if (withFoam) {
    const ring = new THREE.Mesh(
      new THREE.RingGeometry(r * 0.95, r * 1.5, 32),
      new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, depthWrite: false }),
    );
    ring.rotation.x = -Math.PI / 2;
    ring.position.y = 0.15;
    ring.name = 'foam';
    g.add(ring);
  }
  return g;
}

/** A cluster of jagged rock spikes breaking the surface. r is the hit radius in world units. */
export function spikes(r: number, seed: number): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshStandardMaterial({ color: 0x3b3835, roughness: 0.85, map: grainTexture('#6f6a64', 40, 'rock') });
  const n = 3 + (seed % 3);
  for (let i = 0; i < n; i++) {
    const h = r * (2.2 + ((seed * 7 + i * 13) % 10) / 6);
    const geo = new THREE.ConeGeometry(r * (0.28 + (i % 2) * 0.12), h, 5, 1);
    const m = inked(geo, mat);
    const a = (i / n) * Math.PI * 2 + seed;
    const d = i === 0 ? 0 : r * 0.55;
    m.position.set(Math.cos(a) * d, h / 2 - 0.6, Math.sin(a) * d);
    m.rotation.set(Math.sin(seed + i) * 0.25, a, Math.cos(seed * 2 + i) * 0.25);
    g.add(m);
  }
  const ring = new THREE.Mesh(
    new THREE.RingGeometry(r * 0.8, r * 1.5, 24),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.5, depthWrite: false }),
  );
  ring.rotation.x = -Math.PI / 2;
  ring.position.y = 0.15;
  ring.name = 'foam';
  g.add(ring);
  return g;
}

/** A tall, craggy cliff face running north-south. Its face is at local x = 0 and it grows toward +x. */
export function cliffWall(length: number, seed: number): THREE.Group {
  const g = new THREE.Group();
  const step = 7;
  for (let z = 0, i = 0; z <= length; z += step, i++) {
    const r = 7 + ((i * 37 + seed) % 5);
    const m = rock(r, seed + i, false);
    m.scale.set(1, 2.6 + ((i * 17) % 7) / 4, 1);
    m.position.set(r * 0.8, -2, z);
    g.add(m);
    const back = rock(r * 1.4, seed + i + 99, false);
    back.scale.set(1, 3.4 + ((i * 11) % 5) / 3, 1);
    back.position.set(r * 2.4, -2, z + step / 2);
    g.add(back);
  }
  const foam = new THREE.Mesh(
    new THREE.PlaneGeometry(3, length + 10),
    new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, depthWrite: false }),
  );
  foam.rotation.x = -Math.PI / 2;
  foam.position.set(0.5, 0.15, length / 2);
  g.add(foam);
  return g;
}

/** A small iron-bound chest wedged in the rocks, with a pulsing gold glint. */
export function wedgedChest(): THREE.Group {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x6b4423, roughness: 0.8, map: woodTexture() });
  const iron = new THREE.MeshStandardMaterial({ color: 0x2a2a2a, metalness: 0.8, roughness: 0.4 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xffc94a, metalness: 1, roughness: 0.25, emissive: 0x8a5a00, emissiveIntensity: 0.6 });
  const box = inked(new THREE.BoxGeometry(1.6, 1, 1.1), wood);
  box.position.y = 0.5;
  g.add(box);
  const lid = inked(new THREE.CylinderGeometry(0.55, 0.55, 1.6, 12, 1, false, 0, Math.PI), wood);
  lid.rotation.z = Math.PI / 2;
  lid.position.y = 1;
  g.add(lid);
  for (const x of [-0.6, 0.6]) {
    const band = new THREE.Mesh(new THREE.BoxGeometry(0.12, 1.05, 1.15), iron);
    band.position.set(x, 0.52, 0);
    g.add(band);
  }
  const coins = new THREE.Mesh(new THREE.SphereGeometry(0.5, 12, 8, 0, Math.PI * 2, 0, Math.PI / 2), gold);
  coins.position.set(0, 1.0, 0.1);
  coins.scale.set(1.2, 0.5, 0.8);
  g.add(coins);
  const glint = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xffe08a, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
  glint.position.y = 1.6;
  glint.scale.setScalar(3);
  glint.name = 'glint';
  g.add(glint);
  const light = new THREE.PointLight(0xffc860, 6, 18, 1.5);
  light.position.y = 2;
  light.name = 'glintLight';
  g.add(light);
  return g;
}

/**
 * The wrecked ship, about 1400: a broad-beamed cog listing hard and going down
 * by the stern, with a snapped mast, torn sail and trailing rigging. Local +z is
 * the stern. Its waterline is y = 0 before it starts to sink.
 */
export function shipwreck(): THREE.Group {
  const g = new THREE.Group();
  const hullWood = new THREE.MeshStandardMaterial({ color: 0x5a3b22, roughness: 0.85, map: woodTexture('#5e3d22', 14, 'wreck') });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2c1c10, roughness: 0.9 });
  const sailMat = new THREE.MeshStandardMaterial({ color: 0xd8cbb0, roughness: 1, side: THREE.DoubleSide });
  // Hull: a lathed bowl, stretched long and lifted at both ends like a cog.
  const pts: THREE.Vector2[] = [];
  for (let i = 0; i <= 10; i++) {
    const t = i / 10;
    pts.push(new THREE.Vector2(Math.sin(t * Math.PI * 0.5) * 5.2 + 0.01, -3.6 + t * 7));
  }
  const hullGeo = new THREE.LatheGeometry(pts, 28);
  const p = hullGeo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const z = p.getZ(i);
    const y = p.getY(i);
    p.setZ(i, z * 3.2);
    p.setY(i, y + Math.pow(Math.abs(z * 3.2) / 16, 2) * 2.4);
  }
  hullGeo.computeVertexNormals();
  const hull = inked(hullGeo, new THREE.MeshStandardMaterial({ color: 0x5a3b22, roughness: 0.85, map: hullWood.map, side: THREE.DoubleSide }));
  g.add(hull);
  // Deck, castles fore and aft.
  const deck = inked(new THREE.BoxGeometry(9, 0.4, 28), hullWood);
  deck.position.y = 2.6;
  g.add(deck);
  const aft = inked(new THREE.BoxGeometry(8.6, 3, 6), hullWood);
  aft.position.set(0, 4.2, 11);
  g.add(aft);
  const fore = inked(new THREE.BoxGeometry(7, 2.4, 4.5), hullWood);
  fore.position.set(0, 3.9, -12.5);
  g.add(fore);
  // Snapped mast and a yard hanging askew with the torn sail.
  const mast = inked(new THREE.CylinderGeometry(0.45, 0.6, 13, 10), dark);
  mast.position.set(0, 9, -1);
  g.add(mast);
  const top = inked(new THREE.CylinderGeometry(0.35, 0.45, 9, 10), dark);
  top.position.set(4.5, 6.5, 3);
  top.rotation.set(0.3, 0, 1.15);
  g.add(top);
  const yard = inked(new THREE.CylinderGeometry(0.22, 0.22, 12, 8), dark);
  yard.position.set(0, 13.5, -1);
  yard.rotation.set(0, 0.3, Math.PI / 2 - 0.35);
  g.add(yard);
  const sailGeo = new THREE.PlaneGeometry(10, 8, 10, 8);
  const sp = sailGeo.attributes.position;
  for (let i = 0; i < sp.count; i++) {
    const x = sp.getX(i);
    const y = sp.getY(i);
    sp.setZ(i, Math.sin(x * 0.5) * 0.8 + Math.sin(y * 0.7 + x) * 0.4);
    // Ragged lower edge.
    if (y < -3) sp.setY(i, y + Math.abs(Math.sin(x * 2.3)) * 2.5);
  }
  sailGeo.computeVertexNormals();
  const sail = new THREE.Mesh(sailGeo, sailMat);
  sail.position.set(0.4, 9.6, -0.4);
  sail.rotation.set(0.15, 0.3, -0.35);
  sail.castShadow = true;
  g.add(sail);
  // A few lines of rigging trailing into the sea.
  const lineMat = new THREE.LineBasicMaterial({ color: 0x2a2018 });
  for (const [x, z] of [[4, -6], [-4.5, 3], [3.5, 8]]) {
    const geo = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(0, 14, -1), new THREE.Vector3(x * 0.8, 6, z * 0.8), new THREE.Vector3(x * 1.4, -1, z * 1.3)]);
    g.add(new THREE.Line(geo, lineMat));
  }
  g.name = 'wreck';
  return g;
}

/** One piece of floating wreckage: a plank, a barrel, a crate or a spar. */
export function flotsam(kind: number): THREE.Mesh {
  const wood = new THREE.MeshStandardMaterial({ color: 0x6b4a2c, roughness: 0.9, map: woodTexture('#6b4a2c', 4, 'flotsam') });
  let m: THREE.Mesh;
  if (kind === 0) m = inked(new THREE.BoxGeometry(0.5, 0.14, 3 + Math.random() * 2), wood);
  else if (kind === 1) {
    m = inked(new THREE.CylinderGeometry(0.55, 0.55, 1.3, 12), wood);
    m.rotation.z = Math.PI / 2;
  } else if (kind === 2) m = inked(new THREE.BoxGeometry(1.1, 0.9, 1.1), wood);
  else {
    m = inked(new THREE.CylinderGeometry(0.14, 0.18, 6, 6), new THREE.MeshStandardMaterial({ color: 0x2c1c10, roughness: 0.9 }));
    m.rotation.z = Math.PI / 2;
  }
  return m;
}

// ------------------------------------------------------------------ island

function frondTexture(): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = 64;
  c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.strokeStyle = '#5b4a2a';
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.moveTo(32, 0);
  ctx.lineTo(32, 256);
  ctx.stroke();
  for (let y = 6; y < 250; y += 5) {
    const len = 30 * Math.sin((y / 256) * Math.PI) + 2;
    for (const s of [-1, 1]) {
      ctx.strokeStyle = `hsl(${95 + (y % 13)}, ${45 + (y % 7)}%, ${24 + (y % 11)}%)`;
      ctx.lineWidth = 2.4;
      ctx.beginPath();
      ctx.moveTo(32, y);
      ctx.quadraticCurveTo(32 + s * len * 0.6, y + 4, 32 + s * len, y + 14);
      ctx.stroke();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

let frondMat: THREE.MeshStandardMaterial | null = null;

function palm(seed: number): THREE.Group {
  const g = new THREE.Group();
  const lean = 0.15 + (seed % 5) * 0.05;
  const pts: THREE.Vector3[] = [];
  for (let i = 0; i <= 8; i++) {
    const t = i / 8;
    pts.push(new THREE.Vector3(Math.sin(t * 1.2) * lean * 4, t * 6.2, 0));
  }
  const curve = new THREE.CatmullRomCurve3(pts);
  const trunkTex = woodTexture('#7d6650', 14, 'palm');
  const trunk = inked(new THREE.TubeGeometry(curve, 20, 0.22, 10, false), toon(0xffffff, { map: trunkTex, roughness: 0.95 }));
  g.add(trunk);
  const top = pts[pts.length - 1];
  frondMat ??= new THREE.MeshStandardMaterial({ map: frondTexture(), alphaTest: 0.4, side: THREE.DoubleSide, roughness: 0.8 });
  for (let k = 0; k < 9; k++) {
    // Each frond: a long strip bent down under its own weight.
    const geo = new THREE.PlaneGeometry(1.1, 3.6, 1, 8);
    geo.translate(0, 1.8, 0);
    const pos = geo.attributes.position;
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i);
      pos.setZ(i, -((y / 3.6) ** 2) * 1.9);
      pos.setX(i, pos.getX(i) * (1 - (y / 3.6) * 0.3));
    }
    geo.computeVertexNormals();
    const f = new THREE.Mesh(geo, frondMat);
    f.castShadow = true;
    f.position.copy(top);
    f.rotation.order = 'YXZ';
    f.rotation.y = (k / 9) * Math.PI * 2 + seed;
    f.rotation.x = -1.0 - (k % 3) * 0.15;
    g.add(f);
  }
  for (let i = 0; i < 3; i++) {
    const nut = inked(new THREE.SphereGeometry(0.17, 8, 6), toon(0x4a3a22, { roughness: 0.7 }));
    nut.position.set(top.x + Math.cos(i * 2.1) * 0.25, top.y - 0.25, Math.sin(i * 2.1) * 0.25);
    g.add(nut);
  }
  return g;
}

/** A northern pine: a straight trunk and tiers of dark needles, snow on the tops of a few. */
function pine(seed: number): THREE.Group {
  const g = new THREE.Group();
  const h = 6.5 + (seed % 7) * 0.45;
  const trunk = inked(new THREE.CylinderGeometry(0.16, 0.3, h, 8), toon(0xffffff, { map: woodTexture('#5a4030', 10, 'pine'), roughness: 0.95 }));
  trunk.position.y = h / 2;
  g.add(trunk);
  const needles = toon(0x2c4a30, { roughness: 0.85 });
  const snowy = toon(0xe8eef0, { roughness: 0.7 });
  const tiers = 5;
  for (let i = 0; i < tiers; i++) {
    const k = i / (tiers - 1);
    const r = 2.1 * (1 - k * 0.75);
    const cone = inked(new THREE.ConeGeometry(r, 2.2, 9), needles);
    cone.position.y = h * 0.32 + k * h * 0.62;
    cone.rotation.y = seed + i;
    g.add(cone);
    if ((seed + i) % 3 === 0) {
      const cap = inked(new THREE.ConeGeometry(r * 0.72, 0.7, 9), snowy);
      cap.position.y = cone.position.y + 0.62;
      g.add(cap);
    }
  }
  return g;
}

function hut(width: number): THREE.Group {
  const g = new THREE.Group();
  const planks = woodTexture('#8b6a48', 8, 'hut');
  const walls = inked(new THREE.BoxGeometry(width, 2.4, 3), toon(0xffffff, { map: planks, roughness: 0.9 }));
  walls.position.y = 1.2;
  const thatch = grainTexture('#b39a62', 60, 'thatch');
  // A pitched roof: a triangular prism along the length of the hut, overhanging a little.
  const tri = new THREE.Shape();
  tri.moveTo(-1.9, 0);
  tri.lineTo(1.9, 0);
  tri.lineTo(0, 1.6);
  tri.lineTo(-1.9, 0);
  const roofGeo = new THREE.ExtrudeGeometry(tri, { depth: width + 0.6, bevelEnabled: false });
  roofGeo.translate(0, 0, -(width + 0.6) / 2);
  roofGeo.rotateY(Math.PI / 2);
  const roof = inked(roofGeo, toon(0xffffff, { map: thatch, roughness: 1 }));
  roof.position.y = 2.4;
  const door = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.7), toon(0x2a1c10, { roughness: 0.9 }));
  door.position.set(width / 2 - 0.8, 0.85, 1.51);
  g.add(walls, roof, door);
  return g;
}

function landAt(isle: IslandData, c: number, r: number): number {
  const ch = isle.map[r]?.[c];
  return ch && ch !== '~' && ch !== '=' ? 1 : 0;
}

function grassAt(isle: IslandData, c: number, r: number): number {
  const ch = isle.map[r]?.[c];
  return ch && ch !== '~' && ch !== '.' && ch !== '=' ? 1 : 0;
}

/** A map mask sampled smoothly between tile centres (bilinear), so slopes have no steps. */
function smoothMask(isle: IslandData, fn: (isle: IslandData, c: number, r: number) => number, x: number, z: number): number {
  const fx = x - 0.5;
  const fz = z - 0.5;
  const c = Math.floor(fx);
  const r = Math.floor(fz);
  const tx = fx - c;
  const tz = fz - r;
  const a = fn(isle, c, r) * (1 - tx) + fn(isle, c + 1, r) * tx;
  const b = fn(isle, c, r + 1) * (1 - tx) + fn(isle, c + 1, r + 1) * tx;
  return a * (1 - tz) + b * tz;
}

/** Ground height at a point in island-local world units, from a soft blur of the land mask. */
function islandHeightInfo(isle: IslandData, wx: number, wz: number): { y: number; m: number; gm: number } {
  const x = wx / ISLE_TILE;
  const z = wz / ISLE_TILE;
  let m = 0;
  let gm = 0;
  let n = 0;
  for (let dz = -0.75; dz <= 0.75; dz += 0.375) {
    for (let dx = -0.75; dx <= 0.75; dx += 0.375) {
      m += smoothMask(isle, landAt, x + dx, z + dz);
      gm += smoothMask(isle, grassAt, x + dx, z + dz);
      n++;
    }
  }
  m = THREE.MathUtils.smootherstep(m / n, 0, 1);
  gm = THREE.MathUtils.smootherstep(gm / n, 0, 1);
  return { y: -3 + m * 4.6 + gm * 2.2, m, gm };
}

export function islandHeight(isle: IslandData, wx: number, wz: number): number {
  return islandHeightInfo(isle, wx, wz).y;
}

/**
 * Build an island from its walking map: a sandy mound with a grassy top, palms,
 * rocks, huts and a dock. The group's origin is the map's top-left corner.
 */
export function island(isle: IslandData): THREE.Group {
  const g = new THREE.Group();
  const rows = isle.map.length;
  const cols = isle.map[0].length;
  const sub = 5;
  const geo = new THREE.PlaneGeometry(cols * ISLE_TILE, rows * ISLE_TILE, cols * sub, rows * sub);
  geo.rotateX(-Math.PI / 2);
  geo.translate((cols * ISLE_TILE) / 2, 0, (rows * ISLE_TILE) / 2);
  const p = geo.attributes.position;
  const colour: number[] = [];
  // A northern island has grey shingle, dark heath and frost on the high ground.
  const north = isle.climate === 'north';
  const sand = new THREE.Color(north ? 0xa8a090 : COLOURS.sand);
  const grass = new THREE.Color(north ? 0x4a5e3a : COLOURS.grass);
  const wet = new THREE.Color(north ? 0x6a665c : 0x8f7b5c);
  const frost = new THREE.Color(0xe4ecee);
  const tmp = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const z = p.getZ(i);
    const { y, m, gm } = islandHeightInfo(isle, x, z);
    // A little ground noise so slopes aren't perfectly smooth.
    p.setY(i, y + Math.sin(x * 0.9) * Math.cos(z * 1.1) * 0.08 * m);
    tmp.copy(m > 0.42 ? sand : wet).lerp(grass, THREE.MathUtils.smoothstep(gm, 0.35, 0.65));
    if (north) {
      // Old snow lies in a few patches on the heath, not on the shore.
      const patch = Math.sin(x * 0.21 + z * 0.13) * Math.cos(z * 0.27 - x * 0.09) + Math.sin(x * 0.7 + z * 0.5) * 0.15;
      tmp.lerp(frost, THREE.MathUtils.smoothstep(patch, 0.45, 0.7) * THREE.MathUtils.smoothstep(gm, 0.6, 0.95) * 0.75);
    }
    tmp.offsetHSL(0, 0, Math.sin(x * 0.37 + z * 0.21) * 0.03);
    colour.push(tmp.r, tmp.g, tmp.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  geo.computeVertexNormals();
  const detail = grainTexture('#d8d0c0', 50, 'ground', 256);
  const detailRepeat = detail.clone();
  detailRepeat.repeat.set(cols * 1.5, rows * 1.5);
  detailRepeat.needsUpdate = true;
  const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, map: detailRepeat, roughness: 1 }));
  ground.receiveShadow = true;
  ground.name = 'ground';
  g.add(ground);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const ch = isle.map[r][c];
      const cx = (c + 0.5) * ISLE_TILE;
      const cz = (r + 0.5) * ISLE_TILE;
      if (ch === 'T') {
        const t = north ? pine(r * 31 + c * 17) : palm(r * 31 + c * 17);
        t.position.set(cx, islandHeight(isle, cx, cz) - 0.1, cz);
        t.rotation.y = (r * 31 + c * 17) % 6;
        g.add(t);
      } else if (ch === 'R') {
        const rk = rock(1.3, r * 3 + c, false);
        rk.position.set(cx, islandHeight(isle, cx, cz), cz);
        g.add(rk);
      } else if (ch === 'H' && isle.map[r][c - 1] !== 'H') {
        let n = 1;
        while (isle.map[r][c + n] === 'H') n++;
        const hb = hut(n * ISLE_TILE);
        hb.position.set(c * ISLE_TILE + (n * ISLE_TILE) / 2, islandHeight(isle, cx, cz) - 0.1, cz);
        g.add(hb);
      } else if (ch === '=') {
        const plank = inked(new THREE.BoxGeometry(ISLE_TILE, 0.25, ISLE_TILE * 0.8), toon(0xffffff, { map: woodTexture('#8f7356', 5, 'dock'), roughness: 0.9 }));
        plank.position.set(cx, 1.5, cz);
        g.add(plank);
        for (const dz of [-1, 1]) {
          const post = inked(new THREE.CylinderGeometry(0.16, 0.18, 3.4, 8), toon(0xffffff, { map: woodTexture('#4d3a28', 6, 'post'), roughness: 0.95 }));
          post.position.set(cx + ISLE_TILE * 0.4, -0.2, cz + dz * ISLE_TILE * 0.38);
          g.add(post);
        }
      }
    }
  }
  return g;
}

// ------------------------------------------------------------------ adrift

/** A crate, barrel or corked bottle adrift, with a soft glint so it catches the eye. */
export function adrift(kind: 'crate' | 'barrel' | 'bottle'): THREE.Group {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0x7a5432, roughness: 0.85, map: woodTexture('#7a5432', 6, 'adrift') });
  const iron = new THREE.MeshStandardMaterial({ color: 0x3a3632, roughness: 0.5, metalness: 0.7 });
  if (kind === 'crate') {
    const box = inked(new THREE.BoxGeometry(1.3, 1.0, 1.3), wood);
    box.position.y = 0.1;
    box.rotation.set(0.12, 0.6, -0.08);
    for (const y of [-0.3, 0.3]) {
      const slat = inked(new THREE.BoxGeometry(1.34, 0.12, 1.34), new THREE.MeshStandardMaterial({ color: 0x5a3a20, roughness: 0.9 }));
      slat.position.y = y;
      box.add(slat);
    }
    g.add(box);
  } else if (kind === 'barrel') {
    const body = inked(new THREE.CylinderGeometry(0.62, 0.62, 1.5, 16), wood);
    body.scale.set(1, 1, 1);
    body.rotation.z = Math.PI / 2;
    body.rotation.y = 0.4;
    for (const x of [-0.5, 0, 0.5]) {
      const hoop = new THREE.Mesh(new THREE.TorusGeometry(0.63, 0.04, 6, 20), iron);
      hoop.rotation.y = Math.PI / 2;
      hoop.position.set(0, x, 0);
      body.add(hoop);
    }
    g.add(body);
  } else {
    const glass = new THREE.MeshStandardMaterial({ color: 0x3d7a4a, roughness: 0.1, metalness: 0.1, transparent: true, opacity: 0.8 });
    const body = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.55, 12), glass);
    const neck = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.12, 0.22, 10), glass);
    neck.position.y = 0.38;
    const cork = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 0.1, 8), new THREE.MeshStandardMaterial({ color: 0xa07850, roughness: 0.9 }));
    cork.position.y = 0.52;
    const paper = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.1, 0.4, 8), new THREE.MeshStandardMaterial({ color: 0xe8dcb4, roughness: 1 }));
    const b = new THREE.Group();
    b.add(body, neck, cork, paper);
    b.rotation.z = Math.PI / 2.3;
    b.scale.setScalar(1.6);
    g.add(b);
  }
  // A glint sprite that pulses so it can be spotted from a distance.
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  const grd = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grd.addColorStop(0, 'rgba(255,250,220,1)');
  grd.addColorStop(0.25, 'rgba(255,230,150,0.6)');
  grd.addColorStop(1, 'rgba(255,220,120,0)');
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  const glint = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, depthWrite: false, opacity: 0.8 }));
  glint.name = 'glint';
  glint.position.y = 1.2;
  g.add(glint);
  return g;
}
