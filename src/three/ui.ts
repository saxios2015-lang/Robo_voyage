// HTML panels for talking and shopping: a speech box and a keyboard-friendly menu.
// Styled to match the HUD (chunky outlines, rounded corners).

import { audio } from './audio';

const CSS = `
.say { position: fixed; left: 50%; bottom: 26px; transform: translateX(-50%); max-width: min(640px, 90vw); background: rgba(12,20,30,0.72); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); color: #f3f1ea; border: 1px solid rgba(255,255,255,0.18); border-radius: 10px; padding: 12px 18px; font: 15px/1.45 "Segoe UI", "Helvetica Neue", Arial, sans-serif; box-shadow: 0 8px 28px rgba(0,0,0,0.3); opacity: 0; transition: opacity 0.3s; pointer-events: none; }
.say.show { opacity: 1; }
.say b { color: #f0cf7a; font-weight: 600; }
.prompt { position: fixed; transform: translate(-50%, -100%); background: rgba(12,20,30,0.72); backdrop-filter: blur(6px); color: #fff; font: 600 12px "Segoe UI", Arial, sans-serif; letter-spacing: 0.04em; padding: 5px 10px; border-radius: 6px; border: 1px solid rgba(255,255,255,0.2); white-space: nowrap; pointer-events: auto; cursor: pointer; display: none; }
.prompt kbd { background: #f3f1ea; color: #14202c; border-radius: 3px; padding: 0 5px; margin-right: 5px; font: inherit; }
.menu-wrap { position: fixed; inset: 0; display: flex; align-items: center; justify-content: center; background: rgba(5,12,20,0.35); font-family: "Segoe UI", "Helvetica Neue", Arial, sans-serif; }
.menu { width: min(560px, 92vw); max-height: 86vh; overflow: auto; background: rgba(14,22,32,0.82); backdrop-filter: blur(10px); -webkit-backdrop-filter: blur(10px); color: #f3f1ea; border: 1px solid rgba(255,255,255,0.18); border-radius: 12px; box-shadow: 0 16px 48px rgba(0,0,0,0.45); padding: 18px 20px; }
.menu h2 { margin: 0 0 2px; font: 400 26px Georgia, "Times New Roman", serif; letter-spacing: 0.04em; }
.menu .sub { margin: 0 0 12px; font-size: 13px; opacity: 0.75; font-style: italic; font-family: Georgia, serif; }
.menu .coins { float: right; font-weight: 600; font-size: 15px; }
.menu .coins i { display: inline-block; width: 12px; height: 12px; border-radius: 50%; background: radial-gradient(circle at 35% 35%, #fff1b0, #d4a52c 60%, #8f6b16); vertical-align: -1px; margin-right: 6px; }
.menu .item { display: flex; align-items: center; gap: 12px; padding: 10px 12px; margin: 6px 0; border: 1px solid rgba(255,255,255,0.12); border-radius: 8px; background: rgba(255,255,255,0.04); cursor: pointer; transition: background 0.15s; }
.menu .item.sel { background: rgba(255,255,255,0.14); border-color: rgba(255,255,255,0.35); }
.menu .item.off { opacity: 0.45; cursor: default; }
.menu .item .icon { flex: 0 0 auto; }
.menu .item .txt { flex: 1; }
.menu .item .t { font-weight: 600; font-size: 15px; }
.menu .item .d { font-size: 12px; opacity: 0.75; margin-top: 2px; }
.menu .item .p { font-weight: 600; font-size: 15px; white-space: nowrap; color: #f0cf7a; }
.menu .msg { min-height: 20px; margin-top: 10px; font-size: 14px; color: #f0cf7a; }
.menu .keys { margin-top: 4px; font-size: 11px; opacity: 0.5; letter-spacing: 0.04em; }
`;

let styled = false;
function style(): void {
  if (styled) return;
  styled = true;
  const el = document.createElement('style');
  el.textContent = CSS;
  document.head.append(el);
}

export class SpeechBox {
  private el: HTMLDivElement;
  private timer = 0;
  constructor() {
    style();
    this.el = document.createElement('div');
    this.el.className = 'say';
    document.body.append(this.el);
  }
  say(html: string, ms = 3400): void {
    this.el.innerHTML = html;
    this.el.classList.add('show');
    clearTimeout(this.timer);
    this.timer = window.setTimeout(() => this.el.classList.remove('show'), ms);
  }
  hide(): void {
    this.el.classList.remove('show');
  }
}

/** A floating "E: talk" tag placed over a point on screen. Clicking it acts too. */
export class Prompt {
  readonly el: HTMLDivElement;
  onClick: (() => void) | null = null;
  constructor() {
    style();
    this.el = document.createElement('div');
    this.el.className = 'prompt';
    this.el.addEventListener('pointerdown', (e) => {
      e.stopPropagation();
      this.onClick?.();
    });
    document.body.append(this.el);
  }
  show(x: number, y: number, html: string): void {
    this.el.style.display = 'block';
    this.el.style.left = `${x}px`;
    this.el.style.top = `${y}px`;
    if (this.el.innerHTML !== html) this.el.innerHTML = html;
  }
  hide(): void {
    this.el.style.display = 'none';
  }
}

export interface MenuItem {
  title: string;
  detail?: string;
  price?: string;
  icon?: string; // inline SVG or HTML
  disabled?: boolean;
  /** Return a message to show, or 'close' to close the menu. */
  pick: () => string | void;
}

export interface MenuSpec {
  title: string;
  sub?: string;
  coin: () => number;
  items: () => MenuItem[];
  onClose: () => void;
}

/** A modal menu. Up/Down or W/S to move, Enter/Space/E to pick, Esc to close. */
export class Menu {
  private wrap: HTMLDivElement;
  private sel = 0;
  private items: MenuItem[] = [];
  private msg = '';
  private onKey: (e: KeyboardEvent) => void;

  constructor(private spec: MenuSpec) {
    style();
    this.wrap = document.createElement('div');
    this.wrap.className = 'menu-wrap';
    this.wrap.addEventListener('pointerdown', (e) => {
      if (e.target === this.wrap) this.close();
    });
    document.body.append(this.wrap);
    this.onKey = (e) => {
      e.stopPropagation();
      if (e.code === 'Escape') this.close();
      else if (e.code === 'ArrowDown' || e.code === 'KeyS') this.move(1);
      else if (e.code === 'ArrowUp' || e.code === 'KeyW') this.move(-1);
      else if (e.code === 'Enter' || e.code === 'Space' || e.code === 'KeyE') this.choose(this.sel);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', this.onKey, true);
    audio.sfx('click');
    this.render();
  }

  private move(d: number): void {
    const n = this.items.length;
    if (!n) return;
    audio.sfx('click');
    this.sel = (this.sel + d + n) % n;
    this.render();
  }

  private choose(i: number): void {
    const it = this.items[i];
    if (!it || it.disabled) return;
    audio.sfx('select');
    const r = it.pick();
    if (r === 'close') return this.close();
    this.msg = r ?? '';
    this.render();
  }

  render(): void {
    this.items = this.spec.items();
    this.sel = Math.min(this.sel, Math.max(0, this.items.length - 1));
    const s = this.spec;
    this.wrap.innerHTML = `<div class="menu">
      <span class="coins"><i></i>${s.coin()}</span>
      <h2>${s.title}</h2>${s.sub ? `<p class="sub">${s.sub}</p>` : ''}
      ${this.items
        .map(
          (it, i) => `<div class="item${i === this.sel ? ' sel' : ''}${it.disabled ? ' off' : ''}" data-i="${i}">
            ${it.icon ? `<div class="icon">${it.icon}</div>` : ''}
            <div class="txt"><div class="t">${it.title}</div>${it.detail ? `<div class="d">${it.detail}</div>` : ''}</div>
            ${it.price ? `<div class="p">${it.price}</div>` : ''}
          </div>`,
        )
        .join('')}
      <div class="msg">${this.msg}</div>
      <div class="keys">Up/Down to choose, Enter to pick, Esc to leave</div>
    </div>`;
    this.wrap.querySelectorAll<HTMLElement>('.item').forEach((el) => {
      el.addEventListener('pointerenter', () => {
        this.sel = Number(el.dataset.i);
        this.wrap.querySelectorAll('.item').forEach((o) => o.classList.toggle('sel', o === el));
      });
      el.addEventListener('click', () => this.choose(Number(el.dataset.i)));
    });
  }

  close(): void {
    window.removeEventListener('keydown', this.onKey, true);
    this.wrap.remove();
    this.spec.onClose();
  }
}
