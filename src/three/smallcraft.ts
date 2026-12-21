import * as THREE from 'three';
import type { Lines } from './boat';
import { painted, Parts, sheet, tube, type P3 } from './ship';
import { inked, paintedTexture, sailCloth, toon, woodTexture } from './toon';

// The two small sailing craft (grades 4 and 5), each with her own hull, sail and gear:
//   Coble     a fishing boat: tall sharp bow, tan lugsail on a slanting yard, nets and creels.
//   Balinger  a little warship: raised at both ends, a fighting deck fore and aft, shields
//             along the rail, a crimson-and-cream sail and a top at the masthead.
// boat.ts builds the hull, thwarts, oars and people. This adds everything else.

/** A sail for boat.ts to belly and flap: its uv runs 0..1 along the yard and 1..0 down. */
export interface Rig {
  mesh: THREE.Mesh;
  /** How deeply it bellies. */
  deep: number;
  /** Its flat shape, row by row from the yard down, and points in a row. */
  base: Float32Array;
  cols: number;
}
/** A flag streaming along its own +x. */
export interface Pennant {
  mesh: THREE.Mesh;
  base: Float32Array;
}
/** Where the gunwale is at t (0 bow, 1 stern), in the boat's own frame. */
type Rail = (t: number) => { half: number; sheer: number; z: number };

interface Fitted {
  group: THREE.Group;
  sail: Rig;
  pennants: Pennant[];
}
interface Craft {
  lines: Lines;
  paint: () => THREE.CanvasTexture;
  fit: (rail: Rail, parts: Parts, out: Fitted) => void;
}

const HALF = 0.8;

/**
 * Hull paint in bands. The texture runs from one gunwale round the keel to the other, so
 * each band is [how far down from the gunwale it ends (0..0.5), colour].
 */
function banded(key: string, base: string, bands: [number, string][]): THREE.CanvasTexture {
  return painted(`bands-${key}`, 512, 1024, (c) => {
    c.drawImage(paintedTexture(base).image as HTMLCanvasElement, 0, 0, 512, 1024);
    let from = 0;
    for (const [to, col] of bands) {
      c.globalAlpha = 0.86;
      c.fillStyle = col;
      c.fillRect(0, from * 1024, 512, (to - from) * 1024);
      c.fillRect(0, (1 - to) * 1024, 512, (to - from) * 1024);
      from = to;
    }
    c.globalAlpha = 1;
    // Salt and scuffs.
    for (let i = 0; i < 90; i++) {
      c.fillStyle = i % 2 ? 'rgba(30,18,8,0.16)' : 'rgba(240,230,210,0.12)';
      const y = (i * 53) % 150;
      c.fillRect((i * 97) % 512, i % 4 < 2 ? y : 1024 - y, 10 + (i % 40), 2 + (i % 3));
    }
  });
}

const wood = (col: string, n: number, key: string, roughness = 0.6): THREE.Material => toon(0xffffff, { map: woodTexture(col, n, key), roughness, side: THREE.DoubleSide });

function pennant(len: number, drop: number, tail: number, draw: (c: CanvasRenderingContext2D) => void, key: string): Pennant {
  const geo = new THREE.PlaneGeometry(len, drop, 14, 2);
  geo.translate(len / 2, 0, 0);
  const pos = geo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < pos.count; i++) pos.setY(i, pos.getY(i) * (1 - (pos.getX(i) / len) * (1 - tail)));
  const mesh = inked(geo, new THREE.MeshStandardMaterial({ map: painted(key, 256, 128, draw), roughness: 0.9, side: THREE.DoubleSide }));
  // Streams aft and a little to port.
  mesh.rotation.y = -Math.PI / 2 - 0.35;
  return { mesh, base: Float32Array.from(pos.array as Float32Array) };
}

/** The stem: a stout post from above the bow down to the forefoot. */
function stem(parts: Parts, rail: Rail, lines: Lines, up: number, r: number, mat: THREE.Material): void {
  const { sheer, z } = rail(0);
  const { deep } = lines.at(0);
  const pts: P3[] = [[0, sheer + up, z - 0.1]];
  const stretch = -z / 2.1;
  for (let i = 0; i <= 6; i++) pts.push([0, sheer - (deep * i) / 6, z - 0.03 + (lines.rake * stretch * i) / 6]);
  parts.add(tube(pts, r, 20), mat);
}

const smooth = (t: number, k: number): number => Math.sin(Math.min(1, t / k) * Math.PI * 0.5);

const COBLE: Craft = {
  lines: {
    at: (t) => {
      const w = t < 0.5 ? smooth(t, 0.5) ** 1.05 : 1 - (t - 0.5) * 0.42;
      const sheer = 0.72 + 0.72 * (1 - t) ** 2.6;
      return { half: HALF * Math.max(0.03, w), sheer, deep: sheer - 0.02 - 0.2 * t ** 3 };
    },
    rake: 0.3,
  },
  paint: () => banded('coble', '#5b2a1c', [[0.022, '#e6dcc0'], [0.03, '#1d2a30'], [0.088, '#2f6b52'], [0.096, '#e6dcc0']]),
  fit(rail, parts, out) {
    const spar = wood('#8a6238', 3, 'spar');
    const dark = wood('#4a2e18', 3, 'trim');
    const hemp = toon(0x7a6440, { roughness: 1 });
    stem(parts, rail, COBLE.lines, 0.3, 0.07, dark);
    // Mast, raked aft a little.
    const mz = -1.6;
    const h = 4.9;
    const head: P3 = [0, h, mz + 0.35];
    parts.spar([0, 0.1, mz], head, 0.1, 0.06, spar, 9);
    // The lugsail: tan-barked canvas, low at the tack and high at the peak.
    const g = new THREE.Group();
    g.position.set(0.09, 0, mz + 0.27);
    g.rotation.y = 0.85;
    const NU = 12;
    const NV = 10;
    const top = (u: number): P3 => [-2.15 + u * 3.1, 5.15 - u * 1.75, 0];
    const foot = (u: number): P3 => [-1.95 + u * 3.0, 1.62 - 0.2 * Math.sin(u * Math.PI) - u * 0.1, 0];
    const rows: P3[][] = Array.from({ length: NV + 1 }, (_, j) => Array.from({ length: NU + 1 }, (_, i) => {
      const a = top(i / NU);
      const b = foot(i / NU);
      const v = j / NV;
      return [a[0] + (b[0] - a[0]) * v, a[1] + (b[1] - a[1]) * v, 0];
    }));
    const cloth = painted('sail-coble', 512, 512, (c) => {
      c.drawImage(sailCloth('', 'lug').image as HTMLCanvasElement, 0, 0, 512, 512);
      c.globalCompositeOperation = 'multiply';
      c.fillStyle = '#c4683a';
      c.fillRect(0, 0, 512, 512);
      // Two old patches, one new and one faded.
      c.fillStyle = '#b89878';
      c.fillRect(300, 290, 84, 74);
      c.globalCompositeOperation = 'source-over';
      c.fillStyle = 'rgba(214,176,130,0.55)';
      c.fillRect(110, 170, 66, 88);
      c.strokeStyle = 'rgba(50,25,10,0.7)';
      c.lineWidth = 3;
      c.setLineDash([8, 6]);
      c.strokeRect(304, 294, 76, 66);
      c.strokeRect(114, 174, 58, 80);
      c.setLineDash([]);
      c.fillStyle = 'rgba(60,30,12,0.5)';
      for (const y of [330, 410]) {
        c.fillRect(0, y, 512, 3);
        for (let x = 14; x < 512; x += 34) c.fillRect(x, y, 3, 22);
      }
      c.lineWidth = 9;
      c.strokeRect(0, 0, 512, 512);
    });
    const sail = inked(sheet(rows, (j, i) => [i / NU, 1 - j / NV]), new THREE.MeshStandardMaterial({ map: cloth, bumpMap: cloth, bumpScale: 0.6, roughness: 0.95, side: THREE.DoubleSide }));
    g.add(sail);
    const yard = new Parts();
    const a = top(-0.06);
    const b = top(1.06);
    yard.spar([a[0], a[1] + 0.04, 0.03], [b[0], b[1] + 0.04, 0.03], 0.04, 0.055, spar);
    yard.into(g);
    out.group.add(g);
    out.sail = { mesh: sail, deep: 0.75, base: Float32Array.from(sail.geometry.attributes.position.array as Float32Array), cols: NU + 1 };
    // Forestay, and shrouds to each rail.
    const bow = rail(0.01);
    parts.spar(head, [0, bow.sheer + 0.1, bow.z], 0.014, 0.014, hemp, 4);
    for (const s of [-1, 1]) {
      const r = rail(0.4);
      parts.spar(head, [s * r.half, r.sheer, r.z], 0.014, 0.014, hemp, 4);
    }
    // A heap of net in the bow, with its cork floats.
    const mesh = painted('net', 128, 128, (c) => {
      c.fillStyle = '#4d5a44';
      c.fillRect(0, 0, 128, 128);
      c.strokeStyle = '#b5a77c';
      c.lineWidth = 3;
      for (let i = -128; i < 256; i += 16) {
        c.beginPath();
        c.moveTo(i, 0); c.lineTo(i + 128, 128);
        c.moveTo(i + 128, 0); c.lineTo(i, 128);
        c.stroke();
      }
    });
    const net = toon(0xffffff, { map: mesh, roughness: 1, side: THREE.DoubleSide });
    const cork = toon(0xc98d4e, { roughness: 0.9 });
    for (const [x, y, z, r] of [[-0.1, 0.62, -2.2, 0.32], [0.16, 0.62, -2.05, 0.3], [0, 0.8, -2.42, 0.24]]) parts.add(new THREE.SphereGeometry(r, 12, 8), net, [x, y, z], [0.2, x * 5, 0], [1, 0.62, 1]);
    for (let i = 0; i < 9; i++) parts.add(new THREE.CylinderGeometry(0.06, 0.06, 0.09, 8), cork, [-0.24 + ((i * 37) % 50) / 100, 0.84 + ((i * 13) % 9) / 100, -2.5 + ((i * 23) % 55) / 100], [i, i * 2, 0]);
    // More net hung over the port quarter to dry.
    {
      const hang: P3[][] = Array.from({ length: 9 }, (_, i) => {
        const r = rail(0.76 + i * 0.022);
        const low = r.sheer - 0.3 - 0.07 * Math.sin(i * 1.7);
        return [[-r.half + 0.24, r.sheer - 0.12, r.z], [-r.half, r.sheer + 0.09, r.z], [-r.half - 0.08, r.sheer - 0.06, r.z], [-r.half - 0.07, low, r.z]];
      });
      parts.add(sheet(hang, (i, j) => [i / 3, j / 2.2]), net);
      for (let i = 0; i < 4; i++) {
        const r = rail(0.775 + i * 0.045);
        parts.add(new THREE.CylinderGeometry(0.06, 0.06, 0.1, 8), cork, [-r.half - 0.11, r.sheer - 0.27, r.z], [Math.PI / 2, 0, 0]);
      }
    }
    // Wicker creels of fish in the stern, and a pot buoy.
    const wicker = wood('#b98d4c', 14, 'wicker', 0.95);
    const fish = toon(0x9fb0bb, { roughness: 0.3, metalness: 0.35 });
    for (const [x, z, r] of [[0.3, 3.3, 0.25], [-0.27, 3.32, 0.22]]) {
      parts.add(new THREE.CylinderGeometry(r, r * 0.8, 0.44, 12), wicker, [x, 0.5, z]);
      parts.add(new THREE.TorusGeometry(r, 0.03, 5, 14), wicker, [x, 0.72, z], [Math.PI / 2, 0, 0]);
      for (let i = 0; i < 6; i++) parts.add(new THREE.SphereGeometry(0.15, 8, 6), fish, [x + Math.cos(i * 2.4) * r * 0.45, 0.72 + (i % 3) * 0.03, z + Math.sin(i * 2.4) * r * 0.45], [0, i * 1.3, 0.15], [1, 0.32, 0.42]);
    }
    // The coble's long rudder, and its tiller.
    const st = rail(1);
    parts.add(new THREE.BoxGeometry(0.07, 1.35, 0.42), dark, [0, st.sheer - 0.42, st.z + 0.24], [-0.16, 0, 0]);
    parts.spar([0, st.sheer + 0.2, st.z + 0.12], [0, st.sheer + 0.26, st.z - 0.55], 0.035, 0.03, spar);
  },
};

const BALINGER: Craft = {
  lines: {
    at: (t) => {
      const w = t < 0.36 ? smooth(t, 0.36) ** 0.8 : 1 - Math.max(0, (t - 0.55) / 0.45) ** 2 * 0.34;
      const sheer = 0.76 + 0.62 * Math.max(0, 1 - t / 0.42) ** 2 + 0.42 * Math.max(0, (t - 0.72) / 0.28) ** 2;
      return { half: HALF * Math.max(0.03, w), sheer, deep: sheer + 0.06 - 0.22 * Math.max(0, (t - 0.8) / 0.2) ** 2 };
    },
    rake: 0.22,
  },
  paint: () => banded('balinger', '#33231a', [[0.03, '#8e1f1c'], [0.042, '#d9a63a'], [0.07, '#4a3020']]),
  fit(rail, parts, out) {
    const spar = wood('#7c5630', 3, 'spar2');
    const dark = wood('#3c2413', 3, 'trim2');
    const deck = wood('#b08a5a', 8, 'deck');
    const red = toon(0xffffff, { map: paintedTexture('#8e1f1c'), roughness: 0.65, side: THREE.DoubleSide });
    const gilt = toon(0xd2a13a, { roughness: 0.35, metalness: 0.7 });
    const iron = toon(0x2b2b30, { roughness: 0.42, metalness: 0.8 });
    const hemp = toon(0x5e4a2e, { roughness: 1 });
    stem(parts, rail, BALINGER.lines, 0.55, 0.1, dark);
    const bow = rail(0);
    parts.add(new THREE.SphereGeometry(0.15, 12, 10), gilt, [0, bow.sheer + 0.6, bow.z - 0.1]);
    // A fighting deck at each end: an open platform on posts, with battlements.
    const castle = (t0: number, t1: number, y: number, over: number, least: number): number => {
      const pts: [number, number][] = Array.from({ length: 5 }, (_, i) => {
        const r = rail(t0 + ((t1 - t0) * i) / 4);
        return [Math.max(least, r.half + 0.1), r.z + (over * i) / 4];
      });
      const slab = (yy: number, m: THREE.Material) => parts.add(sheet(pts.map(([x, z]) => [[-x, yy, z], [x, yy, z]] as P3[]), (_i, _j, p) => [p[2] / 3, p[0] / 3]), m);
      slab(y, deck);
      slab(y - 0.09, dark);
      for (const i of [0, 2, 4]) for (const s of [-1, 1]) {
        const r = rail(t0 + ((t1 - t0) * i) / 4);
        parts.spar([s * r.half * 0.95, r.sheer - 0.1, r.z], [s * pts[i][0] * 0.95, y, pts[i][1]], 0.05, 0.05, dark);
      }
      const edge = [...pts.map(([x, z]) => [-x, z]), ...[...pts].reverse().map(([x, z]) => [x, z])];
      for (let i = 0; i < edge.length; i++) {
        const [ax, az] = edge[i];
        const [bx, bz] = edge[(i + 1) % edge.length];
        const len = Math.hypot(bx - ax, bz - az);
        const yaw = Math.atan2(bx - ax, bz - az);
        parts.spar([ax, y - 0.04, az], [bx, y - 0.04, bz], 0.06, 0.06, gilt, 6);
        // Open on the side facing the waist.
        if (i === edge.length - 1) continue;
        parts.add(new THREE.BoxGeometry(0.06, 0.24, len), red, [(ax + bx) / 2, y + 0.12, (az + bz) / 2], [0, yaw, 0]);
        const n = Math.max(1, Math.round(len / 0.4));
        for (let k = 0; k < n; k++) {
          const q = (k + 0.5) / n;
          parts.add(new THREE.BoxGeometry(0.08, 0.2, len / n / 1.8), red, [ax + (bx - ax) * q, y + 0.33, az + (bz - az) * q], [0, yaw, 0]);
        }
      }
      return pts[4][1];
    };
    const aft = castle(0.915, 1, 1.62, 0.5, 0.6);
    castle(0.14, 0.02, 1.62, -0.35, 0.34);
    // Shields along the rail, between the oars.
    const oars = [-0.05, 1.32, 2.22, 3.12, 3.97];
    const colours = [0xb02a26, 0xe8d8b0, 0x2c4a86, 0xd2a13a];
    const faces = colours.map((c) => toon(c, { roughness: 0.55 }));
    let k = 0;
    for (let t = 0.17; t < 0.92; t += 0.0585) {
      const r = rail(t);
      if (oars.some((o) => Math.abs(o - r.z) < 0.27)) continue;
      const slope = Math.atan2(rail(t + 0.02).half - rail(t - 0.02).half, rail(t + 0.02).z - rail(t - 0.02).z);
      for (const s of [-1, 1]) {
        const at: P3 = [s * (r.half + 0.07), r.sheer - 0.04, r.z];
        parts.add(new THREE.CylinderGeometry(0.25, 0.27, 0.05, 18), faces[(k + (s > 0 ? 1 : 0)) % 4], at, [0, s * slope, (-s * Math.PI) / 2]);
        parts.add(new THREE.TorusGeometry(0.255, 0.022, 5, 20), iron, at, [0, Math.PI / 2 + s * slope, 0]);
        parts.add(new THREE.SphereGeometry(0.075, 10, 8), gilt, [at[0] + s * 0.035, at[1], at[2]]);
      }
      k++;
    }
    // Mast, with a barrel top for a lookout, and her rigging.
    const mz = -1.95;
    const h = 7.2;
    parts.spar([0, 0.05, mz], [0, h, mz], 0.14, 0.07, spar, 10);
    parts.add(new THREE.CylinderGeometry(0.4, 0.28, 0.42, 12, 1, true), red, [0, 6.3, mz]);
    parts.add(new THREE.CylinderGeometry(0.28, 0.28, 0.04, 12), dark, [0, 6.1, mz]);
    parts.add(new THREE.TorusGeometry(0.4, 0.035, 5, 18), gilt, [0, 6.51, mz], [Math.PI / 2, 0, 0]);
    parts.spar([0, 6.1, mz], [0, bow.sheer + 0.5, bow.z - 0.1], 0.018, 0.018, hemp, 4);
    for (const s of [-1, 1]) {
      const feet = [0.36, 0.41, 0.46].map((t): P3 => { const r = rail(t); return [s * r.half, r.sheer + 0.03, r.z]; });
      const top: P3 = [0, 6.05, mz];
      for (const f of feet) parts.spar(f, top, 0.016, 0.016, hemp, 4);
      // Ratlines.
      for (let i = 1; i < 9; i++) {
        const q = i / 10;
        const p = (f: P3): P3 => [f[0] * (1 - q), f[1] + (top[1] - f[1]) * q, f[2] + (top[2] - f[2]) * q];
        parts.spar(p(feet[0]), p(feet[2]), 0.01, 0.01, hemp, 4);
      }
    }
    // The square sail, crimson and cream.
    const g = new THREE.Group();
    g.position.set(0, 5.75, mz - 0.12);
    // Braced about 40 degrees off the keel so it draws on a reach and the bow stays in view.
    g.rotation.y = 0.7;
    const w = 3.9;
    const drop = 3.65;
    const geo = new THREE.PlaneGeometry(w, drop, 12, 10);
    geo.translate(0, -drop / 2 - 0.05, 0);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let i = 0; i < pos.count; i++) pos.setX(i, pos.getX(i) * (1 + 0.1 * (-pos.getY(i) / drop)));
    const cloth = painted('sail-balinger', 512, 512, (c) => {
      c.drawImage(sailCloth('', 'balinger').image as HTMLCanvasElement, 0, 0, 512, 512);
      c.globalCompositeOperation = 'multiply';
      c.fillStyle = '#b3282a';
      for (let i = 0; i < 7; i += 2) c.fillRect((i * 512) / 7, 0, 512 / 7, 512);
      c.globalCompositeOperation = 'source-over';
      c.fillStyle = 'rgba(60,40,20,0.45)';
      for (const y of [70, 140]) {
        c.fillRect(0, y, 512, 3);
        for (let x = 12; x < 512; x += 28) c.fillRect(x, y, 3, 20);
      }
      c.strokeStyle = 'rgba(60,40,20,0.7)';
      c.lineWidth = 8;
      c.strokeRect(0, 0, 512, 512);
    });
    const sail = inked(geo, new THREE.MeshStandardMaterial({ map: cloth, bumpMap: cloth, bumpScale: 0.6, roughness: 0.95, side: THREE.DoubleSide }));
    const yard = new Parts();
    yard.spar([-w / 2 - 0.25, 0, 0], [w / 2 + 0.25, 0, 0], 0.06, 0.06, spar);
    yard.into(g);
    g.add(sail);
    out.group.add(g);
    out.sail = { mesh: sail, deep: 1, base: Float32Array.from(pos.array as Float32Array), cols: 13 };
    // A long pennant at the masthead and her colours on the stern.
    const long = pennant(2.1, 0.34, 0.15, (c) => {
      c.fillStyle = '#b3282a';
      c.fillRect(0, 0, 256, 128);
      c.fillStyle = '#e2b04a';
      c.fillRect(0, 48, 256, 32);
    }, 'pennant-balinger');
    long.mesh.position.set(0, h - 0.18, mz);
    const flag = pennant(1.05, 0.68, 1, (c) => {
      c.fillStyle = '#ece0c4';
      c.fillRect(0, 0, 256, 128);
      c.fillStyle = '#b3282a';
      c.fillRect(0, 50, 256, 28);
      c.fillRect(84, 0, 32, 128);
    }, 'flag-balinger');
    // On the port corner, out of the way of the view from astern.
    flag.mesh.position.set(-0.62, 2.95, aft);
    parts.spar([-0.62, 1.6, aft], [-0.62, 3.4, aft], 0.035, 0.025, spar);
    out.pennants.push(long, flag);
    out.group.add(long.mesh, flag.mesh);
    // Rudder.
    const st = rail(1);
    parts.add(new THREE.BoxGeometry(0.1, 1.3, 0.45), dark, [0, st.sheer - 0.6, st.z + 0.24]);
  },
};

/** By ship grade. The cock-boat, two-seat rowboat and currach share boat.ts's plain hull. */
export const SMALL_CRAFT: Record<number, Craft | undefined> = { 4: COBLE, 5: BALINGER };

export function fitOut(craft: Craft, rail: Rail): Fitted {
  const out: Fitted = { group: new THREE.Group(), sail: null!, pennants: [] };
  const parts = new Parts();
  craft.fit(rail, parts, out);
  parts.into(out.group);
  return out;
}
