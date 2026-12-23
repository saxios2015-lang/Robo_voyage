// The Map tab of the captain's log (stefanos): every island on the road home, drawn from
// its own tile map. Islands you have reached can be tapped to sail straight back to them;
// the rest are faint shapes until you find them.
import { ISLANDS, type IslandData } from '../data/islands';

/** What the log needs to know to offer fast travel. */
export interface MapTravel {
  /** The island you stand on, or null at sea. */
  here: number | null;
  /** Why you can't travel right now, or null if you can. */
  blocked: string | null;
  go: (islandId: number) => void;
}

interface Layout {
  w: number;
  h: number;
  /** Where the voyage began. */
  wreck: [number, number];
  /** Middle of each island, in voyage order. The road winds north, home at the top. */
  at: [number, number][];
  rose: [number, number];
}

const TALL: Layout = {
  w: 400,
  h: 650,
  wreck: [36, 612],
  at: [[122, 590], [232, 576], [338, 494], [210, 468], [72, 452], [70, 356], [200, 366], [330, 380], [334, 280], [200, 262], [68, 246], [92, 140], [230, 150]],
  rose: [336, 84],
};
const WIDE: Layout = {
  w: 640,
  h: 420,
  wreck: [40, 352],
  at: [[130, 366], [250, 344], [370, 362], [490, 346], [584, 262], [462, 240], [334, 254], [208, 236], [80, 218], [94, 104], [220, 122], [346, 96], [472, 116]],
  rose: [584, 84],
};

export const MAP_CSS = `
.journal .tabs { display: flex; gap: 6px; margin: 0 0 12px; border-bottom: 1px solid rgba(107,74,34,0.45); }
.journal .tabs button { min-height: 40px; padding: 6px 22px; border: 1px solid rgba(107,74,34,0.45); border-bottom: 0; border-radius: 6px 6px 0 0; background: rgba(107,74,34,0.12); color: #6b4a22; font: 600 15px Georgia, serif; cursor: pointer; }
.journal .tabs button[aria-selected="true"] { background: rgba(255,250,235,0.75); color: #3a2a16; }
.vmap { position: relative; }
.vmap svg { display: block; width: 100%; height: auto; border: 1px solid rgba(107,74,34,0.4); border-radius: 4px; background: rgba(140,170,165,0.28); }
.vmap .isle { position: absolute; transform: translate(-50%, -28px); width: 25%; min-height: 72px; padding: 52px 0 3px; scroll-margin: 20px 0 90px; border: 0; border-radius: 8px; background: none; color: #3a2a16; font: 600 13px/1.1 Georgia, serif; display: flex; align-items: flex-start; justify-content: center; text-align: center; text-shadow: 0 0 3px #d8d3b6, 0 0 3px #d8d3b6, 0 0 5px #d8d3b6; -webkit-tap-highlight-color: transparent; }
.vmap.wide .isle { width: 18%; }
.vmap .isle span { padding: 1px 4px; border-radius: 3px; }
.vmap button.isle { cursor: pointer; touch-action: manipulation; }
.vmap button.isle:hover { background: rgba(255,250,235,0.3); }
.vmap .isle.sel { background: rgba(255,250,235,0.55); box-shadow: 0 0 0 2px #9a3a1e; }
.vmap .isle.here span { background: #9a3a1e; color: #fff6e0; text-shadow: none; }
.vmap .isle.lost { font-weight: 400; font-style: italic; color: #6f6044; white-space: nowrap; pointer-events: none; }
.vmap-bar { position: sticky; bottom: -22px; z-index: 1; display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 48px; margin: 10px -8px 0; padding: 8px 12px; border: 1px solid rgba(107,74,34,0.45); border-radius: 6px; background: #f3e5c4; }
.vmap-bar p { margin: 0; }
.vmap-bar button { flex: 0 0 auto; min-height: 44px; padding: 8px 18px; border: 0; border-radius: 5px; background: #7a3a1e; color: #fff6e0; font: 700 15px Georgia, serif; cursor: pointer; }
@media (max-width: 560px) {
  .journal.on-map { padding: 18px 14px 16px; }
  .journal.on-map .vmap-bar { bottom: -16px; margin: 8px 0 0; }
  .vmap .isle { font-size: 12px; }
}
`;

const COLOURS = { warm: ['#dcc084', '#8ea65a'], north: ['#b9b29c', '#6f8a6a'], volcanic: ['#8d7a68', '#6c6a4c'] };

/** The island's rows of tiles as one path of level strokes; thick round strokes run them together. */
function rows(isle: IslandData, land: (ch: string) => boolean): string {
  let d = '';
  isle.map.forEach((row, r) => {
    let from = -1;
    for (let c = 0; c <= row.length; c++) {
      const on = c < row.length && land(row[c]);
      if (on && from < 0) from = c;
      if (!on && from >= 0) {
        d += `M${from} ${r}H${c - 1 + 0.01}`;
        from = -1;
      }
    }
  });
  return d;
}

function shape(isle: IslandData, [x, y]: [number, number], found: boolean): string {
  const all = rows(isle, (ch) => ch !== '~' && ch !== '=');
  const place = `transform="translate(${x} ${y}) scale(2.3) translate(-14.5 -8)" fill="none" stroke-linecap="round" stroke-linejoin="round"`;
  if (!found) return `<g ${place}><path d="${all}" stroke="#a5987a" stroke-width="2.6"/><path d="${all}" stroke="#d6d0b2" stroke-width="1.8"/></g>`;
  const [sand, green] = COLOURS[isle.climate ?? 'warm'];
  const inland = rows(isle, (ch) => ch !== '~' && ch !== '=' && ch !== '.');
  const crater = rows(isle, (ch) => ch === 'V');
  return `<g ${place}><path d="${all}" stroke="#f4efda" stroke-width="5" opacity="0.5"/><path d="${all}" stroke="#4a3216" stroke-width="2.6"/><path d="${all}" stroke="${sand}" stroke-width="1.8"/><path d="${inland}" stroke="${green}" stroke-width="1.4"/>${crater ? `<path d="${crater}" stroke="#4c3b34" stroke-width="1.4"/>` : ''}</g>`;
}

/** A smooth dashed road through these points. */
function road(pts: [number, number][]): string {
  let d = `M${pts[0].join(' ')}`;
  for (let i = 0; i < pts.length - 1; i++) {
    const [a, b, c, e] = [pts[i - 1] ?? pts[i], pts[i], pts[i + 1], pts[i + 2] ?? pts[i + 1]];
    d += `C${b[0] + (c[0] - a[0]) / 6} ${b[1] + (c[1] - a[1]) / 6} ${c[0] - (e[0] - b[0]) / 6} ${c[1] - (e[1] - b[1]) / 6} ${c.join(' ')}`;
  }
  return d;
}

/** Build the map page into `root`. `reached`: the furthest island you have landed on. */
export function drawMap(root: HTMLElement, reached: number, travel: MapTravel): void {
  const narrow = window.matchMedia('(max-width: 560px)').matches;
  const lay = narrow ? TALL : WIDE;
  const spots = ISLANDS.map((isle, i) => ({ isle, at: lay.at[i], found: isle.id <= reached })).filter((s) => s.at);
  const done = spots.filter((s) => s.found).map((s) => s.at);
  const ahead = spots.slice(Math.max(0, done.length - 1)).map((s) => s.at);
  const [wx, wy] = lay.wreck;
  const [rx, ry] = lay.rose;
  const roadStyle = 'fill="none" stroke-linecap="round" stroke-dasharray="1 7"';
  const map = document.createElement('div');
  map.className = `vmap${narrow ? '' : ' wide'}`;
  map.innerHTML = `<svg viewBox="0 0 ${lay.w} ${lay.h}" aria-hidden="true">
    <path d="${road(done.length ? ahead : [lay.wreck, ...ahead])}" ${roadStyle} stroke="#6b4a22" stroke-width="2" opacity="0.4"/>
    ${done.length ? `<path d="${road([lay.wreck, ...done])}" ${roadStyle} stroke="#9a3a1e" stroke-width="3.2"/>` : ''}
    <g transform="translate(${wx} ${wy})" stroke="#4a3216" stroke-width="3" stroke-linecap="round"><path d="M-7 -7L7 7M7 -7L-7 7"/></g>
    <text x="${wx}" y="${wy + 24}" text-anchor="middle" font-family="Georgia, serif" font-style="italic" font-size="12" fill="#4a3216">The wreck</text>
    <g transform="translate(${rx} ${ry})" fill="#6b4a22" opacity="0.8"><circle r="25" fill="none" stroke="#6b4a22"/><path d="M0 -34L5 -5L34 0L5 5L0 34L-5 5L-34 0L-5 -5Z"/><text y="-39" text-anchor="middle" font-family="Georgia, serif" font-weight="700" font-size="14">N</text></g>
    ${spots.map((s) => shape(s.isle, s.at, s.found)).join('')}
  </svg>`;
  const bar = document.createElement('div');
  bar.className = 'vmap-bar';
  bar.setAttribute('aria-live', 'polite');
  const note = (text: string) => {
    const p = document.createElement('p');
    p.textContent = text;
    bar.replaceChildren(p);
  };
  const isHere = (id: number) => id === travel.here;
  for (const { isle, at, found } of spots) {
    const el = document.createElement(found ? 'button' : 'div');
    el.className = `isle${found ? '' : ' lost'}${isHere(isle.id) ? ' here' : ''}`;
    el.style.left = `${(at[0] / lay.w) * 100}%`;
    el.style.top = `${(at[1] / lay.h) * 100}%`;
    const label = document.createElement('span');
    label.textContent = found ? isle.name : 'Not found';
    el.append(label);
    if (found) {
      el.dataset.isle = String(isle.id);
      el.addEventListener('click', () => {
        map.querySelector('.sel')?.classList.remove('sel');
        el.classList.add('sel');
        if (isHere(isle.id)) return note(`You are on ${isle.name}.`);
        if (travel.blocked) return note(travel.blocked);
        note(isle.name);
        const go = document.createElement('button');
        go.className = 'travel';
        go.textContent = 'Sail there';
        go.addEventListener('click', () => travel.go(isle.id));
        bar.append(go);
      });
    }
    map.append(el);
  }
  note(travel.blocked ?? (done.length > 1 ? 'Tap an island you have reached to sail there.' : 'Reach more islands and you can sail back to them from here.'));
  root.replaceChildren(map, bar);
}
