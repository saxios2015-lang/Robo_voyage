import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { daylight } from './daynight';
import type { Person } from './people';
import { toon } from './toon';

// The hero's lamp on the islands (stefanos): a hurricane lamp to look at, an "oil lantern" in
// the game's words, since the voyage is set around 1400. It comes out by itself at dusk and
// goes away at dawn. It is carried in the left hand, so the right stays free for the ball,
// and it stands on the ground while a job needs both hands. DayNight's one lantern light
// does the lighting, so the lamp adds no light of its own for phones to pay for.

/** Night (0..1) at which the lamp comes out, and at which it goes away again. */
const LIGHT_AT = 0.4;
const DOUSE_AT = 0.25;
/** Where the left hand holds it, relative to the hero (who faces +Z). */
const HOLD = new THREE.Vector3(0.46, 1.16, 0.3);
/** The lamp's origin is its base; the hand holds it by the top of the bail. */
const BAIL = 0.47;
const FLAME = 0.19;
/** Seconds to take it out, put it away or set it down. */
const MOVE = 0.35;
const POWER = 26;

function lampMesh(): { g: THREE.Group; flame: THREE.Mesh; glow: THREE.Sprite } {
  const g = new THREE.Group();
  const at = (geo: THREE.BufferGeometry, y: number): THREE.BufferGeometry => geo.translate(0, y, 0);
  const tube = (pts: [number, number][], r: number): THREE.BufferGeometry =>
    new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map(([x, y]) => new THREE.Vector3(x, y, 0))), 14, r, 5);
  const metal = mergeGeometries([
    // The oil tank, the burner on it, and the chimney cap.
    at(new THREE.CylinderGeometry(0.075, 0.085, 0.07, 18), 0.035),
    at(new THREE.CylinderGeometry(0.035, 0.07, 0.025, 18), 0.082),
    at(new THREE.CylinderGeometry(0.038, 0.034, 0.035, 14), 0.11),
    at(new THREE.CylinderGeometry(0.03, 0.05, 0.03, 14), 0.295),
    at(new THREE.CylinderGeometry(0.034, 0.03, 0.035, 14), 0.325),
    at(new THREE.CylinderGeometry(0.01, 0.046, 0.02, 14), 0.352),
    // Air tubes up both sides, the wire round the glass, and the bail it hangs by.
    ...[-1, 1].map((s) => tube([[s * 0.07, 0.05], [s * 0.1, 0.1], [s * 0.1, 0.26], [s * 0.03, 0.325]], 0.009)),
    at(new THREE.TorusGeometry(0.064, 0.003, 5, 20).rotateX(Math.PI / 2), 0.195),
    tube([[-0.1, 0.24], [-0.085, 0.38], [0, BAIL], [0.085, 0.38], [0.1, 0.24]], 0.0045),
  ])!;
  const body = new THREE.Mesh(metal, toon(0x8c6a34, { roughness: 0.4, metalness: 0.6 }));
  const glass = new THREE.Mesh(
    new THREE.LatheGeometry([[0.034, 0.125], [0.052, 0.155], [0.06, 0.195], [0.05, 0.24], [0.032, 0.285]].map(([x, y]) => new THREE.Vector2(x, y)), 18),
    new THREE.MeshBasicMaterial({ color: 0xffb040, transparent: true, opacity: 0.45, depthWrite: false, side: THREE.DoubleSide }),
  );
  const flame = new THREE.Mesh(new THREE.SphereGeometry(0.02, 10, 8).scale(1, 2, 1), new THREE.MeshBasicMaterial({ color: new THREE.Color(4, 2.5, 1) }));
  flame.position.y = FLAME;
  // A soft halo, so it still reads as lit at the low picture qualities that have no bloom.
  const c = document.createElement('canvas');
  c.width = c.height = 64;
  const ctx = c.getContext('2d')!;
  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
  grad.addColorStop(0, 'rgba(255,190,100,0.55)');
  grad.addColorStop(0.35, 'rgba(255,150,60,0.16)');
  grad.addColorStop(1, 'rgba(255,130,40,0)');
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
  glow.position.y = FLAME;
  g.add(body, glass, flame, glow);
  return { g, flame, glow };
}

export class HandLamp {
  readonly root: THREE.Group;
  /** Where its light shines from, in the world. */
  readonly lightAt = new THREE.Vector3();
  /** How brightly it shines now, for the lantern light. */
  power = 0;
  lit = false;
  private flame: THREE.Mesh;
  private glow: THREE.Sprite;
  /** 0 put away .. 1 out. */
  private out = 0;
  /** 0 in the hand .. 1 standing on the ground. */
  private down = 0;
  private spot = new THREE.Vector3();
  private grip = new THREE.Object3D();

  constructor(private hero: Person) {
    const m = lampMesh();
    this.root = m.g;
    this.flame = m.flame;
    this.glow = m.glow;
    this.root.visible = false;
    this.grip.position.copy(HOLD);
    hero.root.add(this.grip);
  }

  /**
   * Call after the hero has been animated and placed. `setDown`: a job needs both hands.
   * `ground` gives the height at a point near the hero, or null where nothing can stand.
   */
  update(dt: number, t: number, moving: boolean, crouched: boolean, setDown: boolean, ground: (x: number, z: number) => number | null): void {
    const night = 1 - daylight().day;
    this.lit = night > (this.lit ? DOUSE_AT : LIGHT_AT);
    const step = dt / MOVE;
    const to = (v: number, goal: number): number => (goal > v ? Math.min(goal, v + step) : Math.max(goal, v - step));
    this.out = to(this.out, this.lit ? 1 : 0);
    if (setDown && (this.down === 0 || this.spot.distanceTo(this.hero.root.position) > 2)) this.findSpot(ground);
    this.down = to(this.down, setDown ? 1 : 0);

    this.root.visible = this.out > 0;
    const held = this.out * (1 - this.down);
    this.grip.position.y = HOLD.y - (crouched ? 0.35 : 0);
    this.hero.reachFor('left', held > 0 ? this.grip : null, THREE.MathUtils.smoothstep(held, 0, 1));
    if (!this.root.visible) {
      this.power = 0;
      return;
    }

    this.hero.handAt('left', this.root.position);
    this.root.position.y -= BAIL;
    this.root.position.lerp(this.spot, THREE.MathUtils.smoothstep(this.down, 0, 1));
    // It swings from the hand, more on the move.
    const swing = (moving ? 0.16 : 0.025) * (1 - this.down);
    this.root.rotation.set(Math.sin(t * (moving ? 8 : 1.7)) * swing, this.hero.root.rotation.y, Math.sin(t * (moving ? 4 : 1.3)) * swing * 0.6);
    this.root.scale.setScalar(Math.max(0.01, this.out));

    const flicker = 1 + Math.sin(t * 9.1) * 0.03 + Math.sin(t * 21.7) * 0.025;
    this.flame.scale.set(1, flicker * flicker, 1);
    this.glow.scale.setScalar(0.9 * flicker);
    // Shine from a little above the flame, so the ground right under it doesn't burn out.
    this.lightAt.copy(this.root.position);
    this.lightAt.y += FLAME + 0.8;
    this.power = POWER * this.out * flicker;
  }

  /** A place to stand it: by the left foot, or wherever else there is solid ground. */
  private findSpot(ground: (x: number, z: number) => number | null): void {
    const h = this.hero.root;
    for (const a of [1.1, 1.9, -1.1, -1.9, Math.PI]) {
      const x = h.position.x + Math.sin(h.rotation.y + a) * 0.75;
      const z = h.position.z + Math.cos(h.rotation.y + a) * 0.75;
      const y = ground(x, z);
      if (y === null) continue;
      this.spot.set(x, y, z);
      return;
    }
    this.spot.copy(h.position);
  }
}
