import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';
import { isWalkable, type IslandData, type Npc } from '../data/islands';
import { WIFE_LINES } from '../data/keeper';
import { WENCH_NAMES } from '../data/pastimes';
import { daylight } from './daynight';
import { buildLighthouse, footing, lighthouseSize, type Lighthouse } from './lighthouse';
import { grainTexture, inked, masonryTexture, roofTileTexture, toon, woodTexture } from './toon';
import { ISLE_TILE as T, islandHeight } from './world';

// What the game adds to an island's map: the lighthouse, the keeper's house, the hermit's
// hut, the stalls, and the people who belong to them. The same plan is used ashore
// (island.ts) and for the island seen from the boat (SeaTown), so the two always match.

export interface Spot {
  x: number;
  z: number;
}

/** The keeper's house on the ground, plinth and all (metres). */
const HOUSE = { w: 8.4, d: 5 };

export class Settlement {
  /** The lighthouse: its middle, how near you can get to it, which way its door faces and the ground before it. */
  tower: { x: number; z: number; r: number; tile: [number, number]; way: number; door: Spot; keeper: Spot } | null = null;
  /** The middle of the keeper's house. */
  house: Spot | null = null;
  /** Everyone who stands about here: the island's own people, then the ones added to it. */
  readonly people: Npc[];

  constructor(readonly isle: IslandData) {
    this.placeLighthouse();
    const people = [...isle.npcs, ...this.tackleShop(), ...this.ricky()];
    people.push(...this.hermit(people));
    people.push(...this.wenches(people));
    people.push(...this.keeper());
    const wife = this.wife(people);
    people.push(...wife);
    if (wife.length) {
      const { x, z } = this.tileCentre(wife[0].col, wife[0].row - 1);
      this.house = { x, z: z - 1 };
    }
    this.people = people;
  }

  tileCentre(col: number, row: number): Spot {
    return { x: (col + 0.5) * T, z: (row + 0.5) * T };
  }

  groundY(x: number, z: number): number {
    if (this.isle.map[Math.floor(z / T)]?.[Math.floor(x / T)] === '=') return 1.62;
    return islandHeight(this.isle, x, z);
  }

  /** Room for someone to stand here: land, and clear of the lighthouse and the keeper's house. */
  open(x: number, z: number): boolean {
    const r = 0.35;
    if (this.tower && Math.hypot(x - this.tower.x, z - this.tower.z) < this.tower.r + r) return false;
    if (this.house && Math.abs(x - this.house.x) < HOUSE.w / 2 + r && Math.abs(z - this.house.z) < HOUSE.d / 2 + r) return false;
    return [[-r, -r], [r, -r], [-r, r], [r, r]].every(([dx, dz]) => isWalkable(this.isle.map[Math.floor((z + dz) / T)]?.[Math.floor((x + dx) / T)]));
  }

  /** The lighthouse, standing in its place, or null where there is none. */
  lighthouse(): Lighthouse | null {
    if (!this.tower) return null;
    const { x, z, way, door } = this.tower;
    const l = buildLighthouse(this.isle);
    l.root.rotation.y = way;
    l.root.position.set(x, this.groundY(door.x, door.z), z);
    return l;
  }

  /** The house, the hut and the stalls. */
  buildings(): THREE.Group[] {
    const out: THREE.Group[] = [];
    for (const n of this.people) {
      if (n.kind === 'hermit') out.push(this.hut(n));
      else if (n.kind === 'wife') out.push(this.mansion(n));
      else if (n.kind === 'tackle') out.push(this.stall(n));
    }
    // A little market stall by the fishmonger.
    const m = this.isle.npcs.find((n) => n.kind === 'merchant');
    if (m) out.push(this.stall(m));
    return out;
  }

  /**
   * Every island has a tackle and bait shop (stefanos). Its keeper sets up on open
   * ground a few steps from the fishmonger, clear of the other islanders and the boat.
   */
  private tackleShop(): Npc[] {
    const isle = this.isle;
    if (isle.npcs.some((n) => n.kind === 'tackle')) return [];
    const m = isle.npcs.find((n) => n.kind === 'merchant') ?? isle.npcs[0];
    if (!m) return [];
    const busy = (c: number, r: number) =>
      isle.npcs.some((n) => Math.abs(n.col - c) < 3 && Math.abs(n.row - r) < 2) ||
      isle.digSpots.some((d) => d.col === c && d.row === r) ||
      (Math.abs(isle.boat.col - c) < 3 && Math.abs(isle.boat.row - r) < 3);
    const ok = (c: number, r: number) => {
      // The keeper and the stall beside it both stand on land.
      for (const [dc, dr] of [[0, 0], [1, 0], [0, -1], [1, -1], [-1, 0]]) if (!isWalkable(isle.map[r + dr]?.[c + dc])) return false;
      return !busy(c, r);
    };
    const spots: [number, number][] = [];
    for (let dr = -3; dr <= 2; dr++) for (let dc = -8; dc <= 8; dc++) spots.push([m.col + dc, m.row + dr]);
    spots.sort((a, b) => Math.hypot(a[0] - m.col, (a[1] - m.row) * 2) - Math.hypot(b[0] - m.col, (b[1] - m.row) * 2));
    const at = spots.find(([c, r]) => ok(c, r));
    if (!at) return [];
    return [{ id: `tackle${isle.id}`, col: at[0], row: at[1], kind: 'tackle', lines: ['Tackle seller: Hooks, line and bait.'] }];
  }

  /** Ricky the beggar loiters near the tavern door on every island (stefanos). */
  private ricky(): Npc[] {
    const isle = this.isle;
    const b = isle.npcs.find((n) => n.kind === 'barkeep') ?? isle.npcs[0];
    if (!b) return [];
    const taken = [...isle.npcs, ...this.tackleShop()];
    const ok = (c: number, r: number) =>
      isWalkable(isle.map[r]?.[c]) &&
      !taken.some((n) => Math.abs(n.col - c) < 2 && Math.abs(n.row - r) < 2) &&
      !isle.digSpots.some((d) => d.col === c && d.row === r) &&
      !(Math.abs(isle.boat.col - c) < 3 && Math.abs(isle.boat.row - r) < 3);
    const spots: [number, number][] = [];
    for (let dr = -3; dr <= 3; dr++) for (let dc = -5; dc <= 5; dc++) spots.push([b.col + dc, b.row + dr]);
    spots.sort((a, c) => Math.hypot(a[0] - b.col, a[1] - b.row) - Math.hypot(c[0] - b.col, c[1] - b.row));
    const at = spots.find(([c, r]) => (c !== b.col || r !== b.row) && ok(c, r));
    if (!at) return [];
    return [{ id: `ricky${isle.id}`, col: at[0], row: at[1], kind: 'beggar', lines: ['Ricky: Spare a coin?'] }];
  }

  /** Free land for an extra islander: walkable, clear of people, dig spots and the boat. */
  private freeTile(taken: Npc[], c: number, r: number, gap = 2): boolean {
    const isle = this.isle;
    return (
      isWalkable(isle.map[r]?.[c]) &&
      !taken.some((n) => Math.abs(n.col - c) < gap && Math.abs(n.row - r) < gap) &&
      !isle.digSpots.some((d) => Math.abs(d.col - c) < 2 && Math.abs(d.row - r) < 2) &&
      !(Math.abs(isle.boat.col - c) < 3 && Math.abs(isle.boat.row - r) < 3)
    );
  }

  /** The hermit lives out at the far end of every island, as far from the tavern as he can get (stefanos). */
  private hermit(taken: Npc[]): Npc[] {
    const isle = this.isle;
    const b = isle.npcs.find((n) => n.kind === 'barkeep') ?? isle.npcs[0];
    if (!b) return [];
    let best: [number, number] | null = null;
    let bestD = -1;
    for (let r = 1; r < isle.map.length - 1; r++) {
      for (let c = 1; c < isle.map[r].length - 1; c++) {
        if (!this.freeTile(taken, c, r, 4)) continue;
        // Room for his hut beside him.
        if (![[1, 0], [0, -1], [1, -1], [-1, 0], [0, 1]].every(([dc, dr]) => isWalkable(isle.map[r + dr]?.[c + dc]))) continue;
        if (this.tower && Math.abs(this.tower.tile[0] - c) < 4 && Math.abs(this.tower.tile[1] - r) < 4) continue;
        const d = Math.hypot(c - b.col, r - b.row);
        if (d > bestD) {
          bestD = d;
          best = [c, r];
        }
      }
    }
    if (!best) return [];
    return [{ id: `hermit${isle.id}`, col: best[0], row: best[1], kind: 'hermit', lines: ['Hermit: Hm?'] }];
  }

  /** Two serving women work the tavern on every island (stefanos). */
  private wenches(taken: Npc[]): Npc[] {
    const isle = this.isle;
    const b = isle.npcs.find((n) => n.kind === 'barkeep') ?? isle.npcs[0];
    if (!b) return [];
    const spots: [number, number][] = [];
    for (let dr = -4; dr <= 4; dr++) for (let dc = -6; dc <= 6; dc++) spots.push([b.col + dc, b.row + dr]);
    spots.sort((a, c) => Math.hypot(a[0] - b.col, a[1] - b.row) - Math.hypot(c[0] - b.col, c[1] - b.row));
    const out: Npc[] = [];
    for (let i = 0; i < 2; i++) {
      const at = spots.find(([c, r]) => this.freeTile([...taken, ...out], c, r));
      if (!at) break;
      const name = WENCH_NAMES[(isle.id * 2 + i) % WENCH_NAMES.length];
      out.push({ id: `wench${isle.id}-${i}`, col: at[0], row: at[1], kind: 'wench', lines: [`${name}: What'll it be?`], name });
    }
    return out;
  }

  /**
   * Every island with a crossing ahead has a stone light-tower on the shore. Climb it and
   * you see much farther out on the chart for the next leg (stefanos).
   */
  private placeLighthouse(): void {
    const isle = this.isle;
    if (isle.nextLeg === null) return;
    const r0 = footing(lighthouseSize(isle.id));
    const shore: { tile: [number, number]; d: number }[] = [];
    for (let r = 1; r < isle.map.length - 1; r++) {
      for (let c = 1; c < isle.map[r].length - 1; c++) {
        const ch = isle.map[r][c];
        if (ch !== '.' && ch !== ',') continue;
        if (!this.freeTile(isle.npcs, c, r, 4)) continue;
        // On the shore: sea within two tiles.
        let sea = false;
        for (let dr = -2; dr <= 2; dr++) for (let dc = -2; dc <= 2; dc++) if (isle.map[r + dr]?.[c + dc] === '~') sea = true;
        if (sea) shore.push({ tile: [c, r], d: Math.hypot(c - isle.boat.col, r - isle.boat.row) });
      }
    }
    // Away from the boat, so the tower stands out on its own headland.
    shore.sort((a, b) => b.d - a.d);
    for (const { tile } of shore) {
      const { x, z } = this.tileCentre(tile[0], tile[1]);
      const way = this.doorWay(x, z, r0);
      if (way === null) continue;
      const at = (out: number, side: number): Spot => ({ x: x + Math.sin(way) * out + Math.cos(way) * side, z: z + Math.cos(way) * out - Math.sin(way) * side });
      this.tower = { x, z, r: r0, tile, way, door: at(r0 + 0.9, 0), keeper: at(r0 + 1.1, 2.6) };
      return;
    }
  }

  /** Which way a tower's door should face: open ground before it, as near to inland as can be. */
  private doorWay(x: number, z: number, r: number): number | null {
    const inland = Math.atan2((this.isle.map[0].length / 2) * T - x, (this.isle.map.length / 2) * T - z);
    for (let i = 0; i < 16; i++) {
      const a = inland + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * (Math.PI / 8);
      let open = true;
      for (const out of [0.9, 2.5, 4.5]) for (const side of [-2.6, 0, 2.6]) {
        if (!this.open(x + Math.sin(a) * (r + out) + Math.cos(a) * side, z + Math.cos(a) * (r + out) - Math.sin(a) * side)) open = false;
      }
      if (open) return a;
    }
    return null;
  }

  /**
   * The lighthouse keeper (stefanos; he used to be a governor): he stands
   * by the door of his tower and has one mission for you (data/excursions.ts).
   */
  private keeper(): Npc[] {
    const isle = this.isle;
    if (!this.tower) return [];
    const { x, z } = this.tower.keeper;
    return [{ id: `keeper${isle.id}`, col: x / T - 0.5, row: z / T - 0.5, kind: 'keeper', lines: ['Lighthouse keeper: Climb up and look, if you like. You can see your whole crossing from the top.'] }];
  }

  /**
   * The keeper's wife (stefanos) stands at the door of their house, the old governor's
   * mansion, as near to the lighthouse as there is room for it.
   */
  private wife(taken: Npc[]): Npc[] {
    const isle = this.isle;
    if (!this.tower) return [];
    const [tc, tr] = this.tower.tile;
    let best: [number, number] | null = null;
    let bestD = Infinity;
    for (let r = 2; r < isle.map.length - 2; r++) {
      for (let c = 2; c < isle.map[r].length - 2; c++) {
        if (!this.freeTile(taken, c, r, 3)) continue;
        // Room for the house behind her (north), clear of the tavern walls.
        if (![[-1, -1], [0, -1], [1, -1], [-1, 0], [1, 0]].every(([dc, dr]) => isWalkable(isle.map[r + dr]?.[c + dc]) && isle.map[r + dr]?.[c + dc] !== '=')) continue;
        if (Math.abs(tc - c) < 4 && Math.abs(tr - r) < 4) continue;
        // As near as may be, but level: on a slope one end hangs in the air.
        const { x, z } = this.tileCentre(c, r - 1);
        const corners = [-1, 1].flatMap((i) => [-1, 1].map((j) => this.groundY(x + (i * HOUSE.w) / 2, z - 1 + (j * HOUSE.d) / 2)));
        const slope = Math.max(...corners) - Math.min(...corners);
        const d = Math.hypot(c - tc, r - tr) + Math.max(0, slope - 0.5) * 12;
        if (d < bestD) {
          bestD = d;
          best = [c, r];
        }
      }
    }
    if (!best) return [];
    return [{ id: `wife${isle.id}`, col: best[0], row: best[1], kind: 'wife', lines: WIFE_LINES }];
  }

  /** The keeper's house: whitewashed stone, two storeys, a red-tiled roof and a banner. */
  private mansion(n: Npc): THREE.Group {
    const g = new THREE.Group();
    const { x, z } = this.tileCentre(n.col, n.row - 1);
    const north = this.isle.climate === 'north';
    const ashlar = masonryTexture(north ? '#9a958a' : '#ddd3bd', north ? 'mansion-grey' : 'mansion-white').clone();
    ashlar.repeat.set(2, 1.3);
    ashlar.needsUpdate = true;
    const stone = new THREE.MeshStandardMaterial({ map: ashlar, bumpMap: ashlar, bumpScale: 2.5, roughness: 0.92 });
    const dressed = new THREE.MeshStandardMaterial({ color: north ? 0x77726a : 0xb8ad96, map: masonryTexture(north ? '#9a958a' : '#ddd3bd', 'quoin'), roughness: 0.9 });
    const wood = new THREE.MeshStandardMaterial({ color: 0xffffff, map: woodTexture('#4a2e1a', 5, 'mansion-door'), roughness: 0.8 });
    const body = inked(new THREE.BoxGeometry(8, 5.2, 4.6), stone);
    body.position.y = 2.6;
    g.add(body);
    // A darker plinth and corner quoins, so the house sits on the ground and has edges.
    const plinth = inked(new THREE.BoxGeometry(8.3, 0.6, 4.9), dressed);
    plinth.position.y = 0.3;
    g.add(plinth);
    for (const qx of [-4.02, 4.02]) {
      for (const qz of [-2.32, 2.32]) {
        const q = inked(new THREE.BoxGeometry(0.4, 5.2, 0.4), dressed);
        q.position.set(qx, 2.6, qz);
        g.add(q);
      }
    }
    // A string course between the floors and a cornice under the eaves.
    for (const [cy, ch] of [[2.75, 0.18], [5.15, 0.3]] as const) {
      const band = inked(new THREE.BoxGeometry(8.4, ch, 5.0), dressed);
      band.position.y = cy;
      g.add(band);
    }
    // A hipped roof (a squashed four-sided pyramid), red tile or dark slate.
    const tiles = roofTileTexture(north ? '#4a4e56' : '#a8482c', north ? 'slate' : 'tiles').clone();
    tiles.repeat.set(3, 2);
    tiles.needsUpdate = true;
    const roof = inked(new THREE.ConeGeometry(5.6, 2.4, 4), new THREE.MeshStandardMaterial({ map: tiles, bumpMap: tiles, bumpScale: 2, roughness: 0.8 }));
    roof.rotation.y = Math.PI / 4;
    roof.scale.set(1.05, 1, 0.62);
    roof.position.y = 5.2 + 1.2;
    g.add(roof);
    // Door, steps and windows on the front (south, toward his wife).
    const door = new THREE.Mesh(new THREE.PlaneGeometry(1.2, 2.1), wood);
    door.position.set(0, 1.05, 2.34);
    g.add(door);
    const step = inked(new THREE.BoxGeometry(2.2, 0.3, 0.8), stone);
    step.position.set(0, 0.15, 2.6);
    g.add(step);
    // Leaded glass that reflects the sky, in a stone surround with a mullion and shutters.
    const glass = new THREE.MeshStandardMaterial({ color: 0x1c242c, roughness: 0.08, metalness: 0.1, envMapIntensity: 1.6 });
    const shutter = new THREE.MeshStandardMaterial({ color: [0x3f5a46, 0x4a5a78, 0x7a4430, 0x4a5a3a][this.isle.id % 4], map: woodTexture('#9a9a9a', 4, 'shutter'), roughness: 0.75 });
    for (const [wx, wy] of [[-2.6, 1.6], [2.6, 1.6], [-2.6, 3.8], [0, 3.8], [2.6, 3.8]]) {
      const w = new THREE.Mesh(new THREE.PlaneGeometry(0.9, 1.1), glass);
      // Just proud of the stone surround, or the surround hides it.
      w.position.set(wx, wy, 2.37);
      g.add(w);
      const frame = inked(new THREE.BoxGeometry(1.15, 1.35, 0.1), dressed);
      frame.position.set(wx, wy, 2.29);
      g.add(frame);
      const mull = new THREE.Mesh(new THREE.BoxGeometry(0.07, 1.1, 0.06), dressed);
      mull.position.set(wx, wy, 2.36);
      g.add(mull);
      const tran = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.06, 0.06), dressed);
      tran.position.set(wx, wy + 0.15, 2.36);
      g.add(tran);
      for (const sd of [-1, 1]) {
        const sh = inked(new THREE.BoxGeometry(0.48, 1.15, 0.06), shutter);
        sh.position.set(wx + sd * 0.82, wy, 2.36);
        g.add(sh);
      }
      const sill = inked(new THREE.BoxGeometry(1.25, 0.14, 0.3), dressed);
      sill.position.set(wx, wy - 0.66, 2.4);
      g.add(sill);
    }
    // A chimney stack.
    const chim = inked(new THREE.BoxGeometry(0.8, 2.2, 0.8), stone);
    chim.position.set(2.6, 6.4, -0.6);
    g.add(chim);
    // A flagpole on the roof with the island's banner.
    const pole = inked(new THREE.CylinderGeometry(0.06, 0.06, 3, 6), wood);
    pole.position.set(0, 7.4 + 1.5, 0);
    g.add(pole);
    const flag = new THREE.Mesh(new THREE.PlaneGeometry(1.6, 1), toon([0xb02a2a, 0x2a4ab0, 0xd8b030, 0x2a8a4a][this.isle.id % 4], { roughness: 0.9, side: THREE.DoubleSide }));
    flag.position.set(0.8, 7.4 + 2.5, 0);
    g.add(flag);
    g.traverse((o) => (o.castShadow = true));
    g.position.set(x, this.groundY(x, z), z - 1);
    return g;
  }

  private hut(n: Npc): THREE.Group {
    const g = new THREE.Group();
    const { x, z } = this.tileCentre(n.col + 1, n.row - 1);
    const stone = toon(0xffffff, { map: grainTexture('#7e786a', 22, 'hut-stone'), roughness: 1 });
    const wall = inked(new THREE.CylinderGeometry(1.5, 1.6, 1.6, 12), stone);
    wall.position.y = 0.8;
    g.add(wall);
    const roof = inked(new THREE.ConeGeometry(1.9, 1.5, 12), toon(0x6a6a3a, { roughness: 1 }));
    roof.position.y = 2.3;
    g.add(roof);
    const door = new THREE.Mesh(new THREE.PlaneGeometry(0.6, 1.1), toon(0x1e140c, { roughness: 1 }));
    door.position.set(0, 0.55, 1.58);
    g.add(door);
    // Charms on strings by the door.
    for (let i = 0; i < 3; i++) {
      const c = new THREE.Mesh(new THREE.OctahedronGeometry(0.08, 0), toon([0xd8c89a, 0x9ab0c8, 0xc87a5a][i], { roughness: 0.5 }));
      c.position.set(-0.7 + i * 0.18, 1.2 - i * 0.08, 1.62);
      g.add(c);
    }
    g.traverse((o) => (o.castShadow = true));
    g.position.set(x, this.groundY(x, z), z);
    return g;
  }

  private stall(m: Npc): THREE.Group {
    const tackle = m.kind === 'tackle';
    const g = new THREE.Group();
    const { x, z } = this.tileCentre(m.col, m.row);
    const wood = toon(0xffffff, { map: grainTexture('#7a5a3a', 30, 'stall'), roughness: 0.9 });
    const table = inked(new THREE.BoxGeometry(2.2, 0.08, 0.9), wood);
    table.position.y = 0.85;
    for (const dx of [-1, 1]) {
      for (const dz of [-1, 1]) {
        const leg = inked(new THREE.BoxGeometry(0.08, 0.85, 0.08), wood);
        leg.position.set(dx * 1.0, 0.42, dz * 0.38);
        g.add(leg);
      }
    }
    const awning = inked(new THREE.BoxGeometry(2.5, 0.05, 1.3), toon(0xffffff, { map: grainTexture(tackle ? '#3a6a7a' : '#b04a3a', 25, tackle ? 'awning-tackle' : 'awning'), roughness: 0.95 }));
    awning.position.set(0, 2.1, -0.15);
    awning.rotation.x = 0.2;
    for (const dx of [-1.15, 1.15]) {
      const pole = inked(new THREE.CylinderGeometry(0.04, 0.04, 2.1, 6), wood);
      pole.position.set(dx, 1.05, -0.6);
      g.add(pole);
    }
    if (tackle) {
      // Pots of bait, coils of tarred line and a rack of hooks.
      for (let i = 0; i < 3; i++) {
        const pot = inked(new THREE.CylinderGeometry(0.13, 0.11, 0.22, 12), toon(0x8a5a3a, { roughness: 0.8 }));
        pot.position.set(-0.8 + i * 0.3, 1.0, 0.15);
        g.add(pot);
      }
      for (let i = 0; i < 2; i++) {
        const coil = inked(new THREE.TorusGeometry(0.16, 0.05, 6, 16), toon(0x3a3026, { roughness: 1 }));
        coil.rotation.x = Math.PI / 2;
        coil.position.set(0.25 + i * 0.4, 0.92, -0.05);
        g.add(coil);
      }
      const rack = inked(new THREE.BoxGeometry(0.6, 0.5, 0.04), wood);
      rack.position.set(0.85, 1.15, -0.3);
      g.add(rack);
      g.add(table, awning);
      g.position.set(x + 1.6, this.groundY(x + 1.6, z - 1), z - 1);
      return g;
    }
    // A few fish on the table.
    for (let i = 0; i < 4; i++) {
      const f = inked(new THREE.SphereGeometry(0.12, 10, 6), toon([0xa3a7b0, 0x3f7fae, 0xc0503a, 0xa3a7b0][i], { roughness: 0.3, metalness: 0.3 }));
      f.scale.set(2.4, 0.6, 1);
      f.position.set(-0.7 + i * 0.45, 0.93, 0.1 * (i % 2));
      g.add(f);
    }
    g.add(table, awning);
    g.position.set(x + 1.6, this.groundY(x + 1.6, z - 1), z - 1);
    return g;
  }
}

/** Everything in these objects, in as few draw calls as there are materials. */
function merged(objects: THREE.Object3D[]): THREE.Group {
  const byMat = new Map<THREE.Material, THREE.BufferGeometry[]>();
  for (const root of objects) {
    root.updateMatrixWorld(true);
    root.traverse((o) => {
      const m = o as THREE.Mesh;
      if (!m.isMesh) return;
      const mat = m.material as THREE.Material;
      if (!byMat.has(mat)) byMat.set(mat, []);
      byMat.get(mat)!.push(m.geometry.clone().applyMatrix4(m.matrixWorld));
    });
  }
  const g = new THREE.Group();
  for (const [mat, list] of byMat) {
    // Octahedra come without an index; the rest have one.
    const mixed = list.some((x) => !x.index);
    g.add(inked(mergeGeometries(mixed ? list.map((x) => (x.index ? x.toNonIndexed() : x)) : list), mat));
    for (const x of list) x.dispose();
  }
  return g;
}

/** The size of the beacon's glow from close by, and the least of the view it fills from far off. */
const GLOW = { size: 9, far: 0.035 };

/** An island's buildings as you see them from the boat (stefanos: "can I at least see the lighthouse"). */
export class SeaTown {
  readonly root = new THREE.Group();
  private town: THREE.Group;
  private glow: THREE.Sprite | null = null;
  private middle: THREE.Vector3;
  private at = new THREE.Vector3();

  constructor(isle: IslandData) {
    const s = new Settlement(isle);
    const light = s.lighthouse();
    this.middle = new THREE.Vector3((isle.map[0].length * T) / 2, 0, (isle.map.length * T) / 2);
    this.town = merged([...(light ? [light.root] : []), ...s.buildings()]);
    this.root.add(this.town);
    if (light) {
      const c = document.createElement('canvas');
      c.width = c.height = 64;
      const ctx = c.getContext('2d')!;
      const g = ctx.createRadialGradient(32, 32, 0, 32, 32, 32);
      g.addColorStop(0, 'rgba(255,236,190,1)');
      g.addColorStop(0.15, 'rgba(255,196,110,0.75)');
      g.addColorStop(0.45, 'rgba(255,150,60,0.18)');
      g.addColorStop(1, 'rgba(255,130,40,0)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, 64, 64);
      this.glow = new THREE.Sprite(new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), transparent: true, depthWrite: false, fog: false, blending: THREE.AdditiveBlending }));
      light.root.updateMatrixWorld(true);
      light.fire.getWorldPosition(this.glow.position);
      this.root.add(this.glow);
    }
  }

  /**
   * Once a frame. The buildings are only drawn once they are out of the haze (it ends at
   * `haze` metres), but the light carries twice as far. `murk`: how thick a fog bank is, 0 to 1.
   */
  update(t: number, camera: THREE.Vector3, haze: number, murk: number): void {
    this.root.getWorldPosition(this.at);
    const d = Math.hypot(this.at.x + this.middle.x - camera.x, this.at.z + this.middle.z - camera.z);
    this.town.visible = d < haze + this.middle.x;
    if (!this.glow) return;
    const carry = THREE.MathUtils.smoothstep(haze * 2 - d, 0, haze * 0.5);
    const flick = 0.92 + Math.sin(t * 11) * 0.05 + Math.sin(t * 23.7) * 0.03;
    const strength = carry * (1 - murk) * flick * (0.45 + 0.55 * (1 - daylight().day));
    this.glow.visible = strength > 0.01;
    this.glow.material.opacity = strength;
    this.glow.scale.setScalar(Math.max(GLOW.size, d * GLOW.far));
  }
}
