import * as THREE from 'three';
import { COLOURS, inked, toon } from './toon';
import { waveHeight } from './water';
import type { CurrentBand, LegData, Whirlpool } from '../data/legs';
import type { IslandData } from '../data/islands';

// Sea legs are authored in the 2D map units of src/data (px, y grows south).
// The 3D world uses x = px * S, z = py * S.
export const S = 0.25;
/** Island map tile size in world units. */
export const ISLE_TILE = 4;

export function sky(scene: THREE.Scene): THREE.Mesh {
  const geo = new THREE.SphereGeometry(1400, 32, 16);
  const mat = new THREE.ShaderMaterial({
    side: THREE.BackSide,
    depthWrite: false,
    uniforms: { top: { value: new THREE.Color(COLOURS.skyTop) }, bottom: { value: new THREE.Color(COLOURS.skyHorizon) } },
    vertexShader: `varying vec3 vP; void main(){ vP = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.0); }`,
    fragmentShader: `uniform vec3 top; uniform vec3 bottom; varying vec3 vP;
      void main(){ float h = clamp(normalize(vP).y * 2.2, 0.0, 1.0); gl_FragColor = vec4(mix(bottom, top, h), 1.0); }`,
  });
  const dome = new THREE.Mesh(geo, mat);
  dome.renderOrder = -1;
  scene.add(dome);
  return dome;
}

/** Puffy cartoon clouds that ride along with the camera, far away. */
export function clouds(): THREE.Group {
  const g = new THREE.Group();
  const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, fog: false });
  const shade = new THREE.MeshBasicMaterial({ color: 0xdcecf8, fog: false });
  for (let i = 0; i < 14; i++) {
    const c = new THREE.Group();
    const n = 4 + (i % 3);
    for (let k = 0; k < n; k++) {
      const r = 18 + ((i * 7 + k * 13) % 14);
      const puff = new THREE.Mesh(new THREE.SphereGeometry(r, 12, 8), k === 0 ? shade : mat);
      puff.position.set((k - n / 2) * r * 0.9, Math.sin(k * 1.7) * 6 + (k === 0 ? -6 : 0), (k % 2) * 6);
      puff.scale.y = 0.7;
      c.add(puff);
    }
    const a = (i / 14) * Math.PI * 2;
    c.position.set(Math.cos(a) * 900, 150 + (i % 4) * 30, Math.sin(a) * 900);
    c.lookAt(0, c.position.y, 0);
    g.add(c);
  }
  return g;
}

export function rock(r: number, seed: number): THREE.Object3D {
  const geo = new THREE.DodecahedronGeometry(r, 0);
  const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) {
    const j = Math.sin(i * 12.9 + seed) * 0.18 + 1;
    p.setXYZ(i, p.getX(i) * j, p.getY(i) * (p.getY(i) > 0 ? 1.25 : 0.6), p.getZ(i) * j);
  }
  geo.computeVertexNormals();
  const m = inked(geo, toon(COLOURS.rock), 0.12);
  const cap = new THREE.Mesh(new THREE.SphereGeometry(r * 0.35, 8, 6), toon(0xb4bac7));
  cap.position.set(-r * 0.2, r * 1.05, r * 0.1);
  cap.scale.y = 0.4;
  m.add(cap);
  return m;
}

/** A spiral drawn on a canvas, spun on a disc, with a dark eye in the middle. */
export function whirlpool(h: Whirlpool): THREE.Group {
  const c = document.createElement('canvas');
  c.width = c.height = 256;
  const ctx = c.getContext('2d')!;
  ctx.translate(128, 128);
  for (let arm = 0; arm < 4; arm++) {
    ctx.beginPath();
    for (let t = 0; t < 1; t += 0.01) {
      const a = t * Math.PI * 3.2 + (arm * Math.PI) / 2;
      const r = 8 + t * 118;
      ctx.lineTo(Math.cos(a) * r, Math.sin(a) * r);
    }
    ctx.strokeStyle = 'rgba(244,251,255,0.9)';
    ctx.lineWidth = 7;
    ctx.lineCap = 'round';
    ctx.stroke();
  }
  const grad = ctx.createRadialGradient(0, 0, 4, 0, 0, 128);
  grad.addColorStop(0, 'rgba(10,30,60,1)');
  grad.addColorStop(0.25, 'rgba(20,70,130,0.75)');
  grad.addColorStop(1, 'rgba(30,110,190,0)');
  ctx.globalCompositeOperation = 'destination-over';
  ctx.fillStyle = grad;
  ctx.fillRect(-128, -128, 256, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  const g = new THREE.Group();
  const disc = new THREE.Mesh(
    new THREE.CircleGeometry(h.radius * S * 0.85, 48),
    new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false }),
  );
  disc.rotation.x = -Math.PI / 2;
  disc.name = 'spin';
  g.add(disc);
  // A funnel dipping into the sea.
  const funnel = new THREE.Mesh(
    new THREE.ConeGeometry(h.core * S * 3, 4, 24, 1, true),
    new THREE.MeshBasicMaterial({ color: 0x0d2f57, side: THREE.DoubleSide }),
  );
  funnel.rotation.x = Math.PI;
  funnel.position.y = -1.6;
  g.add(funnel);
  g.position.set(h.x * S, 0.9, h.y * S);
  return g;
}

/** A current band: translucent darker water with streaks that scroll along the flow. */
export function currentBand(h: CurrentBand, leg: LegData): THREE.Mesh {
  const c = document.createElement('canvas');
  c.width = c.height = 128;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = 'rgba(10,40,90,0.35)';
  ctx.fillRect(0, 0, 128, 128);
  ctx.strokeStyle = 'rgba(244,251,255,0.85)';
  ctx.lineWidth = 3;
  ctx.lineCap = 'round';
  // Chevrons pointing along +x of the texture.
  for (let i = 0; i < 6; i++) {
    const x = (i * 47) % 128;
    const y = (i * 61) % 128;
    ctx.beginPath();
    ctx.moveTo(x, y - 6);
    ctx.lineTo(x + 8, y);
    ctx.lineTo(x, y + 6);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  const w = leg.width * S + 200;
  const d = h.height * S;
  tex.repeat.set(w / 14, d / 14);
  const mat = new THREE.MeshBasicMaterial({ map: tex, transparent: true, depthWrite: false });
  const mesh = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
  mesh.rotation.x = -Math.PI / 2;
  // Texture +x runs along world x; rotate the texture so chevrons point with the flow.
  tex.center.set(0.5, 0.5);
  tex.rotation = Math.atan2(h.dy, h.dx);
  mesh.position.set((leg.width * S) / 2, 1.3, (h.y + h.height / 2) * S);
  mesh.userData.flow = new THREE.Vector2(h.dx, -h.dy);
  return mesh;
}

/** A big rolling wave wall: a long foamy roll, travelling along x or z. */
export function waveWall(length: number, strong: boolean): THREE.Group {
  const g = new THREE.Group();
  const rad = strong ? 2.6 : 1.7;
  const body = new THREE.Mesh(new THREE.CylinderGeometry(rad, rad * 1.3, length, 20, 1, true), toon(COLOURS.seaLight));
  body.rotation.z = Math.PI / 2;
  body.scale.set(1, 1, 0.6);
  const crest = new THREE.Mesh(new THREE.CylinderGeometry(rad * 0.55, rad * 0.55, length, 12, 1), toon(COLOURS.foam));
  crest.rotation.z = Math.PI / 2;
  crest.position.set(0, rad * 0.75, rad * 0.25);
  g.add(body, crest);
  for (let i = 0; i < length / 3; i++) {
    const blob = new THREE.Mesh(new THREE.SphereGeometry(rad * 0.4, 8, 6), toon(COLOURS.white));
    blob.position.set(-length / 2 + i * 3 + Math.sin(i) * 0.6, rad * 0.95, rad * 0.35);
    g.add(blob);
  }
  return g;
}

// ------------------------------------------------------------------ island

function palm(): THREE.Group {
  const g = new THREE.Group();
  let y = 0;
  let x = 0;
  for (let i = 0; i < 6; i++) {
    const seg = inked(new THREE.CylinderGeometry(0.28 - i * 0.025, 0.32 - i * 0.025, 1.1, 7), toon(i % 2 ? COLOURS.trunk : COLOURS.woodDark), 0.05);
    x += 0.12 * i * 0.3;
    seg.position.set(x, y + 0.55, 0);
    seg.rotation.z = -0.08 * i;
    g.add(seg);
    y += 1.0;
  }
  for (let k = 0; k < 6; k++) {
    const leaf = inked(new THREE.ConeGeometry(0.5, 3.2, 4), toon(k % 2 ? COLOURS.leaf : COLOURS.grass), 0.05);
    const a = (k / 6) * Math.PI * 2;
    leaf.position.set(x + Math.cos(a) * 1.3, y + 0.1, Math.sin(a) * 1.3);
    leaf.rotation.set(Math.sin(a) * 1.25, 0, -Math.cos(a) * 1.25);
    leaf.scale.z = 0.35;
    g.add(leaf);
  }
  const nut = new THREE.Mesh(new THREE.SphereGeometry(0.25, 8, 6), toon(COLOURS.woodDark));
  nut.position.set(x + 0.2, y - 0.3, 0.2);
  g.add(nut);
  return g;
}

function hut(width: number): THREE.Group {
  const g = new THREE.Group();
  const walls = inked(new THREE.BoxGeometry(width, 2.4, 3), toon(COLOURS.wood), 0.08);
  walls.position.y = 1.2;
  const roof = inked(new THREE.ConeGeometry(Math.max(width, 3) * 0.78, 2.2, 4), toon(COLOURS.roof), 0.08);
  roof.position.y = 3.4;
  roof.rotation.y = Math.PI / 4;
  roof.scale.set(width / 3, 1, 1);
  const door = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.6), toon(COLOURS.woodDark));
  door.position.set(width / 2 - 0.8, 0.8, 1.51);
  g.add(walls, roof, door);
  return g;
}

/**
 * Build an island from its walking map: a smooth sandy mound with grassy top,
 * palms, rocks, huts and a dock. Returned group's origin is the map's top-left corner.
 */
export function island(isle: IslandData): THREE.Group {
  const g = new THREE.Group();
  const rows = isle.map.length;
  const cols = isle.map[0].length;
  const land = (c: number, r: number) => {
    const ch = isle.map[r]?.[c];
    return ch && ch !== '~' && ch !== '=' ? 1 : 0;
  };
  const grassy = (c: number, r: number) => {
    const ch = isle.map[r]?.[c];
    return ch && ch !== '~' && ch !== '.' && ch !== '=' ? 1 : 0;
  };
  // Heightfield sampled 4 times per tile, smoothed with a small blur of the land mask.
  const sub = 4;
  const w = cols * sub;
  const h = rows * sub;
  const geo = new THREE.PlaneGeometry(cols * ISLE_TILE, rows * ISLE_TILE, w, h);
  geo.rotateX(-Math.PI / 2);
  geo.translate((cols * ISLE_TILE) / 2, 0, (rows * ISLE_TILE) / 2);
  const p = geo.attributes.position;
  const colour: number[] = [];
  const sand = new THREE.Color(COLOURS.sand);
  const grass = new THREE.Color(COLOURS.grass);
  const wet = new THREE.Color(COLOURS.sandDark);
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i) / ISLE_TILE;
    const z = p.getZ(i) / ISLE_TILE;
    let m = 0;
    let gm = 0;
    let n = 0;
    for (let dz = -1; dz <= 1; dz += 0.5) {
      for (let dx = -1; dx <= 1; dx += 0.5) {
        m += land(Math.floor(x + dx - 0.5), Math.floor(z + dz - 0.5));
        gm += grassy(Math.floor(x + dx - 0.5), Math.floor(z + dz - 0.5));
        n++;
      }
    }
    m /= n;
    gm /= n;
    const y = -2.2 + m * 3.4 + gm * 1.4;
    p.setY(i, y);
    const c = gm > 0.55 ? grass : m > 0.45 ? sand : wet;
    colour.push(c.r, c.g, c.b);
  }
  geo.setAttribute('color', new THREE.Float32BufferAttribute(colour, 3));
  geo.computeVertexNormals();
  const ground = new THREE.Mesh(geo, new THREE.MeshToonMaterial({ vertexColors: true }));
  g.add(ground);

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const ch = isle.map[r][c];
      const cx = (c + 0.5) * ISLE_TILE;
      const cz = (r + 0.5) * ISLE_TILE;
      if (ch === 'T') {
        const t = palm();
        t.position.set(cx, 2.4, cz);
        t.rotation.y = (r * 31 + c * 17) % 6;
        g.add(t);
      } else if (ch === 'R') {
        const rk = rock(1.3, r * 3 + c);
        rk.position.set(cx, 2.4, cz);
        g.add(rk);
      } else if (ch === 'H' && isle.map[r][c - 1] !== 'H') {
        let n = 1;
        while (isle.map[r][c + n] === 'H') n++;
        const hb = hut(n * ISLE_TILE);
        hb.position.set(c * ISLE_TILE + (n * ISLE_TILE) / 2, 2.4, cz);
        g.add(hb);
      } else if (ch === '=') {
        const plank = inked(new THREE.BoxGeometry(ISLE_TILE, 0.3, ISLE_TILE * 0.8), toon(COLOURS.woodLight), 0.05);
        plank.position.set(cx, 1.3, cz);
        g.add(plank);
        for (const dz of [-1, 1]) {
          const post = inked(new THREE.CylinderGeometry(0.18, 0.18, 3, 6), toon(COLOURS.woodDark), 0.04);
          post.position.set(cx, 0, cz + dz * ISLE_TILE * 0.38);
          g.add(post);
        }
      }
    }
  }
  return g;
}

/** Height of the sea at a world point, for floating things on it. */
export function seaY(x: number, z: number, t: number): number {
  return waveHeight(x, z, t);
}
