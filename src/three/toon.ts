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

const sailCache = new Map<string, THREE.CanvasTexture>();

/**
 * Weathered sailcloth: undyed wool/linen canvas in vertical bolts with stitched seams,
 * a coarse weave, salt and rain stains, a grimy foot and a bolt rope round the edge.
 * `stripe` (any CSS colour, or '' for none) is a dyed band across the sail.
 */
export function sailCloth(stripe = '', key = 'sail'): THREE.CanvasTexture {
  const k = `${key}|${stripe}`;
  const hit = sailCache.get(k);
  if (hit) return hit;
  const tex = canvasTexture(256, 256, (ctx) => {
    const r = seeded(stripe.length * 17 + key.length * 3 + 5);
    ctx.fillStyle = '#cdb994';
    ctx.fillRect(0, 0, 256, 256);
    // Bolts of cloth, each a slightly different shade.
    const bolt = 256 / 7;
    for (let i = 0; i < 7; i++) {
      const sh = r() * 0.12;
      ctx.fillStyle = r() < 0.5 ? `rgba(255,245,220,${sh})` : `rgba(90,70,40,${sh * 0.8})`;
      ctx.fillRect(i * bolt, 0, bolt, 256);
    }
    if (stripe) {
      ctx.fillStyle = stripe;
      ctx.fillRect(0, 78, 256, 30);
    }
    // Coarse weave.
    const img = ctx.getImageData(0, 0, 256, 256);
    for (let y = 0; y < 256; y++) {
      for (let x = 0; x < 256; x++) {
        const i = (y * 256 + x) * 4;
        const n = ((x % 2) ^ (y % 2) ? 6 : -6) + (r() - 0.5) * 18;
        img.data[i] = Math.max(0, Math.min(255, img.data[i] + n));
        img.data[i + 1] = Math.max(0, Math.min(255, img.data[i + 1] + n));
        img.data[i + 2] = Math.max(0, Math.min(255, img.data[i + 2] + n * 0.9));
      }
    }
    ctx.putImageData(img, 0, 0);
    // Stitched seams between the bolts.
    for (let i = 1; i < 7; i++) {
      ctx.fillStyle = 'rgba(80,55,30,0.45)';
      ctx.fillRect(i * bolt - 1, 0, 2, 256);
      ctx.fillStyle = 'rgba(255,250,235,0.25)';
      ctx.fillRect(i * bolt + 1, 0, 1, 256);
    }
    // Weather: blotchy stains, darker toward the foot where spray hits.
    for (let i = 0; i < 26; i++) {
      const x = r() * 256;
      const y = r() * 256;
      const g = ctx.createRadialGradient(x, y, 0, x, y, 8 + r() * 30);
      g.addColorStop(0, `rgba(70,50,25,${0.05 + r() * 0.1})`);
      g.addColorStop(1, 'rgba(70,50,25,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 256, 256);
    }
    const foot = ctx.createLinearGradient(0, 170, 0, 256);
    foot.addColorStop(0, 'rgba(60,45,25,0)');
    foot.addColorStop(1, 'rgba(60,45,25,0.35)');
    ctx.fillStyle = foot;
    ctx.fillRect(0, 0, 256, 256);
    // Reef points and the bolt rope round the edge.
    ctx.fillStyle = 'rgba(70,50,30,0.6)';
    for (let x = 8; x < 256; x += 16) ctx.fillRect(x, 40, 2, 6);
    ctx.strokeStyle = 'rgba(95,70,40,0.8)';
    ctx.lineWidth = 4;
    ctx.strokeRect(2, 2, 252, 252);
  }, false);
  sailCache.set(k, tex);
  return tex;
}

/** Dressed stone in courses: blocks of varied tone with recessed mortar joints. */
export function masonryTexture(base = '#e4ddcc', key = 'masonry'): THREE.CanvasTexture {
  const k = `${key}|${base}`;
  const hit = texCache.get(k);
  if (hit) return hit;
  const tex = canvasTexture(256, 256, (ctx) => {
    const r = seeded(base.charCodeAt(2) * 13 + key.length);
    ctx.fillStyle = '#6d665a';
    ctx.fillRect(0, 0, 256, 256);
    const rowH = 256 / 8;
    for (let row = 0; row < 8; row++) {
      let x = row % 2 ? -24 : 0;
      while (x < 256) {
        const w = 40 + r() * 30;
        const shade = (r() - 0.5) * 0.16;
        ctx.fillStyle = base;
        ctx.fillRect(x + 2, row * rowH + 2, w - 3, rowH - 3);
        ctx.fillStyle = shade > 0 ? `rgba(255,250,240,${shade})` : `rgba(40,30,20,${-shade})`;
        ctx.fillRect(x + 2, row * rowH + 2, w - 3, rowH - 3);
        // Worn top edge catches light; bottom edge in shadow.
        ctx.fillStyle = 'rgba(255,255,255,0.12)';
        ctx.fillRect(x + 2, row * rowH + 2, w - 3, 2);
        ctx.fillStyle = 'rgba(0,0,0,0.12)';
        ctx.fillRect(x + 2, row * rowH + rowH - 3, w - 3, 2);
        if (x + w > 256) {
          ctx.fillStyle = base;
          ctx.fillRect(x + 2 - 256, row * rowH + 2, w - 3, rowH - 3);
        }
        x += w;
      }
    }
    const img = ctx.getImageData(0, 0, 256, 256);
    for (let i = 0; i < img.data.length; i += 4) {
      const n = (r() - 0.5) * 22;
      img.data[i] += n;
      img.data[i + 1] += n;
      img.data[i + 2] += n * 0.9;
    }
    ctx.putImageData(img, 0, 0);
    // Rain streaks and grime from the eaves down.
    for (let i = 0; i < 18; i++) {
      const x = r() * 256;
      const g = ctx.createLinearGradient(0, 0, 0, 120 + r() * 136);
      g.addColorStop(0, `rgba(60,55,45,${0.08 + r() * 0.1})`);
      g.addColorStop(1, 'rgba(60,55,45,0)');
      ctx.fillStyle = g;
      ctx.fillRect(x, 0, 3 + r() * 8, 256);
    }
  });
  texCache.set(k, tex);
  return tex;
}

/** Overlapping roof tiles (or slates) in rows, each with a shadowed lower lip. */
export function roofTileTexture(base = '#a8482c', key = 'tiles'): THREE.CanvasTexture {
  const k = `${key}|${base}`;
  const hit = texCache.get(k);
  if (hit) return hit;
  const tex = canvasTexture(256, 256, (ctx) => {
    const r = seeded(base.charCodeAt(3) * 7 + 3);
    ctx.fillStyle = '#2a1a12';
    ctx.fillRect(0, 0, 256, 256);
    const rows = 10;
    const rh = 256 / rows;
    for (let row = 0; row < rows; row++) {
      const off = row % 2 ? 12 : 0;
      for (let x = -off; x < 256; x += 24) {
        const shade = (r() - 0.5) * 0.25;
        const g = ctx.createLinearGradient(0, row * rh, 0, row * rh + rh);
        g.addColorStop(0, base);
        g.addColorStop(0.85, base);
        g.addColorStop(1, 'rgba(20,10,5,1)');
        ctx.fillStyle = g;
        ctx.fillRect(x + 1, row * rh, 22, rh + 2);
        ctx.fillStyle = shade > 0 ? `rgba(255,230,200,${shade})` : `rgba(0,0,0,${-shade})`;
        ctx.fillRect(x + 1, row * rh, 22, rh);
      }
    }
    // Lichen and soot.
    for (let i = 0; i < 30; i++) {
      const x = r() * 256;
      const y = r() * 256;
      const g = ctx.createRadialGradient(x, y, 0, x, y, 4 + r() * 16);
      g.addColorStop(0, r() < 0.5 ? 'rgba(150,150,90,0.25)' : 'rgba(20,15,10,0.25)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 256, 256);
    }
  });
  texCache.set(k, tex);
  return tex;
}

/** Thatch: dense straw strands laid in courses, darker and weathered between them. */
export function thatchTexture(key = 'thatch'): THREE.CanvasTexture {
  const hit = texCache.get(key);
  if (hit) return hit;
  const tex = canvasTexture(256, 256, (ctx) => {
    const r = seeded(91);
    ctx.fillStyle = '#6e5a34';
    ctx.fillRect(0, 0, 256, 256);
    for (let i = 0; i < 2600; i++) {
      const x = r() * 256;
      const y = r() * 256;
      const len = 10 + r() * 26;
      const l = 120 + r() * 80;
      ctx.strokeStyle = `rgba(${l + 40},${l + 15},${l * 0.55},${0.35 + r() * 0.4})`;
      ctx.lineWidth = 0.8 + r() * 1.2;
      ctx.beginPath();
      ctx.moveTo(x, y);
      ctx.lineTo(x + (r() - 0.5) * 4, y + len);
      ctx.stroke();
      if (y + len > 256) {
        ctx.beginPath();
        ctx.moveTo(x, y - 256);
        ctx.lineTo(x, y - 256 + len);
        ctx.stroke();
      }
    }
    for (let row = 1; row < 6; row++) {
      ctx.fillStyle = 'rgba(40,30,15,0.35)';
      ctx.fillRect(0, row * 42.6, 256, 3);
    }
  });
  texCache.set(key, tex);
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
