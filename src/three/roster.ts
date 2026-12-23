// The crew roster (stefanos: "hard to know who's on the ship"): a parchment page that
// lists every hand aboard, what they do, their mood, wage and whether they're working,
// plus what the ship needs and what she's short of. C opens and closes it, at sea and
// ashore; the game pauses while it's open. Reads the save; writes nothing.
import { crewById, temperOf, type CrewStat } from '../data/crew';
import { shipByGrade, STAT_NAME } from '../data/ships';
import { breaksOff, escortHull, raiseFee } from '../data/escorts';
import { isSulking, moodWord, moraleOf } from '../systems/crewlife';
import type { SaveData } from '../systems/save';
import { audio } from './audio';
import { ensureJournalCss } from './journal';

const CSS = `
.roster table { width: 100%; border-collapse: collapse; font-size: 14px; }
.roster th { text-align: left; font: 700 11px Georgia, serif; text-transform: uppercase; letter-spacing: 0.08em; color: #6b4a22; padding: 2px 6px 4px 0; }
.roster td { padding: 4px 6px 4px 0; border-top: 1px solid rgba(107,74,34,0.18); vertical-align: middle; }
.roster .bar { display: inline-block; width: 60px; height: 7px; border-radius: 4px; background: rgba(107,74,34,0.18); overflow: hidden; vertical-align: middle; margin-right: 6px; }
.roster .bar i { display: block; height: 100%; }
.roster .ok { color: #2f6a2a; font-weight: 700; }
.roster .bad { color: #9a2a1e; font-weight: 700; }
.roster .needs { display: grid; grid-template-columns: 1fr auto; gap: 2px 18px; }
`;

let open: HTMLElement | null = null;
let onKey: ((e: KeyboardEvent) => void) | null = null;

export function rosterOpen(): boolean {
  return open !== null;
}

export function closeRoster(): void {
  if (!open) return;
  open.remove();
  open = null;
  if (onKey) window.removeEventListener('keydown', onKey, true);
  onKey = null;
  audio.sfx('click');
}

const esc = (s: string) => s.replace(/[&<>]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;' })[c]!);
const ROLE: Record<CrewStat, string> = { rowing: 'Rower', sailing: 'Sailor', lookout: 'Lookout', helm: 'Helmsman', carpenter: 'Carpenter', gunner: 'Gunner' };

/** `overboard`: the id of a hand in the water right now, if any. */
export function openRoster(save: SaveData, overboard?: string): void {
  if (open) return closeRoster();
  ensureJournalCss();
  if (!document.getElementById('roster-css')) {
    const st = document.createElement('style');
    st.id = 'roster-css';
    st.textContent = CSS;
    document.head.append(st);
  }
  const ship = shipByGrade(save.shipGrade);
  const crew = save.crew.map((id) => crewById(id)).filter((c) => !!c);
  const working = crew.filter((c) => c.id !== overboard && !isSulking(save, c.id));
  const rows = crew
    .map((c) => {
      const m = moraleOf(save, c.id);
      const sulking = isSulking(save, c.id);
      const colour = sulking ? '#b3261e' : m >= 50 ? '#4a8a3a' : '#c99a1e';
      const status = c.id === overboard ? '<span class="bad">Overboard!</span>' : sulking ? '<span class="bad">Sulking, not working</span>' : '<span class="ok">Aboard, working</span>';
      return `<tr><td><b>${esc(c.name)}</b></td><td>${ROLE[c.stat]}</td><td>${temperOf(c.id).word}</td><td><span class="bar"><i style="width:${m}%;background:${colour}"></i></span>${moodWord(save, c.id)}</td><td>${c.wage}</td><td>${status}</td></tr>`;
    })
    .join('');
  const needs = Object.entries(ship.needs ?? {}) as [CrewStat, number][];
  const needRows = needs
    .map(([k, want]) => {
      const have = working.filter((c) => c.stat === k).length;
      const ok = have >= want;
      return `<span>${STAT_NAME[k][want === 1 ? 0 : 1]}: ${have} of ${want}</span><span class="${ok ? 'ok' : 'bad'}">${ok ? 'Enough' : `${want - have} short`}</span>`;
    })
    .join('');
  const missing = needs.reduce((n, [k, want]) => n + Math.max(0, want - working.filter((c) => c.stat === k).length), 0);
  const wages = crew.reduce((s, c) => s + c.wage, 0);
  const wrap = document.createElement('div');
  wrap.className = 'journal-wrap';
  wrap.innerHTML = `<div class="journal roster">
    <h1>Ship's Company</h1>
    <p class="sub">${esc(ship.name)} · ${crew.length} of ${ship.seats - 1} berths filled · wages ${wages} coin a landing</p>
    <h2>Aboard</h2>
    ${crew.length ? `<table><tr><th>Name</th><th>Role</th><th>Temper</th><th>Mood</th><th>Wage</th><th>Status</th></tr>${rows}</table>` : '<p class="dim">Nobody but you. Hire hands in any tavern.</p>'}
    <h2>Ship's dog</h2>
    <p><b>Penny</b>, Lab and shepherd. Goes everywhere with you. Mood: <span class="ok">Always happy</span></p>
    ${save.waiting?.length ? `<h2>Waiting ashore</h2><p>${save.waiting.map((id) => crewById(id)).filter((c) => !!c).map((c) => `<b>${esc(c.name)}</b>, ${ROLE[c.stat].toLowerCase()}`).join('; ')}. No berth in this boat, so no wages. They come back when you sail a bigger one, or from any tavern when a berth is free.</p>` : ''}
    ${save.escorts?.length ? `<h2>Escort ships</h2><div class="needs">${save.escorts
      .map((e) => {
        const s = shipByGrade(e.grade);
        if (e.lost) return `<span><b>${esc(e.name)}</b>, ${s.name}: sunk</span><span class="bad">A shipwright can raise her for ${raiseFee(e.grade)} coin</span>`;
        const hull = escortHull(e);
        const hurt = breaksOff(hull, s.hull);
        return `<span><b>${esc(e.name)}</b>, ${s.name}, ${s.guns} guns a side: hull ${hull} of ${s.hull}</span><span class="${hurt ? 'bad' : 'ok'}">${hurt ? 'Patching up' : 'Ready to fight'}</span>`;
      })
      .join('')}</div>` : ''}
    <h2>What she needs</h2>
    ${needs.length ? `<div class="needs">${needRows}</div><p>${missing ? `Short ${missing} hand${missing > 1 ? 's' : ''}: ${Math.round((1 - 0.9 ** missing) * 100)}% slower and slow to answer the helm. Hire in a tavern.` : 'Fully crewed. She sails as she should.'}</p>` : '<p class="dim">A small boat: she needs nobody but you.</p>'}
    <button class="close">Close (C)</button>
  </div>`;
  wrap.addEventListener('pointerdown', (e) => {
    if (e.target === wrap) closeRoster();
  });
  wrap.querySelector('.close')!.addEventListener('click', () => closeRoster());
  document.body.append(wrap);
  open = wrap;
  onKey = (e) => {
    // The game underneath must not hear the keys: no rowing, fishing or throwing back while you read.
    if (e.code !== 'KeyM' && e.code !== 'KeyV') e.stopPropagation();
    if (e.code === 'Escape' || e.code === 'KeyC') {
      e.preventDefault();
      closeRoster();
    }
  };
  window.setTimeout(() => onKey && window.addEventListener('keydown', onKey, true), 0);
  audio.sfx('select');
}
