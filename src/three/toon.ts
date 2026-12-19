import * as THREE from 'three';

// Cartoon look: flat toon shading in three bands plus a dark outline drawn as an
// inverted, slightly larger copy of each mesh (the classic "inverted hull" trick).

let gradient: THREE.DataTexture | null = null;

function toonGradient(): THREE.DataTexture {
  if (gradient) return gradient;
  const data = new Uint8Array([90, 90, 90, 255, 180, 180, 180, 255, 255, 255, 255, 255]);
  gradient = new THREE.DataTexture(data, 3, 1, THREE.RGBAFormat);
  gradient.minFilter = THREE.NearestFilter;
  gradient.magFilter = THREE.NearestFilter;
  gradient.needsUpdate = true;
  return gradient;
}

const cache = new Map<string, THREE.MeshToonMaterial>();

export function toon(colour: string | number, opts: { transparent?: boolean; opacity?: number } = {}): THREE.MeshToonMaterial {
  const key = `${colour}|${opts.transparent ?? false}|${opts.opacity ?? 1}`;
  let m = cache.get(key);
  if (!m) {
    m = new THREE.MeshToonMaterial({ color: colour, gradientMap: toonGradient(), ...opts });
    cache.set(key, m);
  }
  return m;
}

const outlineMat = new THREE.MeshBasicMaterial({ color: 0x1b2333, side: THREE.BackSide });

/** A mesh with a cartoon outline. `thickness` is in world units. */
export function inked(geo: THREE.BufferGeometry, mat: THREE.Material, thickness = 0.12): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  const shell = new THREE.Mesh(geo, outlineMat);
  // Scale the shell around the mesh's own centre so the outline is even.
  geo.computeBoundingSphere();
  const r = geo.boundingSphere?.radius || 1;
  shell.scale.setScalar(1 + thickness / r);
  if (geo.boundingSphere) {
    const c = geo.boundingSphere.center;
    shell.position.copy(c).multiplyScalar(-thickness / r);
  }
  mesh.add(shell);
  return mesh;
}

export const COLOURS = {
  skyTop: 0x4aa8f0,
  skyHorizon: 0xbfe8ff,
  seaDeep: 0x1d6fb8,
  seaMid: 0x2f8fd6,
  seaLight: 0x5cc3f0,
  foam: 0xf4fbff,
  sand: 0xf3d58b,
  sandDark: 0xd9b066,
  grass: 0x6cc24a,
  grassDark: 0x4b9a37,
  wood: 0xb8743e,
  woodDark: 0x7f4a22,
  woodLight: 0xd89a5c,
  rock: 0x8d93a3,
  rockDark: 0x626879,
  shirt: 0xe8483c,
  skin: 0xffc994,
  hair: 0x5a3420,
  leaf: 0x3fae4a,
  trunk: 0x9b6436,
  roof: 0xf0b443,
  white: 0xffffff,
  ink: 0x1b2333,
};
