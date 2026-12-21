import * as THREE from 'three';
import { quality } from './quality';
import { EffectComposer } from 'three/examples/jsm/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/examples/jsm/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/examples/jsm/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/examples/jsm/postprocessing/ShaderPass.js';

// A camera-like finish for every frame, shared by the sea and the islands.
//
// The scene is drawn into a multisampled HDR buffer (with a stencil, which the boat's
// hull mask needs). Bright light, mainly the sun's glitter on the sea, wet rock and
// lantern light, blooms softly. Then ACES tone mapping, and a grade: a gentle S-curve,
// warm highlights and cool shadows, a touch of extra colour, a lens vignette and a
// fine film grain so flat gradients don't band.

/** ACES tone mapping at the renderer's exposure, kept linear so bloom works on display-range light. */
const ToneShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    toneMappingExposure: { value: 1 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    #include <tonemapping_pars_fragment>
    uniform sampler2D tDiffuse;
    varying vec2 vUv;
    void main() {
      vec3 c = texture2D(tDiffuse, vUv).rgb;
      gl_FragColor = vec4(ACESFilmicToneMapping(c), 1.0);
    }
  `,
};

const GradeShader = {
  uniforms: {
    tDiffuse: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    uVignette: { value: 0.32 },
    uGrain: { value: 0.022 },
    uSat: { value: 1.08 },
    uContrast: { value: 0.12 },
    uWarm: { value: new THREE.Color(1.03, 1.0, 0.95) },
    uCool: { value: new THREE.Color(0.94, 0.99, 1.05) },
    uAspect: { value: 16 / 9 },
  },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() {
      vUv = uv;
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
    }
  `,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse;
    uniform float uTime, uVignette, uGrain, uSat, uContrast, uAspect;
    uniform vec3 uWarm, uCool;
    varying vec2 vUv;

    float hash(vec2 p) {
      p = fract(p * vec2(443.897, 441.423));
      p += dot(p, p.yx + 19.19);
      return fract((p.x + p.y) * p.x);
    }

    void main() {
      vec3 c = sRGBTransferOETF(vec4(clamp(texture2D(tDiffuse, vUv).rgb, 0.0, 1.0), 1.0)).rgb;
      float l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      // Split tone: cool shadows, warm highlights.
      c *= mix(uCool, uWarm, smoothstep(0.15, 0.75, l));
      // Soft S-curve around mid grey.
      c = mix(c, c * c * (3.0 - 2.0 * c), uContrast);
      // A little more colour, never into clipping.
      l = dot(c, vec3(0.2126, 0.7152, 0.0722));
      c = clamp(mix(vec3(l), c, uSat), 0.0, 1.0);
      // Lens vignette, rounder than the screen.
      vec2 d = (vUv - 0.5) * vec2(uAspect, 1.0) / max(uAspect, 1.0);
      float v = smoothstep(0.85, 0.25, length(d) * 1.25);
      c *= mix(1.0 - uVignette, 1.0, v);
      // Grain, strongest in the mid tones.
      float g = hash(vUv * 1024.0 + fract(uTime * 7.31) * 113.0) - 0.5;
      c += g * uGrain * (1.0 - abs(l * 2.0 - 1.0) * 0.6);
      gl_FragColor = vec4(c, 1.0);
    }
  `,
};

export class Post {
  private readonly composer: EffectComposer;
  private readonly renderPass: RenderPass;
  readonly bloom: UnrealBloomPass;
  private readonly tone: ShaderPass;
  private readonly grade: ShaderPass;
  private readonly clock = new THREE.Clock();

  constructor(private readonly renderer: THREE.WebGLRenderer) {
    const size = renderer.getDrawingBufferSize(new THREE.Vector2());
    const target = new THREE.WebGLRenderTarget(size.x, size.y, {
      type: THREE.HalfFloatType,
      samples: quality.detail.samples,
      stencilBuffer: true,
      depthBuffer: true,
    });
    this.composer = new EffectComposer(renderer, target);
    this.renderPass = new RenderPass(new THREE.Scene(), new THREE.PerspectiveCamera());
    this.composer.addPass(this.renderPass);
    this.tone = new ShaderPass(ToneShader);
    this.composer.addPass(this.tone);
    // Bloom works on the tone-mapped image, so only what reads as near-white on screen
    // (sun glitter, the sun's disc, lanterns, lightning) glows, whatever the exposure.
    this.bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.22, 0.35, 0.95);
    this.composer.addPass(this.bloom);
    this.grade = new ShaderPass(GradeShader);
    this.composer.addPass(this.grade);
    this.resize();
  }

  resize(): void {
    const w = window.innerWidth;
    const h = window.innerHeight;
    this.composer.setPixelRatio(this.renderer.getPixelRatio());
    this.composer.setSize(w, h);
    this.grade.uniforms.uAspect.value = w / h;
  }

  /** Match the current picture quality: resolution, edge smoothing and bloom. */
  applyDetail(): void {
    const { samples, bloom } = quality.detail;
    this.bloom.enabled = bloom;
    for (const t of [this.composer.renderTarget1, this.composer.renderTarget2]) {
      if (t.samples === samples) continue;
      t.samples = samples;
      // The buffers are rebuilt with the new sample count the next time they are drawn to.
      t.dispose();
    }
    this.resize();
  }

  /** Draw a scene through the full post stack to the screen. */
  render(scene: THREE.Scene, camera: THREE.Camera): void {
    this.renderPass.scene = scene;
    this.renderPass.camera = camera;
    this.grade.uniforms.uTime.value = this.clock.getElapsedTime();
    this.tone.uniforms.toneMappingExposure.value = this.renderer.toneMappingExposure;
    this.composer.render();
  }

  /** Storms and night: flatter, colder, darker corners. */
  setMood(storm: number, night: number): void {
    const u = this.grade.uniforms;
    u.uSat.value = 1.08 - storm * 0.25 - night * 0.15;
    u.uVignette.value = 0.32 + storm * 0.12 + night * 0.15;
    u.uContrast.value = 0.12 + storm * 0.08;
    this.bloom.strength = 0.22 + night * 0.2;
  }
}

let shared: Post | null = null;

/** One post stack per renderer, shared by the sea and the island scenes. */
export function post(renderer: THREE.WebGLRenderer): Post {
  shared ??= new Post(renderer);
  return shared;
}
