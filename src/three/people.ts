import * as THREE from 'three';
import { COLOURS, grainTexture, inked, toon } from './toon';

// Walking people for the islands, with life-like proportions (about 1.8 units tall).
// The model faces +Z; rotate the root to turn.

export interface Look {
  shirt: string;
  trousers?: string;
  hair: number;
  skin?: number;
  hat?: 'straw' | 'cap' | 'none';
  hatColour?: number;
  apron?: number;
}

const hex = (css: string): number => parseInt(css.replace('#', ''), 16);

/** A hired hand's look from the crew data (css colours). */
export function crewLook(c: { look: { shirt: string; hair: string; skin: string } }): Look {
  return { shirt: c.look.shirt, hair: hex(c.look.hair), skin: hex(c.look.skin), hat: 'none' };
}

export class Person {
  readonly root = new THREE.Group();
  private hips = new THREE.Group();
  private legs: THREE.Group[] = [];
  private arms: THREE.Group[] = [];
  private upper = new THREE.Group();
  private walk = 0;

  constructor(look: Look) {
    const skin = toon(look.skin ?? COLOURS.skin, { roughness: 0.7 });
    const shirt = toon(0xffffff, { map: grainTexture(look.shirt, 16, 'cloth', 64), roughness: 0.95 });
    const trousers = toon(0xffffff, { map: grainTexture(look.trousers ?? '#3b4a5c', 16, 'cloth', 64), roughness: 0.95 });
    this.root.add(this.hips);
    this.hips.position.y = 0.9;

    for (const x of [-0.1, 0.1]) {
      const leg = new THREE.Group();
      leg.position.set(x, 0, 0);
      const thigh = inked(new THREE.CapsuleGeometry(0.075, 0.38, 4, 8), trousers);
      thigh.position.y = -0.22;
      const shin = inked(new THREE.CapsuleGeometry(0.06, 0.38, 4, 8), trousers);
      shin.position.y = -0.62;
      const foot = inked(new THREE.BoxGeometry(0.1, 0.06, 0.22), toon(0x3a2a1c, { roughness: 0.6 }));
      foot.position.set(0, -0.87, 0.05);
      leg.add(thigh, shin, foot);
      this.legs.push(leg);
      this.hips.add(leg);
    }
    this.hips.add(this.upper);
    const torso = inked(new THREE.CapsuleGeometry(0.17, 0.36, 4, 12), shirt);
    torso.scale.set(1.15, 1, 0.75);
    torso.position.y = 0.3;
    this.upper.add(torso);
    if (look.apron !== undefined) {
      const apron = inked(new THREE.BoxGeometry(0.3, 0.5, 0.02), toon(look.apron, { roughness: 0.9 }));
      apron.position.set(0, 0.12, 0.14);
      this.upper.add(apron);
    }
    for (const x of [-0.25, 0.25]) {
      const arm = new THREE.Group();
      arm.position.set(x, 0.55, 0);
      const limb = inked(new THREE.CapsuleGeometry(0.05, 0.5, 4, 8), shirt);
      limb.position.y = -0.3;
      const hand = inked(new THREE.SphereGeometry(0.055, 8, 6), skin);
      hand.position.y = -0.6;
      arm.add(limb, hand);
      this.arms.push(arm);
      this.upper.add(arm);
    }
    const neck = inked(new THREE.CylinderGeometry(0.05, 0.06, 0.1, 8), skin);
    neck.position.y = 0.66;
    const head = inked(new THREE.SphereGeometry(0.12, 18, 14), skin);
    head.scale.set(0.9, 1.1, 1);
    head.position.y = 0.82;
    const hair = inked(new THREE.SphereGeometry(0.127, 16, 10, 0, Math.PI * 2, 0, Math.PI * 0.55), toon(look.hair, { roughness: 0.9 }));
    hair.position.set(0, 0.85, -0.01);
    hair.rotation.x = -0.25;
    const nose = inked(new THREE.ConeGeometry(0.02, 0.05, 6), skin);
    nose.rotation.x = Math.PI / 2;
    nose.position.set(0, 0.81, 0.12);
    this.upper.add(neck, head, hair, nose);
    for (const x of [-0.04, 0.04]) {
      const eye = new THREE.Mesh(new THREE.SphereGeometry(0.012, 6, 6), toon(0x1a1a1a, { roughness: 0.2 }));
      eye.position.set(x, 0.84, 0.105);
      this.upper.add(eye);
    }
    const hatMat = toon(look.hatColour ?? 0xc8b07a, { roughness: 0.95 });
    if (look.hat === 'straw') {
      const brim = inked(new THREE.CylinderGeometry(0.26, 0.26, 0.015, 24), hatMat);
      brim.position.y = 0.93;
      const crown = inked(new THREE.CylinderGeometry(0.1, 0.12, 0.1, 16), hatMat);
      crown.position.y = 0.99;
      this.upper.add(brim, crown);
    } else if (look.hat === 'cap') {
      const cap = inked(new THREE.SphereGeometry(0.132, 16, 8, 0, Math.PI * 2, 0, Math.PI * 0.42), hatMat);
      cap.position.y = 0.87;
      const peak = inked(new THREE.CylinderGeometry(0.09, 0.1, 0.012, 12, 1, false, -Math.PI / 2, Math.PI), hatMat);
      peak.position.set(0, 0.9, 0.09);
      this.upper.add(cap, peak);
    }
  }

  /** Walk cycle while `moving`, a gentle breathing idle otherwise. */
  update(dt: number, moving: boolean, t: number): void {
    if (moving) this.walk += dt * 9;
    else this.walk *= Math.exp(-10 * dt);
    const s = Math.sin(this.walk);
    this.legs[0].rotation.x = s * 0.55;
    this.legs[1].rotation.x = -s * 0.55;
    this.arms[0].rotation.x = -s * 0.45;
    this.arms[1].rotation.x = s * 0.45;
    this.arms[0].rotation.z = 0.06;
    this.arms[1].rotation.z = -0.06;
    this.hips.position.y = 0.9 + (moving ? Math.abs(Math.cos(this.walk)) * 0.04 : Math.sin(t * 1.8) * 0.006);
    this.upper.rotation.x = moving ? 0.06 : 0;
  }

  /** Dig animation: both arms drive a spade down. */
  dig(t: number): void {
    const a = -1.2 + Math.sin(t * 9) * 0.5;
    this.arms[0].rotation.x = a;
    this.arms[1].rotation.x = a;
    this.upper.rotation.x = 0.35 + Math.sin(t * 9) * 0.12;
  }

  /** Seated on a thwart facing the stern, arms forward on the oars; `lean` follows the stroke. */
  sit(lean = 0): void {
    this.hips.position.y = 0;
    this.legs[0].rotation.x = -1.25;
    this.legs[1].rotation.x = -1.25;
    this.upper.rotation.x = lean;
    this.arms[0].rotation.x = -1.25 - lean;
    this.arms[1].rotation.x = -1.25 - lean;
  }

  /** Crouch toward the ground (picking up clams). */
  crouch(amount: number): void {
    this.upper.rotation.x = amount * 0.8;
    this.hips.position.y = 0.9 - amount * 0.2;
  }
}
