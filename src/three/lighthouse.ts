import * as THREE from 'three';
import type { IslandData } from '../data/islands';
import { inked, masonryTexture, toon, woodTexture } from './toon';

// The stone light-tower on every island with a crossing ahead, with its keeper at the
// door. Much bigger than a house, and bigger on each island than on the last (stefanos).

export interface LighthouseSize {
  /** Ground to gallery, in metres. */
  height: number;
  /** Radius at the foot and under the gallery. */
  foot: number;
  top: number;
}

/** 20 m on the first island, and 2.5 m taller on every island after it. */
export function lighthouseSize(islandId: number): LighthouseSize {
  const height = 20 + (islandId - 1) * 2.5;
  return { height, foot: height * 0.12, top: height * 0.075 };
}

/** How far out from the tower's middle you are stopped, on its stone footing. */
export const footing = (s: LighthouseSize): number => s.foot + 0.5;

export interface Lighthouse {
  root: THREE.Group;
  fire: THREE.Mesh;
  light: THREE.PointLight;
  /** The beacon's steady brightness, before it flickers. */
  glow: number;
}

/** Build the tower with its door facing +z. */
export function buildLighthouse(isle: IslandData): Lighthouse {
  const { height: h, foot, top } = lighthouseSize(isle.id);
  const north = isle.climate === 'north';
  const root = new THREE.Group();
  const add = (o: THREE.Object3D, x: number, y: number, z: number): THREE.Object3D => {
    o.position.set(x, y, z);
    root.add(o);
    return o;
  };
  const radiusAt = (y: number) => THREE.MathUtils.lerp(foot, top, y / h);

  const base = north ? '#9a958a' : '#ddd3bd';
  const ashlar = masonryTexture(base, 'tower').clone();
  // Blocks about the same size on every tower, however big it is.
  ashlar.repeat.set(Math.max(3, Math.round(foot * 1.6)), Math.round(h / 4));
  ashlar.needsUpdate = true;
  const stone = new THREE.MeshStandardMaterial({ map: ashlar, bumpMap: ashlar, bumpScale: 2.5, roughness: 0.92 });
  const dressed = new THREE.MeshStandardMaterial({ color: north ? 0x77726a : 0xb8ad96, map: masonryTexture(base, 'quoin'), roughness: 0.9 });
  const iron = toon(0x2a2a2a, { roughness: 0.6, metalness: 0.6 });
  const wood = new THREE.MeshStandardMaterial({ map: woodTexture('#4a2e1a', 5, 'tower-door'), roughness: 0.8 });

  // A deep footing, so the tower stands firm where the shore slopes away under it.
  add(inked(new THREE.CylinderGeometry(foot + 0.4, foot + 0.7, 5, 28), dressed), 0, -2.3, 0);
  add(inked(new THREE.CylinderGeometry(top, foot, h, 28), stone), 0, h / 2, 0);
  for (const f of [0.3, 0.6, 0.85]) add(inked(new THREE.CylinderGeometry(radiusAt(f * h) + 0.12, radiusAt(f * h) + 0.16, 0.45, 28), dressed), 0, f * h, 0);

  // The door, in a stone surround proud of the leaning wall, with a step before it.
  add(inked(new THREE.BoxGeometry(2.3, 3.3, 0.9), dressed), 0, 1.65, foot - 0.1);
  // Its planks run up and down.
  add(new THREE.Mesh(new THREE.PlaneGeometry(2.6, 1.5), wood), 0, 1.5, foot + 0.36).rotation.z = Math.PI / 2;
  add(inked(new THREE.BoxGeometry(2.6, 0.3, 0.9), dressed), 0, 0.12, foot + 0.6);

  // Lit windows winding up the stair.
  const pane = new THREE.MeshBasicMaterial({ color: 0xffc26a });
  const windows = Math.round(h / 5);
  for (let i = 1; i < windows; i++) {
    const y = (i / windows) * h + 1.2;
    const w = new THREE.Group();
    w.add(inked(new THREE.BoxGeometry(1.1, 1.7, 0.4), dressed));
    const glass = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 1.15), pane);
    glass.position.z = 0.22;
    w.add(glass);
    const a = (i - 1) * 1.1;
    w.rotation.y = a;
    add(w, Math.sin(a) * radiusAt(y), y, Math.cos(a) * radiusAt(y));
  }

  // The gallery, its railing, and the fire in an iron cage under a cap.
  const deck = top * 1.5;
  add(inked(new THREE.CylinderGeometry(deck, top, top * 0.45, 28), dressed), 0, h - top * 0.2, 0);
  add(inked(new THREE.CylinderGeometry(deck, deck, 0.3, 28), dressed), 0, h + 0.15, 0);
  const rail = add(new THREE.Mesh(new THREE.TorusGeometry(deck - 0.12, 0.06, 6, 40), iron), 0, h + 1.35, 0);
  rail.rotation.x = Math.PI / 2;
  for (let i = 0; i < 20; i++) {
    const a = (i / 20) * Math.PI * 2;
    add(new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 1.1, 5), iron), Math.cos(a) * (deck - 0.12), h + 0.85, Math.sin(a) * (deck - 0.12));
  }
  const cage = top * 1.7;
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI * 2;
    add(new THREE.Mesh(new THREE.CylinderGeometry(top * 0.04, top * 0.04, cage, 6), iron), Math.cos(a) * top * 0.8, h + 0.3 + cage / 2, Math.sin(a) * top * 0.8);
  }
  add(inked(new THREE.ConeGeometry(top * 1.1, top * 0.9, 20), iron), 0, h + 0.3 + cage + top * 0.45, 0);
  add(inked(new THREE.SphereGeometry(top * 0.12, 10, 8), iron), 0, h + 0.3 + cage + top * 0.95, 0);

  const fire = new THREE.Mesh(new THREE.SphereGeometry(top * 0.5, 16, 12), new THREE.MeshBasicMaterial({ color: 0xffb050 }));
  add(fire, 0, h + 0.3 + cage * 0.45, 0);
  // Brighter the higher it burns, so it still falls on the ground below.
  const glow = 14 * (h / 9) ** 1.6;
  const light = new THREE.PointLight(0xffa040, glow, h * 3.3, 1.6);
  add(light, 0, h + 0.3 + cage * 0.55, 0);

  root.traverse((o) => (o.castShadow = o !== fire));
  return { root, fire, light, glow };
}
