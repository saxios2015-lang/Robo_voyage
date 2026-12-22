import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { inked, paintedTexture, sailCloth, toon, woodTexture } from './toon';
import type { Pose } from './people';
import type { CrewStat } from '../data/crew';
import type { Side } from './boat';

// The five big sailing ships (grades 6-10), each with her own shape and colours:
//   Hulk        round and green, two masts, curling up at both ends, cargo on deck.
//   Cog         bigger, honey oak, one towering blue-and-white sail, open fighting castles, two guns a side.
//               (stefanos had these two swap places.)
//   Carrack     red and gold, three masts, a lateen mizzen, high castles, a carved stern.
//   Royal carrack  black, crimson and gold: four masts, three-tier stern, eight guns a side, lion at the bow.
//   Great ship  ivory, purple and gold: a floating castle. Four-tier stern, three-tier forecastle, turrets
//               at the corners, three sails on the mainmast, twelve guns a side.
// All of them are steered from a wheel on the sterncastle and carry long sweeps (big oars)
// worked from ports in the hull. Faces -Z like the small boats; the sea lies at y = WL.

/** The sea surface in the boat's own frame (the game floats every boat this deep). */
const WL = 0.32;

interface MastPlan {
  z: number;
  h: number;
  /** Square sail: yard length, and the drop as a share of the mast height. */
  yard?: number;
  drop?: number;
  /** A second, smaller sail above the first. */
  topsail?: boolean;
  /** A third, topmost sail above the topsail. */
  topgallant?: boolean;
  /** Triangular sail on a slanting yard. */
  lateen?: number;
  top?: boolean;
}

interface ShipPlan {
  length: number;
  beam: number;
  /** Main deck above the sea, and hull below it. */
  freeboard: number;
  draft: number;
  bulwark: number;
  /** How far the gunwale sweeps up at bow and stern. */
  bowRise: number;
  sternRise: number;
  /** How far the stem rakes forward from the keel. */
  rake: number;
  /** Stern width as a share of the beam. */
  transom: number;
  paint: string;
  castle: string;
  frieze: (ctx: CanvasRenderingContext2D) => void;
  /** Sterncastle tiers: where each starts (t, 0 bow .. 1 stern), height, overhang aft. */
  stern: { t: number; h: number; over: number }[];
  fore: { t: number; lift: number; h: number; over: number; tiers: number };
  crenels: boolean;
  masts: MastPlan[];
  bowsprit: number;
  /** Guns and sweeps along each side. */
  guns: number;
  sweeps: number;
  lanterns: number;
  sail: 'striped' | 'sun' | 'carrack' | 'royal' | 'great';
  flag: string;
  trim: 'iron' | 'gold';
  cargo?: boolean;
  shields?: boolean;
  lion?: boolean;
  /** Castle walls painted with a row of gilt arches. */
  arcade?: boolean;
  /** Round gilded turrets with pointed roofs at the corners of both castles. */
  turrets?: boolean;
  /** Chase camera: back, up, off to starboard, and how far ahead and how high it looks. */
  camera: { back: number; up: number; side: number; ahead: number; lookUp: number };
  /** Half-length used for hitting rocks: kinder than her true size. */
  hitLength: number;
}

const PLANS: Record<number, ShipPlan> = {
  6: {
    length: 12.4, beam: 4.4, freeboard: 1.1, draft: 0.9, bulwark: 0.8, bowRise: 1.4, sternRise: 0.75, rake: 2, transom: 0.55,
    paint: '#3d4a2c', castle: '#7a5734',
    frieze: (c) => { band(c, '#2c6b3c'); diamonds(c, '#e2b84a'); },
    stern: [{ t: 0.76, h: 1.95, over: 0.55 }], fore: { t: 0.16, lift: 0.15, h: 1.2, over: 0.5, tiers: 1 }, crenels: false,
    masts: [{ z: -3.35, h: 8, yard: 3.9, drop: 0.5 }, { z: 0.25, h: 11.8, yard: 7, drop: 0.58, top: true }], bowsprit: 2.6,
    guns: 0, sweeps: 3, lanterns: 1, sail: 'sun', flag: '#2c6b3c', trim: 'iron', cargo: true,
    camera: { back: 20.5, up: 11, side: 6.5, ahead: 9, lookUp: 3.2 }, hitLength: 11.3,
  },
  7: {
    length: 14.8, beam: 5.2, freeboard: 1.4, draft: 1.05, bulwark: 0.95, bowRise: 0.95, sternRise: 0.45, rake: 1.3, transom: 0.64,
    paint: '#8a5a30', castle: '#96683c',
    frieze: (c) => { band(c, '#2f56a0'); stripes(c, '#e9dfc6', 8, 0.5); },
    stern: [{ t: 0.72, h: 2.2, over: 0.7 }], fore: { t: 0.18, lift: 1.55, h: 0.4, over: 0.7, tiers: 1 }, crenels: true,
    masts: [{ z: -1, h: 15.6, yard: 9.8, drop: 0.6, top: true }], bowsprit: 3,
    guns: 2, sweeps: 4, lanterns: 2, sail: 'striped', flag: '#2f56a0', trim: 'iron',
    camera: { back: 24, up: 12.8, side: 7.5, ahead: 10, lookUp: 3.8 }, hitLength: 13,
  },
  8: {
    length: 18.6, beam: 5.8, freeboard: 1.6, draft: 1.2, bulwark: 1.05, bowRise: 0.9, sternRise: 0.4, rake: 2.2, transom: 0.7,
    paint: '#4a2a1a', castle: '#7d2a20',
    frieze: (c) => { band(c, '#a02a22'); chevrons(c, '#e2b84a'); },
    stern: [{ t: 0.66, h: 2.0, over: 0.5 }, { t: 0.8, h: 1.7, over: 0.9 }], fore: { t: 0.2, lift: 0.1, h: 2.0, over: 1.6, tiers: 1 }, crenels: false,
    masts: [{ z: -5.4, h: 12, yard: 6.0, drop: 0.5, top: true }, { z: -0.6, h: 17, yard: 9.2, drop: 0.45, topsail: true, top: true }, { z: 5.0, h: 11, lateen: 7.5 }], bowsprit: 5,
    guns: 4, sweeps: 5, lanterns: 3, sail: 'carrack', flag: '#b8282a', trim: 'gold',
    camera: { back: 31, up: 16, side: 10.3, ahead: 10.5, lookUp: 4.6 }, hitLength: 14.7,
  },
  9: {
    length: 24.5, beam: 7.4, freeboard: 2.1, draft: 1.4, bulwark: 1.15, bowRise: 1.1, sternRise: 0.5, rake: 2.8, transom: 0.72,
    paint: '#1f1a1c', castle: '#2a1c20',
    frieze: (c) => { band(c, '#8e1a22'); crowns(c, '#f0c456'); },
    stern: [{ t: 0.62, h: 2.2, over: 0.5 }, { t: 0.74, h: 1.9, over: 0.9 }, { t: 0.86, h: 1.6, over: 1.4 }], fore: { t: 0.2, lift: 0.1, h: 2.1, over: 2.0, tiers: 2 }, crenels: false,
    masts: [{ z: -7.4, h: 15, yard: 7.4, drop: 0.45, topsail: true, top: true }, { z: -1.4, h: 21.5, yard: 11.5, drop: 0.42, topsail: true, top: true }, { z: 4.6, h: 15.5, lateen: 9.5, top: true }, { z: 8.6, h: 12.5, lateen: 6.5 }], bowsprit: 6.5,
    guns: 8, sweeps: 6, lanterns: 3, sail: 'royal', flag: '#a01a26', trim: 'gold', shields: true, lion: true,
    camera: { back: 40, up: 20.5, side: 13.5, ahead: 13, lookUp: 5.4 }, hitLength: 16.8,
  },
  10: {
    length: 32, beam: 9.4, freeboard: 2.7, draft: 1.7, bulwark: 1.25, bowRise: 1.6, sternRise: 0.8, rake: 3.4, transom: 0.74,
    paint: '#3a2417', castle: '#d2c19a',
    frieze: (c) => { band(c, '#4d2468'); crowns(c, '#f4cb5c'); },
    stern: [{ t: 0.64, h: 2.5, over: 0.6 }, { t: 0.74, h: 2.2, over: 1.1 }, { t: 0.83, h: 1.9, over: 1.6 }, { t: 0.9, h: 1.7, over: 2.1 }],
    fore: { t: 0.2, lift: 0.15, h: 2.5, over: 2.4, tiers: 3 }, crenels: false,
    masts: [
      { z: -10, h: 24, yard: 10.5, drop: 0.31, topsail: true, top: true },
      { z: -2, h: 31, yard: 15.5, drop: 0.4, topsail: true, topgallant: true, top: true },
      { z: 5.4, h: 21.5, yard: 9.6, drop: 0.36, topsail: true, top: true },
      { z: 10.6, h: 17, lateen: 9, top: true },
    ], bowsprit: 8.5,
    guns: 12, sweeps: 8, lanterns: 3, sail: 'great', flag: '#4d2468', trim: 'gold', shields: true, lion: true, turrets: true, arcade: true,
    camera: { back: 53, up: 27, side: 17.5, ahead: 17, lookUp: 7.4 }, hitLength: 19.5,
  },
};

// ------------------------------------------------------------------ painted art

type Ctx = CanvasRenderingContext2D;

function band(c: Ctx, colour: string): void {
  c.fillStyle = colour;
  c.globalAlpha = 0.88;
  c.fillRect(0, 24, 512, 80);
  c.globalAlpha = 1;
}
function stripes(c: Ctx, colour: string, n: number, duty: number): void {
  c.fillStyle = colour;
  for (let i = 0; i < n; i++) c.fillRect((i * 512) / n, 30, (512 / n) * duty, 68);
}
function diamonds(c: Ctx, colour: string): void {
  c.fillStyle = colour;
  for (let i = 0; i < 8; i++) {
    const x = 32 + i * 64;
    c.beginPath();
    c.moveTo(x, 34); c.lineTo(x + 22, 64); c.lineTo(x, 94); c.lineTo(x - 22, 64);
    c.fill();
  }
}
function chevrons(c: Ctx, colour: string): void {
  c.strokeStyle = colour;
  c.lineWidth = 9;
  for (let i = 0; i < 8; i++) {
    const x = i * 64;
    c.beginPath();
    c.moveTo(x, 90); c.lineTo(x + 32, 40); c.lineTo(x + 64, 90);
    c.stroke();
  }
}
/** A plain heraldic crown, centred on (x, y), w wide. */
function crown(c: Ctx, x: number, y: number, w: number): void {
  const h = w * 0.62;
  c.beginPath();
  c.moveTo(x - w / 2, y + h / 2);
  c.lineTo(x - w / 2, y - h * 0.3);
  c.lineTo(x - w / 4, y + h * 0.08);
  c.lineTo(x, y - h / 2);
  c.lineTo(x + w / 4, y + h * 0.08);
  c.lineTo(x + w / 2, y - h * 0.3);
  c.lineTo(x + w / 2, y + h / 2);
  c.closePath();
  c.fill();
  for (const [dx, dy] of [[-0.5, -0.38], [0, -0.58], [0.5, -0.38]]) {
    c.beginPath();
    c.arc(x + dx * w, y + dy * h, w * 0.07, 0, 7);
    c.fill();
  }
}
function crowns(c: Ctx, colour: string): void {
  c.fillStyle = colour;
  for (let i = 0; i < 6; i++) crown(c, 43 + i * 85.3, 66, 44);
  c.fillRect(0, 24, 512, 7);
  c.fillRect(0, 97, 512, 7);
}

const texCache = new Map<string, THREE.CanvasTexture>();
export function painted(key: string, w: number, h: number, draw: (c: Ctx) => void, colour = true): THREE.CanvasTexture {
  let t = texCache.get(key);
  if (t) return t;
  const cv = document.createElement('canvas');
  cv.width = w;
  cv.height = h;
  draw(cv.getContext('2d')!);
  t = new THREE.CanvasTexture(cv);
  if (colour) t.colorSpace = THREE.SRGBColorSpace;
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = 8;
  texCache.set(key, t);
  return t;
}

/** The bulwark's painted frieze over weathered planks. */
function friezeTexture(p: ShipPlan): THREE.CanvasTexture {
  return painted(`frieze-${p.sail}`, 512, 128, (c) => {
    c.drawImage(paintedTexture(p.paint).image as HTMLCanvasElement, 0, 0, 512, 256, 0, 0, 512, 128);
    p.frieze(c);
    // Weathering: seams and salt streaks.
    c.fillStyle = 'rgba(0,0,0,0.28)';
    for (const y of [24, 64, 103]) c.fillRect(0, y, 512, 2);
    for (let i = 0; i < 60; i++) {
      c.fillStyle = `rgba(${i % 2 ? '20,12,6' : '240,230,210'},${0.05 + ((i * 37) % 10) / 100})`;
      c.fillRect((i * 97) % 512, (i * 53) % 90, 2 + (i % 4), 20 + (i % 30));
    }
  });
}

/** Castle walls painted like a palace: pointed gilt arches over the planks, in her own colour. */
function arcadeTexture(p: ShipPlan): THREE.CanvasTexture {
  return painted(`arcade-${p.sail}`, 512, 512, (c) => {
    c.drawImage(paintedTexture(p.castle).image as HTMLCanvasElement, 0, 0, 512, 512);
    const arch = (x: number, w: number, top: number, foot: number) => {
      c.beginPath();
      c.moveTo(x - w, foot);
      c.lineTo(x - w, top + 90);
      c.quadraticCurveTo(x - w, top + 30, x, top);
      c.quadraticCurveTo(x + w, top + 30, x + w, top + 90);
      c.lineTo(x + w, foot);
      c.closePath();
      c.fill();
    };
    for (let i = 0; i < 4; i++) {
      const x = 64 + i * 128;
      c.fillStyle = '#c99a3a';
      arch(x, 48, 138, 432);
      c.fillStyle = i % 2 ? '#20160f' : p.flag;
      arch(x, 36, 162, 420);
      c.fillStyle = '#d9ae4c';
      if (i % 2) {
        c.fillRect(x - 3, 170, 6, 250);
        c.fillRect(x - 36, 300, 72, 6);
      } else crown(c, x, 318, 46);
    }
    c.fillStyle = p.flag;
    c.fillRect(0, 456, 512, 56);
    c.fillStyle = '#c99a3a';
    c.fillRect(0, 446, 512, 10);
  });
}

/** Each ship's own painted sailcloth. */
function sailTexture(kind: ShipPlan['sail'], topsail = false): THREE.CanvasTexture {
  return painted(`sail-${kind}-${topsail}`, 512, 512, (c) => {
    c.drawImage(sailCloth('', 'ship').image as HTMLCanvasElement, 0, 0, 512, 512);
    // Paint soaks into the cloth: multiply keeps the weave and seams.
    c.globalCompositeOperation = 'multiply';
    if (kind === 'striped') {
      c.fillStyle = '#5f83c8';
      for (let i = 0; i < 7; i += 2) c.fillRect((i * 512) / 7, 0, 512 / 7, 512);
    } else if (kind === 'sun') {
      c.fillStyle = '#78a870';
      c.fillRect(0, 0, 256, 256);
      c.fillRect(256, 256, 256, 256);
      // A golden sun.
      c.fillStyle = '#d99a20';
      c.beginPath();
      for (let i = 0; i < 32; i++) {
        const a = (i / 32) * Math.PI * 2;
        const r = i % 2 ? 78 : 128;
        c.lineTo(256 + Math.cos(a) * r, 256 + Math.sin(a) * r);
      }
      c.fill();
      c.fillStyle = '#f0d890';
      c.beginPath();
      c.arc(256, 256, 58, 0, 7);
      c.fill();
    } else if (kind === 'carrack') {
      // A broad red cross with flared arms.
      c.fillStyle = '#c03228';
      for (let k = 0; k < 4; k++) {
        c.save();
        c.translate(256, 256);
        c.rotate((k * Math.PI) / 2);
        c.beginPath();
        c.moveTo(-26, 0);
        c.quadraticCurveTo(-34, -110, -80, topsail ? -150 : -178);
        c.lineTo(80, topsail ? -150 : -178);
        c.quadraticCurveTo(34, -110, 26, 0);
        c.fill();
        c.restore();
      }
    } else if (kind === 'great') {
      // Royal purple.
      c.fillStyle = '#7d4aa6';
      c.fillRect(0, 0, 512, 512);
    } else {
      // Quartered crimson and royal blue.
      for (const [x, y, col] of [[0, 0, '#b8323a'], [256, 0, '#4460ac'], [0, 256, '#4460ac'], [256, 256, '#b8323a']] as [number, number, string][]) {
        c.fillStyle = col;
        c.fillRect(x, y, 256, 256);
      }
    }
    c.globalCompositeOperation = 'source-over';
    if (kind === 'great') {
      // A golden sunburst behind a crown, with a broad gold border.
      c.strokeStyle = '#e8b848';
      c.lineWidth = 16;
      c.strokeRect(26, 26, 460, 460);
      c.fillStyle = '#e8b848';
      c.beginPath();
      for (let i = 0; i < 48; i++) {
        const a = (i / 48) * Math.PI * 2;
        const r = i % 2 ? 118 : i % 4 ? 168 : 200;
        c.lineTo(256 + Math.cos(a) * r, 256 + Math.sin(a) * r);
      }
      c.fill();
      c.fillStyle = '#5a2f7c';
      c.beginPath();
      c.arc(256, 256, 104, 0, 7);
      c.fill();
      c.fillStyle = '#e8b848';
      crown(c, 256, 262, 124);
    } else if (kind === 'royal') {
      c.fillStyle = '#e8b848';
      c.fillRect(250, 0, 12, 512);
      c.fillRect(0, 250, 512, 12);
      if (topsail) crown(c, 256, 256, 190);
      else {
        for (const [x, y] of [[128, 128], [384, 128], [128, 384], [384, 384]]) crown(c, x, y, 104);
      }
    }
    // Reef bands and their points, and a bolt rope round the edge.
    c.fillStyle = 'rgba(60,40,20,0.45)';
    for (const y of topsail ? [110] : [80, 150]) {
      c.fillRect(0, y, 512, 3);
      for (let x = 12; x < 512; x += 28) c.fillRect(x, y, 3, 20);
    }
    c.strokeStyle = 'rgba(60,40,20,0.7)';
    c.lineWidth = 8;
    c.strokeRect(0, 0, 512, 512);
  });
}

/** The carved stern: windows, columns and gilding. `glow` paints only the lit panes. */
function galleryTexture(p: ShipPlan, tier: number, glow: boolean): THREE.CanvasTexture {
  const gold = p.trim === 'gold';
  return painted(`gallery-${p.sail}-${tier}-${glow}`, 512, 192, (c) => {
    if (glow) {
      c.fillStyle = '#000';
      c.fillRect(0, 0, 512, 192);
    } else {
      c.drawImage(paintedTexture(p.castle).image as HTMLCanvasElement, 0, 0, 512, 192);
    }
    const n = p.sail === 'striped' ? 2 : p.sail === 'sun' ? 3 : p.sail === 'carrack' ? 5 : p.sail === 'royal' ? 6 : 7;
    const step = 512 / n;
    const ww = step * (gold ? 0.56 : 0.34);
    const trim = gold ? '#dcae45' : '#4a3018';
    for (let i = 0; i < n; i++) {
      const x = (i + 0.5) * step;
      const path = (g: number) => {
        c.beginPath();
        c.moveTo(x - ww / 2 - g, 146 + g);
        c.lineTo(x - ww / 2 - g, 72);
        c.quadraticCurveTo(x - ww / 2 - g, 42 - g, x, 34 - g);
        c.quadraticCurveTo(x + ww / 2 + g, 42 - g, x + ww / 2 + g, 72);
        c.lineTo(x + ww / 2 + g, 146 + g);
        c.closePath();
        c.fill();
      };
      if (!glow) {
        c.fillStyle = trim;
        path(9);
      }
      c.fillStyle = glow ? '#ffb45a' : '#5a3a18';
      path(0);
      // Leaded panes.
      c.strokeStyle = glow ? '#000' : '#20140a';
      c.lineWidth = 4;
      c.beginPath();
      for (let k = 1; k < 3; k++) {
        c.moveTo(x - ww / 2 + (ww * k) / 3, 38);
        c.lineTo(x - ww / 2 + (ww * k) / 3, 146);
      }
      for (const y of [72, 108]) {
        c.moveTo(x - ww / 2, y);
        c.lineTo(x + ww / 2, y);
      }
      c.stroke();
      if (!glow && gold) {
        // Twisted gilt columns between the lights.
        c.fillStyle = '#c4923a';
        c.fillRect(x - step / 2 - 7, 20, 14, 150);
        c.fillStyle = 'rgba(70,35,8,0.6)';
        for (let y = 24; y < 168; y += 12) c.fillRect(x - step / 2 - 7, y, 14, 4);
      }
    }
    if (!glow) {
      c.fillStyle = trim;
      c.fillRect(0, 0, 512, 13);
      c.fillRect(0, 176, 512, 16);
      if (gold) {
        c.fillStyle = 'rgba(60,20,10,0.75)';
        for (let x = 10; x < 512; x += 24) {
          c.beginPath();
          c.arc(x, 184, 5, 0, 7);
          c.fill();
        }
      }
    }
  });
}

function flagTexture(p: ShipPlan): THREE.CanvasTexture {
  return painted(`flag-${p.sail}`, 256, 160, (c) => {
    c.fillStyle = p.flag;
    c.fillRect(0, 0, 256, 160);
    c.fillStyle = p.sail === 'striped' ? '#efe6d0' : '#edbd4c';
    if (p.trim === 'gold') crown(c, 118, 84, 96);
    else {
      c.fillRect(0, 64, 256, 32);
      c.fillRect(74, 0, 32, 160);
    }
    if (p.sail !== 'striped') {
      c.fillRect(0, 0, 256, 8);
      c.fillRect(0, 152, 256, 8);
    }
  });
}

// ------------------------------------------------------------------ geometry helpers

export type P3 = [number, number, number];

/** Gathers hundreds of small pieces and welds them into one mesh per material, so a warship costs a phone little more than a rowboat. */
export class Parts {
  private lists = new Map<THREE.Material, THREE.BufferGeometry[]>();
  add(geo: THREE.BufferGeometry, mat: THREE.Material, pos: P3 = [0, 0, 0], rot: P3 = [0, 0, 0], scale: P3 = [1, 1, 1]): void {
    const g = geo.index ? geo.toNonIndexed() : geo.clone();
    if (!g.attributes.uv) g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(g.attributes.position.count * 2), 2));
    if (!g.attributes.normal) g.computeVertexNormals();
    for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv'].includes(k)) g.deleteAttribute(k);
    g.applyMatrix4(new THREE.Matrix4().compose(new THREE.Vector3(...pos), new THREE.Quaternion().setFromEuler(new THREE.Euler(...rot)), new THREE.Vector3(...scale)));
    const l = this.lists.get(mat);
    if (l) l.push(g);
    else this.lists.set(mat, [g]);
  }
  /** A round spar or rope between two points. */
  spar(a: P3, b: P3, r0: number, r1: number, mat: THREE.Material, sides = 7): void {
    const va = new THREE.Vector3(...a);
    const d = new THREE.Vector3(...b).sub(va);
    const g = new THREE.CylinderGeometry(r1, r0, d.length(), sides);
    g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), d.clone().normalize()));
    this.add(g, mat, [va.x + d.x / 2, va.y + d.y / 2, va.z + d.z / 2]);
  }
  into(parent: THREE.Object3D): void {
    for (const [mat, list] of this.lists) {
      const g = mergeGeometries(list);
      if (g) parent.add(inked(g, mat));
      for (const x of list) x.dispose();
    }
    this.lists.clear();
  }
}

/** A surface through rows of points (each row the same length), smooth along both ways. */
export function sheet(rows: P3[][], uv: (i: number, j: number, p: P3) => [number, number], flip = false): THREE.BufferGeometry {
  const pos: number[] = [];
  const uvs: number[] = [];
  const idx: number[] = [];
  const n = rows[0].length;
  rows.forEach((row, i) =>
    row.forEach((p, j) => {
      pos.push(...p);
      uvs.push(...uv(i, j, p));
      if (i < rows.length - 1 && j < n - 1) {
        const a = i * n + j;
        const b = a + n;
        if (flip) idx.push(a, b, a + 1, b, b + 1, a + 1);
        else idx.push(a, a + 1, b, b, a + 1, b + 1);
      }
    }),
  );
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  g.setIndex(idx);
  g.computeVertexNormals();
  return g;
}

export const tube = (pts: P3[], r: number, seg = 36): THREE.TubeGeometry => new THREE.TubeGeometry(new THREE.CatmullRomCurve3(pts.map((p) => new THREE.Vector3(...p))), seg, r, 6, false);

interface Sail {
  mesh: THREE.Mesh;
  /** Unfurled shape at (u, v), and which way it bellies. */
  at: (u: number, v: number) => THREE.Vector3;
  belly: THREE.Vector3;
  deep: number;
  cols: number;
  rows: number;
}

/** Where a hand stands, and what they do there. */
export interface Station {
  x: number;
  y: number;
  z: number;
  face: number;
  pose: Pose;
  /** A rope both hands haul on. */
  rope?: THREE.Object3D;
}

export class ShipModel {
  readonly group = new THREE.Group();
  readonly plan: ShipPlan;
  /** The helmsman's place (the player's), Penny's beside it, and the rail to fish from. */
  readonly helm: THREE.Vector3;
  readonly dogSpot: THREE.Vector3;
  readonly rail: THREE.Vector3;
  /** Hand holds on the wheel. */
  readonly grips = { left: new THREE.Object3D(), right: new THREE.Object3D() };
  /** Sweep blades, for the splashes. */
  readonly blades: Record<Side, THREE.Object3D[]> = { left: [], right: [] };
  readonly muzzles: Record<Side, THREE.Object3D[]> = { left: [], right: [] };
  private guns: Record<Side, { g: THREE.Group; x: number; kick: number }[]> = { left: [], right: [] };
  private sweeps: Record<Side, { g: THREE.Group; dip: number }[]> = { left: [], right: [] };
  private wheelRim = new THREE.Group();
  private wheel = 0;
  private sails: Sail[] = [];
  private yards: { g: THREE.Group; share: number }[] = [];
  private flags: { g: THREE.Group; geo: THREE.BufferGeometry; base: Float32Array }[] = [];
  private ropes: { grip: THREE.Object3D; y: number; ph: number }[] = [];
  private glow: THREE.MeshStandardMaterial[] = [];
  private lamp: THREE.Vector3;
  private set = 1;
  private belly = 0;
  private brace = 0.4;
  private wind = 0;
  private stowed = 1;
  private stations: Partial<Record<CrewStat, Station[]>> = {};
  private spare: Station[] = [];

  constructor(readonly grade: number) {
    const p = (this.plan = PLANS[Math.min(10, Math.max(6, grade))]);
    const parts = new Parts();
    const L = p.length;
    const B = p.beam / 2;
    const deck0 = WL + p.freeboard;
    const keel = WL - p.draft;
    const half = (t: number): number => {
      const w = t < 0.38 ? Math.sin((Math.max(0, t) / 0.38) * Math.PI * 0.5) ** 0.62 : 1 - ((t - 0.38) / 0.62) ** 2.2 * (1 - p.transom);
      return Math.max(0.09, B * w);
    };
    const zAt = (t: number): number => (t - 0.5) * L;
    const sheer = (t: number): number => deck0 + p.bowRise * (1 - t) ** 3.2 + p.sternRise * t ** 4;
    const tOf = (z: number): number => z / L + 0.5;

    const gold = p.trim === 'gold';
    const hullMat = toon(0xffffff, { map: paintedTexture(p.paint), roughness: 0.72, side: THREE.DoubleSide });
    const friezeMat = toon(0xffffff, { map: friezeTexture(p), roughness: 0.62, side: THREE.DoubleSide });
    const castleMat = toon(0xffffff, { map: p.arcade ? arcadeTexture(p) : paintedTexture(p.castle), roughness: 0.68, side: THREE.DoubleSide });
    const deckMat = toon(0xffffff, { map: woodTexture('#b08a5a', 12, 'deck'), roughness: 0.75, side: THREE.DoubleSide });
    const timber = toon(0xffffff, { map: woodTexture('#6b4426', 3, 'rail'), roughness: 0.55 });
    const spar = toon(0xffffff, { map: woodTexture('#8a6238', 3, 'spar'), roughness: 0.6 });
    const trim = gold ? toon(0xd2a13a, { roughness: 0.32, metalness: 0.75 }) : toon(0xffffff, { map: woodTexture('#4a2e18', 3, 'trim'), roughness: 0.5 });
    const iron = toon(0x2b2b30, { roughness: 0.42, metalness: 0.8 });
    const bronze = toon(0x9a6a30, { roughness: 0.34, metalness: 0.85 });
    const dark = toon(0x0d0907, { roughness: 1 });
    const hemp = toon(0x6a5434, { roughness: 1 });

    // ---- hull
    const N = 44;
    const R = 9;
    /** A point on the skin: t bow to stern, f 0 at the gunwale to 1 at the keel. */
    const skin = (t: number, f: number, side: number): P3 => {
      const a = f * Math.PI * 0.5;
      const top = sheer(t);
      // The forefoot and the run aft both rise clear of the keel line.
      const bottom = keel + p.draft * 0.9 * (Math.max(0, 1 - t / 0.16) ** 2) + p.draft * 0.75 * Math.max(0, (t - 0.84) / 0.16) ** 2;
      const x = Math.cos(a) ** 0.62 * half(t) * (1 + 0.07 * Math.sin(f * Math.PI));
      const y = top - (top - bottom) * Math.sin(a) ** 1.15;
      return [side * x, y, zAt(t) + p.rake * (1 - t) ** 6 * f];
    };
    for (const side of [-1, 1]) {
      const rows: P3[][] = [];
      for (let i = 0; i <= N; i++) rows.push(Array.from({ length: R }, (_, j) => skin(i / N, j / (R - 1), side)));
      parts.add(sheet(rows, (i, j) => [(i / N) * (L / 4), (j / (R - 1)) * 1.6], side < 0), hullMat);
      // Bulwark, painted, with a timber lining and a capping rail.
      const wall: P3[][] = [];
      const cap: P3[] = [];
      for (let i = 0; i <= N; i++) {
        const t = i / N;
        const b: P3 = [side * half(t), sheer(t) - 0.03, zAt(t)];
        const u: P3 = [side * (half(t) * 1.015 + 0.02), sheer(t) + p.bulwark, zAt(t)];
        wall.push([b, u]);
        cap.push(u);
      }
      parts.add(sheet(wall, (i, j) => [(i / N) * (L / (p.bulwark * 4)), j], side > 0), friezeMat);
      parts.add(sheet(wall.map((r) => r.map(([x, y, z]) => [x - side * 0.09, y, z] as P3)), (i, j) => [(i / N) * (L / 4), j * 0.3], side < 0), timber);
      parts.add(tube(cap, 0.085, 60), trim);
      // Wales: heavy timbers running the length of her.
      for (const f of gold ? [0.02, 0.2, 0.38] : [0.02, 0.24]) {
        parts.add(tube(Array.from({ length: 24 }, (_, i) => { const q = skin((i + 0.3) / 23.6, f, side); q[0] += side * 0.03; return q; }), f < 0.1 ? 0.1 : 0.075, 50), f < 0.1 && gold ? trim : timber);
      }
      // Clinker laps on the older ships.
      if (!gold) for (const f of [0.12, 0.36, 0.48]) parts.add(tube(Array.from({ length: 24 }, (_, i) => { const q = skin((i + 0.3) / 23.6, f, side); q[0] += side * 0.01; return q; }), 0.03, 46), timber);
    }
    // Transom, stem post and rudder.
    const transom: P3[][] = Array.from({ length: R }, (_, j) => [skin(1, j / (R - 1), -1), skin(1, j / (R - 1), 1)]);
    parts.add(sheet(transom, (i, j) => [j * 1.2, i / R]), hullMat);
    parts.add(tube(Array.from({ length: 8 }, (_, j) => { const q = skin(0, j / 7, 1); return [0, q[1] + (j === 0 ? p.bulwark + 0.35 : 0), q[2] - 0.05] as P3; }), 0.17, 20), timber);
    parts.add(new THREE.BoxGeometry(0.16, p.freeboard + p.draft + 0.3, 0.75), timber, [0, WL + (p.freeboard - p.draft) / 2, L / 2 + 0.38]);

    // ---- decks and castles
    const deckRow = (t: number, y: number, k = 0.97): P3[] => [[-half(t) * k, y, zAt(t)], [0, y + 0.05, zAt(t)], [half(t) * k, y, zAt(t)]];
    parts.add(sheet(Array.from({ length: 24 }, (_, i) => deckRow(0.02 + (i / 23) * 0.975, sheer(0.02 + (i / 23) * 0.975) - 0.02)), (_i, _j, q) => [q[2] / 5, q[0] / 5]), deckMat);
    const mask = new THREE.Mesh(
      sheet(Array.from({ length: 24 }, (_, i) => deckRow(i / 23, sheer(i / 23), 1)), () => [0, 0]),
      new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false, side: THREE.DoubleSide, stencilWrite: true, stencilRef: 1, stencilFunc: THREE.AlwaysStencilFunc, stencilZPass: THREE.ReplaceStencilOp }),
    );
    mask.renderOrder = -10;
    mask.name = 'hull-mask';
    this.group.add(mask);

    /** A castle: walls round an outline (x, z pairs down one side), a deck on top and a rail or battlements. */
    const castle = (low: [number, number][], high: [number, number][], y0: number, y1: number, open: boolean, rail: boolean): void => {
      const w = high.length;
      if (!open) {
        for (const s of [-1, 1]) {
          const rows = low.map(([x, z], i) => [[s * x, y0, z], [s * high[i][0], y1, high[i][1]]] as P3[]);
          parts.add(sheet(rows, (_i, j, q) => [q[2] / 3.2, j * 0.9]), castleMat);
        }
        const end = (i: number) => parts.add(sheet([[[-low[i][0], y0, low[i][1]], [-high[i][0], y1, high[i][1]]], [[low[i][0], y0, low[i][1]], [high[i][0], y1, high[i][1]]]], (a, b) => [a * 1.3, b * 0.9]), castleMat);
        end(0);
        end(w - 1);
      } else {
        // An open platform on stout posts.
        for (let i = 0; i < w; i += Math.max(1, Math.floor(w / 3))) for (const s of [-1, 1]) parts.spar([s * low[i][0] * 0.94, y0, low[i][1]], [s * high[i][0] * 0.96, y1, high[i][1]], 0.09, 0.09, timber);
      }
      parts.add(sheet(high.map(([x, z]) => [[-x, y1, z], [x, y1, z]] as P3[]), (_i, _j, q) => [q[2] / 5, q[0] / 5]), deckMat);
      if (open) parts.add(sheet(high.map(([x, z]) => [[-x, y1 - 0.16, z], [x, y1 - 0.16, z]] as P3[]), (_i, _j, q) => [q[2] / 5, q[0] / 5]), timber);
      // Moulding round the deck edge, and what stands on it.
      const edge = (y: number): P3[] => [...high.map(([x, z]) => [-x, y, z] as P3), ...[...high].reverse().map(([x, z]) => [x, y, z] as P3)];
      const line = (y: number, r: number, m: THREE.Material, from = 0): void => {
        const e = edge(y);
        for (let i = from; i < e.length - 1; i++) parts.spar(e[i], e[i + 1], r, r, m, 5);
      };
      line(y1 - 0.02, 0.085, trim);
      if (!rail) return;
      const e = edge(y1);
      if (p.crenels) {
        for (let i = 0; i < e.length - 1; i++) {
          const [ax, , az] = e[i];
          const [bx, , bz] = e[i + 1];
          const len = Math.hypot(bx - ax, bz - az);
          const n = Math.max(1, Math.round(len / 0.62));
          const yaw = Math.atan2(bx - ax, bz - az);
          parts.add(new THREE.BoxGeometry(0.1, 0.34, len), castleMat, [(ax + bx) / 2, y1 + 0.17, (az + bz) / 2], [0, yaw, 0]);
          for (let k = 0; k < n; k++) {
            const q = (k + 0.5) / n;
            parts.add(new THREE.BoxGeometry(0.13, 0.36, len / n / 1.8), friezeMat, [ax + (bx - ax) * q, y1 + 0.5, az + (bz - az) * q], [0, yaw, 0]);
          }
        }
      } else {
        line(y1 + 0.72, 0.06, gold ? trim : timber);
        for (let i = 0; i < e.length - 1; i++) {
          const n = Math.max(1, Math.round(Math.hypot(e[i + 1][0] - e[i][0], e[i + 1][2] - e[i][2]) / 0.42));
          for (let k = 0; k < n; k++) {
            const q = k / n;
            const x = e[i][0] + (e[i + 1][0] - e[i][0]) * q;
            const z = e[i][2] + (e[i + 1][2] - e[i][2]) * q;
            parts.add(new THREE.CylinderGeometry(0.035, 0.05, 0.72, 5), gold ? trim : timber, [x, y1 + 0.36, z]);
          }
        }
      }
    };

    // The sterncastle, tier on tier, each reaching a little further out over the water.
    let y = sheer(p.stern[0].t) - 0.05;
    let topHalf = 0;
    let topFront = 0;
    let topBack = 0;
    let prevOver = 0;
    p.stern.forEach((s, i) => {
      const flare = 1 + 0.02 * i;
      const ring = (over: number, k: number): [number, number][] => {
        const o: [number, number][] = [];
        for (let j = 0; j <= 4; j++) o.push([half(s.t + ((1 - s.t) * j) / 4) * k + 0.05, zAt(s.t + ((1 - s.t) * j) / 4)]);
        o.push([half(1) * k + 0.05, zAt(1) + over]);
        return o;
      };
      const y1 = y + s.h;
      const open = p.crenels;
      castle(ring(prevOver, flare), ring(s.over, flare + 0.015), y, y1, open, true);
      // The stern face: carved and glazed.
      if (!open) {
        const w0 = half(1) * flare;
        const front = new THREE.MeshStandardMaterial({ map: galleryTexture(p, 0, false), emissiveMap: galleryTexture(p, 0, true), emissive: 0xffffff, emissiveIntensity: 0.6, roughness: 0.5, side: THREE.DoubleSide });
        this.glow.push(front);
        const m = inked(sheet([[[-w0, y + 0.08, zAt(1) + prevOver + 0.05], [-w0 * 1.015, y1 - 0.1, zAt(1) + s.over + 0.04]], [[w0, y + 0.08, zAt(1) + prevOver + 0.05], [w0 * 1.015, y1 - 0.1, zAt(1) + s.over + 0.04]]], (a, b) => [a, b]), front);
        this.group.add(m);
        // A little balcony under the windows.
        if (gold) {
          const z = zAt(1) + prevOver + 0.28;
          parts.add(new THREE.BoxGeometry(w0 * 2.05, 0.12, 0.6), trim, [0, y + 0.06, z]);
          for (let k = 0; k <= 12; k++) parts.add(new THREE.CylinderGeometry(0.035, 0.05, 0.4, 5), trim, [-w0 + (k * w0) / 6, y + 0.3, z + 0.24]);
          parts.add(new THREE.BoxGeometry(w0 * 2.05, 0.07, 0.1), trim, [0, y + 0.52, z + 0.24]);
        }
      }
      if (!open && s.h > 1.6) {
        // A door through to the cabins.
        const z = zAt(s.t) - 0.05;
        parts.add(new THREE.BoxGeometry(1.0, 1.5, 0.08), trim, [0, y + 0.78, z]);
        parts.add(new THREE.BoxGeometry(0.8, 1.38, 0.1), timber, [0, y + 0.74, z - 0.02]);
      }
      prevOver = s.over;
      topHalf = half(1) * flare;
      topFront = zAt(s.t);
      topBack = zAt(1) + s.over;
      y = y1;
    });
    const topY = y;
    if (gold) {
      // Carved scrollwork and a crown over the taffrail.
      for (const s of [-1, 1]) parts.add(new THREE.TorusGeometry(topHalf * 0.42, 0.1, 7, 20, Math.PI), trim, [s * topHalf * 0.48, topY + 0.7, topBack + 0.02]);
      parts.add(new THREE.SphereGeometry(0.24, 12, 10), trim, [0, topY + 1.15, topBack + 0.02]);
    }
    const glass = new THREE.MeshStandardMaterial({ color: 0xffd9a0, emissive: 0xffa040, emissiveIntensity: 0.7, roughness: 0.3 });
    this.glow.push(glass);
    // A round turret corbelled out from a castle's corner, with a pointed roof and a gilt ball.
    const roof = p.turrets ? toon(new THREE.Color(p.flag).getHex(), { roughness: 0.55 }) : trim;
    const turret = (x: number, z: number, y0: number, y1: number, r: number) => {
      parts.add(new THREE.ConeGeometry(r, r * 1.6, 14), trim, [x, y0 - r * 0.8, z], [Math.PI, 0, 0]);
      parts.add(new THREE.CylinderGeometry(r, r, y1 - y0, 14), timber, [x, (y0 + y1) / 2, z]);
      for (const yy of [y0, (y0 + y1) / 2, y1]) parts.add(new THREE.CylinderGeometry(r * 1.1, r * 1.1, 0.14, 14), trim, [x, yy, z]);
      parts.add(new THREE.ConeGeometry(r * 1.3, r * 3, 14), roof, [x, y1 + r * 1.5 + 0.07, z]);
      parts.add(new THREE.SphereGeometry(r * 0.24, 10, 8), trim, [x, y1 + r * 3.1, z]);
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        parts.add(new THREE.BoxGeometry(r * 0.3, 0.6, r * 0.3), glass, [x + Math.sin(a) * r * 0.88, y1 - 0.6, z + Math.cos(a) * r * 0.88], [0, a, 0]);
      }
    };
    // Lanterns on the taffrail.
    for (let i = 0; i < p.lanterns; i++) {
      const x = p.lanterns === 1 ? 0 : -topHalf * 0.86 + (i * topHalf * 1.72) / (p.lanterns - 1);
      const big = p.lanterns === 3 && i === 1 ? 1.45 : 1;
      const ly = topY + 1.25 + (big > 1 ? 0.75 : 0);
      parts.spar([x, topY, topBack - 0.05], [x, ly - 0.2, topBack + 0.15], 0.05, 0.05, iron);
      parts.add(new THREE.CylinderGeometry(0.2 * big, 0.14 * big, 0.42 * big, 6), glass, [x, ly, topBack + 0.15]);
      parts.add(new THREE.ConeGeometry(0.26 * big, 0.26 * big, 6), trim, [x, ly + 0.34 * big, topBack + 0.15]);
      parts.add(new THREE.CylinderGeometry(0.2 * big, 0.12 * big, 0.08, 6), trim, [x, ly - 0.24 * big, topBack + 0.15]);
      for (let k = 0; k < 6; k++) {
        const a = (k / 6) * Math.PI * 2;
        parts.spar([x + Math.sin(a) * 0.14 * big, ly - 0.21 * big, topBack + 0.15 + Math.cos(a) * 0.14 * big], [x + Math.sin(a) * 0.2 * big, ly + 0.21 * big, topBack + 0.15 + Math.cos(a) * 0.2 * big], 0.018, 0.018, trim, 4);
      }
    }
    this.lamp = new THREE.Vector3(0, topY + 2, topBack - 0.6);
    if (p.turrets) for (const s of [-1, 1]) turret(s * (topHalf + 0.25), topBack - 0.2, topY - 3.2, topY + 1.5, 0.62);

    // The forecastle, jutting over the bow.
    {
      const f = p.fore;
      const ring = (over: number, k: number): [number, number][] => {
        const o: [number, number][] = [];
        for (let j = 0; j <= 4; j++) {
          const t = f.t * (1 - j / 4) + 0.02;
          o.push([Math.max(half(t) * k, 0.35 + (4 - j) * 0.1), zAt(t) - (over * j) / 4]);
        }
        return o;
      };
      let fy = sheer(f.t) + f.lift;
      const base = sheer(f.t);
      if (p.crenels) castle(ring(0, 0.98), ring(f.over, 1.05), base, fy + f.h, true, true);
      else {
        for (let i = 0; i < f.tiers; i++) {
          const h = i ? f.h * 0.62 : f.h;
          castle(ring(f.over * (i ? 1 : 0.35), 1.02).map(([x, z]) => [x, z + i * 0.6]), ring(f.over * (1 + i * 0.25), 1.05).map(([x, z]) => [x, z + i * 0.6]), fy - (i ? 0 : 0.12), fy + h, false, true);
          fy += h;
        }
        if (p.turrets) for (const s of [-1, 1]) turret(s * (half(f.t) * 1.05 + 0.1), zAt(f.t) + (f.tiers - 1) * 0.6 - 0.1, fy - 2.6, fy + 1.3, 0.55);
      }
      const bowTop = base + f.lift + f.h;
      const bz = zAt(0) - f.over * 0.6;
      const tip: P3 = [0, bowTop + p.bowsprit * 0.42, bz - p.bowsprit];
      parts.spar([0, bowTop - 0.5, bz + 1.2], tip, 0.19, 0.09, spar);
      parts.spar(tip, [0, p.masts[0].h * 0.8 + deck0, p.masts[0].z], 0.025, 0.025, hemp, 4);
      parts.spar([0, WL + 0.6, skin(0, 0.6, 1)[2]], tip, 0.025, 0.025, hemp, 4);
      if (p.lion) this.lion(parts, trim, [0, sheer(0) + 0.35, zAt(0) - 0.95]);
      else if (gold) {
        parts.add(new THREE.SphereGeometry(0.3, 14, 12), trim, [0, sheer(0) + 0.1, zAt(0) - 0.4]);
        parts.add(new THREE.ConeGeometry(0.2, 0.9, 8), trim, [0, sheer(0) + 0.1, zAt(0) - 0.9], [-Math.PI / 2, 0, 0]);
      }
    }

    // ---- the waist: guns, sweeps, shields, cargo
    const waist0 = p.fore.t + 0.05;
    const waist1 = p.stern[0].t - 0.03;
    for (const side of ['left', 'right'] as Side[]) {
      const s = side === 'left' ? -1 : 1;
      for (let k = 0; k < p.guns; k++) {
        const t = waist0 + ((k + 0.5) / p.guns) * (waist1 - waist0);
        const gy = sheer(t) + 0.5;
        const x = half(t);
        const slope = Math.atan2(half(t + 0.02) - half(t - 0.02), 0.04 * L);
        parts.add(new THREE.BoxGeometry(0.2, 0.44, 0.5), dark, [s * (x + 0.01), gy, zAt(t)], [0, s * slope, 0]);
        // The port lid, triced up.
        parts.add(new THREE.BoxGeometry(0.42, 0.05, 0.54), gold ? friezeMat : timber, [s * (x + 0.24), gy + 0.3, zAt(t)], [0, 0, s * 0.35]);
        const g = new THREE.Group();
        const gp = new Parts();
        gp.add(new THREE.CylinderGeometry(0.12, 0.18, 1.5, 12), gold ? bronze : iron, [0, 0, 0], [0, 0, (-s * Math.PI) / 2]);
        gp.add(new THREE.TorusGeometry(0.125, 0.035, 6, 14), gold ? bronze : iron, [s * 0.73, 0, 0], [0, Math.PI / 2, 0]);
        gp.add(new THREE.CylinderGeometry(0.075, 0.075, 0.05, 10), dark, [s * 0.75, 0, 0], [0, 0, Math.PI / 2]);
        gp.add(new THREE.BoxGeometry(0.95, 0.22, 0.42), timber, [-s * 0.25, -0.24, 0]);
        for (const wx of [-0.55, 0.05]) for (const wz of [-0.24, 0.24]) gp.add(new THREE.CylinderGeometry(0.11, 0.11, 0.07, 10), timber, [s * wx, -0.36, wz], [Math.PI / 2, 0, 0]);
        gp.into(g);
        const m = new THREE.Object3D();
        m.position.x = s * 0.9;
        g.add(m);
        const gx = s * (x - 0.15);
        g.position.set(gx, gy, zAt(t));
        this.group.add(g);
        this.guns[side].push({ g, x: gx, kick: 0 });
        this.muzzles[side].push(m);
      }
      // Sweeps: long oars through ports low in the side.
      for (let k = 0; k < p.sweeps; k++) {
        const t = waist0 + 0.02 + ((k + 0.5) / p.sweeps) * (waist1 - waist0 - 0.02);
        const h = 0.55 + p.freeboard * 0.12;
        const q = skin(t, 0.32, s);
        const reach = 2.7 + p.beam * 0.32;
        const g = new THREE.Group();
        const sp = new Parts();
        sp.add(new THREE.CylinderGeometry(0.05, 0.07, reach, 7), spar, [(s * reach) / 2, 0, 0], [0, 0, Math.PI / 2]);
        sp.add(new THREE.BoxGeometry(1.15, 0.05, 0.3), spar, [s * (reach + 0.35), 0, 0]);
        sp.into(g);
        const blade = new THREE.Object3D();
        blade.position.x = s * (reach + 0.4);
        g.add(blade);
        g.position.set(Math.abs(q[0]) * s - s * 0.12, WL + h, zAt(t));
        g.rotation.order = 'YZX';
        this.group.add(g);
        parts.add(new THREE.CylinderGeometry(0.16, 0.16, 0.06, 12), dark, [Math.abs(q[0]) * s + s * 0.02, WL + h, zAt(t)], [0, 0, Math.PI / 2]);
        this.sweeps[side].push({ g, dip: Math.asin(Math.min(0.9, (h + 0.12) / (reach + 0.4))) });
        this.blades[side].push(blade);
      }
      if (p.shields) {
        const colours = ['#a01a26', '#e8d8b0', '#2a3a8a', '#d2a13a'];
        for (let k = 0; k < 8; k++) {
          const t = p.stern[0].t + 0.03 + k * 0.042;
          parts.add(new THREE.SphereGeometry(0.75, 18, 6, 0, Math.PI * 2, 0, 0.62), toon(colours[k % 4], { roughness: 0.5 }), [s * (half(t) * 1.02 - 0.56), sheer(p.stern[0].t) + p.stern[0].h - 0.62, zAt(t)], [0, 0, (-s * Math.PI) / 2]);
        }
      }
    }
    // Hatch gratings, coils of rope, and the hulk's cargo.
    const hatchZ = zAt((waist0 + waist1) / 2) + 1.3;
    const deckY = (z: number): number => sheer(tOf(z)) + 0.02;
    parts.add(new THREE.BoxGeometry(1.5, 0.22, 1.5), timber, [0, deckY(hatchZ) + 0.1, hatchZ]);
    for (let k = 0; k < 6; k++) parts.add(new THREE.BoxGeometry(1.3, 0.05, 0.1), dark, [0, deckY(hatchZ) + 0.22, hatchZ - 0.55 + k * 0.22]);
    for (const s of [-1, 1]) for (let k = 0; k < 3; k++) parts.add(new THREE.TorusGeometry(0.24 - k * 0.02, 0.05, 5, 14), hemp, [s * B * 0.55, deckY(hatchZ - 2) + 0.05 + k * 0.08, hatchZ - 2], [Math.PI / 2, 0, 0]);
    if (p.cargo) {
      const barrel = toon(0xffffff, { map: woodTexture('#8a5a30', 9, 'barrel'), roughness: 0.7 });
      for (const [x, z, up] of [[-1.3, 1.9, 0], [-1.3, 2.6, 0], [-1.3, 2.25, 0.72], [1.35, 2.5, 0], [1.4, -2.4, 0], [0.75, -2.6, 0]]) {
        const cy = deckY(z) + 0.38 + up;
        parts.add(new THREE.CylinderGeometry(0.3, 0.3, 0.72, 12), barrel, [x, cy, z]);
        for (const dy of [-0.2, 0.2]) parts.add(new THREE.TorusGeometry(0.305, 0.022, 5, 14), iron, [x, cy + dy, z], [Math.PI / 2, 0, 0]);
      }
      const crate = toon(0xffffff, { map: woodTexture('#a87c4a', 4, 'crate'), roughness: 0.8 });
      for (const [x, yy, z, s] of [[1.4, 0.4, 1.6, 0.8], [1.35, 1.05, 1.65, 0.55], [-1.4, 0.4, -1.9, 0.8]]) parts.add(new THREE.BoxGeometry(s, s, s), crate, [x, deckY(z) + yy, z], [0, z, 0]);
      parts.add(new THREE.SphereGeometry(0.42, 10, 8), toon(0xc8b48a, { roughness: 1 }), [-0.75, deckY(-2) + 0.25, -2.3], [0, 0, 0], [1, 0.65, 0.8]);
    }

    // ---- masts, rigging, sails
    p.masts.forEach((m, mi) => {
      const foot = deckY(m.z);
      const head = foot + m.h;
      const thick = 0.012 * m.h + 0.06;
      parts.spar([0, foot - 0.3, m.z], [0, head, m.z], thick, thick * 0.45, spar, 10);
      for (let k = 1; k < 5; k++) parts.add(new THREE.CylinderGeometry(thick * (1.12 - k * 0.09), thick * (1.12 - k * 0.09), 0.14, 10), hemp, [0, foot + (m.h * k) / 7, m.z]);
      const topY2 = foot + m.h * (m.topsail ? 0.64 : 0.86);
      if (m.top) {
        const r = 0.34 + m.h * 0.032;
        parts.add(new THREE.CylinderGeometry(r, r * 0.72, 0.62, 14, 1, true), toon(0xffffff, { map: woodTexture('#7a5234', 5, 'castle'), roughness: 0.7, side: THREE.DoubleSide }), [0, topY2 + 0.3, m.z]);
        parts.add(new THREE.CylinderGeometry(r * 0.74, r * 0.5, 0.1, 14), timber, [0, topY2, m.z]);
        parts.add(new THREE.TorusGeometry(r, 0.05, 5, 20), trim, [0, topY2 + 0.61, m.z], [Math.PI / 2, 0, 0]);
      }
      // Shrouds with ratlines, both sides, and a backstay.
      const t = tOf(m.z);
      for (const s of [-1, 1]) {
        const feet: P3[] = [];
        for (let k = 0; k < 4; k++) {
          const tt = Math.min(0.97, t + 0.012 + k * (0.55 / L));
          const onCastle = tt > p.stern[0].t;
          const f: P3 = [s * (half(tt) + 0.08), onCastle ? sheer(p.stern[0].t) + p.stern[0].h * 0.7 : sheer(tt) + p.bulwark * 0.8, zAt(tt)];
          feet.push(f);
          parts.spar(f, [s * thick * 0.8, topY2 - 0.15, m.z + 0.05], 0.024, 0.02, hemp, 4);
        }
        const rungs = Math.round((topY2 - feet[0][1]) / 0.5);
        for (let k = 1; k < rungs; k++) {
          const q = k / rungs;
          const at = (f: P3): P3 => [f[0] + (s * thick * 0.8 - f[0]) * q, f[1] + (topY2 - 0.15 - f[1]) * q, f[2] + (m.z + 0.05 - f[2]) * q];
          parts.spar(at(feet[0]), at(feet[3]), 0.013, 0.013, hemp, 3);
        }
      }
      if (mi > 0) parts.spar([0, head - 0.4, m.z], [0, foot + m.h * 0.2, p.masts[mi - 1].z + 0.2], 0.022, 0.022, hemp, 4);
      if (m.yard) {
        const drop = m.h * (m.drop ?? 0.5);
        const top = m.topsail ? topY2 - 0.45 : topY2 - 0.5;
        this.square(m.z, top, m.yard, drop, false, spar);
        if (m.topgallant) {
          const mid = topY2 + (head - topY2) * 0.62;
          this.square(m.z, mid, m.yard * 0.66, mid - topY2 - 1.3, true, spar);
          this.square(m.z, head - 0.4, m.yard * 0.42, head - mid - 0.9, true, spar);
        } else if (m.topsail) this.square(m.z, head - 0.5, m.yard * 0.62, head - topY2 - 1.5, true, spar);
      }
      if (m.lateen) this.lateen(m.z, foot + m.h * 0.62, m.lateen, spar);
      this.streamer([0, head + 0.05, m.z], 2.2 + m.h * 0.16, 0.5 + m.h * 0.012);
    });
    // The ensign on its staff over the stern.
    parts.spar([0, topY, topBack - 0.1], [0, topY + 3.6 + p.beam * 0.1, topBack + 0.9], 0.05, 0.035, spar);
    this.ensign([0, topY + 3.4 + p.beam * 0.1, topBack + 0.85], 1.5 + p.beam * 0.2);

    // ---- the wheel, on the top deck
    const wheelZ = topFront + 0.75;
    parts.add(new THREE.BoxGeometry(0.34, 0.95, 0.3), timber, [0, topY + 0.47, wheelZ]);
    const wp = new Parts();
    wp.add(new THREE.TorusGeometry(0.52, 0.055, 7, 26), timber);
    wp.add(new THREE.TorusGeometry(0.42, 0.02, 5, 24), trim);
    wp.add(new THREE.CylinderGeometry(0.12, 0.12, 0.16, 12), trim, [0, 0, 0], [Math.PI / 2, 0, 0]);
    for (let k = 0; k < 8; k++) {
      const a = (k / 8) * Math.PI * 2;
      wp.spar([Math.cos(a) * 0.1, Math.sin(a) * 0.1, 0], [Math.cos(a) * 0.74, Math.sin(a) * 0.74, 0], 0.03, 0.026, timber, 6);
    }
    wp.into(this.wheelRim);
    this.wheelRim.position.set(0, topY + 1.12, wheelZ + 0.28);
    this.group.add(this.wheelRim);
    this.group.add(this.grips.left, this.grips.right);
    this.helm = new THREE.Vector3(0, topY, wheelZ + 0.78);
    this.dogSpot = new THREE.Vector3(-Math.min(1.05, topHalf * 0.62), topY, wheelZ + 0.95);
    this.rail = new THREE.Vector3(topHalf - 0.42, topY, Math.min(topBack - 0.6, wheelZ + 1));

    // ---- stations for the hands
    const main = p.masts.reduce((a, b) => (b.h > a.h ? b : a));
    const st = this.stations;
    const inner = (z: number) => half(tOf(z)) - 0.55;
    const rope = (x: number, z: number, face: number): Station => {
      const yy = deckY(z);
      const grip = new THREE.Object3D();
      const dx = Math.sin(face) * 0.38;
      const dz = Math.cos(face) * 0.38;
      grip.position.set(x + dx, yy + 1.25, z + dz);
      this.group.add(grip);
      this.ropes.push({ grip, y: yy + 1.25, ph: this.ropes.length * 1.7 });
      parts.spar([x + dx, yy + 0.1, z + dz], [0, deckY(main.z) + main.h * (main.topsail ? 0.62 : 0.84), main.z + 0.15], 0.022, 0.022, hemp, 4);
      return { x, y: yy, z, face, pose: 'idle', rope: grip };
    };
    st.sailing = [];
    for (const m of p.masts) for (const s of [1, -1]) if (tOf(m.z) < waist1 && tOf(m.z) > waist0) st.sailing.push(rope(s * inner(m.z + 0.9) * 0.55, m.z + 0.9, s * 0.5 + Math.PI));
    for (const s of [1, -1]) st.sailing.push(rope(s * inner(hatchZ + 0.8) * 0.8, hatchZ + 0.8, (s * Math.PI) / 2));
    const topPlat = main.h * (main.topsail ? 0.64 : 0.86) + deckY(main.z) + 0.05;
    st.lookout = [{ x: 0, y: topPlat, z: main.z + 0.4, face: Math.PI, pose: 'rail' }];
    st.helm = [{ x: Math.min(1.0, topHalf * 0.6), y: topY, z: wheelZ + 0.35, face: Math.PI, pose: 'arms' }];
    st.gunner = [];
    for (let k = 0; k < Math.max(1, p.guns); k++) {
      const t = waist0 + ((k + 0.5) / Math.max(1, p.guns)) * (waist1 - waist0);
      const s = k % 2 ? -1 : 1;
      const z = zAt(t) + 0.55;
      st.gunner.push({ x: s * (half(t) - 1.15), y: deckY(z), z, face: (s * Math.PI) / 2, pose: k % 3 ? 'arms' : 'idle' });
    }
    st.carpenter = [1, -1].map((s) => ({ x: s * 0.95, y: deckY(hatchZ - 0.4), z: hatchZ - 0.4, face: (-s * Math.PI) / 2, pose: 'dig' as Pose }));
    st.rowing = [];
    for (let k = 0; k < 6; k++) {
      const s = k % 2 ? -1 : 1;
      const z = zAt(waist0 + 0.05 + (Math.floor(k / 2) / 3) * (waist1 - waist0 - 0.06));
      st.rowing.push({ x: s * inner(z), y: deckY(z), z, face: (s * Math.PI) / 2, pose: 'rail' });
    }
    for (let k = 0; k < 18; k++) {
      const s = k % 2 ? -1 : 1;
      const z = zAt(waist0 + 0.03 + ((k * 0.37) % 1) * (waist1 - waist0 - 0.05));
      this.spare.push({ x: s * inner(z) * (0.35 + 0.45 * ((k * 0.61) % 1)), y: deckY(z), z, face: k * 1.3, pose: k % 2 ? 'talk' : 'idle' });
    }

    parts.into(this.group);
    this.pose(0);
  }

  /** The next free place for a hand of this trade. */
  station(stat: CrewStat): Station {
    return this.stations[stat]?.shift() ?? this.spare.shift() ?? { x: 0, y: this.helm.y, z: this.helm.z + 0.6, face: Math.PI, pose: 'idle' };
  }

  /** Where her stern lantern hangs. */
  get lampAt(): THREE.Vector3 {
    return this.lamp;
  }

  private lion(parts: Parts, mat: THREE.Material, [x, y, z]: P3): void {
    // A gilded lion springing from under the bowsprit.
    const ball = (r: number, p: P3, s: P3 = [1, 1, 1], rot: P3 = [0, 0, 0]) => parts.add(new THREE.SphereGeometry(r, 14, 10), mat, [x + p[0], y + p[1], z + p[2]], rot, s);
    ball(0.42, [0, -0.15, 0.25], [0.85, 1, 1.7], [0.5, 0, 0]);
    ball(0.34, [0, 0.35, -0.55]);
    for (let k = 0; k < 11; k++) {
      const a = (k / 11) * Math.PI * 2;
      ball(0.17, [Math.cos(a) * 0.34, 0.33 + Math.sin(a) * 0.36, -0.38]);
    }
    ball(0.17, [0, 0.25, -0.86], [1, 0.8, 1]);
    for (const s of [-1, 1]) {
      ball(0.08, [s * 0.2, 0.62, -0.6]);
      parts.spar([x + s * 0.26, y - 0.05, z - 0.3], [x + s * 0.3, y - 0.1, z - 1.0], 0.14, 0.1, mat);
      ball(0.15, [s * 0.3, -0.1, -1.05]);
    }
  }

  private addSail(parent: THREE.Object3D, at: Sail['at'], belly: THREE.Vector3, deep: number, tex: THREE.Texture): void {
    const cols = 12;
    const rows = 9;
    const grid: P3[][] = [];
    for (let j = 0; j <= rows; j++) grid.push(Array.from({ length: cols + 1 }, (_, i) => at(i / cols, j / rows).toArray() as P3));
    const geo = sheet(grid, (j, i) => [i / cols, 1 - j / rows]);
    // Cloth lets a little sun through, so the shaded side isn't a black slab.
    const mat = new THREE.MeshStandardMaterial({ map: tex, emissiveMap: tex, emissive: 0xffffff, emissiveIntensity: 0.1, roughness: 0.95, side: THREE.DoubleSide });
    const mesh = new THREE.Mesh(geo, mat);
    mesh.castShadow = mesh.receiveShadow = true;
    mesh.frustumCulled = false;
    parent.add(mesh);
    this.sails.push({ mesh, at, belly, deep, cols, rows });
  }

  private square(z: number, y: number, w: number, drop: number, topsail: boolean, spar: THREE.Material): void {
    const g = new THREE.Group();
    g.position.set(0, y, z - 0.25);
    const sp = new Parts();
    sp.spar([-w / 2 - 0.35, 0, 0], [0, 0.05, 0], 0.05, 0.11, spar);
    sp.spar([w / 2 + 0.35, 0, 0], [0, 0.05, 0], 0.05, 0.11, spar);
    sp.into(g);
    this.group.add(g);
    this.yards.push({ g, share: 1 });
    const foot = topsail ? 1.35 : 1.08;
    this.addSail(g, (u, v) => new THREE.Vector3((u - 0.5) * w * (1 + (foot - 1) * v), -0.08 - v * drop + 0.35 * Math.sin(u * Math.PI) * v, -0.06), new THREE.Vector3(0, 0, -1), Math.min(2.2, w * 0.17), sailTexture(this.plan.sail, topsail));
  }

  private lateen(z: number, y: number, len: number, spar: THREE.Material): void {
    const g = new THREE.Group();
    g.position.set(0.18, y, z);
    // The yard slants up and aft from a low point forward of the mast.
    const lo = new THREE.Vector3(0, -len * 0.36, -len * 0.42);
    const hi = new THREE.Vector3(0, len * 0.46, len * 0.4);
    const clew = new THREE.Vector3(0, -len * 0.36, len * 0.46);
    const sp = new Parts();
    sp.spar(lo.toArray() as P3, hi.toArray() as P3, 0.09, 0.05, spar);
    sp.into(g);
    this.group.add(g);
    this.yards.push({ g, share: 0.5 });
    this.addSail(
      g,
      (u, v) => lo.clone().lerp(hi, u).multiplyScalar(1 - v).add(lo.clone().lerp(clew, u).multiplyScalar(v)),
      new THREE.Vector3(1, 0, 0),
      len * 0.12,
      sailCloth(this.plan.sail === 'great' ? 'rgba(96,48,140,0.8)' : this.plan.sail === 'royal' ? 'rgba(150,26,34,0.75)' : 'rgba(170,40,30,0.7)', 'lateen'),
    );
  }

  private addFlag(at: P3, geo: THREE.BufferGeometry, mat: THREE.Material): void {
    const g = new THREE.Group();
    g.position.set(...at);
    const m = new THREE.Mesh(geo, mat);
    m.castShadow = true;
    m.frustumCulled = false;
    g.add(m);
    this.group.add(g);
    this.flags.push({ g, geo, base: Float32Array.from(geo.attributes.position.array as Float32Array) });
  }

  /** A long swallow-tailed streamer from a masthead. */
  private streamer(at: P3, len: number, w: number): void {
    const n = 14;
    const rows: P3[][] = Array.from({ length: n + 1 }, (_, i) => {
      const u = i / n;
      const h = w * (1 - 0.72 * u);
      return [[u * len, h / 2, 0], [u * len, 0, 0], [u * len, -h / 2, 0]] as P3[];
    });
    // The fork in the tail.
    rows[n][1][0] -= len * 0.1;
    this.addFlag(at, sheet(rows, (i, j) => [i / n, 1 - j / 2]), toon(0xffffff, { map: painted(`streamer-${this.plan.sail}`, 128, 32, (c) => {
      c.fillStyle = this.plan.flag;
      c.fillRect(0, 0, 128, 32);
      c.fillStyle = this.plan.sail === 'striped' ? '#efe6d0' : '#edbd4c';
      c.fillRect(0, 12, 128, 8);
    }), roughness: 0.8, side: THREE.DoubleSide }));
  }

  private ensign(at: P3, len: number): void {
    const n = 12;
    const h = len * 0.62;
    this.addFlag(at, sheet(Array.from({ length: n + 1 }, (_, i) => [0, 1, 2, 3].map((j) => [(i / n) * len, h / 2 - (j / 3) * h, 0] as P3)), (i, j) => [i / n, 1 - j / 3]), toon(0xffffff, { map: flagTexture(this.plan), roughness: 0.8, side: THREE.DoubleSide }));
  }

  // -------------------------------------------------------------- animation

  /** Run every gun on a side back on its carriage. */
  recoil(side: Side): void {
    this.guns[side].forEach((g, i) => (g.kick = 1 + i * 0.12));
  }

  /** Fit her out as one of your escorts, to spare the phone: no sweeps, no shadow, and each side's guns welded into one. */
  escort(): void {
    for (const side of ['left', 'right'] as Side[]) {
      for (const s of this.sweeps[side]) s.g.visible = false;
      const parts = new Parts();
      for (const { g } of this.guns[side]) {
        for (const m of g.children.filter((o) => o instanceof THREE.Mesh)) {
          parts.add(m.geometry, m.material as THREE.Material, g.position.toArray());
          g.remove(m);
          m.geometry.dispose();
        }
      }
      // The old gun groups stay, empty but for the muzzles.
      const all = new THREE.Group();
      parts.into(all);
      this.group.add(all);
      this.guns[side] = this.guns[side].length ? [{ g: all, x: 0, kick: 0 }] : [];
    }
    this.group.traverse((o) => (o.castShadow = false));
  }

  /** Lanterns and stern windows burn brighter after dark (0 day .. 1 night). */
  setNight(n: number): void {
    for (const m of this.glow) m.emissiveIntensity = 0.55 + n * 1.9;
  }

  /**
   * One frame. `swing` is each side's stroke (0..1, 1 at rest); `idle` seconds since the
   * last stroke; `set` how much sail to carry; `fill` how hard it draws; `wind` where the
   * wind blows to, relative to the bow (rad, clockwise); `wheel` -1..1.
   */
  update(dt: number, t: number, s: { swing: Record<Side, number>; idle: number; set: number; fill: number; wind: number; wheel: number }): void {
    const ease = (r: number) => Math.min(1, dt * r);
    this.set += (s.set - this.set) * ease(1.6);
    this.belly += (s.fill * s.set - this.belly) * ease(1.8);
    const off = Math.atan2(Math.sin(s.wind - this.wind), Math.cos(s.wind - this.wind));
    this.wind += off * ease(1.2);
    // The yards swing round to take the wind on their after side.
    const w = Math.atan2(Math.sin(this.wind), Math.cos(this.wind));
    this.brace += (THREE.MathUtils.clamp(-w * 0.5, -0.75, 0.75) - this.brace) * ease(1);
    this.wheel += (s.wheel - this.wheel) * ease(5);
    this.stowed += ((s.idle > 2.5 ? 1 : 0) - this.stowed) * ease(s.idle > 2.5 ? 1.5 : 9);
    for (const side of ['left', 'right'] as Side[]) {
      const sgn = side === 'left' ? -1 : 1;
      const k = s.swing[side];
      this.sweeps[side].forEach(({ g, dip }, i) => {
        const drive = Math.sin(Math.min(1, k / 0.7) * Math.PI * 0.5);
        const rec = k > 0.7 ? (k - 0.7) / 0.3 : 0;
        const yaw = k < 1 ? 0.6 - 1.15 * drive + 0.55 * rec : 0;
        const lift = k < 1 ? (k < 0.7 ? 0 : 0.32 * Math.sin(rec * Math.PI)) : 0.05 + 0.02 * Math.sin(t * 1.5 + i);
        // At rest the sweeps trail aft along her side, clear of the water.
        g.rotation.y = sgn * THREE.MathUtils.lerp(yaw, -1.36, this.stowed);
        g.rotation.z = sgn * THREE.MathUtils.lerp(-dip + lift, 0.07, this.stowed);
      });
      for (const g of this.guns[side]) {
        g.kick = Math.max(0, g.kick - dt * 1.1);
        g.g.position.x = g.x - sgn * 0.75 * Math.min(1, g.kick) ** 2;
      }
    }
    this.pose(t);
  }

  private pose(t: number): void {
    this.wheelRim.rotation.z = -this.wheel * 2.4;
    // Hands stay near ten and two, working the rim round.
    const a = -this.wheel * 0.55;
    const c = this.wheelRim.position;
    this.grips.left.position.set(c.x + Math.cos(Math.PI * 0.86 + a) * 0.54, c.y + Math.sin(Math.PI * 0.86 + a) * 0.54, c.z + 0.05);
    this.grips.right.position.set(c.x + Math.cos(Math.PI * 0.14 + a) * 0.54, c.y + Math.sin(Math.PI * 0.14 + a) * 0.54, c.z + 0.05);
    for (const r of this.ropes) r.grip.position.y = r.y + Math.sin(t * 1.9 + r.ph) * 0.24;
    for (const y of this.yards) y.g.rotation.y = this.brace * y.share + (y.share < 1 ? (this.brace >= 0 ? 0.18 : -0.18) : 0);
    const side = this.brace >= 0 ? -1 : 1;
    const furl = 0.13 + 0.87 * this.set;
    const v3 = new THREE.Vector3();
    for (const sl of this.sails) {
      const pos = sl.mesh.geometry.attributes.position as THREE.BufferAttribute;
      const lateen = sl.belly.x !== 0;
      for (let j = 0; j <= sl.rows; j++) {
        for (let i = 0; i <= sl.cols; i++) {
          const u = i / sl.cols;
          const v = j / sl.rows;
          // Furled, the cloth bunches up under the yard.
          v3.copy(sl.at(u, v * furl));
          const bow = Math.sin(u * Math.PI) ** 0.8 * Math.sin(Math.min(1, v * 1.1) * Math.PI * 0.82) * sl.deep * (0.12 + 0.88 * this.belly) * this.set;
          const flap = (1 - this.belly) * this.set * Math.sin(t * 6.5 + u * 7 + v * 4) * 0.13 * v * Math.min(2, sl.deep);
          const lump = (1 - this.set) * (0.16 + 0.09 * Math.sin(u * 31)) * Math.sin(v * Math.PI);
          v3.addScaledVector(sl.belly, (bow + flap + lump) * (lateen ? side : 1));
          pos.setXYZ(j * (sl.cols + 1) + i, v3.x, v3.y, v3.z);
        }
      }
      pos.needsUpdate = true;
      sl.mesh.geometry.computeVertexNormals();
    }
    for (const f of this.flags) {
      f.g.rotation.y = Math.PI / 2 - this.wind;
      const pos = f.geo.attributes.position as THREE.BufferAttribute;
      const live = 0.35 + 0.65 * Math.max(this.belly, 0.4);
      for (let i = 0; i < pos.count; i++) {
        const x = f.base[i * 3];
        pos.setY(i, f.base[i * 3 + 1] - x * 0.1 * (1.3 - live) + Math.sin(t * 4.2 - x * 1.3) * 0.05 * x);
        pos.setZ(i, Math.sin(t * 5.6 - x * 1.9) * 0.13 * Math.min(2.4, x));
      }
      pos.needsUpdate = true;
      f.geo.computeVertexNormals();
    }
  }
}
