import * as THREE from 'three';

// A realistic open sea. Geometry rolls with a sum of long swells; the surface gets
// fine ripples from a scrolling normal map, a Fresnel blend between deep water and
// the sky's reflection, a sun glitter path, and foam on crests.
//
// Big set-piece waves, whirlpools and current bands are part of the water itself,
// so the boat rides real slopes. The same maths runs in JS (waveHeight) so the boat
// floats exactly on the drawn surface.

const WAVES = [
  // dirX, dirZ, wavelength, amplitude, speed
  [0.8, 0.6, 110, 0.9, 10],
  [-0.45, 0.89, 63, 0.55, 8],
  [0.25, -0.97, 37, 0.28, 6],
  [-0.9, -0.43, 23, 0.14, 5],
  [0.6, -0.8, 14, 0.07, 4],
] as const;

export const MAX_SWELLS = 4;
export const MAX_WHIRLS = 2;
export const MAX_BANDS = 3;
/** Wake trail: stern positions over the last few seconds, newest first. */
const TRAIL = 20;
const TRAIL_STEP = 0.2;
const TRAIL_SECONDS = TRAIL * TRAIL_STEP;

/** A travelling wall of water: crest line perpendicular to (dx, dz) at distance `pos` along it. */
export interface Swell {
  dx: number;
  dz: number;
  pos: number;
  amp: number;
}

export interface WhirlSpec {
  x: number;
  z: number;
  radius: number;
  depth: number;
}

export interface BandSpec {
  z0: number;
  z1: number;
  x0: number;
  x1: number;
  dx: number;
  dz: number;
  /** A gentle S-bend in world units: the band's centre shifts amp * sin(x * 2pi / len + phase) along z. */
  bend?: { amp: number; len: number; phase: number };
}

const SWELL_WIDTH = 7;
/** Swells taller than this (m) get proportionally broader. */
const SWELL_BROAD = 22;

export class SeaState {
  swells: Swell[] = [];
  whirls: WhirlSpec[] = [];
  bands: BandSpec[] = [];
  calm = 1;
}

/** Height of the sea at world (x, z) and time t, matching the shader. */
export function waveHeight(x: number, z: number, t: number, sea?: SeaState): number {
  let h = 0;
  for (const [dx, dz, len, amp, spd] of WAVES) {
    const k = (Math.PI * 2) / len;
    h += Math.sin((x * dx + z * dz) * k + t * spd * k) * amp;
  }
  h *= sea?.calm ?? 1;
  if (sea) {
    for (const s of sea.swells) {
      const d = x * s.dx + z * s.dz - s.pos;
      h += swellProfile(d, s.amp) * s.amp;
    }
    for (const w of sea.whirls) {
      const r = Math.hypot(x - w.x, z - w.z);
      if (r < w.radius) h -= w.depth * Math.pow(1 - r / w.radius, 2.2);
    }
  }
  return h;
}

/** Steep front (positive d is ahead of the crest), long gentle back. */
function swellProfile(d: number, amp = 0): number {
  // A monster wave is broader too, so it rises as a hill of water, not a wall.
  const w = (d > 0 ? SWELL_WIDTH * 0.55 : SWELL_WIDTH * 1.6) * Math.max(1, amp / SWELL_BROAD);
  return Math.exp(-(d * d) / (w * w));
}

export const HORIZON = new THREE.Color(0xa6c4dc);
export const ZENITH = new THREE.Color(0x3d7fc4);

export class Water {
  readonly mesh: THREE.Mesh;
  readonly uniforms: Record<string, THREE.IUniform>;
  private readonly cell: number;

  constructor(sunDir: THREE.Vector3, size = 2400, segments = 260) {
    const geo = new THREE.PlaneGeometry(size, size, segments, segments);
    geo.rotateX(-Math.PI / 2);
    this.cell = size / segments;
    const normals = new THREE.TextureLoader().load('textures/waternormals.jpg');
    normals.wrapS = normals.wrapT = THREE.RepeatWrapping;
    normals.anisotropy = 8;
    this.uniforms = {
      uTime: { value: 0 },
      uCalm: { value: 1 },
      uNormals: { value: normals },
      uSun: { value: sunDir.clone().normalize() },
      uSunColour: { value: new THREE.Color(1.0, 0.93, 0.8) },
      uDeep: { value: new THREE.Color(0x02253d) },
      uShallow: { value: new THREE.Color(0x0f6a78) },
      uZenith: { value: ZENITH.clone() },
      uHorizon: { value: HORIZON.clone() },
      uFogNear: { value: 180 },
      uFogFar: { value: 900 },
      uDim: { value: 1 },
      uSwells: { value: Array.from({ length: MAX_SWELLS }, () => new THREE.Vector4()) },
      uSwellCount: { value: 0 },
      uWhirls: { value: Array.from({ length: MAX_WHIRLS }, () => new THREE.Vector4()) },
      uWhirlCount: { value: 0 },
      uBands: { value: Array.from({ length: MAX_BANDS }, () => new THREE.Vector4()) },
      uBandDirs: { value: Array.from({ length: MAX_BANDS }, () => new THREE.Vector2()) },
      uBandBends: { value: Array.from({ length: MAX_BANDS }, () => new THREE.Vector3()) },
      uBandCount: { value: 0 },
      // The player's boat: position + forward, half length / half beam / speed 0..1.
      uBoat: { value: new THREE.Vector4(0, 0, 0, -1) },
      uBoatDim: { value: new THREE.Vector3(2.1, 0.8, 0) },
      uTrail: { value: Array.from({ length: TRAIL }, () => new THREE.Vector4()) },
      // How much the open sea breaks into whitecaps (0 glassy .. 1 a gale).
      uWhitecaps: { value: 0.3 },
    };

    const sum = WAVES.map(([dx, dz, len, amp, spd]) => {
      const k = ((Math.PI * 2) / len).toFixed(5);
      const d = `vec2(${dx.toFixed(3)}, ${dz.toFixed(3)})`;
      return `{ float ph = dot(p, ${d}) * ${k} + uTime * ${spd.toFixed(2)} * ${k};
              h += sin(ph) * ${amp.toFixed(3)}; g += cos(ph) * ${amp.toFixed(3)} * ${k} * ${d}; }`;
    }).join('\n');

    const common = /* glsl */ `
      uniform float uTime;
      uniform float uCalm;
      uniform vec4 uSwells[${MAX_SWELLS}];
      uniform int uSwellCount;
      uniform vec4 uWhirls[${MAX_WHIRLS}];
      uniform int uWhirlCount;
      // Height and gradient (xz); crest and whirl say how much foam to add.
      vec3 sea(vec2 p, out float crest, out float whirl) {
        float h = 0.0;
        vec2 g = vec2(0.0);
        ${sum}
        h *= uCalm; g *= uCalm;
        crest = 0.0;
        whirl = 0.0;
        for (int i = 0; i < ${MAX_SWELLS}; i++) {
          if (i >= uSwellCount) break;
          vec4 s = uSwells[i];
          float d = dot(p, s.xy) - s.z;
          float w = (d > 0.0 ? ${(SWELL_WIDTH * 0.55).toFixed(3)} : ${(SWELL_WIDTH * 1.6).toFixed(3)}) * max(1.0, s.w / ${SWELL_BROAD.toFixed(1)});
          float e = exp(-(d * d) / (w * w));
          h += e * s.w;
          g += s.xy * (-2.0 * d / (w * w)) * e * s.w;
          // Whitecaps only along the steep front just below the top of the crest.
          crest = max(crest, smoothstep(0.7, 0.98, e) * smoothstep(0.8, 2.0, s.w) * smoothstep(-1.5, 0.8, d));
        }
        for (int i = 0; i < ${MAX_WHIRLS}; i++) {
          if (i >= uWhirlCount) break;
          vec4 wv = uWhirls[i];
          vec2 r = p - wv.xy;
          float rl = length(r);
          if (rl < wv.z) {
            float k = 1.0 - rl / wv.z;
            h -= wv.w * pow(k, 2.2);
            g += (r / max(rl, 0.001)) * wv.w * 2.2 * pow(k, 1.2) / wv.z;
            whirl = max(whirl, k);
          }
        }
        return vec3(h, g);
      }
    `;

    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: /* glsl */ `
        ${common}
        varying vec3 vWorld;
        varying vec2 vGrad;
        varying float vH;
        varying float vCrest;
        varying float vWhirl;
        void main() {
          vec4 p = modelMatrix * vec4(position, 1.0);
          float crest, whirl;
          vec3 hg = sea(p.xz, crest, whirl);
          p.y += hg.x;
          vWorld = p.xyz;
          vH = hg.x;
          vGrad = hg.yz;
          vCrest = crest;
          vWhirl = whirl;
          gl_Position = projectionMatrix * viewMatrix * p;
        }
      `,
      fragmentShader: /* glsl */ `
        uniform float uTime;
        uniform sampler2D uNormals;
        uniform vec3 uSun, uSunColour, uDeep, uShallow, uZenith, uHorizon;
        uniform float uFogNear, uFogFar, uDim;
        uniform vec4 uWhirls[${MAX_WHIRLS}];
        uniform int uWhirlCount;
        uniform vec4 uBands[${MAX_BANDS}];
        uniform vec2 uBandDirs[${MAX_BANDS}];
        uniform vec3 uBandBends[${MAX_BANDS}];
        uniform int uBandCount;
        uniform vec4 uBoat;
        uniform vec3 uBoatDim;
        uniform vec4 uTrail[${TRAIL}];
        uniform float uWhitecaps;
        varying vec3 vWorld;
        varying vec2 vGrad;
        varying float vH;
        varying float vCrest;
        varying float vWhirl;

        vec3 ripple(vec2 uv, float scale, vec2 drift) {
          return texture2D(uNormals, uv / scale + drift * uTime).rgb * 2.0 - 1.0;
        }

        void main() {
          vec2 p = vWorld.xz;
          float dist = distance(vWorld, cameraPosition);
          // Ripples fade with distance so the far sea doesn't shimmer.
          float near = 1.0 - smoothstep(60.0, 500.0, dist);
          vec3 r1 = ripple(p, 22.0, vec2(0.010, 0.006));
          vec3 r2 = ripple(p, 9.0, vec2(-0.012, 0.015));
          vec3 r3 = ripple(p, 61.0, vec2(0.004, -0.003));
          vec3 r4 = ripple(p, 170.0, vec2(-0.002, 0.0015));
          // Wind slicks: broad patches of calmer and rougher water, as on any real sea.
          float slick = texture2D(uNormals, p / 520.0 + vec2(uTime * 0.0008, 0.0)).r;
          float rough = mix(0.5, 1.35, smoothstep(0.32, 0.68, slick));
          vec2 rip = ((r1.xy + r2.xy * 0.6) * near * 0.22 + r3.xy * 0.12) * rough + r4.xy * 0.08;
          vec3 n = normalize(vec3(-vGrad.x - rip.x, 1.0, -vGrad.y - rip.y));

          vec3 v = normalize(cameraPosition - vWorld);
          // Far away the ripples average out: lean the normal back toward the swell's.
          vec3 nSwell = normalize(vec3(-vGrad.x, 1.0, -vGrad.y));
          float ndv = max(dot(n, v), 0.0);
          float fres = 0.02 + 0.98 * pow(1.0 - ndv, 5.0);
          vec3 rdir = reflect(-v, n);
          rdir.y = abs(rdir.y);
          // Sky in the reflection: brighter, hazier band at the horizon, deeper blue overhead,
          // with soft streaks of high cloud so the sea doesn't mirror a flat gradient.
          float up = clamp(rdir.y, 0.0, 1.0);
          vec3 sky = mix(uHorizon * 1.08, uZenith, pow(up, 0.45));
          float cloud = texture2D(uNormals, rdir.xz / (rdir.y + 0.15) * 0.09 + vec2(uTime * 0.002, 0.0)).r;
          sky = mix(sky, uHorizon * 1.15, smoothstep(0.55, 0.85, cloud) * 0.35 * (1.0 - up));
          float sunGlow = pow(max(dot(rdir, uSun), 0.0), 8.0);
          sky += uSunColour * sunGlow * 0.3;

          // Body colour: deep blue-black below, lit blue-green where light passes through
          // the thin tops of the waves (strongest looking toward the sun).
          float lit = clamp(dot(uSun, n) * 0.6 + 0.4, 0.0, 1.0);
          vec3 body = uDeep * (0.5 + 0.5 * lit);
          vec3 toSun = normalize(vec3(uSun.x, 0.0, uSun.z) + 1e-4);
          float back = pow(clamp(dot(-v, toSun) * 0.5 + 0.5, 0.0, 1.0), 3.0);
          float thin = smoothstep(-0.3, 1.6, vH);
          float sss = thin * lit * (0.12 + back * 1.3) * (0.4 + 0.6 * clamp(uSun.y * 2.0, 0.0, 1.0));
          body += uShallow * sss * 0.5;

          vec3 col = mix(body, sky, fres);
          // Sun glitter: a sharp core from the rippled normal and a broad path that
          // widens with distance, the way a real glitter path does.
          float sd = max(dot(rdir, uSun), 0.0);
          float shine = mix(1400.0, 120.0, smoothstep(30.0, 600.0, dist)) / rough;
          col += uSunColour * (pow(sd, shine) * 9.0 + pow(sd, 70.0) * 0.35) * smoothstep(-0.02, 0.1, uSun.y);
          // Slicks read as slightly darker, glassier water.
          col *= mix(0.94, 1.03, smoothstep(0.32, 0.68, slick));

          // Foam: lacy, on the steep tops of the highest waves only, heavy on big swells,
          // streaks in whirlpools and currents.
          // Normal-map x and y channels make good 0..1 noise (z is almost always 1).
          float noise = texture2D(uNormals, p / 7.0 + vec2(uTime * 0.03, 0.0)).r;
          float noise2 = texture2D(uNormals, p / 3.1 - vec2(0.0, uTime * 0.05)).g;
          float lace = texture2D(uNormals, p / 1.7 + vec2(uTime * 0.02, -uTime * 0.015)).r;
          float steep = length(vGrad);
          float cap = smoothstep(1.45, 1.85, vH + (noise - 0.5) * 0.7) * smoothstep(0.08, 0.2, steep + noise2 * 0.1);
          float foam = cap * smoothstep(0.35, 0.65, lace) * 0.75;
          foam = max(foam, smoothstep(0.35, 0.8, vCrest * (0.4 + noise2 * 1.0)) * (0.65 + lace * 0.35));
          // Whitecaps: scattered crests breaking and fading all over the open sea.
          {
            float capN = texture2D(uNormals, p / 41.0 + vec2(uTime * 0.011, uTime * 0.007)).g;
            float life = 0.5 + 0.5 * sin(uTime * 0.7 + capN * 14.0 + p.x * 0.01);
            float wc = smoothstep(0.74 - uWhitecaps * 0.2, 0.92, capN) * smoothstep(-0.2, 1.0, vH) * life;
            wc *= smoothstep(0.35, 0.7, lace + noise * 0.3) * (0.6 + rough * 0.4);
            foam = max(foam, wc * uWhitecaps * 1.6 * (1.0 - smoothstep(250.0, 800.0, dist) * 0.6));
          }
          // The boat: a ring of foam where the hull meets the water, a bow wave, the V of
          // its Kelvin wake and a churned trail of white water behind it.
          vec2 bd = p - uBoat.xy;
          if (dot(bd, bd) < 9000.0) {
            vec2 fw = uBoat.zw;
            vec2 rt = vec2(-fw.y, fw.x);
            float along = dot(bd, fw);
            float lat = dot(bd, rt);
            float L = uBoatDim.x;
            float B = uBoatDim.y;
            float spd = uBoatDim.z;
            float e = length(vec2(along / L, lat / B));
            float ring = smoothstep(0.95, 1.0, e) * (1.0 - smoothstep(1.02, 1.1 + spd * 0.15, e));
            float bow = smoothstep(0.2, 1.0, along / L);
            float bubbles = smoothstep(0.42, 0.72, lace * 0.75 + noise2 * 0.45);
            foam = max(foam, ring * (0.25 + spd * 0.35 + bow * spd * 0.5) * bubbles);
            float back = -along - L * 0.7;
            if (back > 0.0) {
              float arm = abs(abs(lat) - back * 0.36 - B * 0.5);
              float armF = (1.0 - smoothstep(0.0, 0.25 + back * 0.04, arm)) * (1.0 - smoothstep(6.0, 22.0 + 30.0 * spd, back)) * spd;
              foam = max(foam, armF * bubbles * 0.6);
            }
            float tr = 0.0;
            for (int i = 0; i < ${TRAIL - 1}; i++) {
              vec4 a = uTrail[i];
              vec4 c = uTrail[i + 1];
              if (c.w <= 0.0) break;
              vec2 ab = c.xy - a.xy;
              float h = clamp(dot(p - a.xy, ab) / max(dot(ab, ab), 1e-4), 0.0, 1.0);
              float d = length(p - a.xy - ab * h);
              float age = mix(a.z, c.z, h);
              float s = mix(a.w, c.w, h);
              float w = B * 0.45 + age * 0.55;
              float fade = 1.0 - age / ${TRAIL_SECONDS.toFixed(1)};
              tr = max(tr, (1.0 - smoothstep(w * 0.2, w, d)) * s * fade * fade);
            }
            // Broken, bubbly white water rather than a painted stripe.
            foam = max(foam, tr * smoothstep(0.5, 0.85, lace * 0.6 + noise2 * 0.6) * 0.8);
            // Churned water behind the boat is paler and greener.
            col += uShallow * tr * 0.3;
          }
          if (vWhirl > 0.0) {
            for (int i = 0; i < ${MAX_WHIRLS}; i++) {
              if (i >= uWhirlCount) break;
              vec2 r = p - uWhirls[i].xy;
              float ang = atan(r.y, r.x);
              float rl = length(r);
              float arms = sin(ang * 5.0 + rl * 0.45 - uTime * 3.2);
              foam = max(foam, smoothstep(0.55, 0.95, arms * 0.5 + 0.5 + noise2 * 0.25) * vWhirl * 0.9);
              col = mix(col, uDeep * 0.4, smoothstep(0.75, 1.0, vWhirl));
            }
          }
          for (int i = 0; i < ${MAX_BANDS}; i++) {
            if (i >= uBandCount) break;
            vec4 b = uBands[i];
            // A curved band: shift it along z by its bend here, and turn its flow with it.
            vec3 bn = uBandBends[i];
            float bk = bn.y > 0.0 ? 6.2831853 / bn.y : 0.0;
            float off = bn.x * sin(p.x * bk + bn.z);
            float slope = bn.x * bk * cos(p.x * bk + bn.z);
            vec2 pp = vec2(p.x, p.y - off);
            if (pp.y > b.x && pp.y < b.y && pp.x > b.z && pp.x < b.w) {
              vec2 d0 = uBandDirs[i];
              vec2 d = normalize(vec2(d0.x - d0.y * slope, d0.x * slope + d0.y));
              vec2 q = vec2(dot(p, d), dot(p, vec2(-d.y, d.x)));
              float edge = smoothstep(0.0, 6.0, pp.y - b.x) * smoothstep(0.0, 6.0, b.y - pp.y)
                * smoothstep(0.0, 6.0, p.x - b.z) * smoothstep(0.0, 6.0, b.w - p.x);
              // Fast-moving foam streaks and a darker, choppier band show where the water runs.
              float streak = texture2D(uNormals, vec2((q.x - uTime * 7.0) / 30.0, q.y / 2.0)).r;
              float streak2 = texture2D(uNormals, vec2((q.x - uTime * 9.5) / 18.0 + 0.37, q.y / 1.3 + 0.61)).g;
              foam = max(foam, smoothstep(0.6, 0.8, streak) * 0.85 * edge);
              foam = max(foam, smoothstep(0.7, 0.85, streak2) * 0.6 * edge);
              col = mix(col, col * vec3(0.7, 0.82, 0.86), edge);
              // Bright edges where it meets still water.
              float rim = (1.0 - smoothstep(0.0, 3.0, min(min(pp.y - b.x, b.y - pp.y), min(p.x - b.z, b.w - p.x)))) * 0.6;
              foam = max(foam, rim * smoothstep(0.4, 0.7, streak));
            }
          }
          // Foam is lit like a rough white surface, not glowing paint.
          vec3 foamCol = vec3(0.86, 0.9, 0.93) * (0.55 + 0.45 * max(dot(nSwell, uSun), 0.0)) + uZenith * 0.12;
          col = mix(col, foamCol, clamp(foam, 0.0, 1.0));
          col *= uDim;

          float f = smoothstep(uFogNear, uFogFar, dist);
          col = mix(col, uHorizon * uDim, f);
          gl_FragColor = vec4(col, 1.0);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
        }
      `,
    });
    // Skip pixels a boat's hull mask marked, so the sea never shows inside a hull.
    mat.stencilWrite = true;
    mat.stencilRef = 1;
    mat.stencilFunc = THREE.NotEqualStencilFunc;
    mat.stencilFail = THREE.KeepStencilOp;
    mat.stencilZFail = THREE.KeepStencilOp;
    mat.stencilZPass = THREE.KeepStencilOp;
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.frustumCulled = false;
  }

  /** Keep the plane under the camera, snapped to its grid so the surface doesn't swim. */
  update(t: number, centre: THREE.Vector3, sea: SeaState): void {
    const u = this.uniforms;
    u.uTime.value = t;
    u.uCalm.value = sea.calm;
    this.mesh.position.set(Math.round(centre.x / this.cell) * this.cell, 0, Math.round(centre.z / this.cell) * this.cell);
    const sw = u.uSwells.value as THREE.Vector4[];
    sea.swells.slice(0, MAX_SWELLS).forEach((s, i) => sw[i].set(s.dx, s.dz, s.pos, s.amp));
    u.uSwellCount.value = Math.min(MAX_SWELLS, sea.swells.length);
    const wh = u.uWhirls.value as THREE.Vector4[];
    sea.whirls.slice(0, MAX_WHIRLS).forEach((w, i) => wh[i].set(w.x, w.z, w.radius, w.depth));
    u.uWhirlCount.value = Math.min(MAX_WHIRLS, sea.whirls.length);
    const bd = u.uBands.value as THREE.Vector4[];
    const dirs = u.uBandDirs.value as THREE.Vector2[];
    const bends = u.uBandBends.value as THREE.Vector3[];
    sea.bands.slice(0, MAX_BANDS).forEach((b, i) => {
      bd[i].set(b.z0, b.z1, b.x0, b.x1);
      bends[i].set(b.bend?.amp ?? 0, b.bend?.len ?? 0, b.bend?.phase ?? 0);
      dirs[i].set(b.dx, b.dz).normalize();
    });
    u.uBandCount.value = Math.min(MAX_BANDS, sea.bands.length);
  }

  private trailT = 0;
  private trailPts: { x: number; z: number; age: number; s: number }[] = [];

  /**
   * Where the player's boat is: (x, z) its centre, (fx, fz) its forward direction,
   * halfLen/halfBeam its size and speed 0..1. Drives hull foam, bow wave and wake.
   */
  setBoat(x: number, z: number, fx: number, fz: number, halfLen: number, halfBeam: number, speed: number, dt: number): void {
    const u = this.uniforms;
    (u.uBoat.value as THREE.Vector4).set(x, z, fx, fz);
    (u.uBoatDim.value as THREE.Vector3).set(halfLen, halfBeam, speed);
    // Trail points from the stern; aged every frame, a new one every TRAIL_STEP seconds.
    const sx = x - fx * halfLen;
    const sz = z - fz * halfLen;
    for (const p of this.trailPts) p.age += dt;
    this.trailPts = this.trailPts.filter((p) => p.age < TRAIL_SECONDS);
    this.trailT -= dt;
    // A jump (teleport, new leg) breaks the trail rather than drawing a streak across the sea.
    const last = this.trailPts[0];
    if (last && Math.hypot(last.x - sx, last.z - sz) > 30) this.trailPts = [];
    if (this.trailT <= 0) {
      this.trailT = TRAIL_STEP;
      this.trailPts.unshift({ x: sx, z: sz, age: 0, s: speed });
    }
    const tr = u.uTrail.value as THREE.Vector4[];
    // Slot 0 is always the stern right now, so the wake never lags behind the boat.
    tr[0].set(sx, sz, 0, speed);
    for (let i = 1; i < TRAIL; i++) {
      const p = this.trailPts[i - 1];
      if (p) tr[i].set(p.x, p.z, p.age, Math.max(p.s, 0.0001));
      else tr[i].set(0, 0, 0, 0);
    }
  }

  setWhitecaps(v: number): void {
    this.uniforms.uWhitecaps.value = v;
  }

  setFog(near: number, far: number): void {
    this.uniforms.uFogNear.value = near;
    this.uniforms.uFogFar.value = far;
  }

  setDim(v: number): void {
    this.uniforms.uDim.value = v;
  }
}
