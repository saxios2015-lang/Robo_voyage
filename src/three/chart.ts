import type { EncounterMarks } from './encounters';
import { GORGE_WALL, currentFlow, currentOffset, gorgeCave, gorgeCentre, gorgeHalf, type LegData } from '../data/legs';
import type { LifeMarks } from './creatures';
import type { FleetMarks } from './fleet';
import type { NorthMarks } from './northsea';
import type { FireMarks } from './firesea';
import type { WindMarks } from './windsea';
import type { WarmMarks } from './warmsea';
import type { DolphinMarks } from './dolphins';
import type { WhalePodMarks } from './whalepod';

// The sea chart in the top-right corner: a round parchment map drawn heading-up
// around the boat, in the style of a 1400s portolan chart. A dial ring round the
// edge turns so its N always points north, and a gilt arrow points home. It shows
// only the sea round the boat, mostly what lies ahead. Rocks,
// whirlpools, squid water, currents, storm cells, the island and any loot still
// to be had are inked on it as you come near.

const SIZE = 210; // CSS px
/** Map pixels from the chart's centre to its inner edge: the chart shows only the nearby sea. */
const RANGE = 560;
/** The boat sits this far below centre (fraction of the radius) so most of the chart is what lies ahead. */
const BOAT_DROP = 0.5;

export interface ChartState {
  x: number;
  y: number;
  heading: number;
  /** Bearing to the island (0 = north, clockwise). */
  home: number;
  leg: LegData;
  /** Storm cells where they are right now. */
  cells: { x: number; y: number; radius: number }[];
  /** Loot still to be taken. */
  loot: { x: number; y: number }[];
  /** Wreckage adrift, to row over and grab. */
  adrift?: { x: number; y: number; kind: 'crate' | 'barrel' | 'bottle' | 'keg' | 'wreck' }[];
  islandName: string;
  /** You climbed the lighthouse before this crossing: the chart shows twice as far. */
  far?: boolean;
  /** Sharks and pirate ships where they are right now. */
  life?: LifeMarks;
  /** Your escort ships. */
  fleet?: FleetMarks;
  /** Drifting ice and waterspouts where they are right now. */
  north?: NorthMarks;
  fire?: FireMarks;
  wind?: WindMarks;
  /** Swordfish charging right now. */
  warm?: WarmMarks;
  /** The dolphin pod, while it is gathering or running. */
  dolphins?: DolphinMarks;
  /** Great whales cruising under the water. */
  whalePods?: WhalePodMarks;
  /** Pods of gulls over a big fish. */
  gulls?: { x: number; y: number }[];
  /** A hand thrown overboard, waiting to be hauled in. */
  swimmer?: { x: number; y: number };
  /** Ghost ship, its drowned chest, and a sea serpent. */
  omens?: EncounterMarks;
}

const CSS = `
#chart { position: fixed; right: 14px; top: 12px; width: ${SIZE}px; height: ${SIZE + 22}px; pointer-events: none; z-index: 5; }
#chart canvas { width: ${SIZE}px; height: ${SIZE}px; filter: drop-shadow(0 6px 14px rgba(0,0,0,0.45)); }
#chart .lbl { text-align: center; margin-top: 2px; font: italic 600 12px Georgia, serif; color: #fbf3dc; text-shadow: 0 1px 3px rgba(0,0,0,0.8); letter-spacing: 0.04em; }
`;

export class Chart {
  readonly el: HTMLElement;
  private ctx: CanvasRenderingContext2D;
  private label: HTMLElement;
  private paper: HTMLCanvasElement;
  private dpr = Math.min(2, window.devicePixelRatio || 1);
  private last = 0;

  constructor() {
    if (!document.getElementById('chart-css')) {
      const s = document.createElement('style');
      s.id = 'chart-css';
      s.textContent = CSS;
      document.head.append(s);
    }
    this.el = document.createElement('div');
    this.el.id = 'chart';
    const c = document.createElement('canvas');
    c.width = c.height = SIZE * this.dpr;
    this.ctx = c.getContext('2d')!;
    this.label = document.createElement('div');
    this.label.className = 'lbl';
    this.el.append(c, this.label);
    document.body.append(this.el);
    this.paper = parchment(SIZE * this.dpr);
  }

  setVisible(on: boolean): void {
    this.el.style.display = on ? 'block' : 'none';
  }

  /** Fog blurs the chart: you can't make out much ahead. */
  private fog = 0;
  setFog(a: number): void {
    this.fog = a;
    const c = this.el.querySelector('canvas') as HTMLCanvasElement;
    c.style.filter = a > 0.01 ? `drop-shadow(0 6px 14px rgba(0,0,0,0.45)) blur(${(a * 6).toFixed(1)}px) grayscale(${(a * 0.6).toFixed(2)})` : '';
  }

  draw(s: ChartState, now: number): void {
    // About 15 redraws a second is plenty for a chart.
    if (now - this.last < 0.066) return;
    this.last = now;
    const ctx = this.ctx;
    const W = SIZE * this.dpr;
    const R = W / 2;
    const inner = R * 0.8;
    const k = inner / (s.far ? RANGE * 2 : RANGE);
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, W, W);
    ctx.drawImage(this.paper, 0, 0);

    // Everything on the sea, turned so the boat's heading is up.
    ctx.save();
    ctx.beginPath();
    ctx.arc(R, R, inner, 0, Math.PI * 2);
    ctx.clip();
    ctx.translate(R, R + inner * BOAT_DROP);
    ctx.rotate(-s.heading);
    ctx.scale(k, k);
    ctx.translate(-s.x, -s.y);
    const leg = s.leg;
    const ink = '#3b2a17';
    // The edges of the known sea.
    ctx.strokeStyle = 'rgba(59,42,23,0.35)';
    ctx.setLineDash([18, 14]);
    ctx.lineWidth = 3 / k;
    ctx.strokeRect(0, 0, leg.width, leg.height);
    ctx.setLineDash([]);
    for (const h of leg.hazards) {
      if (h.kind === 'current') {
        const x0 = Math.max(h.x0 ?? 0, 0);
        const x1 = Math.min(h.x1 ?? leg.width, leg.width);
        // The band, following its bend.
        ctx.fillStyle = 'rgba(40,90,120,0.18)';
        ctx.beginPath();
        for (let x = x0; x <= x1; x += 40) ctx.lineTo(x, h.y + currentOffset(h, x));
        ctx.lineTo(x1, h.y + currentOffset(h, x1));
        for (let x = x1; x >= x0; x -= 40) ctx.lineTo(x, h.y + h.height + currentOffset(h, x));
        ctx.lineTo(x0, h.y + h.height + currentOffset(h, x0));
        ctx.closePath();
        ctx.fill();
        ctx.strokeStyle = 'rgba(30,70,100,0.75)';
        ctx.lineWidth = 2.2 / k;
        for (let x = x0 + 80; x < x1; x += 170) {
          const f = currentFlow(h, x);
          const ang = Math.atan2(f.fy, f.fx);
          for (let y = h.y + h.height * 0.3; y < h.y + h.height; y += h.height * 0.45) arrow(ctx, x, y + currentOffset(h, x), ang, 55);
        }
      } else if (h.kind === 'whirlpool') {
        ctx.strokeStyle = 'rgba(30,60,90,0.85)';
        ctx.lineWidth = 2.5 / k;
        ctx.beginPath();
        for (let a = 0; a < Math.PI * 6; a += 0.2) {
          const r = (a / (Math.PI * 6)) * h.radius * 0.7;
          ctx.lineTo(h.x + Math.cos(a) * r, h.y + Math.sin(a) * r);
        }
        ctx.stroke();
      } else if (h.kind === 'rocks') {
        ctx.fillStyle = h.spiky ? '#2a1d10' : '#5a4a36';
        for (const r of h.rocks) {
          if (h.spiky) {
            ctx.beginPath();
            const s2 = r.r * 1.8;
            ctx.moveTo(r.x, r.y - s2);
            ctx.lineTo(r.x + s2 * 0.8, r.y + s2 * 0.6);
            ctx.lineTo(r.x - s2 * 0.8, r.y + s2 * 0.6);
            ctx.fill();
          } else {
            ctx.beginPath();
            ctx.arc(r.x, r.y, r.r * 1.6, 0, Math.PI * 2);
            ctx.fill();
          }
        }
      } else if (h.kind === 'islet') {
        // A little island, inked like the big one.
        ctx.fillStyle = h.look === 'bare' ? '#8a7a5a' : '#7d8a4a';
        ctx.strokeStyle = ink;
        ctx.lineWidth = 2.5 / k;
        ctx.beginPath();
        ctx.ellipse(h.x, h.y, h.r * 1.3, h.r * 1.1, 0.3, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
      } else if (h.kind === 'squid') {
        ctx.fillStyle = 'rgba(20,25,30,0.35)';
        ctx.beginPath();
        ctx.arc(h.x, h.y, h.radius, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(20,25,30,0.7)';
        ctx.lineWidth = 2 / k;
        for (let i = 0; i < 5; i++) {
          const a = (i / 5) * Math.PI * 2;
          ctx.beginPath();
          ctx.moveTo(h.x + Math.cos(a) * h.radius * 0.3, h.y + Math.sin(a) * h.radius * 0.3);
          ctx.quadraticCurveTo(h.x + Math.cos(a + 0.5) * h.radius * 0.8, h.y + Math.sin(a + 0.5) * h.radius * 0.8, h.x + Math.cos(a + 0.2) * h.radius, h.y + Math.sin(a + 0.2) * h.radius);
          ctx.stroke();
        }
      } else if (h.kind === 'roughsea') {
        // Heavy seas: rows of crests across the whole chart.
        ctx.fillStyle = 'rgba(60,70,90,0.16)';
        ctx.fillRect(-200, h.y0, leg.width + 400, h.y1 - h.y0);
        ctx.strokeStyle = 'rgba(30,40,60,0.6)';
        ctx.lineWidth = 2.4 / k;
        for (let y = h.y0 + 40; y < h.y1; y += 70) {
          ctx.beginPath();
          for (let x = -200; x < leg.width + 200; x += 60) {
            ctx.moveTo(x, y);
            ctx.quadraticCurveTo(x + 15, y - 22, x + 30, y);
          }
          ctx.stroke();
        }
      } else if (h.kind === 'siren') {
        // The reach of their song, and the rock they sing from.
        ctx.strokeStyle = 'rgba(40,120,120,0.6)';
        ctx.setLineDash([10 / k, 12 / k]);
        ctx.lineWidth = 2.2 / k;
        ctx.beginPath();
        ctx.arc(h.x, h.y, h.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.fillStyle = '#4a3a2a';
        ctx.beginPath();
        ctx.arc(h.x, h.y, 26, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = '#5fb8b0';
        ctx.beginPath();
        ctx.arc(h.x, h.y - 30, 12, 0, Math.PI * 2);
        ctx.fill();
      } else if (h.kind === 'whale') {
        ctx.fillStyle = 'rgba(40,60,80,0.12)';
        ctx.beginPath();
        ctx.arc(h.x, h.y, h.radius, 0, Math.PI * 2);
        ctx.fill();
        whaleGlyph(ctx, h.x, h.y, 70, k);
      } else if (h.kind === 'sharks') {
        ctx.strokeStyle = 'rgba(120,30,30,0.45)';
        ctx.setLineDash([14 / k, 10 / k]);
        ctx.lineWidth = 2.2 / k;
        ctx.beginPath();
        ctx.arc(h.x, h.y, h.radius, 0, Math.PI * 2);
        ctx.stroke();
        ctx.setLineDash([]);
      } else if (h.kind === 'kelp') {
        // Weed: an olive wash with little fronds inked over it.
        ctx.fillStyle = 'rgba(90,85,30,0.28)';
        ctx.beginPath();
        ctx.ellipse(h.x, h.y, h.rx, h.ry, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.strokeStyle = 'rgba(70,64,20,0.7)';
        ctx.lineWidth = 2 / k;
        for (let i = 0; i < 14; i++) {
          const a = i * 2.39;
          const d = 0.25 + ((i * 37) % 10) / 16;
          const x = h.x + Math.cos(a) * h.rx * d;
          const y = h.y + Math.sin(a) * h.ry * d;
          ctx.beginPath();
          ctx.moveTo(x, y + 18);
          ctx.quadraticCurveTo(x + 10, y, x, y - 18);
          ctx.stroke();
        }
      } else if (h.kind === 'gorge') {
        // The crevice: rock either side of a winding channel, closed at the south by the cave cliff.
        ctx.fillStyle = '#6b5236';
        ctx.strokeStyle = ink;
        ctx.lineWidth = 3 / k;
        const ys: number[] = [];
        for (let y = h.y0; y <= h.y1; y += 40) ys.push(y);
        ctx.beginPath();
        ctx.moveTo(-400, h.y0);
        for (const y of ys) ctx.lineTo(gorgeCentre(h, y) - gorgeHalf(h, y), y);
        ctx.lineTo(-400, h.y1);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        for (const y of ys) ctx.lineTo(gorgeCentre(h, y) + gorgeHalf(h, y), y);
        for (const y of [...ys].reverse()) ctx.lineTo(gorgeCentre(h, y) + gorgeHalf(h, y) + GORGE_WALL, y);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillRect(-400, h.y1, gorgeCentre(h, h.y1) + gorgeHalf(h, h.y1) + GORGE_WALL + 400, GORGE_WALL);
        // The cave mouth.
        const cave = gorgeCave(h);
        ctx.fillStyle = '#111';
        ctx.beginPath();
        ctx.arc(cave.x, cave.y + 4, 26, Math.PI, 0);
        ctx.fill();
      } else if (h.kind === 'cliff') {
        ctx.fillStyle = '#6b5236';
        ctx.fillRect(h.x, h.y0, leg.width + 400 - h.x, h.y1 - h.y0);
        ctx.strokeStyle = ink;
        ctx.lineWidth = 3 / k;
        ctx.beginPath();
        for (let y = h.y0; y <= h.y1; y += 30) ctx.lineTo(h.x + ((y / 30) % 2 ? -8 : 8), y);
        ctx.stroke();
      }
    }
    // Ice: pale floes with an inked edge, where they have drifted to.
    for (const f of s.north?.ice ?? []) {
      ctx.fillStyle = '#e9f1f2';
      ctx.strokeStyle = 'rgba(40,70,90,0.85)';
      ctx.lineWidth = 2 / k;
      ctx.beginPath();
      const r = f.r * 1.5;
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2;
        const rr = r * (0.8 + 0.25 * Math.sin(i * 2.7 + f.r));
        ctx.lineTo(f.x + Math.cos(a) * rr, f.y + Math.sin(a) * rr);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
    }
    // Steam vents: a sulphur-yellow dashed ring, solid red while one is about to blow.
    for (const v of s.fire?.vents ?? []) {
      ctx.strokeStyle = v.hot ? 'rgba(200,40,20,0.95)' : 'rgba(170,140,30,0.8)';
      ctx.fillStyle = v.hot ? 'rgba(220,80,40,0.25)' : 'rgba(200,180,80,0.18)';
      ctx.lineWidth = 2.5 / k;
      if (!v.hot) ctx.setLineDash([8 / k, 6 / k]);
      ctx.beginPath();
      ctx.arc(v.x, v.y, v.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.setLineDash([]);
      // Three little wisps of steam.
      ctx.strokeStyle = 'rgba(90,80,70,0.8)';
      ctx.lineWidth = 2 / k;
      for (const dx of [-14, 0, 14]) {
        ctx.beginPath();
        for (let i = 0; i <= 8; i++) ctx.lineTo(v.x + dx + Math.sin(i * 1.3) * 4, v.y - i * 4);
        ctx.stroke();
      }
    }
    // The ghost ship (a pale green hull and sail), her chest (a glowing X), and a serpent (green humps).
    const om = s.omens;
    if (om?.ghost) {
      const g = om.ghost;
      ctx.fillStyle = 'rgba(70,200,160,0.85)';
      ctx.beginPath();
      ctx.moveTo(g.x - 34, g.y + 6);
      ctx.lineTo(g.x + 34, g.y + 6);
      ctx.lineTo(g.x + 22, g.y + 22);
      ctx.lineTo(g.x - 22, g.y + 22);
      ctx.closePath();
      ctx.moveTo(g.x, g.y + 4);
      ctx.lineTo(g.x, g.y - 40);
      ctx.lineTo(g.x + 26, g.y - 4);
      ctx.closePath();
      ctx.fill();
    }
    if (om?.chest) {
      const c = om.chest;
      ctx.strokeStyle = 'rgba(40,170,130,0.95)';
      ctx.lineWidth = 8 / k;
      ctx.beginPath();
      ctx.moveTo(c.x - 22, c.y - 22);
      ctx.lineTo(c.x + 22, c.y + 22);
      ctx.moveTo(c.x + 22, c.y - 22);
      ctx.lineTo(c.x - 22, c.y + 22);
      ctx.stroke();
    }
    if (om?.serpent) {
      const sp = om.serpent;
      ctx.strokeStyle = 'rgba(30,90,50,0.95)';
      ctx.lineWidth = 9 / k;
      ctx.beginPath();
      for (let i = 0; i <= 24; i++) ctx.lineTo(sp.x - 48 + i * 4, sp.y + Math.sin(i * 0.8) * 14);
      ctx.stroke();
      ctx.fillStyle = 'rgba(30,90,50,0.95)';
      ctx.beginPath();
      ctx.arc(sp.x + 52, sp.y - 4, 10, 0, Math.PI * 2);
      ctx.fill();
    }
    // A hand overboard: a pulsing red ring round a head and waving arms.
    if (s.swimmer) {
      const w = s.swimmer;
      const pulse = 1 + 0.25 * Math.sin(now * 6);
      ctx.strokeStyle = 'rgba(190,30,20,0.95)';
      ctx.lineWidth = 5 / k;
      ctx.beginPath();
      ctx.arc(w.x, w.y, 44 * pulse, 0, Math.PI * 2);
      ctx.stroke();
      ctx.fillStyle = '#5a2a14';
      ctx.beginPath();
      ctx.arc(w.x, w.y - 6, 12, 0, Math.PI * 2);
      ctx.fill();
      ctx.lineWidth = 6 / k;
      ctx.beginPath();
      ctx.moveTo(w.x - 26, w.y - 26);
      ctx.lineTo(w.x - 10, w.y + 6);
      ctx.moveTo(w.x + 26, w.y - 26);
      ctx.lineTo(w.x + 10, w.y + 6);
      ctx.strokeStyle = '#5a2a14';
      ctx.stroke();
    }
    // Gulls over a big fish: a pale ring of churned water, a fish, and gulls wheeling over it.
    for (const g of s.gulls ?? []) {
      ctx.save();
      ctx.translate(g.x, g.y);
      ctx.scale(1.8, 1.8);
      ctx.translate(-g.x, -g.y);
      ctx.fillStyle = 'rgba(235,245,250,0.7)';
      ctx.strokeStyle = 'rgba(40,60,80,0.8)';
      ctx.lineWidth = 3 / k;
      ctx.beginPath();
      ctx.arc(g.x, g.y, 46, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      // The fish.
      ctx.fillStyle = '#2f5a7a';
      ctx.beginPath();
      ctx.ellipse(g.x - 4, g.y + 14, 17, 8, 0, 0, Math.PI * 2);
      ctx.moveTo(g.x + 11, g.y + 14);
      ctx.lineTo(g.x + 24, g.y + 5);
      ctx.lineTo(g.x + 24, g.y + 23);
      ctx.closePath();
      ctx.fill();
      // Three gulls above it.
      ctx.strokeStyle = 'rgba(30,30,30,0.95)';
      ctx.lineWidth = 3.5 / k;
      for (const [ox, oy] of [[-18, -14], [6, -24], [20, -8]]) {
        ctx.beginPath();
        ctx.moveTo(g.x + ox - 11, g.y + oy - 3);
        ctx.quadraticCurveTo(g.x + ox - 5, g.y + oy - 9, g.x + ox, g.y + oy);
        ctx.quadraticCurveTo(g.x + ox + 5, g.y + oy - 9, g.x + ox + 11, g.y + oy - 3);
        ctx.stroke();
      }
      ctx.restore();
    }
    // A gust on its way: a dark smudge of ruffled water and an arrow where it blows.
    const gu = s.wind?.gust;
    if (gu) {
      ctx.fillStyle = 'rgba(40,50,60,0.22)';
      ctx.beginPath();
      ctx.arc(gu.x, gu.y, 110, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(40,50,60,0.85)';
      ctx.lineWidth = 3 / k;
      for (const o of [-40, 0, 40]) {
        const ox = gu.x - gu.dy * o;
        const oy = gu.y + gu.dx * o;
        ctx.beginPath();
        ctx.moveTo(ox - gu.dx * 70, oy - gu.dy * 70);
        ctx.lineTo(ox + gu.dx * 70, oy + gu.dy * 70);
        ctx.lineTo(ox + gu.dx * 50 - gu.dy * 14, oy + gu.dy * 50 + gu.dx * 14);
        ctx.moveTo(ox + gu.dx * 70, oy + gu.dy * 70);
        ctx.lineTo(ox + gu.dx * 50 + gu.dy * 14, oy + gu.dy * 50 - gu.dx * 14);
        ctx.stroke();
      }
    }
    // A swordfish charging: a dark fin.
    for (const f of s.warm?.fish ?? []) {
      ctx.fillStyle = 'rgba(20,40,70,0.95)';
      ctx.beginPath();
      const u = 1 / k;
      ctx.moveTo(f.x - 7 * u, f.y + 4 * u);
      ctx.quadraticCurveTo(f.x - u, f.y - 3 * u, f.x + 3 * u, f.y - 11 * u);
      ctx.lineTo(f.x + 7 * u, f.y + 4 * u);
      ctx.closePath();
      ctx.fill();
    }
    // Great whales under the water: long dark shapes, pointing the way they swim.
    for (const w of s.whalePods?.whales ?? []) {
      ctx.fillStyle = 'rgba(15,35,55,0.75)';
      ctx.beginPath();
      ctx.ellipse(w.x, w.y, 30, 9, Math.atan2(w.dy, w.dx), 0, Math.PI * 2);
      ctx.fill();
    }
    // The dolphin pod: a grey crowd of little fins.
    const pod = s.dolphins?.pod;
    if (pod) {
      const u = 1 / k;
      ctx.fillStyle = 'rgba(70,85,100,0.95)';
      for (let i = 0; i < 7; i++) {
        const a = i * 2.4;
        const r = Math.sqrt((i + 0.5) / 7) * pod.r * 0.8;
        const fx = pod.x + Math.cos(a) * r;
        const fy = pod.y + Math.sin(a) * r;
        ctx.beginPath();
        ctx.moveTo(fx - 5 * u, fy + 3 * u);
        ctx.quadraticCurveTo(fx - u, fy - 2 * u, fx + 2 * u, fy - 8 * u);
        ctx.lineTo(fx + 5 * u, fy + 3 * u);
        ctx.closePath();
        ctx.fill();
      }
    }
    // Where burning rock is about to land: a red target.
    for (const b of s.fire?.targets ?? []) {
      ctx.strokeStyle = 'rgba(220,30,10,0.95)';
      ctx.lineWidth = 3 / k;
      ctx.beginPath();
      ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
      ctx.moveTo(b.x - b.r * 0.6, b.y - b.r * 0.6);
      ctx.lineTo(b.x + b.r * 0.6, b.y + b.r * 0.6);
      ctx.moveTo(b.x + b.r * 0.6, b.y - b.r * 0.6);
      ctx.lineTo(b.x - b.r * 0.6, b.y + b.r * 0.6);
      ctx.stroke();
    }
    // Waterspouts: a twisting funnel and the reach of their pull.
    for (const sp of s.north?.spouts ?? []) {
      ctx.strokeStyle = 'rgba(60,70,80,0.5)';
      ctx.setLineDash([12 / k, 10 / k]);
      ctx.lineWidth = 2 / k;
      ctx.beginPath();
      ctx.arc(sp.x, sp.y, sp.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.strokeStyle = 'rgba(40,48,56,0.9)';
      ctx.lineWidth = 3 / k;
      ctx.beginPath();
      for (let a = 0; a < Math.PI * 5; a += 0.25) {
        const r = 10 + (a / (Math.PI * 5)) * 70;
        ctx.lineTo(sp.x + Math.cos(a) * r, sp.y + Math.sin(a) * r * 0.5 - a * 6);
      }
      ctx.stroke();
    }
    // Sharks: a little fin each, where they are now.
    for (const f of s.life?.sharks ?? []) {
      ctx.fillStyle = '#3a434b';
      ctx.beginPath();
      ctx.moveTo(f.x - 14, f.y + 8);
      ctx.quadraticCurveTo(f.x, f.y - 6, f.x + 6, f.y - 22);
      ctx.lineTo(f.x + 14, f.y + 8);
      ctx.closePath();
      ctx.fill();
    }
    // Pirate ships: a black sail, and how far the cannon reach.
    for (const p of s.life?.pirates ?? []) {
      ctx.strokeStyle = 'rgba(140,20,20,0.5)';
      ctx.setLineDash([16 / k, 12 / k]);
      ctx.lineWidth = 2 / k;
      ctx.beginPath();
      ctx.arc(p.x, p.y, p.range, 0, Math.PI * 2);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = '#2a1a0c';
      ctx.beginPath();
      ctx.moveTo(p.x - 44 * p.dir, p.y);
      ctx.lineTo(p.x + 44 * p.dir, p.y);
      ctx.lineTo(p.x + 30 * p.dir, p.y + 16);
      ctx.lineTo(p.x - 36 * p.dir, p.y + 16);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = '#111';
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - 4);
      ctx.lineTo(p.x, p.y - 64);
      ctx.lineTo(p.x - 34 * p.dir, p.y - 4);
      ctx.closePath();
      ctx.fill();
    }
    // Your escorts: a hull from above under a blue flag, red while she is patching up.
    for (const e of s.fleet ?? []) {
      ctx.save();
      ctx.translate(e.x, e.y);
      ctx.rotate(e.heading);
      ctx.scale(1.6, 1.6);
      ctx.beginPath();
      ctx.moveTo(0, -30);
      ctx.quadraticCurveTo(15, -6, 10, 24);
      ctx.lineTo(-10, 24);
      ctx.quadraticCurveTo(-15, -6, 0, -30);
      ctx.fillStyle = e.hurt ? '#a8432f' : '#2f56a0';
      ctx.fill();
      ctx.strokeStyle = '#f6edd2';
      ctx.lineWidth = 0.6 / k;
      ctx.stroke();
      ctx.restore();
    }
    // Storm cells: a grey wash with rain hatching.
    for (const c of s.cells) {
      ctx.fillStyle = 'rgba(60,65,75,0.28)';
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = 'rgba(50,55,65,0.55)';
      ctx.lineWidth = 2 / k;
      ctx.stroke();
      ctx.beginPath();
      for (let i = -c.radius; i < c.radius; i += 70) {
        ctx.moveTo(c.x + i, c.y - c.radius * 0.4);
        ctx.lineTo(c.x + i - 25, c.y + c.radius * 0.4);
      }
      ctx.stroke();
    }
    // The island.
    const ix = leg.island.x + 120;
    const iy = leg.island.y + 68;
    ctx.fillStyle = '#7d8a4a';
    ctx.strokeStyle = ink;
    ctx.lineWidth = 3 / k;
    ctx.beginPath();
    ctx.ellipse(ix, iy, 130, 80, 0.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.stroke();
    // Loot: a gold cross, the way old charts mark treasure.
    for (const l of s.loot) {
      ctx.strokeStyle = '#b8860b';
      ctx.lineWidth = 7 / k;
      ctx.beginPath();
      ctx.moveTo(l.x - 26, l.y - 26);
      ctx.lineTo(l.x + 26, l.y + 26);
      ctx.moveTo(l.x + 26, l.y - 26);
      ctx.lineTo(l.x - 26, l.y + 26);
      ctx.stroke();
      ctx.fillStyle = 'rgba(255,215,90,0.35)';
      ctx.beginPath();
      ctx.arc(l.x, l.y, 46, 0, Math.PI * 2);
      ctx.fill();
    }
    // Things adrift, each with its own mark: a braced crate, a hooped barrel, a green bottle.
    for (const a of s.adrift ?? []) {
      // Drawn half as big again so they read on the small chart.
      ctx.save();
      ctx.translate(a.x, a.y);
      ctx.scale(1.6, 1.6);
      ctx.translate(-a.x, -a.y);
      ctx.strokeStyle = '#3a2210';
      ctx.lineWidth = 4 / k;
      if (a.kind === 'crate' || a.kind === 'wreck') {
        ctx.fillStyle = '#9a6a32';
        ctx.fillRect(a.x - 18, a.y - 18, 36, 36);
        ctx.strokeRect(a.x - 18, a.y - 18, 36, 36);
        ctx.beginPath();
        ctx.moveTo(a.x - 18, a.y - 18);
        ctx.lineTo(a.x + 18, a.y + 18);
        ctx.moveTo(a.x + 18, a.y - 18);
        ctx.lineTo(a.x - 18, a.y + 18);
        ctx.stroke();
      } else if (a.kind === 'barrel' || a.kind === 'keg') {
        ctx.fillStyle = '#7a4a22';
        ctx.beginPath();
        ctx.ellipse(a.x, a.y, 16, 22, 0, 0, Math.PI * 2);
        ctx.fill();
        ctx.stroke();
        ctx.beginPath();
        ctx.moveTo(a.x - 15, a.y - 9);
        ctx.lineTo(a.x + 15, a.y - 9);
        ctx.moveTo(a.x - 15, a.y + 9);
        ctx.lineTo(a.x + 15, a.y + 9);
        ctx.stroke();
      } else {
        // A bottle with a rolled map inside.
        ctx.fillStyle = '#3f8a52';
        ctx.beginPath();
        ctx.moveTo(a.x - 6, a.y - 26);
        ctx.lineTo(a.x + 6, a.y - 26);
        ctx.lineTo(a.x + 6, a.y - 14);
        ctx.quadraticCurveTo(a.x + 15, a.y - 10, a.x + 15, a.y);
        ctx.lineTo(a.x + 15, a.y + 22);
        ctx.lineTo(a.x - 15, a.y + 22);
        ctx.lineTo(a.x - 15, a.y);
        ctx.quadraticCurveTo(a.x - 15, a.y - 10, a.x - 6, a.y - 14);
        ctx.closePath();
        ctx.fill();
        ctx.stroke();
        ctx.fillStyle = '#efe2b8';
        ctx.fillRect(a.x - 7, a.y - 2, 14, 18);
      }
      ctx.restore();
    }
    ctx.restore();

    // The boat, always low on the chart pointing up.
    ctx.save();
    ctx.translate(R, R + inner * BOAT_DROP);
    ctx.fillStyle = '#8b1e1e';
    ctx.strokeStyle = '#2a1a0c';
    ctx.lineWidth = 1.2 * this.dpr;
    ctx.beginPath();
    ctx.moveTo(0, -9 * this.dpr);
    ctx.lineTo(5 * this.dpr, 7 * this.dpr);
    ctx.lineTo(0, 4 * this.dpr);
    ctx.lineTo(-5 * this.dpr, 7 * this.dpr);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    // The dial: a brass ring with points of the compass, turned so N is north.
    ctx.save();
    ctx.translate(R, R);
    const ring = R * 0.94;
    const g = ctx.createRadialGradient(0, 0, inner, 0, 0, ring);
    g.addColorStop(0, '#8a6a2e');
    g.addColorStop(0.5, '#d9b866');
    g.addColorStop(1, '#7a5a22');
    ctx.fillStyle = g;
    ctx.beginPath();
    ctx.arc(0, 0, ring, 0, Math.PI * 2);
    ctx.arc(0, 0, inner, 0, Math.PI * 2, true);
    ctx.fill();
    ctx.rotate(-s.heading);
    ctx.strokeStyle = '#3b2a17';
    for (let i = 0; i < 32; i++) {
      const a = (i / 32) * Math.PI * 2;
      const len = i % 8 === 0 ? 0.55 : i % 4 === 0 ? 0.4 : 0.22;
      ctx.lineWidth = (i % 4 === 0 ? 1.6 : 0.8) * this.dpr;
      ctx.beginPath();
      ctx.moveTo(Math.sin(a) * inner, -Math.cos(a) * inner);
      ctx.lineTo(Math.sin(a) * (inner + (ring - inner) * len), -Math.cos(a) * (inner + (ring - inner) * len));
      ctx.stroke();
    }
    ctx.font = `bold ${11 * this.dpr}px Georgia, serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    const mid = (inner + ring) / 2 + 1 * this.dpr;
    for (const [t, a] of [['N', 0], ['E', Math.PI / 2], ['S', Math.PI], ['W', -Math.PI / 2]] as const) {
      ctx.save();
      ctx.rotate(a);
      ctx.fillStyle = t === 'N' ? '#8b1e1e' : '#2a1a0c';
      ctx.fillText(t, 0, -mid);
      ctx.restore();
    }
    ctx.restore();

    // A gilt pointer on the ring shows the way home.
    ctx.save();
    ctx.translate(R, R);
    ctx.rotate(s.home - s.heading);
    ctx.fillStyle = '#ffd45a';
    ctx.strokeStyle = '#5a3a0a';
    ctx.lineWidth = 1.2 * this.dpr;
    ctx.beginPath();
    ctx.moveTo(0, -ring - 1 * this.dpr);
    ctx.lineTo(7 * this.dpr, -inner + 6 * this.dpr);
    ctx.lineTo(-7 * this.dpr, -inner + 6 * this.dpr);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();
    ctx.restore();

    this.label.textContent = this.fog > 0.4 ? 'Fog: steer by the gulls and surf' : `Homeward: ${s.islandName}`;
  }
}

/** A whale's tail flukes, as old charts drew sea monsters. */
function whaleGlyph(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, k: number): void {
  ctx.fillStyle = '#2f3d4a';
  ctx.strokeStyle = '#1a242c';
  ctx.lineWidth = 2 / k;
  ctx.beginPath();
  ctx.moveTo(x, y + w * 0.5);
  ctx.lineTo(x, y);
  ctx.bezierCurveTo(x + w * 0.3, y - w * 0.1, x + w * 0.6, y - w * 0.3, x + w * 0.7, y - w * 0.5);
  ctx.bezierCurveTo(x + w * 0.4, y - w * 0.35, x + w * 0.15, y - w * 0.35, x, y - w * 0.2);
  ctx.bezierCurveTo(x - w * 0.15, y - w * 0.35, x - w * 0.4, y - w * 0.35, x - w * 0.7, y - w * 0.5);
  ctx.bezierCurveTo(x - w * 0.6, y - w * 0.3, x - w * 0.3, y - w * 0.1, x, y);
  ctx.fill();
  ctx.stroke();
  ctx.fillRect(x - w * 0.06, y, w * 0.12, w * 0.5);
}

function arrow(ctx: CanvasRenderingContext2D, x: number, y: number, ang: number, len: number): void {
  const dx = Math.cos(ang) * len;
  const dy = Math.sin(ang) * len;
  ctx.beginPath();
  ctx.moveTo(x - dx / 2, y - dy / 2);
  ctx.lineTo(x + dx / 2, y + dy / 2);
  ctx.lineTo(x + dx / 2 - Math.cos(ang - 0.5) * 18, y + dy / 2 - Math.sin(ang - 0.5) * 18);
  ctx.moveTo(x + dx / 2, y + dy / 2);
  ctx.lineTo(x + dx / 2 - Math.cos(ang + 0.5) * 18, y + dy / 2 - Math.sin(ang + 0.5) * 18);
  ctx.stroke();
}

/** A disc of aged parchment with faint rhumb lines, drawn once. */
function parchment(w: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = c.height = w;
  const ctx = c.getContext('2d')!;
  const R = w / 2;
  const g = ctx.createRadialGradient(R * 0.85, R * 0.8, R * 0.1, R, R, R);
  g.addColorStop(0, '#f3e6c4');
  g.addColorStop(0.7, '#e2cf9e');
  g.addColorStop(1, '#b8995c');
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(R, R, R * 0.95, 0, Math.PI * 2);
  ctx.fill();
  // Speckle and stains.
  for (let i = 0; i < 900; i++) {
    const a = Math.random() * Math.PI * 2;
    const r = Math.sqrt(Math.random()) * R * 0.95;
    ctx.fillStyle = `rgba(110,80,40,${Math.random() * 0.12})`;
    ctx.fillRect(R + Math.cos(a) * r, R + Math.sin(a) * r, 1.5, 1.5);
  }
  // Rhumb lines from the centre, as on a portolan chart.
  ctx.strokeStyle = 'rgba(120,70,40,0.16)';
  ctx.lineWidth = 1;
  for (let i = 0; i < 16; i++) {
    const a = (i / 16) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(R, R);
    ctx.lineTo(R + Math.cos(a) * R, R + Math.sin(a) * R);
    ctx.stroke();
  }
  return c;
}
