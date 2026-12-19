import Phaser from 'phaser';
import { PAL, hex } from '../art/palette';
import { label } from '../ui/text';
import { ISLANDS, TILE, isWalkable, type DigSpot, type IslandData, type Npc } from '../data/islands';
import { freshSave, loadSave, writeSave, type SaveData } from '../systems/save';

type Facing = 'down' | 'up' | 'left' | 'right';

interface Interactable {
  x: number;
  y: number;
  prompt: string;
  hold: boolean; // true: hold E (digging); false: press E
  act: () => void;
}

const DIG_TIME = 2; // seconds, per the spec
const WALK_SPEED = 62;

export class IslandScene extends Phaser.Scene {
  private isle!: IslandData;
  private save!: SaveData;
  private arrived = false;

  private water!: Phaser.GameObjects.TileSprite;
  private hero!: Phaser.GameObjects.Image;
  private facing: Facing = 'up';
  private keys!: Record<'up' | 'down' | 'left' | 'right' | 'w' | 'a' | 's' | 'd' | 'e', Phaser.Input.Keyboard.Key>;
  private prompt!: Phaser.GameObjects.Text;
  private dialog!: Phaser.GameObjects.Text;
  private dialogBox!: Phaser.GameObjects.Graphics;
  private coinText!: Phaser.GameObjects.Text;
  private bar!: Phaser.GameObjects.Graphics;
  private digProgress = 0;
  private digTarget: Interactable | null = null;
  private xMarks = new Map<string, Phaser.GameObjects.Image>();
  private glints: { spot: DigSpot; img: Phaser.GameObjects.Image; next: number }[] = [];
  private emptyHoles = new Set<string>();
  private npcLine = new Map<string, number>();
  private dialogTimer?: Phaser.Time.TimerEvent;
  private elapsed = 0;
  private walkPhase = 0;
  private pointerTarget: Phaser.Math.Vector2 | null = null;

  constructor() {
    super('Island');
  }

  init(data: { islandId?: number; arrived?: boolean }): void {
    const isle = ISLANDS.find((i) => i.id === (data.islandId ?? 1));
    if (!isle) throw new Error(`No island ${data.islandId}`);
    this.isle = isle;
    this.arrived = !!data.arrived;
    this.save = loadSave() ?? freshSave();
    this.xMarks = new Map();
    this.glints = [];
    this.emptyHoles = new Set();
    this.npcLine = new Map();
    this.digProgress = 0;
    this.digTarget = null;
    this.facing = 'up';
  }

  create(): void {
    const { width, height } = this.scale;
    const isle = this.isle;

    this.water = this.add.tileSprite(0, 0, width, height, 'water').setOrigin(0);
    this.add.image(0, 0, `island-${isle.id}`).setOrigin(0);

    // Your dinghy, pulled up at the beach.
    this.add.image((isle.boat.col + 0.5) * TILE, (isle.boat.row + 0.3) * TILE, 'dinghy');

    // Dig spots: dug ones show a hole, the rest show their clue.
    for (const spot of isle.digSpots) {
      const x = (spot.col + 0.5) * TILE;
      const y = (spot.row + 0.5) * TILE;
      if (this.save.dug.includes(spot.id)) {
        this.add.image(x, y, 'hole');
      } else if (spot.clue === 'x') {
        this.xMarks.set(spot.id, this.add.image(x, y, 'xmark'));
      } else {
        const img = this.add.image(x, y - 2, 'glint').setAlpha(0);
        this.glints.push({ spot, img, next: Phaser.Math.FloatBetween(1, 4) });
      }
    }

    for (const npc of isle.npcs) {
      this.add.image((npc.col + 0.5) * TILE, (npc.row + 0.5) * TILE - 2, `npc-${npc.kind}`);
    }

    this.hero = this.add.image((isle.spawn.col + 0.5) * TILE, (isle.spawn.row + 0.5) * TILE, 'hero-up').setOrigin(0.5, 0.75);

    // HUD
    this.add.image(12, 12, 'coin').setDepth(100);
    this.coinText = label(this, 20, 6, `${this.save.coin}`, 10, PAL.gold).setDepth(100);
    label(this, width - 6, 6, isle.name, 10, PAL.foam).setOrigin(1, 0).setDepth(100);
    this.prompt = label(this, 0, 0, '', 9, PAL.white).setOrigin(0.5, 1).setDepth(100).setVisible(false);
    this.bar = this.add.graphics().setDepth(100);
    this.dialogBox = this.add.graphics().setDepth(105);
    this.dialog = label(this, width / 2, height - 22, '', 10, PAL.white).setOrigin(0.5).setDepth(106);

    const kb = this.input.keyboard!;
    this.keys = kb.addKeys({
      up: 'UP',
      down: 'DOWN',
      left: 'LEFT',
      right: 'RIGHT',
      w: 'W',
      a: 'A',
      s: 'S',
      d: 'D',
      e: 'E',
    }) as typeof this.keys;
    kb.on('keydown-E', () => this.pressAct());
    kb.on('keydown-ESC', () => this.scene.start('Title'));

    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      this.pointerTarget = new Phaser.Math.Vector2(p.worldX, p.worldY);
      const near = this.nearest();
      if (near && !near.hold && Phaser.Math.Distance.Between(p.worldX, p.worldY, near.x, near.y) < 20) near.act();
    });
    this.input.on('pointermove', (p: Phaser.Input.Pointer) => {
      if (p.isDown) this.pointerTarget = new Phaser.Math.Vector2(p.worldX, p.worldY);
    });
    this.input.on('pointerup', () => (this.pointerTarget = null));

    this.cameras.main.fadeIn(700, 0, 0, 0);
    if (this.arrived) {
      const banner = label(this, width / 2, 70, `You reached ${isle.name}`, 16, PAL.white).setOrigin(0.5).setDepth(110).setAlpha(0);
      this.tweens.chain({
        targets: banner,
        tweens: [
          { alpha: 1, duration: 600, delay: 400 },
          { alpha: 1, duration: 2200 },
          { alpha: 0, duration: 700 },
        ],
      });
      this.time.delayedCall(3600, () => this.say('Hold E to dig. Look for an X in the sand.'));
    }
  }

  // ----------------------------------------------------------- interactables

  private interactables(): Interactable[] {
    const list: Interactable[] = [];
    for (const npc of this.isle.npcs) {
      list.push({
        x: (npc.col + 0.5) * TILE,
        y: (npc.row + 0.5) * TILE,
        prompt: 'E: talk',
        hold: false,
        act: () => this.talk(npc),
      });
    }
    list.push({
      x: (this.isle.boat.col + 0.5) * TILE,
      y: (this.isle.boat.row - 0.4) * TILE,
      prompt: 'E: your boat',
      hold: false,
      act: () => this.say('The next leg is still being charted. Dig for treasure while you wait.'),
    });
    return list;
  }

  private nearest(): Interactable | null {
    let best: Interactable | null = null;
    let bestD = 18;
    for (const it of this.interactables()) {
      const d = Phaser.Math.Distance.Between(this.hero.x, this.hero.y, it.x, it.y);
      if (d < bestD) {
        bestD = d;
        best = it;
      }
    }
    return best;
  }

  /** Digging works anywhere on sand or grass; treasure only at the hidden spots. */
  private digHere(): Interactable | null {
    const col = Math.floor(this.hero.x / TILE);
    const row = Math.floor(this.hero.y / TILE);
    const ch = this.isle.map[row]?.[col];
    if (ch !== '.' && ch !== ',') return null;
    const key = `${col},${row}`;
    const spot = this.isle.digSpots.find((s) => s.col === col && s.row === row);
    if (spot && this.save.dug.includes(spot.id)) return null;
    if (!spot && this.emptyHoles.has(key)) return null;
    return {
      x: (col + 0.5) * TILE,
      y: (row + 0.5) * TILE,
      prompt: 'Hold E: dig',
      hold: true,
      act: () => this.finishDig(col, row, spot),
    };
  }

  private pressAct(): void {
    const near = this.nearest();
    if (near) near.act();
  }

  private talk(npc: Npc): void {
    const i = this.npcLine.get(npc.id) ?? 0;
    this.say(npc.lines[i % npc.lines.length]);
    this.npcLine.set(npc.id, i + 1);
  }

  private say(text: string): void {
    const { width, height } = this.scale;
    this.dialog.setText(text).setWordWrapWidth(width - 60);
    this.dialogBox.clear();
    const h = Math.max(24, this.dialog.height + 8);
    this.dialogBox.fillStyle(hex(PAL.hudBg), 0.88).fillRect(20, height - 22 - h / 2, width - 40, h);
    this.dialogBox.lineStyle(1, hex(PAL.hudLine), 1).strokeRect(20.5, height - 22 - h / 2 + 0.5, width - 41, h - 1);
    this.dialog.setVisible(true);
    this.dialogBox.setVisible(true);
    this.dialogTimer?.remove();
    this.dialogTimer = this.time.delayedCall(3200, () => {
      this.dialog.setVisible(false);
      this.dialogBox.setVisible(false);
    });
  }

  private finishDig(col: number, row: number, spot: DigSpot | undefined): void {
    const x = (col + 0.5) * TILE;
    const y = (row + 0.5) * TILE;
    this.add.image(x, y, 'hole').setDepth(1);
    this.cameras.main.shake(120, 0.004);
    if (!spot) {
      this.emptyHoles.add(`${col},${row}`);
      this.say('Just sand.');
      return;
    }
    this.xMarks.get(spot.id)?.destroy();
    this.glints = this.glints.filter((g) => {
      if (g.spot.id === spot.id) g.img.destroy();
      return g.spot.id !== spot.id;
    });
    this.save.dug.push(spot.id);
    this.save.coin += spot.coin;
    writeSave(this.save);
    this.coinText.setText(`${this.save.coin}`);

    const chest = this.add.image(x, y - 2, 'chest').setDepth(50);
    this.tweens.add({ targets: chest, y: y - 14, duration: 500, ease: 'Back.easeOut' });
    this.tweens.add({ targets: chest, alpha: 0, delay: 1400, duration: 500, onComplete: () => chest.destroy() });
    const gain = label(this, x, y - 22, `+${spot.coin}`, 10, PAL.gold).setOrigin(0.5).setDepth(60);
    this.tweens.add({ targets: gain, y: y - 38, alpha: 0, delay: 500, duration: 1200, onComplete: () => gain.destroy() });

    const left = this.isle.digSpots.filter((s) => !this.save.dug.includes(s.id)).length;
    this.say(left > 0 ? `Treasure! ${spot.coin} coin.` : `Treasure! ${spot.coin} coin. That feels like all of it.`);
  }

  // ------------------------------------------------------------------ update

  update(_time: number, deltaMs: number): void {
    const dt = Math.min(deltaMs / 1000, 0.05);
    this.elapsed += dt;
    this.water.tilePositionX = Math.sin(this.elapsed * 0.6) * 4;
    this.water.tilePositionY = this.elapsed * 3;

    this.move(dt);
    this.updateGlints(dt);

    // Prompt and digging
    const near = this.nearest() ?? this.digHere();
    const holding = this.keys.e.isDown || (this.input.activePointer.isDown && !!near?.hold && this.pointerNear(near));
    const showPrompt = near && (!near.hold || this.onDigSpot());
    if (near && showPrompt) {
      this.prompt.setText(near.prompt).setPosition(this.hero.x, this.hero.y - 14).setVisible(true);
    } else {
      this.prompt.setVisible(false);
    }
    if (near?.hold && holding) {
      if (this.digTarget?.x !== near.x || this.digTarget?.y !== near.y) this.digProgress = 0;
      this.digTarget = near;
      this.digProgress += dt;
      if (this.digProgress >= DIG_TIME) {
        this.digProgress = 0;
        this.digTarget = null;
        near.act();
      }
    } else {
      this.digProgress = 0;
      this.digTarget = null;
    }
    this.bar.clear();
    if (this.digProgress > 0) {
      const w = 20;
      this.bar.fillStyle(hex(PAL.ink), 0.9).fillRect(this.hero.x - w / 2 - 1, this.hero.y + 5, w + 2, 4);
      this.bar.fillStyle(hex(PAL.gold), 1).fillRect(this.hero.x - w / 2, this.hero.y + 6, Math.round((w * this.digProgress) / DIG_TIME), 2);
      // A little shovel bob while digging.
      this.hero.setY(this.hero.y + Math.sin(this.elapsed * 20) * 0.3);
    }
  }

  private onDigSpot(): boolean {
    const col = Math.floor(this.hero.x / TILE);
    const row = Math.floor(this.hero.y / TILE);
    return this.isle.digSpots.some((s) => s.col === col && s.row === row && !this.save.dug.includes(s.id));
  }

  private pointerNear(it: Interactable): boolean {
    const p = this.input.activePointer;
    return Phaser.Math.Distance.Between(p.worldX, p.worldY, it.x, it.y) < 20;
  }

  private move(dt: number): void {
    const k = this.keys;
    let mx = (k.right.isDown || k.d.isDown ? 1 : 0) - (k.left.isDown || k.a.isDown ? 1 : 0);
    let my = (k.down.isDown || k.s.isDown ? 1 : 0) - (k.up.isDown || k.w.isDown ? 1 : 0);
    if (mx === 0 && my === 0 && this.pointerTarget) {
      const dx = this.pointerTarget.x - this.hero.x;
      const dy = this.pointerTarget.y - this.hero.y;
      if (Math.hypot(dx, dy) > 4) {
        mx = Math.abs(dx) > 3 ? Math.sign(dx) : 0;
        my = Math.abs(dy) > 3 ? Math.sign(dy) : 0;
      }
    }
    if (this.digProgress > 0) {
      this.hero.setAngle(0);
      return; // stand still while digging
    }
    if (mx === 0 && my === 0) {
      this.walkPhase = 0;
      this.hero.setAngle(0);
      return;
    }
    const len = Math.hypot(mx, my);
    const step = (WALK_SPEED * dt) / len;
    // Move each axis separately so the hero slides along coastlines and palms.
    const nx = this.hero.x + mx * step;
    if (this.canStand(nx, this.hero.y)) this.hero.x = nx;
    const ny = this.hero.y + my * step;
    if (this.canStand(this.hero.x, ny)) this.hero.y = ny;

    if (Math.abs(mx) >= Math.abs(my)) this.facing = mx < 0 ? 'left' : 'right';
    else this.facing = my < 0 ? 'up' : 'down';
    this.hero.setTexture(this.facing === 'left' || this.facing === 'right' ? 'hero-side' : `hero-${this.facing}`);
    this.hero.setFlipX(this.facing === 'left');
    this.walkPhase += dt * 10;
    this.hero.setAngle(Math.sin(this.walkPhase) * 5);
  }

  /** The hero's feet are a small box; every corner must be on walkable ground. */
  private canStand(x: number, y: number): boolean {
    const pts = [
      [x - 4, y - 1],
      [x + 4, y - 1],
      [x - 4, y + 3],
      [x + 4, y + 3],
    ];
    return pts.every(([px, py]) => isWalkable(this.isle.map[Math.floor(py / TILE)]?.[Math.floor(px / TILE)]));
  }

  private updateGlints(dt: number): void {
    for (const g of this.glints) {
      g.next -= dt;
      if (g.next <= 0) {
        g.next = Phaser.Math.FloatBetween(3, 6);
        this.tweens.add({ targets: g.img, alpha: { from: 0, to: 1 }, yoyo: true, duration: 220, repeat: 1 });
      }
    }
  }
}
