// Phone and tablet layout. On a touch screen the keyboard help panels are hidden,
// the HUD shrinks into a slim strip along the top, the chart gets smaller, and the
// keyboard-only actions (fish, throw back, brace, menu) get their own touch buttons.
// A narrow desktop window gets the compact layout too, but keeps its key help.

/** True on a phone or tablet (no hover, coarse pointer, or touch points). */
export const isTouch =
  typeof window !== 'undefined' &&
  (window.matchMedia?.('(pointer: coarse)').matches || 'ontouchstart' in window || navigator.maxTouchPoints > 0);

/** Narrow or short screen: use the compact HUD. */
export function isCompact(): boolean {
  return isTouch || window.innerWidth < 760 || window.innerHeight < 520;
}

/**
 * The camera's vertical field of view for this screen shape. A portrait phone sees
 * very little sea side to side at 50 degrees, so widen it as the screen narrows.
 */
export function baseFov(): number {
  const aspect = window.innerWidth / Math.max(1, window.innerHeight);
  if (aspect >= 1) return 50;
  return Math.min(72, 50 + (1 - aspect) * 45);
}

const CSS = `
html.compact #hud .stats { left: calc(8px + env(safe-area-inset-left)); top: calc(54px + env(safe-area-inset-top)); width: 132px; padding: 6px 9px; border-radius: 8px; }
html.compact #hud .row { margin: 3px 0; gap: 6px; font-size: 9px; letter-spacing: 0.8px; }
html.compact #hud .row .name { width: 40px; }
html.compact #hud .row .extra { display: none; }
html.compact #hud .plank { width: 12px; height: 6px; }
html.compact #hud .planks { gap: 3px; flex-wrap: wrap; }
html.compact #hud .coin-n, html.compact #hud .hold-n, html.compact #hud .knots-n, html.compact #hud .speed-n { font-size: 11px; }
html.compact #hud .dist { left: calc(8px + env(safe-area-inset-left)); right: calc(8px + env(safe-area-inset-right)); top: calc(8px + env(safe-area-inset-top)); width: auto; transform: none; padding: 6px 10px; border-radius: 8px; }
html.compact #hud .dist .label { font-size: 9px; letter-spacing: 0.8px; margin-bottom: 4px; gap: 8px; }
html.compact #hud .dist .label span { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
html.compact #hud .dist .quest { margin: 2px 0 -2px; font-size: 10px; line-height: 11px; }
html.compact #hud .banner { top: 36%; font-size: clamp(18px, 5.5vw, 30px); }
html.compact #hud .hint { bottom: auto; top: calc(200px + env(safe-area-inset-top)); width: min(320px, 82vw); font-size: 12px; padding: 6px 12px; }
html.compact #hud .warn { bottom: calc(196px + env(safe-area-inset-bottom)); font-size: 13px; white-space: nowrap; }
html.compact #chart { right: calc(8px + env(safe-area-inset-right)); top: calc(50px + env(safe-area-inset-top)); width: 118px; height: 136px; }
html.compact #chart canvas { width: 118px; height: 118px; }
html.compact #chart .lbl { font-size: 10px; margin-top: 0; white-space: nowrap; }
html.compact .audio-toggle { top: calc(160px + env(safe-area-inset-top)); right: auto; left: calc(8px + env(safe-area-inset-left)); width: 32px; height: 32px; }
html.compact .audio-toggle svg { width: 16px; height: 16px; }
html.compact .say { bottom: calc(126px + env(safe-area-inset-bottom)); font-size: 14px; padding: 9px 14px; }
html.compact .isle-hud .stats { left: calc(8px + env(safe-area-inset-left)); top: calc(8px + env(safe-area-inset-top)); gap: 12px; padding: 6px 10px; font-size: 9px; letter-spacing: 0.8px; }
html.compact .isle-hud .stats b { font-size: 12px; }
html.compact .isle-hud .name { right: calc(8px + env(safe-area-inset-right)); top: calc(8px + env(safe-area-inset-top)); font-size: 14px; padding: 6px 10px; }
html.compact .isle-hud .arrive { font-size: clamp(22px, 7vw, 40px); }
html.compact .shift { top: calc(50px + env(safe-area-inset-top)); gap: 14px; padding: 6px 12px; font-size: 10px; }
html.compact .shift b { font-size: 15px; }
html.compact .menu { padding: 14px 14px; }
html.compact .menu h2 { font-size: 21px; }
html.compact .screen { padding: calc(6vh + env(safe-area-inset-top)) 0 calc(7vh + env(safe-area-inset-bottom)); }
html.compact .screen .story { font-size: 15px; }
html.compact .fish { right: auto; left: 50%; transform: translateX(-50%); bottom: calc(196px + env(safe-area-inset-bottom)); }

/* Keyboard help is no use without a keyboard. */
html.touch .controls, html.touch .menu .keys { display: none; }
html.touch .prompt { font-size: 14px; padding: 8px 14px; }
html.touch .prompt kbd { display: none; }

/* Touch buttons: the two big oars sit in the bottom corners, the rest stack above them, clear of the boat. */
#hud .oar { width: 84px; height: 84px; bottom: calc(18px + env(safe-area-inset-bottom)); font-size: 11px; }
#hud .oar.l { left: calc(14px + env(safe-area-inset-left)); }
#hud .oar.r { right: calc(14px + env(safe-area-inset-right)); }
#hud .oar.b { left: auto; transform: none; right: calc(24px + env(safe-area-inset-right)); bottom: calc(114px + env(safe-area-inset-bottom)); width: 64px; height: 64px; font-size: 10px; }
.tbtn { position: absolute; display: none; align-items: center; justify-content: center; width: 58px; height: 58px; border-radius: 50%; background: rgba(12,20,30,0.38); border: 1px solid rgba(255,255,255,0.3); color: #f3f1ea; font: 600 10px "Segoe UI", "Helvetica Neue", Arial, sans-serif; letter-spacing: 1px; text-transform: uppercase; text-align: center; line-height: 1.2; pointer-events: auto; touch-action: none; user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; backdrop-filter: blur(4px); -webkit-backdrop-filter: blur(4px); }
.tbtn.press { background: rgba(255,255,255,0.25); }
html.touch .tbtn { display: flex; }
html.touch .tbtn.idle { display: none; }
#hud .tbtn.fishb { left: calc(27px + env(safe-area-inset-left)); bottom: calc(114px + env(safe-area-inset-bottom)); width: 64px; height: 64px; }
#hud .tbtn.throwb { left: calc(33px + env(safe-area-inset-left)); bottom: calc(190px + env(safe-area-inset-bottom)); width: 52px; height: 52px; font-size: 9px; }
#hud .tbtn.logb, .isle-hud .tbtn.logb { right: calc(14px + env(safe-area-inset-right)); top: calc(250px + env(safe-area-inset-top)); width: 44px; height: 44px; font-size: 10px; }
#hud .tbtn.crewb, .isle-hud .tbtn.crewb { right: calc(14px + env(safe-area-inset-right)); top: calc(300px + env(safe-area-inset-top)); width: 44px; height: 44px; font-size: 10px; }
/* MENU (save, exit) sits in the gap between the stats and the chart. */
#hud .tbtn.menub { left: calc(160px + env(safe-area-inset-left)); top: calc(56px + env(safe-area-inset-top)); width: 44px; height: 44px; font-size: 10px; }
#hud .tbtn.harpb { right: calc(24px + env(safe-area-inset-right)); bottom: calc(150px + env(safe-area-inset-bottom)); width: 66px; height: 66px; font-size: 10px; background: rgba(40,90,60,0.85); }
#hud .tbtn.patchb { left: calc(33px + env(safe-area-inset-left)); bottom: calc(254px + env(safe-area-inset-bottom)); width: 52px; height: 52px; background: rgba(120,84,40,0.85); }
#hud .tbtn.haulb { left: calc(100px + env(safe-area-inset-left)); bottom: calc(150px + env(safe-area-inset-bottom)); width: 64px; height: 64px; background: rgba(170,40,25,0.85); }
/* Let the sails down or up, and fire the guns (brighter with a pirate in range). */
html.touch #hud .tbtn.sailb, html.touch #hud .tbtn.fireb { display: none; }
html.touch #hud.sails .tbtn.sailb { display: flex; }
#hud.sails .tbtn.harpb { right: calc(108px + env(safe-area-inset-right)); }
html.touch #hud.ship.armed .tbtn.fireb { display: flex; }
#hud .tbtn.sailb { right: calc(30px + env(safe-area-inset-right)); bottom: calc(190px + env(safe-area-inset-bottom)); width: 52px; height: 52px; font-size: 9px; }
#hud .tbtn.fireb { left: 50%; transform: translateX(-50%); bottom: calc(24px + env(safe-area-inset-bottom)); width: 78px; height: 78px; font-size: 13px; background: rgba(120,58,36,0.72); }
#hud .tbtn.fireb.on { background: rgba(176,60,20,0.88); }
#hud .tbtn.fireb.loading { background: rgba(60,60,66,0.7); opacity: 0.65; }
#hud.ship .oar { font-size: 10px; }
html.compact #hud.ship .plank { width: 8px; height: 5px; }
html.compact #hud.ship .planks { gap: 2px; }
html.compact #hud.ship .planks.many .plank { width: 6px; height: 4px; }
@media (orientation: portrait) {
  html.compact.on-ship .audio-toggle { top: calc(222px + env(safe-area-inset-top)); }
  html.compact #hud.ship .hint { top: calc(262px + env(safe-area-inset-top)); width: min(290px, 66vw); left: 42%; }
}
html.compact #hud .sail-t { font-size: 10px; }
.isle-hud .tbtn.throwb { left: calc(14px + env(safe-area-inset-left)); bottom: calc(18px + env(safe-area-inset-bottom)); }
.isle-hud .tbtn.ballb { left: calc(14px + env(safe-area-inset-left)); bottom: calc(86px + env(safe-area-inset-bottom)); background: rgba(176,102,46,0.8); }
.isle-hud .tbtn.treatb { left: calc(14px + env(safe-area-inset-left)); bottom: calc(154px + env(safe-area-inset-bottom)); background: rgba(150,80,40,0.8); }
#hud .tbtn.treatb { right: calc(14px + env(safe-area-inset-right)); top: calc(350px + env(safe-area-inset-top)); width: 44px; height: 44px; font-size: 9px; background: rgba(150,80,40,0.8); }
/* No crew yet, so no CREW button: TREAT takes its place. */
#hud .tbtn.crewb.idle ~ .treatb { top: calc(300px + env(safe-area-inset-top)); }
.isle-hud .tbtn.menub { right: calc(14px + env(safe-area-inset-right)); bottom: calc(18px + env(safe-area-inset-bottom)); }
.fish .tbtn { width: 62px; height: 62px; right: 10px; bottom: 10px; z-index: 2; }
.fish .tbtn.closeb { width: 30px; height: 30px; top: 6px; right: 6px; bottom: auto; font-size: 14px; letter-spacing: 0; }
html.touch .fish .title { padding: 0 36px; }

/* A phone on its side is short: line the small buttons up beside the oars instead of above them. */
@media (orientation: landscape) and (max-height: 520px) {
  #hud .tbtn.fishb { left: calc(108px + env(safe-area-inset-left)); bottom: calc(18px + env(safe-area-inset-bottom)); width: 56px; height: 56px; }
  #hud .tbtn.throwb { left: calc(172px + env(safe-area-inset-left)); bottom: calc(18px + env(safe-area-inset-bottom)); }
  #hud .oar.b { right: calc(108px + env(safe-area-inset-right)); bottom: calc(18px + env(safe-area-inset-bottom)); width: 56px; height: 56px; }
  #hud .tbtn.sailb { right: calc(172px + env(safe-area-inset-right)); bottom: calc(18px + env(safe-area-inset-bottom)); }
  html.compact #hud .hint { top: calc(50px + env(safe-area-inset-top)); }
  html.compact #hud.ship .tbtn.logb, html.compact #hud.ship .tbtn.crewb, html.compact #hud.ship .tbtn.treatb { top: calc(186px + env(safe-area-inset-top)); }
  /* Tight enough that the longest list of gauges (a ship with guns) ends above the buttons. */
  html.compact #hud .stats { padding: 3px 9px; }
  html.compact #hud .stats .row { margin: 1px 0; }
  /* Log under the stats, haul above FISH, harpoon above BURST: clear of the oars and the chart. */
  html.compact #hud:not(.cave-hud) .tbtn.logb { left: calc(10px + env(safe-area-inset-left)); right: auto; top: calc(196px + env(safe-area-inset-top)); width: 42px; height: 42px; }
  html.compact #hud:not(.cave-hud) .tbtn.crewb { left: calc(58px + env(safe-area-inset-left)); right: auto; top: calc(196px + env(safe-area-inset-top)); width: 42px; height: 42px; }
  html.compact #hud .tbtn.haulb { left: calc(156px + env(safe-area-inset-left)); bottom: calc(86px + env(safe-area-inset-bottom)); width: 62px; height: 62px; font-size: 11px; }
  html.compact #hud .tbtn.patchb { left: calc(226px + env(safe-area-inset-left)); bottom: calc(86px + env(safe-area-inset-bottom)); }
  html.compact #hud .tbtn.harpb { right: calc(118px + env(safe-area-inset-right)); bottom: calc(86px + env(safe-area-inset-bottom)); width: 62px; height: 62px; }
  /* On the island: LOG sits above MENU in the bottom-right corner. */
  html.compact .isle-hud .tbtn.logb { top: auto; bottom: calc(84px + env(safe-area-inset-bottom)); right: calc(21px + env(safe-area-inset-right)); }
  html.compact .isle-hud .tbtn.ballb { left: calc(84px + env(safe-area-inset-left)); bottom: calc(18px + env(safe-area-inset-bottom)); }
  html.compact .isle-hud .tbtn.treatb { left: calc(154px + env(safe-area-inset-left)); bottom: calc(18px + env(safe-area-inset-bottom)); }
  html.compact #hud:not(.cave-hud) .tbtn.treatb { left: calc(106px + env(safe-area-inset-left)); right: auto; top: calc(196px + env(safe-area-inset-top)); width: 42px; height: 42px; }
  html.compact #hud:not(.cave-hud) .tbtn.crewb.idle ~ .treatb { left: calc(58px + env(safe-area-inset-left)); top: calc(196px + env(safe-area-inset-top)); }
  html.compact .isle-hud .tbtn.crewb { top: auto; bottom: calc(134px + env(safe-area-inset-bottom)); right: calc(21px + env(safe-area-inset-right)); }
  /* Messages wrap between the gauges and the chart instead of running under them. */
  html.compact #hud .banner { left: calc(50% + 26px); width: calc(100vw - 340px); font-size: 20px; }
  html.compact #hud .warn { bottom: calc(110px + env(safe-area-inset-bottom)); }
  html.compact #chart { width: 100px; height: 116px; }
  html.compact #chart canvas { width: 100px; height: 100px; }
  html.compact .audio-toggle { top: calc(54px + env(safe-area-inset-top)); left: calc(164px + env(safe-area-inset-left)); }
  #hud:not(.cave-hud) .tbtn.menub { top: calc(94px + env(safe-area-inset-top)); }
  html.compact .fish { bottom: 8px; }
  html.compact .say { bottom: calc(90px + env(safe-area-inset-bottom)); }
}
`;

let installed = false;

/** Add the mobile styles and the html.touch / html.compact classes. Safe to call more than once. */
export function installMobile(): void {
  if (installed) return;
  installed = true;
  const st = document.createElement('style');
  st.id = 'mobile-css';
  st.textContent = CSS;
  // Last in <head> wins ties, but every rule here is more specific anyway.
  document.head.append(st);
  const root = document.documentElement;
  root.classList.toggle('touch', isTouch);
  const fit = () => root.classList.toggle('compact', isCompact());
  fit();
  window.addEventListener('resize', fit);
  // Keep a long press from opening the iOS callout or selecting text, and stop double-tap zoom.
  if (isTouch) {
    document.addEventListener('contextmenu', (e) => e.preventDefault());
    document.addEventListener('dblclick', (e) => e.preventDefault(), { passive: false });
  }
}

/**
 * A round touch button that presses a key: down on touch, up on release. The game's
 * keyboard handlers do the rest, so touch and keys always behave the same.
 */
export function keyButton(code: string, label: string, cls: string): HTMLDivElement {
  const el = document.createElement('div');
  el.className = `tbtn ${cls}`;
  el.dataset.key = code;
  el.innerHTML = label;
  let down = false;
  const key = (type: 'keydown' | 'keyup') => window.dispatchEvent(new KeyboardEvent(type, { code, key: code, bubbles: true }));
  el.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (down) return;
    down = true;
    el.classList.add('press');
    key('keydown');
  });
  const up = (e: Event) => {
    e.stopPropagation();
    if (!down) return;
    down = false;
    el.classList.remove('press');
    key('keyup');
  };
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) el.addEventListener(ev, up);
  // No click after the tap: it would land on whatever menu line just opened under the finger.
  el.addEventListener('touchend', (e) => e.preventDefault(), { passive: false });
  return el;
}
