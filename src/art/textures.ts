import Phaser from 'phaser';
import { PAL } from './palette';
import { ISLANDS, TILE } from '../data/islands';

// Placeholder pixel art, drawn pixel by pixel into canvas textures at boot.
// Swap any key for an Aseprite sprite sheet later without touching the scenes.

export type Ctx = CanvasRenderingContext2D;

export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function px(ctx: Ctx, x: number, y: number, c: string, w = 1, h = 1): void {
  ctx.fillStyle = c;
  ctx.fillRect(x, y, w, h);
}

export function make(scene: Phaser.Scene, key: string, w: number, h: number, draw: (ctx: Ctx) => void): void {
  if (scene.textures.exists(key)) return;
  const tex = scene.textures.createCanvas(key, w, h);
  if (!tex) return;
  const ctx = tex.getContext();
  ctx.imageSmoothingEnabled = false;
  draw(ctx);
  tex.refresh();
}

/** Plot a small sprite from a string grid. Spaces and '.' are transparent. */
export function grid(ctx: Ctx, rows: string[], colours: Record<string, string>, ox = 0, oy = 0): void {
  rows.forEach((row, y) => {
    for (let x = 0; x < row.length; x++) {
      const c = colours[row[x]];
      if (c) px(ctx, ox + x, oy + y, c);
    }
  });
}

function drawSand(ctx: Ctx, ox: number, oy: number, seed: number): void {
  const r = rng(seed);
  px(ctx, ox, oy, PAL.sand, TILE, TILE);
  for (let i = 0; i < 7; i++) px(ctx, ox + Math.floor(r() * TILE), oy + Math.floor(r() * TILE), PAL.sandDark);
}

function drawGrass(ctx: Ctx, ox: number, oy: number, seed: number): void {
  const r = rng(seed);
  px(ctx, ox, oy, PAL.grass, TILE, TILE);
  for (let i = 0; i < 6; i++) {
    const x = ox + Math.floor(r() * (TILE - 1));
    const y = oy + 1 + Math.floor(r() * (TILE - 2));
    px(ctx, x, y, PAL.grassDark);
    px(ctx, x + 1, y - 1, PAL.grassDark);
  }
}

function drawPalm(ctx: Ctx, ox: number, oy: number): void {
  // Trunk
  px(ctx, ox + 7, oy + 8, PAL.trunk, 2, 7);
  px(ctx, ox + 7, oy + 10, PAL.woodDark, 2, 1);
  px(ctx, ox + 7, oy + 13, PAL.woodDark, 2, 1);
  // Shadow
  px(ctx, ox + 5, oy + 15, PAL.grassDark, 6, 1);
  // Fronds
  grid(
    ctx,
    [
      '...LL....LL.....',
      '..LllL..LllL....',
      '.L..lLLLLl..L...',
      '.....LllL.......',
      '...LLlLLlLL.....',
      '..Ll..LL..lL....',
      '.L....LL....L...',
      '................',
    ],
    { L: PAL.leaf, l: PAL.leafLight },
    ox + 1,
    oy + 1,
  );
}

function drawRockTile(ctx: Ctx, ox: number, oy: number): void {
  grid(
    ctx,
    [
      '................',
      '................',
      '.....hhhh.......',
      '....hrrrrhh.....',
      '...hrrrrrrrh....',
      '..hrrrrrrrrrd...',
      '..rrrrrrrrrrrd..',
      '.drrrrrrrrrrrd..',
      '.drrrrrrrrrrdd..',
      '.ddrrrrrrrrdd...',
      '..ddddrrrddd....',
      '...dddddddd.....',
      '....GGGGGGG.....',
      '................',
    ],
    { h: PAL.rockLight, r: PAL.rock, d: PAL.rockDark, G: PAL.grassDark },
    ox,
    oy + 1,
  );
}

function drawDock(ctx: Ctx, ox: number, oy: number): void {
  px(ctx, ox, oy, PAL.wood, TILE, TILE);
  for (let x = 0; x < TILE; x += 4) px(ctx, ox + x, oy, PAL.woodDark, 1, TILE);
  px(ctx, ox, oy, PAL.woodLight, TILE, 1);
  px(ctx, ox, oy + TILE - 1, PAL.woodDark, TILE, 1);
}

/** A hut wall tile with a thatched roof; neighbours join into one longer building. */
function drawHut(ctx: Ctx, ox: number, oy: number, joinLeft: boolean, joinRight: boolean): void {
  const l = joinLeft ? 0 : 1;
  const r = joinRight ? 16 : 15;
  px(ctx, ox + l, oy + 6, PAL.wood, r - l, 10);
  for (let x = l; x < r; x += 3) px(ctx, ox + x, oy + 6, PAL.woodDark, 1, 10);
  px(ctx, ox + l - (joinLeft ? 0 : 1), oy, PAL.goldDark, r - l + (joinLeft ? 0 : 1) + (joinRight ? 0 : 1), 7);
  px(ctx, ox + l, oy + 1, PAL.gold, r - l, 1);
  px(ctx, ox + l, oy + 4, PAL.sandDark, r - l, 1);
  if (!joinRight) px(ctx, ox + 5, oy + 10, PAL.ink, 4, 6); // door on the right-hand end
  else px(ctx, ox + 6, oy + 9, PAL.foam, 3, 2); // a window
}

/** Draw an island map's land tiles. Water stays transparent so the animated sea shows through. */
function drawIslandLand(ctx: Ctx, map: string[]): void {
  map.forEach((row, ty) => {
    for (let tx = 0; tx < row.length; tx++) {
      const ch = row[tx];
      const ox = tx * TILE;
      const oy = ty * TILE;
      const seed = tx * 97 + ty * 13;
      if (ch === '~') continue;
      if (ch === '.') drawSand(ctx, ox, oy, seed);
      else if (ch === '=') drawDock(ctx, ox, oy);
      else {
        drawGrass(ctx, ox, oy, seed);
        if (ch === 'T') drawPalm(ctx, ox, oy);
        if (ch === 'R') drawRockTile(ctx, ox, oy);
        if (ch === 'H') drawHut(ctx, ox, oy, map[ty]?.[tx - 1] === 'H', map[ty]?.[tx + 1] === 'H');
      }
    }
  });
  // Wet sand and a foam line wherever land meets water.
  map.forEach((row, ty) => {
    for (let tx = 0; tx < row.length; tx++) {
      if (row[tx] !== '.') continue;
      const ox = tx * TILE;
      const oy = ty * TILE;
      const wet = (dx: number, dy: number) => (map[ty + dy]?.[tx + dx] ?? '~') === '~';
      if (wet(0, 1)) {
        px(ctx, ox, oy + 12, PAL.wetSand, TILE, 4);
        px(ctx, ox, oy + 15, PAL.foam, TILE, 1);
      }
      if (wet(0, -1)) {
        px(ctx, ox, oy, PAL.wetSand, TILE, 3);
        px(ctx, ox, oy, PAL.foam, TILE, 1);
      }
      if (wet(-1, 0)) {
        px(ctx, ox, oy, PAL.wetSand, 3, TILE);
        px(ctx, ox, oy, PAL.foam, 1, TILE);
      }
      if (wet(1, 0)) {
        px(ctx, ox + 13, oy, PAL.wetSand, 3, TILE);
        px(ctx, ox + 15, oy, PAL.foam, 1, TILE);
      }
    }
  });
}

export function person(ctx: Ctx, shirt: string, shirtDark: string, facing: 'down' | 'up' | 'side', hat?: string): void {
  const rows: Record<typeof facing, string[]> = {
    down: [
      '.....hhhhhh.....',
      '....hhhhhhhh....',
      '....hssssssh....',
      '....sksssksh....',
      '....ssssssss....',
      '.....ssssss.....',
      '...cCCCCCCCCc...',
      '...sCCCCCCCCs...',
      '...sCCCCCCCCs...',
      '....CCCCCCCC....',
      '....bbbbbbbb....',
      '....bbb..bbb....',
      '....bbb..bbb....',
      '....ii....ii....',
    ],
    up: [
      '.....hhhhhh.....',
      '....hhhhhhhh....',
      '....hhhhhhhh....',
      '....hhhhhhhh....',
      '....shhhhhhs....',
      '.....ssssss.....',
      '...cCCCCCCCCc...',
      '...sCCCCCCCCs...',
      '...sCCCCCCCCs...',
      '....CCCCCCCC....',
      '....bbbbbbbb....',
      '....bbb..bbb....',
      '....bbb..bbb....',
      '....ii....ii....',
    ],
    side: [
      '.....hhhhhh.....',
      '....hhhhhhhh....',
      '....hhhhssss....',
      '....hhhssksss...',
      '....hhssssss....',
      '.....ssssss.....',
      '.....cCCCCc.....',
      '.....CCCCCs.....',
      '.....CCCCCs.....',
      '.....CCCCCC.....',
      '.....bbbbbb.....',
      '.....bb..bb.....',
      '.....bb..bb.....',
      '.....ii...ii....',
    ],
  };
  const colours: Record<string, string> = {
    h: hat ?? PAL.hair,
    s: PAL.skin,
    k: PAL.ink,
    C: shirt,
    c: shirtDark,
    b: PAL.woodDark,
    i: PAL.ink,
  };
  grid(ctx, rows[facing], colours, 0, 2);
}

export function makeTextures(scene: Phaser.Scene): void {
  // --- Sea ---------------------------------------------------------------
  make(scene, 'water', 64, 64, (ctx) => {
    const r = rng(7);
    px(ctx, 0, 0, PAL.sea, 64, 64);
    for (let i = 0; i < 90; i++) px(ctx, Math.floor(r() * 64), Math.floor(r() * 64), PAL.seaMid, 2, 1);
    for (let i = 0; i < 26; i++) px(ctx, Math.floor(r() * 62), Math.floor(r() * 64), PAL.deepSea, 3, 1);
  });
  make(scene, 'sparkle', 96, 96, (ctx) => {
    const r = rng(21);
    for (let i = 0; i < 22; i++) {
      const x = Math.floor(r() * 92);
      const y = Math.floor(r() * 96);
      px(ctx, x, y, PAL.seaLight, 4, 1);
      if (r() < 0.3) px(ctx, x + 1, y, PAL.foam, 2, 1);
    }
  });
  make(scene, 'foam', 2, 2, (ctx) => px(ctx, 0, 0, PAL.foam, 2, 2));

  make(scene, 'dinghy', 16, 24, (ctx) => {
    for (let y = 0; y < 24; y++) {
      // Half width: pointed bow at the top, square-ish transom at the bottom.
      const hw = y < 9 ? 1.2 + (y / 9) * 5.6 : y > 20 ? 6.8 - (y - 20) * 0.9 : 6.8;
      for (let x = 0; x < 16; x++) {
        const dx = Math.abs(x + 0.5 - 8);
        if (dx > hw) continue;
        const edge = dx > hw - 1.2 || y === 0 || y === 23;
        const inner = dx > hw - 2.2;
        px(ctx, x, y, edge ? PAL.woodDark : inner ? PAL.wood : PAL.woodLight);
      }
    }
    px(ctx, 3, 9, PAL.woodDark, 10, 2); // forward thwart
    px(ctx, 3, 17, PAL.woodDark, 10, 2); // rear thwart
    px(ctx, 2, 12, PAL.ink, 1, 2); // oarlocks
    px(ctx, 13, 12, PAL.ink, 1, 2);
  });
  make(scene, 'rower', 8, 8, (ctx) => {
    grid(
      ctx,
      ['..hhhh..', '.hhhhhh.', '.hhhhhh.', 'CChhhhCC', 'CCCCCCCC', '.CCCCCC.', '........', '........'],
      { h: PAL.hair, C: PAL.shirt },
    );
  });

  make(scene, 'rock', 24, 24, (ctx) => {
    grid(
      ctx,
      [
        '........................',
        '.........ffff...........',
        '......ffffffffff........',
        '.....ffhhhhhffff........',
        '....ffhrrrrrhhfff.......',
        '...ffhrrrrrrrrhhff......',
        '...fhrrrrrrrrrrrhff.....',
        '..ffrrrrrrrrrrrrrdff....',
        '..fhrrrrrrrrrrrrrrdf....',
        '..frrrrrrrrrrrrrrrdff...',
        '.ffrrrrrrrrrrrrrrrrdf...',
        '.fdrrrrrrrrrrrrrrrrdf...',
        '.fddrrrrrrrrrrrrrrddf...',
        '.ffddrrrrrrrrrrrrddff...',
        '..fdddddrrrrrrrdddff....',
        '..ffddddddddddddddf.....',
        '...fffddddddddddfff.....',
        '.....ffffffffffff.......',
        '........ffffff..........',
      ],
      { f: PAL.foam, h: PAL.rockLight, r: PAL.rock, d: PAL.rockDark },
      1,
      2,
    );
  });

  make(scene, 'whirlpool', 128, 128, (ctx) => {
    const img = ctx.createImageData(128, 128);
    const deep = [0x0d, 0x1e, 0x33];
    for (let y = 0; y < 128; y++) {
      for (let x = 0; x < 128; x++) {
        const d = Math.hypot(x - 63.5, y - 63.5);
        if (d > 62) continue;
        // Darken toward the centre, in a few hard steps to stay pixel-art.
        const step = Math.floor((1 - d / 62) * 5) / 5;
        const i = (y * 128 + x) * 4;
        img.data[i] = deep[0];
        img.data[i + 1] = deep[1];
        img.data[i + 2] = deep[2];
        img.data[i + 3] = Math.round(step * 230);
      }
    }
    ctx.putImageData(img, 0, 0);
    for (let arm = 0; arm < 3; arm++) {
      for (let t = 0; t < 420; t++) {
        const rr = 5 + t * 0.135;
        const a = t * 0.045 + (arm * Math.PI * 2) / 3;
        const x = Math.round(64 + Math.cos(a) * rr);
        const y = Math.round(64 + Math.sin(a) * rr);
        px(ctx, x, y, rr < 25 ? PAL.foam : rr < 45 ? PAL.seaLight : PAL.seaMid, 2, 1);
      }
    }
    px(ctx, 61, 61, PAL.ink, 6, 6);
  });

  // --- HUD ---------------------------------------------------------------
  make(scene, 'compass', 40, 40, (ctx) => {
    for (let y = 0; y < 40; y++) {
      for (let x = 0; x < 40; x++) {
        const d = Math.hypot(x - 19.5, y - 19.5);
        if (d > 19.5) continue;
        px(ctx, x, y, d > 17.5 ? PAL.woodDark : d > 16 ? PAL.gold : PAL.hudBg);
      }
    }
    // Cardinal ticks; north in red.
    px(ctx, 19, 3, PAL.red, 2, 4);
    px(ctx, 19, 33, PAL.hudLine, 2, 4);
    px(ctx, 3, 19, PAL.hudLine, 4, 2);
    px(ctx, 33, 19, PAL.hudLine, 4, 2);
  });
  make(scene, 'needle', 6, 28, (ctx) => {
    grid(
      ctx,
      [
        '..rr..', '..rr..', '.rrrr.', '.rrrr.', '.rrrr.', 'rrrrrr', 'rrrrrr', '.rrrr.', '.rrrr.', '..rr..',
        '..rr..', '..rr..', '..rr..', '.gggg.', '.gggg.', '..ww..', '..ww..', '..ww..', '..ww..', '..ww..',
        '..ww..', '..ww..', '.wwww.', '.wwww.', '.wwww.', '..ww..', '..ww..', '......',
      ],
      { r: PAL.red, g: PAL.gold, w: PAL.foam },
    );
  });
  make(scene, 'plank', 8, 8, (ctx) => {
    px(ctx, 0, 1, PAL.woodDark, 8, 6);
    px(ctx, 1, 2, PAL.woodLight, 6, 4);
    px(ctx, 1, 4, PAL.wood, 6, 1);
  });
  make(scene, 'plank-empty', 8, 8, (ctx) => {
    px(ctx, 0, 1, PAL.rockDark, 8, 6);
    px(ctx, 1, 2, PAL.hudBg, 6, 4);
  });
  make(scene, 'coin', 8, 8, (ctx) => {
    grid(ctx, ['..gggg..', '.gGGGGg.', 'gGGddGGg', 'gGdGGGGg', 'gGdGGGGg', 'gGGddGGg', '.gGGGGg.', '..gggg..'], {
      g: PAL.goldDark,
      G: PAL.gold,
      d: PAL.goldDark,
    });
  });
  make(scene, 'isle-icon', 10, 8, (ctx) => {
    grid(ctx, ['....LL....', '...LLLL...', '....tt....', '..ssttss..', '.ssssssss.', 'ssssssssss', '..........'], {
      L: PAL.leaf,
      t: PAL.trunk,
      s: PAL.sand,
    });
  });
  make(scene, 'boat-icon', 6, 9, (ctx) => {
    grid(ctx, ['..ww..', '.wllw.', '.wllw.', 'wllllw', 'wllllw', 'wllllw', 'wllllw', '.wllw.', '.wwww.'], {
      w: PAL.woodDark,
      l: PAL.woodLight,
    });
  });

  // --- Islands -----------------------------------------------------------
  for (const isle of ISLANDS) {
    const w = isle.map[0].length * TILE;
    const h = isle.map.length * TILE;
    make(scene, `island-${isle.id}`, w, h, (ctx) => drawIslandLand(ctx, isle.map));
  }

  // --- Island walking ----------------------------------------------------
  make(scene, 'hero-down', 16, 16, (ctx) => person(ctx, PAL.shirt, PAL.shirtDark, 'down'));
  make(scene, 'hero-up', 16, 16, (ctx) => person(ctx, PAL.shirt, PAL.shirtDark, 'up'));
  make(scene, 'hero-side', 16, 16, (ctx) => person(ctx, PAL.shirt, PAL.shirtDark, 'side'));
  make(scene, 'npc-fisher', 16, 16, (ctx) => person(ctx, PAL.seaLight, PAL.sea, 'down', PAL.gold));
  make(scene, 'npc-shipwright', 16, 16, (ctx) => person(ctx, PAL.grassDark, PAL.leaf, 'down', PAL.rockLight));
  make(scene, 'npc-barkeep', 16, 16, (ctx) => person(ctx, PAL.woodLight, PAL.wood, 'down'));
  make(scene, 'npc-merchant', 16, 16, (ctx) => person(ctx, PAL.foam, PAL.rockLight, 'down', PAL.red));
  make(scene, 'xmark', 16, 16, (ctx) => {
    for (let i = 0; i < 9; i++) {
      if (i === 4) continue; // the crack
      px(ctx, 3 + i, 3 + i, PAL.woodDark, 2, 1);
      px(ctx, 12 - i, 3 + i, PAL.woodDark, 2, 1);
    }
  });
  make(scene, 'hole', 16, 16, (ctx) => {
    grid(
      ctx,
      [
        '................',
        '................',
        '................',
        '....dddddddd....',
        '...dwwwwwwwwd...',
        '..dwkkkkkkkkwd..',
        '..dwkkkkkkkkwd..',
        '..dwkkkkkkkkwd..',
        '..dwkkkkkkkkwd..',
        '...dwwwwwwwwd...',
        '....dddddddd....',
        '..d..........d..',
      ],
      { d: PAL.sandDark, w: PAL.wetSand, k: PAL.woodDark },
    );
  });
  make(scene, 'glint', 5, 5, (ctx) => {
    grid(ctx, ['..w..', '..w..', 'wwGww', '..w..', '..w..'], { w: PAL.white, G: PAL.gold });
  });
  make(scene, 'chest', 12, 10, (ctx) => {
    grid(
      ctx,
      ['.dddddddddd.', 'dWWWWWWWWWWd', 'dWWWWWWWWWWd', 'dddddGGddddd', 'dWWWWGGWWWWd', 'dWWWWWWWWWWd', 'dWWWWWWWWWWd', 'dddddddddddd'],
      { d: PAL.woodDark, W: PAL.wood, G: PAL.gold },
      0,
      1,
    );
  });
}
