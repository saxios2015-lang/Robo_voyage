import * as THREE from 'three';
import { COLOURS } from './toon';

// Gentle rolling sea. The same wave sum runs in the shader and in JS (waveHeight),
// so the boat bobs exactly on the drawn surface.

const WAVES = [
  // dirX, dirZ, wavelength, amplitude, speed
  [0.8, 0.6, 90, 1.1, 9],
  [-0.5, 0.85, 55, 0.7, 7],
  [0.2, -1.0, 34, 0.35, 6],
  [-0.9, -0.3, 21, 0.18, 5],
] as const;

export function waveHeight(x: number, z: number, t: number, calm = 1): number {
  let h = 0;
  for (const [dx, dz, len, amp, spd] of WAVES) {
    const k = (Math.PI * 2) / len;
    h += Math.sin((x * dx + z * dz) * k + t * spd * k) * amp;
  }
  return h * calm;
}

export class Water {
  readonly mesh: THREE.Mesh;
  private uniforms: Record<string, THREE.IUniform>;
  private readonly cell: number;

  constructor(size = 2400, segments = 200) {
    const geo = new THREE.PlaneGeometry(size, size, segments, segments);
    geo.rotateX(-Math.PI / 2);
    this.cell = size / segments;
    this.uniforms = {
      uTime: { value: 0 },
      uCalm: { value: 1 },
      uDeep: { value: new THREE.Color(COLOURS.seaDeep) },
      uMid: { value: new THREE.Color(COLOURS.seaMid) },
      uLight: { value: new THREE.Color(COLOURS.seaLight) },
      uFoam: { value: new THREE.Color(COLOURS.foam) },
      uFog: { value: new THREE.Color(COLOURS.skyHorizon) },
      uFogNear: { value: 250 },
      uFogFar: { value: 1100 },
      uDim: { value: 1 },
    };
    // Unroll the wave sum into GLSL: height h and its gradient g.
    const sum = WAVES.map(([dx, dz, len, amp, spd]) => {
      const k = ((Math.PI * 2) / len).toFixed(5);
      return `{ float ph = dot(p.xz, vec2(${dx.toFixed(3)}, ${dz.toFixed(3)})) * ${k} + uTime * ${spd.toFixed(2)} * ${k};
            h += sin(ph) * ${amp.toFixed(3)}; g += cos(ph) * ${amp.toFixed(3)} * ${k} * vec2(${dx.toFixed(3)}, ${dz.toFixed(3)}); }`;
    }).join('\n');
    const mat = new THREE.ShaderMaterial({
      uniforms: this.uniforms,
      vertexShader: `
        uniform float uTime;
        uniform float uCalm;
        varying vec3 vWorld;
        varying float vH;
        varying vec2 vGrad;
        void main() {
          vec4 p = modelMatrix * vec4(position, 1.0);
          float h = 0.0;
          vec2 g = vec2(0.0);
          ${sum}
          h *= uCalm; g *= uCalm;
          p.y += h;
          vWorld = p.xyz;
          vH = h;
          vGrad = g;
          gl_Position = projectionMatrix * viewMatrix * p;
        }
      `,
      fragmentShader: `
        uniform float uTime;
        uniform vec3 uDeep, uMid, uLight, uFoam, uFog;
        uniform float uFogNear, uFogFar, uDim;
        varying vec3 vWorld;
        varying float vH;
        varying vec2 vGrad;
        float hash(vec2 p) { return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
        void main() {
          // Light from the sun side: slopes facing it are brighter, in hard toon bands.
          vec3 n = normalize(vec3(-vGrad.x, 1.0, -vGrad.y));
          float lit = dot(n, normalize(vec3(0.4, 0.8, -0.45)));
          float band = vH * 0.8 + (lit - 0.85) * 3.0;
          vec3 col = band > 0.95 ? uLight : band > -1.1 ? uMid : uDeep;
          // Soft blend between the bands keeps it cartoon-flat but not jagged.
          col = mix(col, uMid, 0.15);
          // Foam on the crests, broken into little cartoon dashes.
          float dash = step(0.55, hash(floor(vWorld.xz / vec2(9.0, 3.0))));
          if (vH > 1.35 && dash > 0.5) col = mix(col, uFoam, 0.85);
          // Sparkles that drift slowly.
          vec2 cell = floor((vWorld.xz + vec2(uTime * 2.0, uTime * 1.3)) / 7.0);
          float s = hash(cell);
          if (s > 0.985 && fract(uTime * 0.6 + s * 10.0) < 0.35) col = mix(col, uFoam, 0.8);
          col *= uDim;
          float d = distance(vWorld, cameraPosition);
          float f = smoothstep(uFogNear, uFogFar, d);
          gl_FragColor = vec4(mix(col, uFog, f), 1.0);
        }
      `,
    });
    this.mesh = new THREE.Mesh(geo, mat);
    this.mesh.receiveShadow = false;
  }

  /** Keep the plane under the camera, snapped to its grid so the surface doesn't swim. */
  update(t: number, centre: THREE.Vector3, calm = 1): void {
    this.uniforms.uTime.value = t;
    this.uniforms.uCalm.value = calm;
    this.mesh.position.set(Math.round(centre.x / this.cell) * this.cell, 0, Math.round(centre.z / this.cell) * this.cell);
  }

  setFog(colour: THREE.Color, near: number, far: number): void {
    (this.uniforms.uFog.value as THREE.Color).copy(colour);
    this.uniforms.uFogNear.value = near;
    this.uniforms.uFogFar.value = far;
  }

  setDim(v: number): void {
    this.uniforms.uDim.value = v;
  }
}
