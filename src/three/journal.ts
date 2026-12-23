// The captain's log on screen: a parchment page over the game. L opens and closes it,
// at sea and ashore (stefanos). Reads the save; writes nothing. Its second tab is the map of
// the voyage (voyagemap.ts), which can also take you back to islands you have reached.
import { FISH } from '../data/fish';
import { ISLANDS } from '../data/islands';
import { requestText } from '../data/requests';
import type { SaveData } from '../systems/save';
import { audio } from './audio';
import { fpsButton } from './fps';
import { drawMap, MAP_CSS, type MapTravel } from './voyagemap';

const CSS = `
.journal-wrap { position: fixed; inset: 0; z-index: 400; display: flex; align-items: center; justify-content: center; background: rgba(8,12,18,0.55); }
.journal { width: min(640px, 92vw); max-height: 86vh; overflow-y: auto; padding: 26px 32px 22px; border-radius: 6px;
  background: radial-gradient(ellipse at 30% 20%, #f6ead0, #e7d3a6 70%, #d6bd88); color: #3a2a16;
  box-shadow: 0 18px 50px rgba(0,0,0,0.55), inset 0 0 60px rgba(120,80,30,0.35); font: 15px/1.45 Georgia, 'Times New Roman', serif; }
.journal h1 { margin: 0 0 2px; font: italic 700 28px Georgia, serif; letter-spacing: 0.02em; }
.journal .sub { margin: 0 0 14px; font-style: italic; opacity: 0.75; }
.journal h2 { margin: 16px 0 6px; font: 700 14px Georgia, serif; text-transform: uppercase; letter-spacing: 0.12em; color: #6b4a22; border-bottom: 1px solid rgba(107,74,34,0.35); padding-bottom: 2px; }
.journal ul { margin: 0; padding-left: 18px; }
.journal li { margin: 2px 0; }
.journal .grid { display: grid; grid-template-columns: 1fr auto; gap: 2px 18px; }
.journal .dim { opacity: 0.5; font-style: italic; }
.journal .fps-toggle { display: block; margin: 10px auto 0; padding: 4px 12px; border: 0; background: none; color: #6b4a22; font: italic 13px Georgia, serif; text-decoration: underline; cursor: pointer; }
.journal .close { display: block; margin: 18px auto 0; padding: 7px 22px; border: 1px solid #6b4a22; border-radius: 4px; background: rgba(255,250,235,0.6); color: #3a2a16; font: 600 14px Georgia, serif; cursor: pointer; }
${MAP_CSS}`;

let open: HTMLElement | null = null;
let onKey: ((e: KeyboardEvent) => void) | null = null;

export function journalOpen(): boolean {
  return open !== null;
}

export function closeJournal(): void {
  if (!open) return;
  open.remove();
  open = null;
  if (onKey) window.removeEventListener('keydown', onKey, true);
  onKey = null;
  audio.sfx('click');
}

const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);

/** The parchment page style, shared with the crew roster. */
export function ensureJournalCss(): void {
  if (!document.getElementById('journal-css')) {
    const st = document.createElement('style');
    st.id = 'journal-css';
    st.textContent = CSS;
    document.head.append(st);
  }
}

export function openJournal(save: SaveData, travel: MapTravel): void {
  if (open) return closeJournal();
  ensureJournalCss();
  const j = save.journal;
  const isles = ISLANDS.map((i) => (i.id <= save.islandReached ? `<li>${esc(i.name)}</li>` : `<li class="dim">Not yet found</li>`)).join('');
  const landed = FISH.filter((f) => (j.catches[f.id] ?? 0) > 0).sort((a, b) => b.price - a.price);
  const best = landed[0];
  const catches = landed.length
    ? `<div class="grid">${landed.map((f) => `<span>${esc(f.name)}</span><span>${j.catches[f.id]}</span>`).join('')}</div>${best ? `<p>Best catch: <b>${esc(best.name)}</b>, worth ${best.price} coin at any market.</p>` : ''}`
    : `<p class="dim">Nothing landed yet. Stop rowing and press J to cast.</p>`;
  const deeds: [string, number][] = [
    ['Rogue waves weathered', j.rogues],
    ['Hands hauled back from the sea', j.overboard],
    ['Sea serpents sighted', j.serpentsSeen],
    ['Sea serpents slain', j.serpentsSlain],
    ['Ghost ships followed', j.ghostShips],
    ['Requests delivered', j.deliveries],
    ['Forecasts bought', j.forecasts],
    ['Times capsized or sunk', save.capsizes],
    ['Clams gathered', save.stats.clams],
    ['Coin earned', save.stats.coinEarned],
  ];
  const reqs = save.requests.length
    ? `<ul>${save.requests.map((q) => `<li>${esc(requestText(q))}</li>`).join('')}</ul>`
    : `<p class="dim">No letters to answer. Some bottles adrift hold requests from island folk.</p>`;
  const calls = j.closeCalls.length
    ? `<ul>${j.closeCalls.map((c) => `<li>${esc(c.text)} <span class="dim">(${esc(c.where)})</span></li>`).join('')}</ul>`
    : `<p class="dim">None yet. Long may it last.</p>`;
  const wrap = document.createElement('div');
  wrap.className = 'journal-wrap';
  wrap.innerHTML = `<div class="journal">
    <h1>Captain's Log</h1>
    <p class="sub">${save.islandReached ? `Landfall at ${save.islandReached} of ${ISLANDS.length} islands on the road home.` : 'No landfall yet. Row for home.'}</p>
    <div class="tabs" role="tablist"><button role="tab" data-tab="log" aria-selected="true">Log</button><button role="tab" data-tab="map" aria-selected="false">Map</button></div>
    <div class="page-map" hidden></div>
    <div class="page-log">
    <h2>Islands found</h2><ul>${isles}</ul>
    <h2>Catches</h2>${catches}
    <h2>Letters to answer</h2>${reqs}
    <h2>Close calls</h2>${calls}
    <h2>Deeds</h2><div class="grid">${deeds.map(([k, v]) => `<span>${k}</span><span>${v}</span>`).join('')}</div>
    </div>
    <button class="close">Close the log (L)</button>
  </div>`;
  wrap.addEventListener('pointerdown', (e) => {
    if (e.target === wrap) closeJournal();
  });
  const page = wrap.querySelector<HTMLElement>('.journal')!;
  const mapPage = wrap.querySelector<HTMLElement>('.page-map')!;
  const tabs = [...wrap.querySelectorAll<HTMLButtonElement>('[data-tab]')];
  for (const tab of tabs) {
    tab.addEventListener('click', () => {
      const onMap = tab.dataset.tab === 'map';
      for (const t of tabs) t.setAttribute('aria-selected', String(t === tab));
      if (onMap) {
        drawMap(mapPage, save.islandReached, {
          ...travel,
          go: (id) => {
            closeJournal();
            travel.go(id);
          },
        });
      }
      mapPage.hidden = !onMap;
      wrap.querySelector<HTMLElement>('.page-log')!.hidden = onMap;
      page.classList.toggle('on-map', onMap);
      page.scrollTop = 0;
      // On a small screen the map is taller than the page: start where you are.
      if (onMap) mapPage.querySelector('.here')?.scrollIntoView({ block: 'nearest' });
      audio.sfx('click');
    });
  }
  page.append(fpsButton());
  wrap.querySelector('.close')!.addEventListener('click', () => closeJournal());
  document.body.append(wrap);
  open = wrap;
  onKey = (e) => {
    // The game underneath must not hear the keys: no rowing, fishing or throwing back while you read.
    if (e.code !== 'KeyM' && e.code !== 'KeyV') e.stopPropagation();
    if (e.code === 'Escape' || e.code === 'KeyL') {
      e.preventDefault();
      closeJournal();
    }
  };
  // Added after this key event has passed, so the L that opened it doesn't close it.
  window.setTimeout(() => onKey && window.addEventListener('keydown', onKey, true), 0);
  audio.sfx('select');
}
