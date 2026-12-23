// HTML panels for talking and shopping: a speech box and a keyboard-friendly menu.
// Styled to match the HUD (chunky outlines, rounded corners).

import { audio } from './audio';

const CSS = `
.say { position: fixed; left: 50%; bottom: 26px; transform: translateX(-50%); max-width: min(640px, 90vw); background: rgba(12,20,30,0.72); backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); color: #f3f1ea; border: 1px solid rgba(255,255,255,0.18); border-radius: 10px; padding: 12px 18px; font: 15px/1.45 "Segoe UI", "Helvetica Neue", Arial, sans-serif; box-shadow: 0 8px 28px rgba(0,0,0,0.3); opacity: 0; transition: opacity 0.3s; pointer-events: none; }
.say.show { opacity: 1; }
.say b { color: #f0cf7a; font-weight: 600; }
.prompt { position: fixed; transform: translate(-50%, -100%); background: rgba(12,20,30,0.72); backdrop-filter: blur(6px); color: #fff; font: 600 12px "Segoe UI", Arial, sans-serif; letter-spacing: 0.04em; padding: 5px 10px; border-radius: 6px; border: 1px solid rgba(255,255,255,0.2); white-space: nowrap; pointer-events: auto; cursor: pointer; display: none; }
.prompt kbd { background: #f3f1ea; color: #14202c; border-radius: 3px; padding: 0 5px; margin-right: 5px; font: inherit; }
.menu-wrap { position: fixed; inset: 0; z-index: 60; display: flex; align-items: center; justify-content: center; background: rgba(5,12,20,0.35); font-family: "Segoe UI", "Helvetica Neue", Arial, sans-serif; }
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
.menu .item .p { text-align: right; font-weight: 600; font-size: 15px; white-space: nowrap; color: #f0cf7a; }
.menu .msg { min-height: 20px; margin-top: 10px; font-size: 14px; color: #f0cf7a; }
.menu .keys { margin-top: 4px; font-size: 11px; opacity: 0.5; letter-spacing: 0.04em; }
.menu .pn { font-size: 11px; opacity: 0.8; margin-top: 2px; text-align: right; white-space: nowrap; }
.menu .item.armed { border-color: #d9705a; background: rgba(200,70,50,0.22); }
.menu .item.armed .p { color: #ffb3a0; }
.menu .item.multi.armed .d { font-size: 14px; opacity: 1; color: #ffb3a0; }
.menu .item.multi { cursor: default; }
.menu .acts { display: flex; gap: 6px; }
.menu .acts button { min-height: 36px; padding: 6px 12px; border: 1px solid rgba(255,255,255,0.25); border-radius: 7px; background: rgba(255,255,255,0.08); color: inherit; font: 600 13px "Segoe UI", "Helvetica Neue", Arial, sans-serif; white-space: nowrap; cursor: pointer; }
.menu .acts button:hover:not(:disabled), .menu .item.sel .acts button.on { border-color: #f0cf7a; }
.menu .acts button:disabled { opacity: 0.4; cursor: default; }
.menu .sect { display: flex; align-items: baseline; flex-wrap: wrap; gap: 2px 10px; margin: 18px 2px 6px; }
.menu .sect:first-child { margin-top: 4px; }
.menu .sect b { font: 400 18px Georgia, "Times New Roman", serif; letter-spacing: 0.03em; }
.menu .sect .badge { font-size: 11px; font-weight: 700; padding: 2px 8px; border-radius: 9px; background: rgba(255,255,255,0.14); }
.menu .sect .badge.want { background: #f0cf7a; color: #2a1e08; }
.menu .sect .sn { flex: 1 0 100%; font-size: 12px; opacity: 0.75; }
/* A menu with tabs keeps its head and foot in place and scrolls only the list between them. */
.menu.tabbed { display: flex; flex-direction: column; box-sizing: border-box; width: min(600px, 94vw); height: min(680px, 88vh); height: min(680px, 88dvh); overflow: hidden; background: rgba(14,22,32,0.92); }
.menu.tabbed .top { display: flex; align-items: center; gap: 14px; }
.menu.tabbed .top h2 { flex: 1; }
.menu.tabbed .x { width: 36px; height: 36px; margin: -4px -6px -4px 0; border: 0; border-radius: 8px; background: rgba(255,255,255,0.1); color: inherit; font: 20px/1 Arial, sans-serif; cursor: pointer; }
.menu.tabbed .sub { margin-bottom: 8px; }
.menu .quick { display: flex; gap: 8px; }
.menu .quick .item { flex: 1; margin: 4px 0; padding: 8px 12px; border-color: rgba(240,207,122,0.45); }
.menu .quick .item.sel { border-color: #f0cf7a; }
.menu .tabs { display: flex; gap: 4px; margin-top: 8px; border-bottom: 1px solid rgba(255,255,255,0.2); }
.menu .tabs button { flex: 1; min-height: 40px; padding: 6px 4px; border: 0; border-bottom: 3px solid transparent; background: none; color: inherit; font: 600 14px "Segoe UI", "Helvetica Neue", Arial, sans-serif; opacity: 0.7; cursor: pointer; }
.menu .tabs button.on { opacity: 1; border-bottom-color: #f0cf7a; }
.menu .body { flex: 1; min-height: 0; overflow: auto; overscroll-behavior: contain; padding: 8px 6px 8px 0; }
.menu .note { margin: 2px 0 10px; padding: 8px 12px; border-radius: 8px; background: rgba(240,207,122,0.12); font-size: 13px; line-height: 1.4; }
.menu .note b { color: #f0cf7a; }
.menu.tabbed .msg { flex: 0 0 auto; margin-top: 0; padding-top: 8px; border-top: 1px solid rgba(255,255,255,0.2); max-height: 24vh; overflow: auto; }
.menu.tabbed .msg:empty { display: none; }
@media (max-width: 480px) {
  .menu .item.multi { flex-wrap: wrap; }
  .menu .item.multi .txt { flex: 1 1 60%; }
  .menu .acts { flex: 1 0 100%; }
  .menu .acts button { flex: 1; }
  .menu .quick .item { flex-direction: column; align-items: flex-start; gap: 2px; padding: 7px 10px; }
  .menu .quick .t { font-size: 13px; }
  .menu .quick .d { display: none; }
  .menu .quick .pr { display: flex; gap: 8px; align-items: baseline; }
}
@media (max-height: 520px) {
  .menu.tabbed { width: min(760px, 94vw); height: 94vh; height: 94dvh; }
  .menu.tabbed .sub, .menu .quick .d { display: none; }
  .menu.tabbed .bar { display: flex; gap: 12px; align-items: center; }
  .menu.tabbed .bar > * { flex: 1; margin-top: 0; }
  .menu .quick .item { padding: 5px 8px; gap: 6px; }
  .menu .quick .t, .menu .quick .p, .menu .tabs button { font-size: 12px; }
}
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
  /** A small line under the price. */
  priceNote?: string;
  /** Items next to each other with the same section title share one heading. */
  section?: MenuSection;
  /** In a tabbed menu: pinned above the tabs, so it's there whichever tab is open. */
  quick?: boolean;
  /** Ask before doing it: the first pick shows this in place of the price, a second one goes ahead. */
  confirm?: string;
  /** Ask before doing it, with a yes and a no button: the first pick shows the question in place of the detail. */
  ask?: Question;
  /** Buttons on the row, in place of picking the row itself. Left/Right move between them. */
  actions?: MenuAction[];
  /** Return a message to show, or 'close' to close the menu. */
  pick?: () => string | void;
}

export interface Question {
  question: string;
  yes: string;
  no: string;
}

export interface MenuAction {
  label: string;
  disabled?: boolean;
  /** Ask this first, with a yes and a no button. */
  confirm?: Question;
  pick: () => string | void;
}

export interface MenuSection {
  title: string;
  note?: string;
  badge?: string;
  /** Light the badge up: this is what the player is looking for. */
  want?: boolean;
}

export interface MenuTab {
  id: string;
  label: string;
  /** Advice at the top of the tab's list. */
  note?: string;
}

export interface MenuSpec {
  title: string;
  sub?: string;
  coin: () => number;
  /** `tab`: the id of the open tab, or '' in a menu without tabs. */
  items: (tab: string) => MenuItem[];
  tabs?: () => MenuTab[];
  /** The tab to open on; the first if left out. */
  tab?: string;
  onClose: () => void;
}

/** A modal menu. Up/Down or W/S to move, Left/Right or A/D to change tab, Enter/Space/E to pick, Esc to close. */
export class Menu {
  private wrap: HTMLDivElement;
  private sel = 0;
  private items: MenuItem[] = [];
  private msg = '';
  private tab = '';
  /** The item waiting for a second pick (MenuItem.confirm) or a yes or no (MenuItem.ask, MenuAction.confirm), or -1, and which button asked. */
  private armed = -1;
  private asking = 0;
  /** The button the keyboard is on, in a row that has them. */
  private act = 0;
  private onKey: (e: KeyboardEvent) => void;

  constructor(private spec: MenuSpec) {
    style();
    this.tab = spec.tab ?? spec.tabs?.()[0]?.id ?? '';
    this.wrap = document.createElement('div');
    this.wrap.className = 'menu-wrap';
    this.wrap.addEventListener('pointerdown', (e) => {
      if (e.target === this.wrap) this.close();
    });
    document.body.append(this.wrap);
    this.onKey = (e) => {
      e.stopPropagation();
      if (e.code === 'Escape') {
        if (!e.repeat) this.close();
      }
      else if (e.code === 'ArrowDown' || e.code === 'KeyS') this.move(1);
      else if (e.code === 'ArrowUp' || e.code === 'KeyW') this.move(-1);
      else if ((spec.tabs || this.armed >= 0) && (e.code === 'ArrowRight' || e.code === 'KeyD')) this.sideways(1);
      else if ((spec.tabs || this.armed >= 0) && (e.code === 'ArrowLeft' || e.code === 'KeyA')) this.sideways(-1);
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
    this.act = 0;
    this.armed = -1;
    this.render();
    // The first item brings any heading or advice above it back into view too.
    const first = this.items.findIndex((it) => !it.quick);
    if (this.sel <= first) this.scroller().scrollTop = 0;
    else this.wrap.querySelector('.item.sel')?.scrollIntoView({ block: 'nearest' });
  }

  /** Along the row's buttons first, then on to the next tab. */
  private sideways(d: number): void {
    const buttons = this.armed === this.sel ? 2 : this.items[this.sel]?.actions?.length ?? 0;
    if (buttons && this.act + d >= 0 && this.act + d < buttons) {
      audio.sfx('click');
      this.act += d;
      return this.render();
    }
    if (this.spec.tabs) this.turn(d);
  }

  private turn(d: number): void {
    const tabs = this.spec.tabs!();
    const i = tabs.findIndex((t) => t.id === this.tab);
    this.openTab(tabs[(i + d + tabs.length) % tabs.length].id);
  }

  private openTab(id: string): void {
    if (id === this.tab) return;
    audio.sfx('click');
    this.tab = id;
    this.msg = '';
    this.armed = -1;
    this.act = 0;
    this.sel = Math.max(0, this.spec.items(id).findIndex((it) => !it.quick));
    this.render();
    this.scroller().scrollTop = 0;
  }

  private choose(i: number): void {
    const it = this.items[i];
    if (!it || it.disabled) return;
    if (it.actions) return this.press(i, this.act);
    if (it.ask) return this.armed === i ? this.press(i, this.act) : this.arm(i, 0);
    if (it.confirm && this.armed !== i) {
      audio.sfx('click');
      this.armed = i;
      this.msg = '';
      return this.render();
    }
    if (it.pick) this.run(it.pick);
  }

  /** One of the buttons on a row, or the yes (0) or no (1) of the question it asked. */
  private press(i: number, k: number): void {
    const it = this.items[i];
    const actions = it?.actions;
    if (!actions && !it?.ask) return;
    this.sel = i;
    if (this.armed === i) {
      const pick = actions ? actions[this.asking].pick : it.pick;
      this.act = 0;
      if (k === 0 && pick) return this.run(pick);
      audio.sfx('click');
      this.armed = -1;
      return this.render();
    }
    const a = actions?.[k];
    if (!a || a.disabled) return;
    this.act = k;
    if (!a.confirm) return this.run(a.pick);
    this.arm(i, k);
  }

  /** Put the question of row i (or of its button k) in the row, with a yes and a no. */
  private arm(i: number, k: number): void {
    audio.sfx('click');
    this.sel = i;
    this.armed = i;
    this.asking = k;
    this.act = 1; // On "no", so a double press changes nothing.
    this.msg = '';
    this.render();
    // The row grows with the question: keep its buttons in view on a small screen.
    this.wrap.querySelector('.item.armed')?.scrollIntoView({ block: 'nearest' });
  }

  private run(pick: () => string | void): void {
    this.armed = -1;
    audio.sfx('select');
    const r = pick();
    if (r === 'close') return this.close();
    this.msg = r ?? '';
    this.render();
  }

  /** The part that scrolls: the list in a tabbed menu, else the whole panel. */
  private scroller(): HTMLElement {
    return this.wrap.querySelector<HTMLElement>('.body') ?? this.wrap.querySelector<HTMLElement>('.menu')!;
  }

  private itemHtml(it: MenuItem, i: number): string {
    const armed = i === this.armed;
    const price = armed && it.confirm ? it.confirm : it.price;
    const ask = armed ? it.ask ?? it.actions?.[this.asking].confirm : undefined;
    const detail = ask ? ask.question : it.detail;
    const buttons = ask ? [{ label: ask.yes }, { label: ask.no }] : it.actions;
    return `<div class="item${i === this.sel ? ' sel' : ''}${it.disabled ? ' off' : ''}${armed ? ' armed' : ''}${buttons ? ' multi' : ''}" data-i="${i}">
      ${it.icon ? `<div class="icon">${it.icon}</div>` : ''}
      <div class="txt"><div class="t">${it.title}</div>${detail ? `<div class="d">${detail}</div>` : ''}</div>
      ${buttons ? `<div class="acts">${buttons.map((b: { label: string; disabled?: boolean }, k) => `<button data-k="${k}"${b.disabled ? ' disabled' : ''}${i === this.sel && k === this.act ? ' class="on"' : ''}>${b.label}</button>`).join('')}</div>` : ''}
      ${price ? `<div class="pr"><div class="p">${price}</div>${it.priceNote ? `<div class="pn">${it.priceNote}</div>` : ''}</div>` : ''}
    </div>`;
  }

  private listHtml(): string {
    let last: string | undefined;
    return this.items
      .map((it, i) => {
        if (it.quick) return '';
        const s = it.section;
        const head = s && s.title !== last
          ? `<div class="sect"><b>${s.title}</b>${s.badge ? `<span class="badge${s.want ? ' want' : ''}">${s.badge}</span>` : ''}${s.note ? `<span class="sn">${s.note}</span>` : ''}</div>`
          : '';
        last = s?.title;
        return head + this.itemHtml(it, i);
      })
      .join('');
  }

  render(): void {
    // Rebuilding the panel must not throw the reader back to the top of a long list.
    const scroll = this.wrap.firstElementChild ? this.scroller().scrollTop : 0;
    const pinned = this.items.filter((it) => it.quick).length;
    this.items = this.spec.items(this.tab);
    // Pinned items come and go (your first hand, your last): keep the cursor on the row it was on.
    if (pinned || this.msg) this.sel = Math.max(0, this.sel + this.items.filter((it) => it.quick).length - pinned);
    this.sel = Math.min(this.sel, Math.max(0, this.items.length - 1));
    const s = this.spec;
    const coins = `<span class="coins"><i></i>${s.coin()}</span>`;
    const sub = s.sub ? `<p class="sub">${s.sub}</p>` : '';
    const tabs = s.tabs?.();
    if (tabs) {
      const quick = this.items.map((it, i) => (it.quick ? this.itemHtml(it, i) : '')).join('');
      const note = tabs.find((t) => t.id === this.tab)?.note;
      this.wrap.innerHTML = `<div class="menu tabbed">
        <div class="top"><h2>${s.title}</h2>${coins}<button class="x" aria-label="Leave">×</button></div>${sub}
        <div class="bar">
          ${quick ? `<div class="quick">${quick}</div>` : ''}
          <div class="tabs">${tabs.map((t) => `<button data-tab="${t.id}"${t.id === this.tab ? ' class="on"' : ''}>${t.label}</button>`).join('')}</div>
        </div>
        <div class="body">${note ? `<div class="note">${note}</div>` : ''}${this.listHtml()}</div>
        <div class="msg">${this.msg}</div>
        <div class="keys">Left/Right to change ${this.items.some((it) => it.actions) ? 'button or ' : ''}tab, Up/Down to choose, Enter to pick, Esc to leave</div>
      </div>`;
      this.wrap.querySelector('.x')!.addEventListener('click', () => this.close());
      this.wrap.querySelectorAll<HTMLElement>('.tabs button').forEach((b) => b.addEventListener('click', () => this.openTab(b.dataset.tab!)));
    } else {
      this.wrap.innerHTML = `<div class="menu">
        ${coins}
        <h2>${s.title}</h2>${sub}
        ${this.listHtml()}
        <div class="msg">${this.msg}</div>
        <div class="keys">Up/Down to choose, Enter to pick, Esc to leave</div>
      </div>`;
    }
    this.scroller().scrollTop = scroll;
    this.wrap.querySelectorAll<HTMLElement>('.item').forEach((el) => {
      el.addEventListener('pointerenter', () => {
        this.sel = Number(el.dataset.i);
        this.wrap.querySelectorAll('.item').forEach((o) => o.classList.toggle('sel', o === el));
      });
      const buttons = el.querySelectorAll<HTMLElement>('.acts button');
      buttons.forEach((b) => b.addEventListener('click', () => this.press(Number(el.dataset.i), Number(b.dataset.k))));
      if (!buttons.length) el.addEventListener('click', () => this.choose(Number(el.dataset.i)));
    });
  }

  close(): void {
    window.removeEventListener('keydown', this.onKey, true);
    this.wrap.remove();
    this.spec.onClose();
  }
}
