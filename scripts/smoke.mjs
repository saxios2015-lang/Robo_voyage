// Starts the built game in a real browser and fails if anything throws. The type check and the
// build can't catch a crash on load; this does. It also opens every island and every sea leg,
// and rechecks a few bugs that were easy to bring back.
//
//   npm run build && npm run smoke
//
// Uses the Chrome on this machine; set CHROMIUM_PATH to use another browser.
import { readFileSync } from 'node:fs';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const KEY = 'rowboat-voyage-save-v1';
const server = await preview({ preview: { port: 4199, strictPort: true } });
const browser = await chromium.launch({
  ...(process.env.CHROMIUM_PATH ? { executablePath: process.env.CHROMIUM_PATH } : { channel: 'chrome' }),
  args: ['--use-gl=angle', '--use-angle=swiftshader', '--enable-unsafe-swiftshader'],
});
const problems = [];
const check = (ok, what) => {
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${what}`);
  if (!ok) problems.push(what);
};

/** Load the game with this save (null: a first visit). Stops the draw loop: software drawing is slow. */
async function start(save) {
  const page = await browser.newPage({ viewport: { width: 640, height: 360 } });
  page.on('pageerror', (e) => check(false, `no errors: ${e.stack ?? e.message}`));
  await page.addInitScript(([k, s]) => s && localStorage.setItem(k, JSON.stringify(s)), [KEY, save]);
  await page.goto('http://localhost:4199/');
  await page.waitForFunction(() => window.game?.isleMode, null, { timeout: 60000 });
  await page.evaluate(() => {
    game.frame();
    game.renderer.setAnimationLoop(null);
    window.press = (code) => document.body.dispatchEvent(new KeyboardEvent('keydown', { code, bubbles: true }));
    window.wait = (ms) => new Promise((r) => setTimeout(r, ms));
  });
  return page;
}

try {
  const first = await start(null);
  await first.click('.go');
  await first.waitForFunction(() => game.debugState().state === 'sailing');
  check(true, 'a first visit loads and sets sail');
  // Controls that do nothing yet stay off the list, and turn up once they're some use.
  const lists = await first.evaluate(() => {
    const shown = () => [...document.querySelectorAll('#hud .controls .r:not(.idle) .k')].map((k) => k.firstChild.textContent).join(' ');
    game.frame();
    const bare = shown();
    game.save.hold.push('crab');
    game.save.gear.push('hammer');
    game.frame();
    return [bare, shown()].join(' | ');
  });
  check(lists === 'A D Shift J L T M V Esc | A D Shift J X F L T M V Esc', `the first boat lists only the keys she can use (${lists})`);
  await first.close();

  // Boats that changed place or went away: the Hulk (7) is now 6, the currach (3) became a coble (4).
  const crew = ['i5-sailing-1', 'i6-sailing-1', 'i6-sailing-2', 'i6-carpenter-1', 'i5-rowing-1', 'i6-rowing-1', 'i4-rowing-1', 'i3-rowing-1'];
  const old = { islandReached: 9, coin: 777, shipGrade: 7, hull: 11, owned: [1, 3, 7], crew, crewRestored: true, grants: ['gift-500-dec20', 'gift-100-dec20', 'gift-500-dec21', 'starter-boat-dec20', 'rower-dec20', 'sailor-dec20'] };
  const moved = await start(old);
  const after = await moved.evaluate(async (key) => {
    const planks = JSON.parse(localStorage.getItem(key)).hull;
    game.goIsland(9);
    game.goIsland(9);
    const s = JSON.parse(localStorage.getItem(key));
    return [s.shipGrade, planks, s.owned.join(), s.crew.length, s.coin].join('/');
  }, KEY);
  check(after === '6/11/1,4,6/8/777', `an old save keeps its Hulk, crew, planks and coin (${after})`);
  await moved.close();

  // Any boat can be taken whatever the crew and catch; hands without a berth wait and come back.
  const switcher = await start({ islandReached: 9, coin: 500, shipGrade: 6, owned: [4, 6, 7], crew, hold: Array(20).fill('crab'), crewRestored: true, grants: old.grants.concat('hulk-below-cog-dec21') });
  const switched = await switcher.evaluate(async (key) => {
    const saved = () => JSON.parse(localStorage.getItem(key));
    const out = [];
    const click = async (name) => {
      await wait(50);
      [...document.querySelectorAll('.menu .item:not(.off)')].find((i) => i.querySelector('.t').textContent === name)?.click();
    };
    game.goIsland(9);
    for (const name of ['Cock-boat', 'Sailing coble', 'Cog']) {
      press('KeyB');
      await click(`Sail the ${name}`);
      game.island.menu.close();
      const s = saved();
      out.push([s.shipGrade, s.crew.length, s.waiting.length, s.hold.length].join());
    }
    game.isleMode.hooks.sail(9);
    out.push(game.outfit.grade);
    // A free berth in a small boat can be filled with one of your own, for nothing.
    game.goIsland(9);
    press('KeyB');
    await click('Sail the Sailing coble');
    game.island.menu.close();
    const im = game.island;
    im.save.crew.pop();
    const coin = im.save.coin;
    im.openTavern();
    await wait(50);
    [...document.querySelectorAll('.menu .item:not(.off)')].find((i) => i.textContent.includes('Come aboard')).click();
    im.menu.close();
    out.push([saved().crew.length, saved().waiting.length, saved().coin === coin].join());
    im.openShipwright();
    out.push([...document.querySelectorAll('.menu .item')].some((i) => i.textContent.includes('Sell your Cock-boat')));
    im.menu.close();
    return out.join('/');
  }, KEY);
  check(switched === '1,0,8,20/4,2,6,20/7,8,0,20/7/2,5,true/false', `boats can always be switched, and the cock-boat is always yours (${switched})`);
  await switcher.close();

  const convoy = await start({ islandReached: 10, coin: 9000, shipGrade: 8, crew: ['i7-sailing-1'] });
  const escorts = await convoy.evaluate(async (key) => {
    const saved = () => JSON.parse(localStorage.getItem(key)).escorts;
    game.goIsland(10);
    game.island.openShipwright();
    await wait(20);
    for (const name of ['Buy a Cog as escort', 'Buy a Carrack as escort']) [...document.querySelectorAll('.menu .item')].find((i) => i.textContent.includes(name)).click();
    game.island.menu.close();
    game.isleMode.hooks.sail(10);
    // Nothing else on the water but one pack of pirates, right ahead.
    game.leg.hazards = game.leg.hazards.filter((h) => h.kind === 'pirate');
    game.spawnWave = () => {};
    game.pos.set(900, 15800);
    game.fleet.place(game.fleetHost());
    let fought = false;
    for (let i = 0; i < 40 && !fought; i++) {
      game.advance(0.5);
      fought = game.fleet.ships.some((s) => s.foe);
    }
    game.fleet.ships[0].struck();
    game.advance(0.1);
    const hurt = saved()[0].hull < 15;
    game.goIsland(10);
    return [saved().map((e) => e.grade).join(), fought, hurt, saved()[0].hull === undefined].join('/');
  }, KEY);
  check(escorts === '7,8/true/true/true', `escort ships can be bought, fight pirates, take damage and are mended ashore (${escorts})`);
  const raised = await convoy.evaluate(async (key) => {
    const saved = () => JSON.parse(localStorage.getItem(key));
    game.isleMode.hooks.sail(10);
    for (let i = 0; i < 15; i++) game.fleet.ships[0].struck();
    game.advance(12);
    const sunk = [saved().escorts[0].lost, game.fleet.ships.length, game.fleet.wrecks.length].join();
    game.goIsland(10);
    game.island.save.coin = 1000;
    game.island.openShipwright();
    await wait(20);
    [...document.querySelectorAll('.menu .item')].find((i) => i.textContent.includes('Raise the')).click();
    game.island.menu.close();
    const paid = saved().coin;
    game.isleMode.hooks.sail(10);
    return [sunk, paid, saved().escorts.some((e) => e.lost), game.fleet.ships.length].join('/');
  }, KEY);
  check(raised === 'true,1,0/0/false/2', `a sunk escort is lost until a shipwright raises her for a fee (${raised})`);
  await convoy.close();

  // A ghost ship keeps ahead of a fast boat astern of her, says what she's worth, and pays it.
  const haunted = await start({ islandReached: 5, coin: 50, shipGrade: 6, crew: ['i5-sailing-1', 'i6-sailing-1', 'i6-sailing-2'], omens: { leg: 5, serpent: false, ghost: true } });
  const ghost = await haunted.evaluate((key) => {
    game.isleMode.hooks.sail(5);
    game.leg.hazards = [];
    game.spawnWave = () => {};
    game.damage = () => {};
    game.timeOfDay(0);
    game.pos.set(game.leg.width / 2, game.leg.start.y - 1100);
    const coin = JSON.parse(localStorage.getItem(key)).coin;
    let top = 0;
    let near = Infinity;
    const notes = new Set();
    for (let i = 0; i < 900 && !(i > 9 && !game.enc.ghost && !game.enc.chest); i++) {
      const at = game.enc.chest ?? game.enc.ghost;
      if (at) game.heading = Math.atan2(at.x - game.pos.x, -(at.y - game.pos.y));
      game.advance(0.1);
      const g = game.enc.ghost;
      if (g && !g.sinking) {
        top = Math.max(top, g.speed);
        near = Math.min(near, Math.hypot(g.x - game.pos.x, g.y - game.pos.y));
      }
      notes.add(game.enc.note(game.pos).split(' · ')[0]);
    }
    const won = JSON.parse(localStorage.getItem(key)).coin - coin;
    return [top > 30, near > 75, won >= 60 && won <= 140, [...notes].filter((n) => n.includes('60 to 140 coin')).length].join('/');
  }, KEY);
  check(ghost === 'true/true/true/2', `a ghost ship outpaces a Hulk astern of her and leads to the chest she promised (${ghost})`);
  await haunted.close();

  // Sinking washes you back with every plank whole, in the game and in the save.
  const sinker = await start({ islandReached: 3, coin: 50, shipGrade: 4 });
  const refloated = await sinker.evaluate(async (key) => {
    game.isleMode.hooks.sail(3);
    const before = game.hull === game.maxHull;
    game.invulnerable = 0;
    game.damage(game.hull);
    game.advance(0.1);
    const sunk = game.state;
    await wait(2700);
    return [before, sunk, game.state, game.hull === game.maxHull && game.maxHull > 1, JSON.parse(localStorage.getItem(key)).hull === undefined].join('/');
  }, KEY);
  check(refloated === 'true/capsized/sailing/true/true', `sinking puts you back at the start with a full hull (${refloated})`);
  await sinker.close();

  // Damage lasts for one trip: a save at sea keeps it, landing or setting out again mends it.
  const holed = await start({ islandReached: 3, coin: 50, shipGrade: 4 });
  const mended = await holed.evaluate((key) => {
    const saved = () => JSON.parse(localStorage.getItem(key));
    const hit = () => {
      game.invulnerable = 0;
      game.damage(2);
      game.advance(0.1);
    };
    const short = () => game.maxHull - game.hull;
    const out = [];
    for (const go of [() => game.isleMode.hooks.sail(3), () => game.isleMode.hooks.fishOut(3)]) {
      go();
      out.push(short());
      hit();
      game.saveAtSea();
      const sea = saved().sea;
      game.toTitle();
      game.advance(0.5);
      game.resumeAtSea(sea);
      game.advance(0.1);
      out.push(short());
      game.goIsland(3);
      out.push(saved().hull === undefined);
    }
    game.isleMode.hooks.sail(3);
    hit();
    game.isleMode.hooks.sail(3);
    out.push(short());
    return out.join('/');
  }, KEY);
  check(mended === '0/2/true/0/2/true/0', `every trip starts with a full hull, and a save at sea keeps its damage (${mended})`);
  await holed.close();

  // A sulking helmsman is aboard: the game must say sulking, and say missing only when nobody was hired.
  const sulky = await start({ islandReached: 8, coin: 500, shipGrade: 6, crew: ['i7-sailing-1', 'i7-sailing-2', 'diarmuid'], morale: { diarmuid: 10 } });
  const told = await sulky.evaluate(async () => {
    const banner = async () => {
      const said = [];
      const show = game.hud.showBanner;
      game.hud.showBanner = (text) => said.push(text);
      game.isleMode.hooks.sail(9);
      await wait(4500);
      game.hud.showBanner = show;
      return said.filter((t) => /sulking|Short-handed/.test(t)).join('|');
    };
    const crewPage = async () => {
      press('KeyC');
      await wait(20);
      const text = document.querySelector('.roster .needs').parentElement.textContent;
      press('KeyC');
      await wait(20);
      return `${/1 sulking/.test(text)},${/1 short/.test(text)},${/Hire in a tavern/.test(text)}`;
    };
    const out = [await banner(), await crewPage()];
    game.save.crew = game.save.crew.filter((id) => id !== 'diarmuid');
    localStorage.setItem('rowboat-voyage-save-v1', JSON.stringify(game.save));
    out.push(await banner(), await crewPage());
    return out;
  });
  check(/^\w+ the helmsman is sulking/.test(told[0]) && !told[0].includes('Short-handed') && told[1] === 'true,false,false', `a sulking helmsman is reported as sulking, not missing (${told[0]}, ${told[1]})`);
  check(told[2].includes('wants 1 helmsman') && !told[2].includes('sulking') && told[3] === 'false,true,true', `a missing helmsman is still reported as missing (${told[2]}, ${told[3]})`);
  // One hand can be stood a drink, on the crew page and in the tavern, and letting one go asks first.
  const treated = await sulky.evaluate(async () => {
    const saved = () => JSON.parse(localStorage.getItem('rowboat-voyage-save-v1'));
    localStorage.setItem('rowboat-voyage-save-v1', JSON.stringify({ ...game.save, coin: 100, crew: ['i7-sailing-1', 'diarmuid'], morale: { 'i7-sailing-1': 50, diarmuid: 10 } }));
    game.goIsland(8);
    const out = [];
    const { coin } = saved();
    press('KeyC');
    await wait(20);
    document.querySelector('[data-drink="diarmuid"]').click();
    document.querySelector('[data-drink="diarmuid"]').click();
    out.push(coin - saved().coin, saved().morale.diarmuid, saved().morale['i7-sailing-1'], /Sulking/.test(document.querySelector('.roster').textContent));
    press('KeyC');
    await wait(20);
    game.island.openTavern('crew');
    const row = () => [...document.querySelectorAll('.menu .item.multi')].find((i) => i.textContent.includes('Sevin'));
    const click = (text) => [...row().querySelectorAll('button')].find((b) => b.textContent.includes(text)).click();
    click('Buy a drink');
    out.push(saved().morale.diarmuid);
    click('Let go');
    out.push(saved().crew.length, /Are you sure/.test(row().textContent));
    click('No');
    out.push(saved().crew.length, /Are you sure/.test(row().textContent));
    click('Let go');
    click('Yes');
    out.push(saved().crew.join());
    game.island.menu.close();
    game.isleMode.hooks.sail(9);
    press('KeyC');
    await wait(20);
    out.push(document.querySelectorAll('[data-drink]').length);
    return out.join('/');
  });
  check(treated === '4/37/50/false/50.5/2/true/2/false/i7-sailing-1/0', `one hand can be bought a drink ashore, and letting one go asks first (${treated})`);
  await sulky.close();

  // The top speed on show drops for a sulking hand or one overboard, and it is the speed she really makes.
  const pacer = await start({ islandReached: 8, coin: 500, shipGrade: 6, crew: ['i7-sailing-1', 'i7-sailing-2', 'diarmuid'] });
  const paces = await pacer.evaluate((key) => {
    const shown = () => parseInt(document.querySelector('#hud .speed-n').textContent, 10);
    // Sails down and the oars pulled as well as can be, on an empty sea, until she goes no faster.
    const run = () => {
      game.leg.hazards = [];
      game.spawnWave = () => {};
      game.sailsSet = true;
      let top = 0;
      for (let i = 0; i < 1200; i++) {
        game.heading = game.spin = 0;
        if (i % 10 === 0) game.stroke(i % 20 ? 'left' : 'right');
        game.simulate(1 / 35);
        game.elapsed += 1 / 35;
        top = Math.max(top, game.vel.length()); // Her best: a stray bump can slow her for a while.
      }
      return top;
    };
    const out = [];
    const sail = (morale) => {
      localStorage.setItem(key, JSON.stringify({ ...JSON.parse(localStorage.getItem(key)), morale }));
      game.isleMode.hooks.sail(9);
      out.push([shown(), run()]);
    };
    sail({});
    sail({ diarmuid: 5 });
    sail({ 'i7-sailing-1': 5 });
    sail({ 'i7-sailing-1': 5, 'i7-sailing-2': 5 });
    sail({});
    game.throwOverboard(0, 1);
    const wet = shown();
    // The speedometer counts a current that carries her as well as her own way through the water.
    const log = (drift) => {
      for (let i = 0; i < 100; i++) {
        game.elapsed += 1 / 30;
        game.pos.y -= (40 + drift) / 30;
        game.hud.setKnots(game.knots());
      }
      return document.querySelector('#hud .knots-n').textContent;
    };
    const knots = [log(0), log(20)].join();
    game.clearOverboard();
    game.fitOut();
    return { shown: out.map((o) => o[0]), real: out.map((o) => Math.round((100 * o[1]) / out[0][1])), wet, back: shown(), knots };
  }, KEY);
  check(paces.shown[0] === 100 && paces.shown[1] < 100 && paces.wet < 100 && paces.back === 100 && paces.shown.every((n, i) => Math.abs(n - paces.real[i]) <= 3), `the top speed on show falls with idle hands and matches her real speed (${JSON.stringify(paces)})`);
  check(paces.knots === '4.0 knots,6.0 knots', `the speedometer reads her speed over the ground (${paces.knots})`);
  await pacer.close();

  // A trip undone, by sinking or turning back, leaves the crew as they were when it set out, even across a save at sea.
  const moody = await start({ islandReached: 8, coin: 500, shipGrade: 6, crew: ['i7-sailing-1', 'i7-sailing-2', 'diarmuid'], morale: { 'i7-sailing-1': 60, diarmuid: 29 } });
  const moods = await moody.evaluate(async (key) => {
    const saved = () => JSON.parse(localStorage.getItem(key));
    const mood = () => [saved().morale.diarmuid, saved().morale['i7-sailing-1'], saved().crossingHits].join();
    const hit = (n) => {
      game.invulnerable = 0;
      game.damage(n);
    };
    const out = [];
    game.isleMode.hooks.sail(9);
    hit(1);
    out.push(mood() !== '29,60,0');
    game.saveAtSea();
    game.toTitle();
    game.resumeAtSea(saved().sea);
    // Sour enough to sulk, then someone goes over the side, which refits the ship without the helmsman.
    hit(1);
    game.throwOverboard(0, 1);
    out.push(game.outfit.helm);
    hit(game.hull);
    out.push(mood());
    await wait(2700);
    out.push(game.state, game.outfit.helm, game.outfit.key.split(',').length === saved().crew.length);
    hit(1);
    out.push(mood() !== '29,60,0');
    game.turnBack().go();
    out.push(game.mode, mood());
    game.isleMode.hooks.fishOut(8);
    hit(1);
    game.saveAtSea();
    game.toTitle();
    game.resumeAtSea(saved().sea);
    hit(game.hull);
    out.push(mood());
    return out.join('/');
  }, KEY);
  check(moods === 'true/false/29,60,0/sailing/true/true/true/island/29,60,0/29,60,0', `sinking or turning back puts the crew's mood back to when you set out (${moods})`);
  await moody.close();

  const page = await start({ islandReached: 10, coin: 500, hold: ['crab'], shipGrade: 1 });
  // Counted from the leg data, so new islands are covered without touching this test.
  const legs = readFileSync(new URL('../src/data/legs.ts', import.meta.url), 'utf8').match(/^ {4}id: \d+,/gm).length;
  const ids = await page.evaluate(async (legs) => {
    const out = [];
    for (let id = 1; id <= legs; id++) {
      game.goIsland(id);
      game.island.advance(0.5);
      if (id > 1) game.isleMode.hooks.sail(id);
      game.advance(2);
      game.frame();
      if (game.isle.id === id) out.push(id);
      await wait(0);
    }
    return out;
  }, legs);
  check(legs > 0 && ids.length === legs, `every island and sea leg opens (${ids.length} of ${legs})`);

  const log = await page.evaluate(async () => {
    game.isleMode.hooks.sail(2);
    press('KeyL');
    await wait(50);
    for (let i = 0; i < 20; i++) press(i % 2 ? 'KeyA' : 'KeyD');
    press('KeyX');
    const r = { speed: game.debugState().speed, hold: game.save.hold.length };
    press('KeyL');
    return r;
  });
  check(log.speed === 0 && log.hold === 1, 'keys do nothing to the boat while the log is open');

  const landed = await page.evaluate(async () => {
    game.isleMode.hooks.fishOut(1);
    const t = game.islandTarget();
    game.teleport(t.x, t.y + 200);
    game.elapsed += 5;
    press('KeyJ');
    const cast = !!document.querySelector('.fish');
    for (let i = 0; i < 100 && game.state === 'sailing'; i++) {
      game.pos.y -= 4;
      game.advance(0.05);
    }
    await wait(2900);
    return { cast, mode: game.mode, panel: !!document.querySelector('.fish') };
  });
  check(landed.cast && landed.mode === 'island' && !landed.panel, 'landing with a line out packs up the rod');

  const dig = await page.evaluate(() => {
    const im = game.island;
    const s = im.spots()[0];
    const c = im.tileCentre(s.col, s.row);
    im.heroPos.set(c.x, c.z);
    Object.assign(im.folk[0], { x: c.x + 1.5, z: c.z, tx: c.x + 1.5, tz: c.z });
    im.key('KeyE', true);
    im.advance(4);
    im.key('KeyE', false);
    return im.save.dug.length;
  });
  check(dig === 1, 'treasure can be dug with a townsman standing by');

  // The log's map: sail to a reached island from land only, for no wages, and Continue finds you there.
  const traveller = await start({ islandReached: 5, coin: 100, shipGrade: 4, crew: ['i5-sailing-1'], crewRestored: true, provisioned: true });
  const travelled = await traveller.evaluate(async (key) => {
    const saved = () => JSON.parse(localStorage.getItem(key));
    const openMap = async () => {
      press('KeyL');
      await wait(20);
      document.querySelector('[data-tab="map"]').click();
    };
    const out = [];
    game.goIsland(5);
    await openMap();
    out.push(document.querySelectorAll('.vmap button.isle').length, document.querySelectorAll('.vmap .isle.lost').length);
    document.querySelector('[data-isle="2"]').click();
    document.querySelector('.travel').click();
    await wait(1300);
    const s = saved();
    out.push(game.island.islandId, s.islandReached, s.coin, s.crew.length, s.provisioned, !!document.querySelector('.journal'));
    game.toTitle();
    out.push(document.querySelector('.go').textContent);
    document.querySelector('.go').click();
    await wait(200);
    out.push(game.island.islandId);
    game.isleMode.hooks.sail(3);
    await openMap();
    document.querySelector('[data-isle="5"]').click();
    out.push(!!document.querySelector('.travel'));
    press('KeyL');
    return out.join('/');
  }, KEY);
  check(travelled === '5/8/2/5/100/1/true/false/Continue at Saltmarsh Key/2/false', `the map sails you to reached islands, from land only (${travelled})`);
  await traveller.close();

  // The menu at sea takes you back to the island you left, once you say yes: no wages, no catch, no prize.
  const quitter = await start({ islandReached: 5, coin: 100, shipGrade: 4, crew: ['i5-sailing-1'], crewRestored: true, provisioned: true, hold: ['crab', 'crab'] });
  const returned = await quitter.evaluate(async (key) => {
    const saved = () => JSON.parse(localStorage.getItem(key));
    const row = () => [...document.querySelectorAll('.menu .item')].find((i) => /^Return to/.test(i.querySelector('.t').textContent));
    const button = (text) => [...row().querySelectorAll('button')].find((b) => b.textContent.startsWith(text));
    const out = [];
    game.isleMode.hooks.sail(4);
    game.advance(3);
    game.saveAtSea();
    game.throwOverboard(1, 0);
    press('Escape');
    out.push(row().querySelector('.t').textContent, /from it to any/.test(document.querySelector('.menu').textContent));
    row().click();
    out.push(/Are you sure/.test(row().textContent), /2 fish/.test(row().textContent));
    button('No').click();
    out.push(game.mode, saved().hold.length, !!button('Yes'));
    // By keys: the question opens on "no", so Enter twice changes nothing.
    row().dispatchEvent(new PointerEvent('pointerenter'));
    press('Enter');
    press('Enter');
    out.push(game.mode);
    press('Enter');
    press('ArrowLeft');
    press('Enter');
    let s = saved();
    out.push(game.mode, game.island.islandId, s.islandReached, s.coin, s.crew.length, s.provisioned, s.hold.length, s.sea === undefined, game.overboard === null, !!document.querySelector('.menu'));
    // Off an island with a prize aboard: it has to be fetched again.
    game.isleMode.hooks.trip('gov-3');
    const ex = game.trip.ex;
    game.pos.set(ex.target.x, ex.target.y);
    game.tickTrip();
    out.push(saved().trips[ex.id]);
    press('Escape');
    row().click();
    button('Yes').click();
    s = saved();
    out.push(game.island.islandId === ex.island, s.trips[ex.id] === undefined, game.trip === null);
    // The first crossing starts at the wreck: nowhere to go back to.
    game.sailFromIsland(1);
    press('Escape');
    out.push(!!row());
    press('Escape');
    return out.join('/');
  }, KEY);
  check(returned === 'Return to Whalebone Cay/true/true/true/sea/2/false/sea/island/3/5/100/1/true/0/true/true/false/got/true/true/true/false', `the menu at sea returns you to the island you left, after asking (${returned})`);
  await quitter.close();

  // Every island with a crossing ahead has a lighthouse, taller than the last one, its keeper by the door, and a house with his wife.
  const towers = await page.evaluate(() => {
    const out = [];
    let last = 0;
    for (let id = 1; id <= 12; id++) {
      game.goIsland(id);
      const im = game.island;
      const t = im.tower;
      const height = t ? im.beacon.fire.position.y : 0;
      const at = (spot) => {
        im.heroPos.set(spot.x, spot.z);
        return im.canStand(spot.x, spot.z) ? im.nearest('E')?.label : 'blocked';
      };
      const ok = t && height > last && at(t.door) === 'climb the lighthouse' && at(t.keeper) === 'talk to the lighthouse keeper' && !im.canStand(t.x, t.z) && im.town.house && !im.canStand(im.town.house.x, im.town.house.z) && im.npcs.some((n) => n.npc.kind === 'wife');
      if (!ok) out.push(id);
      last = height;
    }
    return out.join();
  });
  check(towers === '', `every lighthouse is taller than the last and has its keeper, his house and his wife (wrong on: ${towers || 'none'})`);

  // The lighthouse and the other buildings show from the boat, where they stand ashore, and not in thick fog.
  const seen = await page.evaluate(() => {
    game.goIsland(6);
    const at = game.island.tower;
    game.isleMode.hooks.fishOut(6);
    game.frame();
    const st = game.seaTown;
    const near = st.town.visible && st.glow.visible && st.town.children.length > 5;
    const same = Math.hypot(st.glow.position.x - at.x, st.glow.position.z - at.z) < 0.1;
    // Half a kilometre out, in a bank you can see 55 m through.
    st.update(0, { x: game.camera.position.x, z: game.camera.position.z + 500 }, 55, 1);
    return [near, same, !st.town.visible && !st.glow.visible].join('/');
  });
  check(seen === 'true/true/true', `the lighthouse and buildings show from the sea (${seen})`);

  // The island camera stays behind the hero, and walking back doesn't set him spinning.
  const chase = await page.evaluate(() => {
    game.goIsland(1);
    const im = game.island;
    const behind = () => Math.cos(im.chase.yaw - im.heroFacing) < -0.95;
    const walk = (code, s) => {
      im.key(code, true);
      im.advance(s);
      im.key(code, false);
    };
    walk('KeyW', 3);
    const north = im.heroPos.y;
    const x = im.heroPos.x;
    const out = [behind()];
    walk('KeyS', 2.5);
    out.push(im.heroPos.y > north + 8 && Math.abs(im.heroPos.x - x) < 0.5);
    im.advance(2);
    out.push(behind());
    walk('KeyD', 0.5);
    im.advance(3);
    out.push(behind());
    return out.join('/');
  });
  check(chase === 'true/true/true/true', `the island camera keeps behind the hero (${chase})`);
} catch (e) {
  check(false, `smoke test ran: ${e.stack}`);
}
await browser.close();
await server.close();
process.exit(problems.length ? 1 : 0);
