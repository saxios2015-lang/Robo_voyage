import * as THREE from 'three';
import type { Sky } from 'three/examples/jsm/objects/Sky.js';
import type { Water } from './water';

// Day and night. One clock runs for the whole game, at sea and ashore: a full day
// takes DAY_SECONDS, about a third of it night. Each scene keeps lighting itself for
// its weather as before; just before it renders, DayNight scales that lighting to the
// hour (sun height and colour, exposure, fog and sky towards a moonlit blue), draws
// stars and the moon, and lights a lantern near the player. After the render it puts
// the scene's own values back, so weather and fog code never see the night tint.

export const DAY_SECONDS = 540;
/** The voyage starts mid-morning. */
const START = 0.33;
const t0 = performance.now() / 1000;
let skip = 0;

/** Time of day: 0 midnight, 0.25 dawn-ish, 0.5 noon. */
export function timeOfDay(): number {
  return (START + (performance.now() / 1000 - t0 + skip) / DAY_SECONDS) % 1;
}

/** Testing helper: jump the clock to a time of day. */
export function setTimeOfDay(f: number): void {
  const now = (START + (performance.now() / 1000 - t0) / DAY_SECONDS) % 1;
  skip = (((f - now) % 1) + 1) % 1 * DAY_SECONDS;
}

export interface Daylight {
  /** Sun height, sine of its elevation (negative below the horizon). */
  sinE: number;
  /** 1 in full day, 0 at night. */
  day: number;
  /** Golden-hour warmth near sunrise and sunset, 0..1. */
  warm: number;
}

export function daylight(f = timeOfDay()): Daylight {
  // Shifted so the sun is up about two thirds of the time.
  const sinE = Math.max(-1, Math.min(1, (-Math.cos(f * Math.PI * 2) + 0.5) * 0.62));
  const day = THREE.MathUtils.smoothstep(sinE, -0.1, 0.12);
  const warm = day * (1 - THREE.MathUtils.smoothstep(sinE, 0.05, 0.3));
  return { sinE, day, warm };
}

const NIGHT = new THREE.Color(0x0b1424);
/** A moonlit night sky: deep blue, never black. */
const MOON_SKY = new THREE.Color(0x1b2c4a);
/** Fog and haze on a moonlit night. */
const MOON_HAZE = new THREE.Color(0x22324c);
const DUSK = new THREE.Color(0xe08a52);
const MOON = new THREE.Color(0x9fb6d8);

export class DayNight {
  private stars: THREE.Points;
  private moon: THREE.Sprite;
  readonly lantern = new THREE.PointLight(0xffb060, 0, 22, 1.4);
  private saved: Record<string, unknown> = {};
  /** The sun's direction at noon on the horizontal (where the glitter path lies). */
  private heading: THREE.Vector3;
  /** Where the moon hangs: ahead and to the left of the voyage, so its path lies on the sea in view. */
  private moonDir: THREE.Vector3;

  constructor(
    private scene: THREE.Scene,
    private renderer: THREE.WebGLRenderer,
    private sun: THREE.DirectionalLight,
    private hemi: THREE.HemisphereLight,
    private sky: Sky,
    private water: Water,
    private sunDir: THREE.Vector3,
    private starRadius = 1400,
    private clouds: THREE.Object3D | null = null,
  ) {
    this.heading = new THREE.Vector3(sunDir.x, 0, sunDir.z).normalize();
    this.moonDir = this.heading.clone().applyAxisAngle(new THREE.Vector3(0, 1, 0), 0.6).setY(0.2).normalize();
    const pts: number[] = [];
    for (let i = 0; i < 1400; i++) {
      const v = new THREE.Vector3(Math.random() - 0.5, Math.random() * 0.9 + 0.05, Math.random() - 0.5).normalize().multiplyScalar(starRadius);
      pts.push(v.x, v.y, v.z);
    }
    this.stars = new THREE.Points(
      new THREE.BufferGeometry().setAttribute('position', new THREE.Float32BufferAttribute(pts, 3)),
      new THREE.PointsMaterial({ color: 0xffffff, size: 1.6, sizeAttenuation: false, transparent: true, opacity: 0, fog: false, depthWrite: false }),
    );
    this.stars.frustumCulled = false;
    this.stars.renderOrder = -50;
    const c = document.createElement('canvas');
    c.width = c.height = 64;
    const ctx = c.getContext('2d')!;
    const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
    // A bright disc with a soft halo; bloom adds the glow around it.
    g.addColorStop(0, 'rgba(255,255,255,1)');
    g.addColorStop(0.2, 'rgba(245,248,255,1)');
    g.addColorStop(0.24, 'rgba(200,215,245,0.45)');
    g.addColorStop(0.5, 'rgba(160,185,235,0.12)');
    g.addColorStop(1, 'rgba(140,170,230,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 64);
    this.moon = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), fog: false, transparent: true, depthWrite: false }));
    this.moon.scale.setScalar(starRadius * 0.2);
    scene.add(this.stars, this.moon, this.lantern);
  }

  /**
   * Tint the scene for the hour. Call right before rendering; call restore() right after.
   * `lanternPower`: how brightly the lantern shines, if it isn't simply on by night.
   */
  apply(camera: THREE.Camera, lanternAt: THREE.Vector3 | null, storm = false, lanternPower?: number): void {
    const { sinE, day, warm } = daylight();
    const s = this.saved;
    const fog = this.scene.fog as THREE.Fog | null;
    const wu = this.water.uniforms;
    s.exposure = this.renderer.toneMappingExposure;
    s.sunI = this.sun.intensity;
    s.sunC = this.sun.color.clone();
    s.hemiI = this.hemi.intensity;
    s.hemiC = this.hemi.color.clone();
    s.fog = fog?.color.clone();
    s.bg = this.scene.background;
    s.env = this.scene.environmentIntensity;
    s.zenith = (wu.uZenith.value as THREE.Color).clone();
    s.horizon = (wu.uHorizon.value as THREE.Color).clone();
    s.sunCol = (wu.uSunColour.value as THREE.Color).clone();
    s.skyVis = this.sky.visible;
    s.cloudVis = this.clouds?.visible ?? false;

    // Sun (or, at night, moon) direction: rises and sets along the same bearing.
    const e = Math.asin(Math.max(-1, Math.min(1, sinE)));
    const lightE = Math.max(0.06, e);
    // By day the light comes from the sun; through dusk it swings over to the moon.
    const sunNow = this.heading.clone().multiplyScalar(Math.cos(lightE)).setY(Math.sin(lightE));
    this.sunDir.copy(sunNow.lerp(this.moonDir, THREE.MathUtils.smoothstep(1 - day, 0.4, 0.9))).normalize();
    (wu.uSun.value as THREE.Vector3).copy(this.sunDir);
    (this.sky.material.uniforms.sunPosition.value as THREE.Vector3).copy(this.heading).multiplyScalar(Math.cos(e)).setY(Math.sin(e));

    const night = 1 - day;
    // Moonlit nights: dimmer and bluer than day, but you can still see the sea, the
    // islands and the boat. Storm nights stay much darker (no moon through the cloud).
    const moonlit = storm ? 0.35 : 1;
    this.renderer.toneMappingExposure = (s.exposure as number) * (0.72 + 0.28 * day) * (1 + warm * 0.08);
    this.sun.intensity = (s.sunI as number) * (day * (1 - warm * 0.35)) + night * 1.5 * moonlit;
    this.sun.color.copy(s.sunC as THREE.Color).lerp(DUSK, warm * 0.7).lerp(MOON, night);
    this.hemi.intensity = (s.hemiI as number) * (0.55 + 0.45 * day);
    this.hemi.color.setHex(0xbcd6ee).lerp(MOON, night);
    this.scene.environmentIntensity = (s.env as number) * (0.3 + 0.7 * day);
    const haze = storm ? NIGHT : MOON_HAZE;
    if (fog) fog.color.copy(s.fog as THREE.Color).lerp(DUSK, warm * 0.35).lerp(haze, night * 0.9);
    // The day sky fades into a deep moonlit blue rather than black.
    const nightSky = storm ? NIGHT : MOON_SKY;
    this.scene.background = s.bg instanceof THREE.Color ? (s.bg as THREE.Color).clone().lerp(nightSky, night * 0.9) : night > 0.03 ? nightSky.clone() : null;
    (wu.uZenith.value as THREE.Color).lerp(nightSky, night * 0.9);
    (wu.uHorizon.value as THREE.Color).lerp(DUSK, warm * 0.3).lerp(haze, night * 0.9);
    // Moonlight on the water: a silver path under the moon.
    (wu.uSunColour.value as THREE.Color).lerp(DUSK, warm * 0.6).lerp(MOON, night).multiplyScalar(day + night * 0.8 * moonlit);
    // The day sky fades out; stars and the moon come out.
    this.sky.visible = (s.skyVis as boolean) && day > 0.03;
    // Sunlit cloud sprites would glow in the dark: they go with the sun.
    if (this.clouds) this.clouds.visible = (s.cloudVis as boolean) && day > 0.35;
    this.stars.position.copy(camera.position);
    (this.stars.material as THREE.PointsMaterial).opacity = storm ? 0 : Math.max(0, night - 0.15) * 1.1;
    this.moon.position.copy(camera.position).addScaledVector(this.moonDir, this.starRadius * 0.9);
    (this.moon.material as THREE.SpriteMaterial).opacity = storm ? 0 : night;
    this.moon.visible = night > 0.02;
    // A lantern hung near the player once it gets dark.
    this.lantern.intensity = lanternPower ?? night * 9;
    if (lanternAt) this.lantern.position.copy(lanternAt);
  }

  restore(): void {
    const s = this.saved;
    const fog = this.scene.fog as THREE.Fog | null;
    const wu = this.water.uniforms;
    this.renderer.toneMappingExposure = s.exposure as number;
    this.sun.intensity = s.sunI as number;
    this.sun.color.copy(s.sunC as THREE.Color);
    this.hemi.intensity = s.hemiI as number;
    this.hemi.color.copy(s.hemiC as THREE.Color);
    this.scene.environmentIntensity = s.env as number;
    if (fog && s.fog) fog.color.copy(s.fog as THREE.Color);
    this.scene.background = s.bg as THREE.Color | null;
    (wu.uZenith.value as THREE.Color).copy(s.zenith as THREE.Color);
    (wu.uHorizon.value as THREE.Color).copy(s.horizon as THREE.Color);
    (wu.uSunColour.value as THREE.Color).copy(s.sunCol as THREE.Color);
    this.sky.visible = s.skyVis as boolean;
    if (this.clouds) this.clouds.visible = s.cloudVis as boolean;
  }
}
