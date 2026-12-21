import { quality } from './quality';

// The frame rate counter: a small tag at the bottom of the screen, off until asked for.
// V switches it, and so do buttons on the title screen and in the captain's log, which
// phones can reach.

const KEY = 'rowboat-fps';
const CSS = `
.fps { position: fixed; left: 50%; bottom: calc(3px + env(safe-area-inset-bottom)); transform: translateX(-50%); z-index: 450; padding: 2px 8px; border-radius: 6px; background: rgba(12,20,30,0.6); color: #f3f1ea; font: 600 11px/1.3 "Segoe UI", "Helvetica Neue", Arial, sans-serif; font-variant-numeric: tabular-nums; white-space: nowrap; pointer-events: none; }
.screen button.fps-toggle { font-size: 12px; font-weight: 500; letter-spacing: 0.05em; text-transform: none; padding: 6px 14px; border-color: rgba(255,255,255,0.3); }
`;

let on = localStorage.getItem(KEY) === '1';
let tag: HTMLDivElement | null = null;
let since = 0;
let frames = 0;

function show(): void {
  if (!on) {
    tag?.remove();
    tag = null;
    return;
  }
  tag = document.createElement('div');
  tag.className = 'fps';
  tag.textContent = '-- fps';
  document.body.append(tag);
  since = frames = 0;
}

const label = () => (on ? 'Hide frame rate' : 'Show frame rate');

function toggle(): void {
  on = !on;
  localStorage.setItem(KEY, on ? '1' : '0');
  show();
  for (const b of document.querySelectorAll('.fps-toggle')) b.textContent = label();
}

/** A button that shows or hides the counter. */
export function fpsButton(): HTMLButtonElement {
  const b = document.createElement('button');
  b.className = 'fps-toggle';
  b.textContent = label();
  b.addEventListener('click', () => {
    toggle();
    b.blur();
  });
  return b;
}

/** Call once per drawn frame, with the time in ms. */
export function countFrame(now: number): void {
  if (!tag) return;
  if (!since) {
    since = now;
    return;
  }
  frames++;
  if (now - since < 500) return;
  tag.textContent = `${Math.round((frames * 1000) / (now - since))} fps · ${quality.detail.name} detail`;
  since = now;
  frames = 0;
}

export function installFps(): void {
  const st = document.createElement('style');
  st.textContent = CSS;
  document.head.append(st);
  window.addEventListener('keydown', (e) => {
    if (e.code === 'KeyV' && !e.repeat && !e.metaKey && !e.ctrlKey && !(e.target instanceof HTMLInputElement)) toggle();
  });
  show();
}
