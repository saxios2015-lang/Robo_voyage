import * as THREE from 'three';
import { Sky } from 'three/examples/jsm/objects/Sky.js';
import { COLOURS, bumpNormals, grainTexture, inked, sailCloth, thatchTexture, toon, woodTexture } from './toon';
import type { IslandData } from '../data/islands';
import { GORGE_WALL, gorgeCave, gorgeCentre, gorgeHalf, type Gorge } from '../data/legs';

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
  u.turbidity.value = 2.6;
  u.rayleigh.value = 1.9;
  u.mieCoefficient.value = 0.002;
  u.mieDirectionalG.value = 0.78;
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

/**
 * Smooth shading for a non-indexed mesh (icospheres come unwelded): average the face
 * normals of every corner that shares a position, but keep the UVs as they are.
 */
function smoothNormals(geo: THREE.BufferGeometry): void {
  geo.computeVertexNormals();
  const p = geo.attributes.position;
  const n = geo.attributes.normal;
  const key = (i: number) => `${p.getX(i).toFixed(4)},${p.getY(i).toFixed(4)},${p.getZ(i).toFixed(4)}`;
  const sum = new Map<string, THREE.Vector3>();
  for (let i = 0; i < p.count; i++) {
    const k = key(i);
    const acc = sum.get(k) ?? new THREE.Vector3();
    acc.x += n.getX(i);
    acc.y += n.getY(i);
    acc.z += n.getZ(i);
    sum.set(k, acc);
  }
  for (let i = 0; i < p.count; i++) {
    const a = sum.get(key(i))!.clone().normalize();
    n.setXYZ(i, a.x, a.y, a.z);
  }
  n.needsUpdate = true;
}

/** Smooth 3D value noise, about -1..1. */
function noise3(x: number, y: number, z: number): number {
  const h = (i: number, j: number, k: number) => {
    let n = Math.imul(i, 374761393) ^ Math.imul(j, 668265263) ^ Math.imul(k, 2147483647);
    n = Math.imul(n ^ (n >>> 13), 1274126177);
    return ((n ^ (n >>> 16)) >>> 0) / 4294967296;
  };
  const xi = Math.floor(x), yi = Math.floor(y), zi = Math.floor(z);
  const s = (t: number) => t * t * (3 - 2 * t);
  const tx = s(x - xi), ty = s(y - yi), tz = s(z - zi);
  const l = (a: number, b: number, t: number) => a + (b - a) * t;
  const v = l(
    l(l(h(xi, yi, zi), h(xi + 1, yi, zi), tx), l(h(xi, yi + 1, zi), h(xi + 1, yi + 1, zi), tx), ty),
    l(l(h(xi, yi, zi + 1), h(xi + 1, yi, zi + 1), tx), l(h(xi, yi + 1, zi + 1), h(xi + 1, yi + 1, zi + 1), tx), ty),
    tz,
  );
  return v * 2 - 1;
}

/** A weathered sea rock: craggy, layered stone, darker and wet near the waterline, with a foam ring. */
export function rock(r: number, seed: number, withFoam = true, detail = 9): THREE.Group {
  const g = new THREE.Group();
  const geo = new THREE.IcosahedronGeometry(r, detail);
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  const colours: number[] = [];
  const wet = new THREE.Color(0x24221f);
  const mid = new THREE.Color(COLOURS.rock);
  const light = new THREE.Color(0xa29c90);
  const lichen = new THREE.Color(0x9a9468);
  const tmp = new THREE.Color();
  const o = seed * 3.17;
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i).divideScalar(r);
    // Big lumpy mass, then sharper ridged cracks, then fine grit.
    let n = noise3(v.x * 1.3 + o, v.y * 1.3, v.z * 1.3 - o) * 0.22;
    n += (1 - Math.abs(noise3(v.x * 3.1 - o, v.y * 3.1 + o, v.z * 3.1))) * 0.12 - 0.06;
    n += noise3(v.x * 7.5, v.y * 7.5 + o, v.z * 7.5) * 0.035;
    // Bedding planes: the stone breaks into rough horizontal layers.
    const strata = Math.sin(v.y * 9 + noise3(v.x * 2, 0, v.z * 2 + o) * 2) * 0.025;
    v.multiplyScalar(1 + n + strata);
    v.y *= v.y > 0 ? 1.1 : 0.6;
    // Flatten the very top a little, like worn stone.
    if (v.y > 0.85) v.y = 0.85 + (v.y - 0.85) * 0.5;
    v.multiplyScalar(r);
    p.setXYZ(i, v.x, v.y, v.z);
    const h = v.y / r;
    tmp.copy(mid).lerp(light, THREE.MathUtils.clamp((h - 0.1) * 0.9 + n * 1.5, 0, 1));
    // Lichen on the upper faces, dark wet stone at the waterline.
    tmp.lerp(lichen, THREE.MathUtils.smoothstep(noise3(v.x * 0.9 + o, v.y * 0.9, v.z * 0.9), 0.25, 0.6) * THREE.MathUtils.smoothstep(h, 0.2, 0.7) * 0.5);
    tmp.lerp(wet, 1 - THREE.MathUtils.smoothstep(h, -0.15, 0.2));
    colours.push(tmp.r, tmp.g, tmp.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  smoothNormals(geo);
  const mat = new THREE.MeshStandardMaterial({
    vertexColors: true,
    roughness: 0.88,
    map: grainTexture('#8a8680', 40, 'rock'),
    normalMap: bumpNormals('rock', 1.2, 256, 5, 6),
    normalScale: new THREE.Vector2(0.8, 0.8),
  });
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

/**
 * The Devil's Crevice: two cliffs, tall and dark, either side of a winding channel,
 * closed at the south end by a cliff with a cave mouth. Instanced rock so a thousand
 * boulders stay cheap. World units (metres), positions from map px times S.
 */
export function gorgeWalls(h: Gorge): THREE.Group {
  const g = new THREE.Group();
  const kinds = [0, 1, 2].map((i) => rock(1, 401 + i * 7, false, 3).children[0] as THREE.Mesh);
  const spots: { x: number; y: number; r: number; tall: number }[][] = [[], [], []];
  let n = 0;
  const put = (x: number, y: number, r: number, tall: number) => spots[n++ % 3].push({ x, y, r, tall });
  for (let y = h.y0, i = 0; y <= h.y1 + GORGE_WALL; y += 30, i++) {
    const end = y > h.y1;
    const c = gorgeCentre(h, Math.min(y, h.y1));
    const half = gorgeHalf(h, Math.min(y, h.y1));
    const r = 36 + ((i * 37) % 17);
    const tall = 3.2 + ((i * 13) % 9) / 4;
    if (!end) {
      // West cliff: an inner face on the channel and rows behind it out to the edge of the sea.
      put(c - half - r * 0.55, y, r, tall);
      for (let x = c - half - r * 1.6; x > -60; x -= 70) put(x, y + 12, r * 1.2, tall + 0.6);
      // East cliff: inner face, a middle row, and an outer face on the open sea.
      put(c + half + r * 0.55, y, r, tall);
      put(c + half + GORGE_WALL * 0.5, y + 15, r * 1.2, tall + 0.8);
      put(c + half + GORGE_WALL - r * 0.5, y, r, tall * 0.8);
    } else {
      // The cliff that closes the south end, from the sea's edge to the east wall.
      for (let x = -40; x <= c + half + GORGE_WALL; x += 60) {
        // Leave the cave mouth open.
        if (Math.abs(x - c) < 45) continue;
        put(x, y, r * 1.2, tall + 0.5);
      }
      // A rock lintel over the mouth, high up, so it reads as a cave and not a gap.
      put(c, y + 20, r * 1.3, 2.2);
    }
  }
  kinds.forEach((k, i) => {
    const list = spots[i];
    const im = new THREE.InstancedMesh(k.geometry, k.material, list.length);
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const e = new THREE.Euler();
    list.forEach((s, j) => {
      const rr = s.r * S;
      q.setFromEuler(e.set(0, (j * 1.7) % 6.28, 0));
      m.compose(new THREE.Vector3(s.x * S, -rr * 0.6, s.y * S), q, new THREE.Vector3(rr, rr * s.tall, rr));
      im.setMatrixAt(j, m);
    });
    im.castShadow = false;
    im.receiveShadow = true;
    // The walls run a kilometre: never cull them as one small rock at the origin.
    im.frustumCulled = false;
    g.add(im);
  });
  // The cave mouth: darkness going back into the south cliff, with a lip of foam.
  const cave = gorgeCave(h);
  const mouth = new THREE.Mesh(new THREE.BoxGeometry(80 * S, 30, GORGE_WALL * S), new THREE.MeshBasicMaterial({ color: 0x020203 }));
  mouth.position.set(cave.x * S, 0, (cave.y + 10 + GORGE_WALL / 2) * S);
  g.add(mouth);
  const lip = new THREE.Mesh(new THREE.PlaneGeometry(20, 3), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.35, depthWrite: false }));
  lip.rotation.x = -Math.PI / 2;
  lip.position.set(cave.x * S, 0.2, (cave.y - 16) * S);
  g.add(lip);
  return g;
}

/** A small iron-bound chest wedged in the rocks, with a pulsing gold glint. */
export function wedgedChest(): THREE.Group {
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, map: woodTexture(), bumpMap: woodTexture(), bumpScale: 1.2 });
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
  const hullWood = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, map: woodTexture('#5e3d22', 14, 'wreck'), bumpMap: woodTexture('#5e3d22', 14, 'wreck'), bumpScale: 1.5 });
  const dark = new THREE.MeshStandardMaterial({ color: 0x2c1c10, roughness: 0.9 });
  const sailMat = new THREE.MeshStandardMaterial({ color: 0xc8bca8, map: sailCloth('', 'wrecksail'), roughness: 1, side: THREE.DoubleSide });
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
  const hull = inked(hullGeo, new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, map: hullWood.map, bumpMap: hullWood.map, bumpScale: 1.5, side: THREE.DoubleSide }));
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
  const wood = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.9, map: woodTexture('#6b4a2c', 4, 'flotsam'), bumpMap: woodTexture('#6b4a2c', 4, 'flotsam'), bumpScale: 1.5 });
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
  const walls = inked(new THREE.BoxGeometry(width, 2.4, 3), new THREE.MeshStandardMaterial({ map: planks, bumpMap: planks, bumpScale: 1.5, roughness: 0.9 }));
  walls.position.y = 1.2;
  const thatch = thatchTexture().clone();
  thatch.repeat.set(width / 3, 1);
  thatch.needsUpdate = true;
  // A pitched roof: a triangular prism along the length of the hut, overhanging a little.
  const tri = new THREE.Shape();
  tri.moveTo(-1.9, 0);
  tri.lineTo(1.9, 0);
  tri.lineTo(0, 1.6);
  tri.lineTo(-1.9, 0);
  const roofGeo = new THREE.ExtrudeGeometry(tri, { depth: width + 0.6, bevelEnabled: false });
  roofGeo.translate(0, 0, -(width + 0.6) / 2);
  roofGeo.rotateY(Math.PI / 2);
  const roof = inked(roofGeo, new THREE.MeshStandardMaterial({ map: thatch, bumpMap: thatch, bumpScale: 2, roughness: 1 }));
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

/** Where the volcano stands on an island map: the middle of its 'V' tiles, in island-local metres. */
export function volcanoAt(isle: IslandData): { x: number; z: number; r: number } | null {
  let sx = 0;
  let sz = 0;
  let n = 0;
  let c0 = Infinity;
  let c1 = -Infinity;
  isle.map.forEach((row, r) =>
    [...row].forEach((ch, c) => {
      if (ch !== 'V') return;
      sx += c + 0.5;
      sz += r + 0.5;
      n++;
      c0 = Math.min(c0, c);
      c1 = Math.max(c1, c + 1);
    }),
  );
  if (!n) return null;
  return { x: (sx / n) * ISLE_TILE, z: (sz / n) * ISLE_TILE, r: ((c1 - c0) / 2) * ISLE_TILE * 1.05 };
}

/**
 * A volcano: a ragged cone of dark basalt with cinder bands, a crater with a dull
 * red glow, and a plume of smoke leaning off with the wind. `r` is the base radius.
 */
export function volcano(r: number): THREE.Group {
  const g = new THREE.Group();
  const height = r * 1.45;
  const crater = r * 0.24;
  const geo = new THREE.CylinderGeometry(crater, r, height, 72, 18, true);
  const p = geo.attributes.position;
  const cols: number[] = [];
  const basalt = new THREE.Color(0x2a2624);
  const ash = new THREE.Color(0x5a524c);
  const rust = new THREE.Color(0x5a3a2a);
  const tmp = new THREE.Color();
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i);
    const y = p.getY(i);
    const z = p.getZ(i);
    const a = Math.atan2(z, x);
    const h = THREE.MathUtils.clamp((y + height / 2) / height, 0, 1);
    // Gullies down the flanks and a lumpy skirt.
    const gully = Math.sin(a * 11 + Math.sin(h * 6) * 0.6) * 0.05 + Math.sin(a * 23 + h * 9) * 0.025;
    const k = 1 + gully * (0.4 + h) + Math.sin(a * 3 + 1.3) * 0.06 * (1 - h);
    // Concave flanks: steeper up top, like a real stratovolcano.
    const prof = Math.pow(1 - h, 1.6);
    const rr = (crater + (r - crater) * prof) / (crater + (r - crater) * (1 - h));
    p.setXYZ(i, x * k * rr, y + Math.sin(a * 5) * 0.4 * (1 - h), z * k * rr);
    tmp.copy(basalt).lerp(ash, Math.max(0, Math.sin(h * 14 + a * 2) * 0.5) * 0.6).lerp(rust, Math.max(0, gully * 6) * 0.4);
    cols.push(tmp.r, tmp.g, tmp.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(cols, 3));
  geo.computeVertexNormals();
  const relief = bumpNormals('ground', 1.0, 256, 4, 16).clone();
  relief.wrapS = relief.wrapT = THREE.RepeatWrapping;
  relief.repeat.set(10, 6);
  relief.needsUpdate = true;
  const cone = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.96, normalMap: relief, normalScale: new THREE.Vector2(0.45, 0.45) }));
  cone.position.y = height / 2;
  cone.castShadow = true;
  cone.receiveShadow = true;
  g.add(cone);
  // The crater: a dark bowl with lava glowing in the bottom.
  const glow = new THREE.Mesh(new THREE.CircleGeometry(crater * 0.95, 32), new THREE.MeshBasicMaterial({ color: 0xff5a1a }));
  glow.rotation.x = -Math.PI / 2;
  glow.position.y = height - 1.2;
  g.add(glow);
  const lip = new THREE.Mesh(new THREE.TorusGeometry(crater, crater * 0.18, 8, 36), new THREE.MeshStandardMaterial({ color: 0x1e1a19, roughness: 1 }));
  lip.rotation.x = -Math.PI / 2;
  lip.position.y = height - 0.3;
  g.add(lip);
  // Smoke: grey puffs rising and leaning away, lit orange from below at the vent.
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  const grd = ctx.createRadialGradient(32, 32, 0, 32, 32, 30);
  grd.addColorStop(0, 'rgba(255,255,255,1)');
  grd.addColorStop(0.55, 'rgba(255,255,255,0.45)');
  grd.addColorStop(1, 'rgba(255,255,255,0)');
  ctx.fillStyle = grd;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(c);
  const plume = new THREE.Group();
  plume.name = 'plume';
  for (let i = 0; i < 26; i++) {
    const k = i / 25;
    const s = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, color: new THREE.Color(0x6a625c).lerp(new THREE.Color(0xc87a4a), Math.max(0, 0.25 - k)), transparent: true, opacity: 0.75 - k * 0.45, depthWrite: false, fog: true }));
    s.position.set(k * k * r * 1.6 + Math.sin(i * 1.7) * r * 0.08, height + k * r * 2.2, Math.cos(i * 2.3) * r * 0.08 - k * r * 0.3);
    s.scale.setScalar(crater * 1.6 + k * r * 1.1);
    s.userData = { base: s.position.clone(), ph: i * 0.7 };
    plume.add(s);
  }
  g.add(plume);
  return g;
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
  // A volcanic island: black sand, dark scrub, and cinder round the mountain.
  const fire = isle.climate === 'volcanic';
  const sand = new THREE.Color(north ? 0xa8a090 : fire ? 0x3a3532 : COLOURS.sand);
  const grass = new THREE.Color(north ? 0x4a5e3a : fire ? 0x55602e : COLOURS.grass);
  const wet = new THREE.Color(north ? 0x6a665c : fire ? 0x242120 : 0x8f7b5c);
  const cinder = new THREE.Color(0x2e2826);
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
    if (fire) {
      // Bare cinder slopes near the mountain.
      const vc = volcanoAt(isle);
      if (vc) {
        const d = Math.hypot(x - vc.x, z - vc.z) / vc.r;
        tmp.lerp(cinder, 1 - THREE.MathUtils.smoothstep(d, 1.0, 1.9));
      }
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
  // Fine pebbly relief so low sun rakes across the sand and turf.
  const relief = bumpNormals('ground', 0.6, 256, 4, 16).clone();
  relief.repeat.set(cols * 2, rows * 2);
  relief.needsUpdate = true;
  const ground = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ vertexColors: true, map: detailRepeat, normalMap: relief, normalScale: new THREE.Vector2(0.45, 0.45), roughness: 0.97 }));
  ground.receiveShadow = true;
  ground.name = 'ground';
  g.add(ground);

  const vc = volcanoAt(isle);
  if (vc) {
    const v = volcano(vc.r);
    v.position.set(vc.x, islandHeight(isle, vc.x, vc.z) - 1.5, vc.z);
    g.add(v);
  }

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
export function adrift(kind: 'crate' | 'barrel' | 'bottle' | 'keg' | 'wreck'): THREE.Group {
  if (kind === 'wreck') {
    // A drifting hulk, lower and smaller than the opening wreck, with a glint over her hold.
    const g = new THREE.Group();
    const hulk = shipwreck();
    hulk.scale.setScalar(0.55);
    hulk.position.y = -0.6;
    g.add(hulk);
    const glint = new THREE.Sprite(new THREE.SpriteMaterial({ color: 0xffe08a, transparent: true, opacity: 0.9, depthWrite: false, blending: THREE.AdditiveBlending }));
    glint.name = 'glint';
    glint.position.y = 2.2;
    g.add(glint);
    return g;
  }
  // A powder keg is a barrel to look at.
  if (kind === 'keg') kind = 'barrel';
  const g = new THREE.Group();
  const wood = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.85, map: woodTexture('#7a5432', 6, 'adrift'), bumpMap: woodTexture('#7a5432', 6, 'adrift'), bumpScale: 1.5 });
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

/**
 * A layer of drifting, sunlit cloud across the whole sky: fractal noise projected onto a
 * plane high above the sea, shaded with a cheap self-shadow toward the sun and a silver
 * lining when you look near it. Shares the sea's sun, sky and time uniforms so it follows
 * the hour, the weather and the cold north without any extra wiring.
 * Add it as a child of the Sky box (unit size), so it moves and hides with the sky.
 */
export function cloudLayer(seaUniforms: Record<string, THREE.IUniform>, cover = 0.52): THREE.Mesh {
  const u = seaUniforms;
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uTime: u.uTime,
      uSun: u.uSun,
      uSunColour: u.uSunColour,
      uZenith: u.uZenith,
      uHorizon: u.uHorizon,
      uCover: { value: cover },
    },
    vertexShader: /* glsl */ `
      varying vec3 vDir;
      void main() {
        vDir = normalize(position);
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime, uCover;
      uniform vec3 uSun, uSunColour, uZenith, uHorizon;
      varying vec3 vDir;

      float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
      float vnoise(vec2 p) {
        vec2 i = floor(p), f = fract(p);
        f = f * f * (3.0 - 2.0 * f);
        return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y);
      }
      float fbm(vec2 p) {
        float a = 0.5, s = 0.0;
        mat2 r = mat2(0.8, -0.6, 0.6, 0.8);
        for (int i = 0; i < 5; i++) { s += a * vnoise(p); p = r * p * 2.03 + 11.7; a *= 0.5; }
        return s;
      }

      void main() {
        vec3 d = normalize(vDir);
        if (d.y < -0.02) discard;
        // Where the view ray meets a flat cloud deck; far rays squash toward the horizon.
        vec2 uv = d.xz / (d.y + 0.06) * 0.9;
        vec2 wind = vec2(uTime * 0.004, uTime * 0.0015);
        float shape = fbm(uv + wind);
        // Wispy detail eats into the edges.
        shape -= (fbm(uv * 3.1 - wind * 2.0) - 0.5) * 0.18;
        float dens = smoothstep(uCover, uCover + 0.28, shape);
        // Aerial haze: the low sky melts into the same haze as the far sea (and takes on
        // the weather's tint: ash brown, northern grey), instead of a blown-out white band.
        float haze = (1.0 - smoothstep(0.0, 0.22, d.y)) * 0.85;
        if (dens < 0.003 && haze < 0.003) discard;
        // Self-shadow: how much cloud lies between this point and the sun.
        vec2 toward = normalize(uSun.xz + 1e-4) * 0.12;
        float occ = smoothstep(uCover, uCover + 0.35, fbm(uv + wind + toward));
        float lit = clamp(1.0 - occ * 0.75 + (dens - occ) * 0.6, 0.0, 1.0);
        float sunUp = clamp(uSun.y * 3.0, 0.0, 1.0);
        vec3 shade = mix(uHorizon, uZenith, 0.35) * 0.62;
        vec3 sunlit = uSunColour * 1.25 + uHorizon * 0.35;
        vec3 col = mix(shade, sunlit, lit * (0.35 + 0.65 * sunUp));
        // Silver lining: thin cloud near the sun glows.
        float toSun = max(dot(d, normalize(uSun)), 0.0);
        col += uSunColour * pow(toSun, 12.0) * (1.0 - dens) * 2.5;
        // Far cloud fades into the horizon haze.
        float far = 1.0 - smoothstep(0.02, 0.35, d.y);
        col = mix(col, uHorizon * 1.05, far * 0.45);
        float a = dens * 0.92 * smoothstep(0.005, 0.08, d.y);
        // Composite the haze over (and behind) the cloud.
        vec3 hazeCol = uHorizon * 1.08 + uSunColour * pow(max(dot(d, normalize(uSun)), 0.0), 6.0) * 0.35;
        float outA = a + haze * (1.0 - a);
        col = (col * a + hazeCol * haze * (1.0 - a)) / max(outA, 1e-3);
        gl_FragColor = vec4(col, outA);
      }
    `,
    side: THREE.BackSide,
    transparent: true,
    depthWrite: false,
    fog: false,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(0.49, 48, 24), mat);
  m.renderOrder = -50;
  m.frustumCulled = false;
  m.name = 'cloudLayer';
  return m;
}

// ------------------------------------------------------------------ grass

/** Shared clock for every grass field's wind sway (seconds). */
export const grassWind = { value: 0 };

/** One tuft: a few tapered, curved blades fanned out from a point. Uv.y = height up the blade. */
function tuftGeometry(): THREE.BufferGeometry {
  const pos: number[] = [];
  const uv: number[] = [];
  const col: number[] = [];
  const idx: number[] = [];
  const blades = 7;
  let seed = 3;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  for (let b = 0; b < blades; b++) {
    const a = (b / blades) * Math.PI * 2 + rnd() * 0.8;
    const h = 0.55 + rnd() * 0.45;
    const w = 0.05 + rnd() * 0.03;
    const lean = 0.15 + rnd() * 0.3;
    const ox = Math.cos(a) * 0.06;
    const oz = Math.sin(a) * 0.06;
    // Blade faces sideways to its lean so it reads as a flat leaf.
    const px = -Math.sin(a);
    const pz = Math.cos(a);
    const base = pos.length / 3;
    const segs = 3;
    for (let s = 0; s <= segs; s++) {
      const t = s / segs;
      const y = t * h;
      const bend = lean * t * t;
      const cx = ox + Math.cos(a) * bend;
      const cz = oz + Math.sin(a) * bend;
      const ww = w * (1 - t * 0.92);
      pos.push(cx - px * ww, y, cz - pz * ww, cx + px * ww, y, cz + pz * ww);
      uv.push(0, t, 1, t);
      // Darker, browner at the root; lighter toward the tip.
      const k = 0.35 + 0.65 * t;
      col.push(k, k, k * 0.9, k, k, k * 0.9);
      if (s < segs) {
        const i = base + s * 2;
        idx.push(i, i + 1, i + 2, i + 1, i + 3, i + 2);
      }
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  g.setIndex(idx);
  // Normals point up-ish so the tufts light like a lawn, not like paper cards.
  const n = new Float32Array(pos.length);
  for (let i = 0; i < n.length; i += 3) {
    n[i] = 0;
    n[i + 1] = 1;
    n[i + 2] = 0;
  }
  g.setAttribute('normal', new THREE.BufferAttribute(n, 3));
  return g;
}

/**
 * Thousands of wind-blown grass tufts over an island's grassy ground (instanced, one
 * draw call). Skips sand, huts, docks and rocks. Fewer tufts on touch devices.
 */
export function grassField(isle: IslandData, count: number): THREE.InstancedMesh {
  const north = isle.climate === 'north';
  // Lambert: grass is matte, and a specular sheen of white sky makes a lawn look frosted.
  const mat = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  mat.onBeforeCompile = (sh) => {
    sh.uniforms.uWind = grassWind;
    sh.vertexShader = sh.vertexShader
      .replace('#include <common>', '#include <common>\nuniform float uWind;')
      .replace(
        '#include <begin_vertex>',
        /* glsl */ `#include <begin_vertex>
        {
          vec4 wp = instanceMatrix * vec4(0.0, 0.0, 0.0, 1.0);
          float t = uv.y * uv.y;
          float gust = sin(wp.x * 0.11 + uWind * 1.3) * 0.5 + sin(wp.z * 0.07 + wp.x * 0.03 + uWind * 0.8) * 0.5;
          float flutter = sin(uWind * 4.1 + wp.x * 1.7 + wp.z * 1.3) * 0.25;
          transformed.x += (gust * 0.16 + flutter * 0.05) * t;
          transformed.z += (gust * 0.07 + flutter * 0.04) * t;
          transformed.y -= abs(gust) * 0.04 * t;
        }`,
      );
  };
  const geo = tuftGeometry();
  const mesh = new THREE.InstancedMesh(geo, mat, count);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const sc = new THREE.Vector3();
  const p = new THREE.Vector3();
  const c = new THREE.Color();
  const fire = isle.climate === 'volcanic';
  const vc = volcanoAt(isle);
  const lush = new THREE.Color(north ? 0x46522a : fire ? 0x4e5a26 : 0x4a6b1e);
  const dry = new THREE.Color(north ? 0x7a6c44 : fire ? 0x6a6034 : 0x8a8a34);
  const deep = new THREE.Color(north ? 0x2c3a1e : fire ? 0x2c3218 : 0x2f5218);
  let seed = isle.id * 7919 + 17;
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const rows = isle.map.length;
  const cols = isle.map[0].length;
  let n = 0;
  for (let tries = 0; n < count && tries < count * 6; tries++) {
    const x = rnd() * cols * ISLE_TILE;
    const z = rnd() * rows * ISLE_TILE;
    const ch = isle.map[Math.floor(z / ISLE_TILE)]?.[Math.floor(x / ISLE_TILE)];
    if (ch !== ',' && ch !== 'T') continue;
    // Keep clear of rocks and huts in neighbouring tiles.
    let blocked = false;
    for (const [dx, dz] of [[-1.2, 0], [1.2, 0], [0, -1.2], [0, 1.2]]) {
      const nch = isle.map[Math.floor((z + dz) / ISLE_TILE)]?.[Math.floor((x + dx) / ISLE_TILE)];
      if (nch === 'R' || nch === 'H' || nch === '=') blocked = true;
    }
    if (blocked) continue;
    const info = islandHeightInfo(isle, x, z);
    if (info.gm < 0.6 + rnd() * 0.25) continue;
    // Clumpy: thin out in a slow noise so the lawn has bare and thick patches.
    const clump = Math.sin(x * 0.23 + z * 0.11) * Math.cos(z * 0.19 - x * 0.07) * 0.5 + 0.5;
    if (rnd() > 0.35 + clump * 0.75) continue;
    // Nothing grows on the cinder round a volcano.
    if (vc && Math.hypot(x - vc.x, z - vc.z) < vc.r * (1.55 + rnd() * 0.3)) continue;
    // No grass through the old snow patches on a northern heath (same pattern as the ground).
    if (north) {
      const patch = Math.sin(x * 0.21 + z * 0.13) * Math.cos(z * 0.27 - x * 0.09) + Math.sin(x * 0.7 + z * 0.5) * 0.15;
      if (THREE.MathUtils.smoothstep(patch, 0.45, 0.7) * THREE.MathUtils.smoothstep(info.gm, 0.6, 0.95) > 0.15 + rnd() * 0.2) continue;
    }
    p.set(x, info.y + Math.sin(x * 0.9) * Math.cos(z * 1.1) * 0.08 * info.m - 0.04, z);
    e.set((rnd() - 0.5) * 0.25, rnd() * Math.PI * 2, (rnd() - 0.5) * 0.25);
    q.setFromEuler(e);
    const s = (north ? 0.42 : 0.55) * (0.7 + rnd() * 0.6) * (0.8 + clump * 0.5);
    sc.set(s, s * (0.8 + rnd() * 0.5), s);
    m.compose(p, q, sc);
    mesh.setMatrixAt(n, m);
    c.copy(lush).lerp(dry, Math.pow(rnd(), 2.5)).lerp(deep, clump * 0.5 * rnd());
    mesh.setColorAt(n, c);
    n++;
  }
  mesh.count = n;
  mesh.receiveShadow = true;
  mesh.castShadow = false;
  mesh.frustumCulled = false;
  mesh.name = 'grass';
  return mesh;
}

/**
 * A small island out at sea (an excursion's goal): a sand cay round a knuckle of rock,
 * a tree or two, surf all round. `r` is its radius in world metres.
 */
export function islet(r: number, look: 'palm' | 'pine' | 'bare', seed: number): THREE.Group {
  const g = new THREE.Group();
  const sandCol = look === 'pine' ? 0xa8a496 : look === 'bare' ? 0x8a8070 : 0xe2cf9a;
  const sand = new THREE.Mesh(new THREE.SphereGeometry(r, 32, 12, 0, Math.PI * 2, 0, Math.PI / 2), toon(sandCol, { roughness: 1 }));
  sand.scale.y = 0.16;
  sand.position.y = -0.3;
  sand.receiveShadow = true;
  g.add(sand);
  const core = rock(r * 0.45, seed, false, 4);
  core.position.set(r * 0.15, 0.2, -r * 0.1);
  g.add(core);
  const trees = look === 'bare' ? 0 : 3;
  for (let i = 0; i < trees; i++) {
    const t = look === 'palm' ? palm(seed + i * 3) : pine(seed + i * 3);
    const a = seed + i * 2.2;
    t.position.set(Math.cos(a) * r * 0.45, r * 0.1, Math.sin(a) * r * 0.45);
    t.rotation.y = a;
    t.traverse((o) => (o.castShadow = true));
    g.add(t);
  }
  // Surf round the shore.
  const surf = new THREE.Mesh(new THREE.RingGeometry(r * 0.96, r * 1.12, 48), new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.45, depthWrite: false }));
  surf.rotation.x = -Math.PI / 2;
  surf.position.y = 0.15;
  surf.name = 'foam';
  g.add(surf);
  return g;
}

/** The giant clam of Pearl Key: a ribbed shell as wide as a cart wheel, open a crack, a pearl's glow inside. */
export function giantClam(): THREE.Group {
  const g = new THREE.Group();
  const shellMat = toon(0xe8dcc8, { roughness: 0.6 });
  for (const side of [1, -1]) {
    const half = new THREE.Mesh(new THREE.SphereGeometry(1.6, 24, 10, 0, Math.PI * 2, 0, Math.PI / 2), shellMat);
    half.scale.set(1, 0.4, 0.8);
    if (side < 0) half.rotation.x = Math.PI;
    half.position.y = side > 0 ? 0.75 : 0.55;
    if (side > 0) half.rotation.x = -0.25;
    g.add(half);
    for (let k = -3; k <= 3; k++) {
      const rib = new THREE.Mesh(new THREE.TorusGeometry(1.25, 0.06, 5, 20, Math.PI), toon(0xcab89a, { roughness: 0.7 }));
      rib.rotation.set(0, (k / 3) * 0.9, Math.PI / 2);
      rib.position.y = half.position.y;
      rib.scale.set(side > 0 ? 0.5 : -0.5, 1, 0.8);
      g.add(rib);
    }
  }
  const pearl = new THREE.Mesh(new THREE.SphereGeometry(0.32, 16, 12), new THREE.MeshStandardMaterial({ color: 0xf6f2ff, roughness: 0.15, metalness: 0.2, emissive: 0x8a86a0, emissiveIntensity: 0.6 }));
  pearl.position.set(0, 0.7, 0.4);
  g.add(pearl);
  const light = new THREE.PointLight(0xd8e0ff, 5, 14, 1.5);
  light.position.y = 1.6;
  g.add(light);
  return g;
}
