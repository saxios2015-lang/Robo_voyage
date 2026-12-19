import * as THREE from 'three';

// Materials. Physically based (MeshStandardMaterial) so the sky lights everything,
// with procedural textures for wood, sand and rock so nothing looks like flat plastic.
// (The file keeps its old name; `toon` and `inked` are the shared material helpers.)

const cache = new Map<string, THREE.MeshStandardMaterial>();

export function toon(colour: string | number, opts: { roughness?: number; metalness?: number; map?: THREE.Texture; side?: THREE.Side } = {}): THREE.MeshStandardMaterial {
  const key = `${colour}|${opts.roughness ?? 0.8}|${opts.metalness ?? 0}|${opts.map?.uuid ?? ''}|${opts.side ?? 0}`;
  let m = cache.get(key);
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: colour, roughness: opts.roughness ?? 0.8, metalness: opts.metalness ?? 0, map: opts.map ?? null, side: opts.side ?? THREE.FrontSide });
    cache.set(key, m);
  }
  return m;
}

/** A mesh that casts and receives shadows. (No outline in the realistic look.) */
export function inked(geo: THREE.BufferGeometry, mat: THREE.Material, _thickness = 0): THREE.Mesh {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void, repeat = true): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  draw(c.getContext('2d')!);
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  return t;
}

function seeded(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const texCache = new Map<string, THREE.CanvasTexture>();

/** Planks with grain running along U. `base` is the mid wood tone. */
export function woodTexture(base = '#8a5a33', planks = 6, key = 'wood'): THREE.CanvasTexture {
  const k = `${key}|${base}|${planks}`;
  const hit = texCache.get(k);
  if (hit) return hit;
  const tex = canvasTexture(512, 512, (ctx) => {
    const r = seeded(planks * 31 + base.length);
    const ph = 512 / planks;
    for (let i = 0; i < planks; i++) {
      const shade = 0.82 + r() * 0.3;
      ctx.fillStyle = base;
      ctx.fillRect(0, i * ph, 512, ph);
      ctx.fillStyle = `rgba(${shade > 1 ? '255,235,200' : '30,15,5'},${Math.abs(1 - shade) * 0.9})`;
      ctx.fillRect(0, i * ph, 512, ph);
      // Grain: long wavy darker lines.
      for (let g = 0; g < 26; g++) {
        const y0 = i * ph + r() * ph;
        ctx.strokeStyle = `rgba(40,20,8,${0.05 + r() * 0.12})`;
        ctx.lineWidth = 0.6 + r() * 1.6;
        ctx.beginPath();
        for (let x = 0; x <= 512; x += 16) ctx.lineTo(x, y0 + Math.sin(x * 0.02 + g) * 2.5 + Math.sin(x * 0.007 + i) * 4);
        ctx.stroke();
      }
      // Knots.
      if (r() < 0.6) {
        const kx = r() * 512;
        const ky = i * ph + ph * (0.3 + r() * 0.4);
        const grad = ctx.createRadialGradient(kx, ky, 1, kx, ky, 9);
        grad.addColorStop(0, 'rgba(40,18,6,0.7)');
        grad.addColorStop(1, 'rgba(40,18,6,0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.ellipse(kx, ky, 14, 6, 0, 0, Math.PI * 2);
        ctx.fill();
      }
      // Seam between planks.
      ctx.fillStyle = 'rgba(20,10,4,0.65)';
      ctx.fillRect(0, i * ph, 512, 2);
    }
  });
  texCache.set(k, tex);
  return tex;
}

/** Old painted boards: paint colour over wood with worn patches. */
export function paintedTexture(paint: string, key = 'paint'): THREE.CanvasTexture {
  const k = `${key}|${paint}`;
  const hit = texCache.get(k);
  if (hit) return hit;
  const wood = woodTexture('#7a5030', 7, 'under').image as HTMLCanvasElement;
  const tex = canvasTexture(512, 512, (ctx) => {
    ctx.drawImage(wood, 0, 0);
    ctx.fillStyle = paint;
    ctx.globalAlpha = 0.92;
    ctx.fillRect(0, 0, 512, 512);
    ctx.globalAlpha = 1;
    const r = seeded(99);
    // Chips and scuffs showing the wood underneath.
    ctx.globalCompositeOperation = 'source-over';
    for (let i = 0; i < 140; i++) {
      ctx.globalAlpha = 0.25 + r() * 0.5;
      ctx.drawImage(wood, r() * 480, r() * 480, 6 + r() * 30, 2 + r() * 6, r() * 512, r() * 512, 6 + r() * 30, 2 + r() * 6);
    }
    ctx.globalAlpha = 1;
    for (let i = 0; i < 7; i++) {
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.fillRect(0, (i * 512) / 7, 512, 2);
    }
  });
  texCache.set(k, tex);
  return tex;
}

/** Speckled natural surface (sand, rock, cloth) around a base colour. */
export function grainTexture(base: string, spread = 22, key = 'grain', size = 256): THREE.CanvasTexture {
  const k = `${key}|${base}|${spread}`;
  const hit = texCache.get(k);
  if (hit) return hit;
  const tex = canvasTexture(size, size, (ctx) => {
    ctx.fillStyle = base;
    ctx.fillRect(0, 0, size, size);
    const img = ctx.getImageData(0, 0, size, size);
    const r = seeded(base.charCodeAt(1) * 7 + spread);
    for (let i = 0; i < img.data.length; i += 4) {
      const n = (r() - 0.5) * spread;
      img.data[i] = Math.max(0, Math.min(255, img.data[i] + n));
      img.data[i + 1] = Math.max(0, Math.min(255, img.data[i + 1] + n));
      img.data[i + 2] = Math.max(0, Math.min(255, img.data[i + 2] + n * 0.8));
    }
    ctx.putImageData(img, 0, 0);
    // Soft blotches for larger-scale variation.
    for (let i = 0; i < 40; i++) {
      const x = r() * size;
      const y = r() * size;
      const g = ctx.createRadialGradient(x, y, 0, x, y, 10 + r() * 40);
      const dark = r() < 0.5;
      g.addColorStop(0, dark ? 'rgba(0,0,0,0.08)' : 'rgba(255,255,255,0.07)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      // Drawn on all sides of the tile too, so the texture repeats without seams.
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          ctx.save();
          ctx.translate(ox, oy);
          ctx.fillRect(-ox, -oy, size, size);
          ctx.restore();
        }
      }
    }
  });
  texCache.set(k, tex);
  return tex;
}

/** Tileable fractal value noise, 0..1, on a size x size grid. */
function tileNoise(size: number, seed: number, octaves = 5, base = 8): Float32Array {
  const out = new Float32Array(size * size);
  const r = seeded(seed);
  let amp = 0.5;
  let total = 0;
  for (let o = 0; o < octaves; o++) {
    const cells = base << o;
    const lattice = new Float32Array(cells * cells).map(() => r());
    const at = (x: number, y: number) => lattice[(((y % cells) + cells) % cells) * cells + (((x % cells) + cells) % cells)];
    for (let y = 0; y < size; y++) {
      const fy = (y / size) * cells;
      const y0 = Math.floor(fy);
      let ty = fy - y0;
      ty = ty * ty * (3 - 2 * ty);
      for (let x = 0; x < size; x++) {
        const fx = (x / size) * cells;
        const x0 = Math.floor(fx);
        let tx = fx - x0;
        tx = tx * tx * (3 - 2 * tx);
        const a = at(x0, y0) + (at(x0 + 1, y0) - at(x0, y0)) * tx;
        const b = at(x0, y0 + 1) + (at(x0 + 1, y0 + 1) - at(x0, y0 + 1)) * tx;
        out[y * size + x] += (a + (b - a) * ty) * amp;
      }
    }
    total += amp;
    amp *= 0.5;
  }
  for (let i = 0; i < out.length; i++) out[i] /= total;
  return out;
}

const normalCache = new Map<string, THREE.DataTexture>();

/**
 * A tileable bumpy normal map (pebbly ground, pitted rock) from fractal noise.
 * `strength` sets how steep the bumps are.
 */
export function bumpNormals(key = 'ground', strength = 3, size = 256, octaves = 5, base = 8): THREE.DataTexture {
  const k = `${key}|${strength}|${size}|${octaves}|${base}`;
  const hit = normalCache.get(k);
  if (hit) return hit;
  const h = tileNoise(size, key.length * 131 + strength * 7, octaves, base);
  const data = new Uint8Array(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const l = h[y * size + ((x - 1 + size) % size)];
      const rr = h[y * size + ((x + 1) % size)];
      const u = h[((y - 1 + size) % size) * size + x];
      const d = h[((y + 1) % size) * size + x];
      const nx = (l - rr) * strength * size * 0.05;
      const ny = (u - d) * strength * size * 0.05;
      const len = Math.hypot(nx, ny, 1);
      const i = (y * size + x) * 4;
      data[i] = ((nx / len) * 0.5 + 0.5) * 255;
      data[i + 1] = ((ny / len) * 0.5 + 0.5) * 255;
      data[i + 2] = ((1 / len) * 0.5 + 0.5) * 255;
      data[i + 3] = 255;
    }
  }
  const tex = new THREE.DataTexture(data, size, size, THREE.RGBAFormat);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipmapLinearFilter;
  tex.generateMipmaps = true;
  tex.anisotropy = 8;
  tex.needsUpdate = true;
  normalCache.set(k, tex);
  return tex;
}

export const COLOURS = {
  skyTop: 0x3d7fc4,
  skyHorizon: 0xb9d4e6,
  foam: 0xeef4f7,
  sand: 0xd9c29a,
  sandDark: 0xa99572,
  grass: 0x5f7f3a,
  grassDark: 0x445f2a,
  wood: 0x7a4e2c,
  woodDark: 0x4a2e18,
  woodLight: 0xa77446,
  rock: 0x6f6a64,
  rockDark: 0x45423e,
  shirt: 0x8c2f2a,
  skin: 0xd9a07a,
  hair: 0x2e1d12,
  leaf: 0x3f6b2a,
  trunk: 0x6d5642,
  roof: 0xb59a63,
  white: 0xf2efe8,
  ink: 0x1b1b1f,
};
