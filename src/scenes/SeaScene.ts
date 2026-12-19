import Phaser from 'phaser';
import { PAL, hex } from '../art/palette';
import { label } from '../ui/text';
import { LEGS, type CurrentBand, type LegData, type WaveTrigger, type Whirlpool } from '../data/legs';
import { ISLANDS, TILE, type IslandData } from '../data/islands';
import { freshSave, loadSave, writeSave, type SaveData } from '../systems/save';

type Side = 'left' | 'right';
type State = 'sailing' | 'capsized' | 'landing';

interface Wave {
  /** Unit direction of travel. */
  dx: number;
  dy: number;
  /** Position of the crest along the travel axis (x for east/west waves, y for north). */
  pos: number;
  /** Centre of the crest across the travel axis, and its half length. */
  across: number;
  half: number;
  speed: number;
  strength: number; // 1 for a set-piece wave, less for a random swell
  hit: boolean;
  age: number;
}

interface TrailDot {
  x: number;
  y: number;
  life: number;
}

// Tuning. Speeds are px/s, accelerations px/s^2. The spec's dinghy "rowed well" is speed 1.0.
const TUNE = {
  strokeImpulse: 24,
  goodRhythm: [0.28, 1.1] as const,
  forwardDrag: 0.55,
  sideDrag: 3.2,
  spinDrag: 3.0,
  turnPerStroke: 0.95, // rad/s added by a stroke on one side only
  wobblePerStroke: 0.32, // rad/s added by a stroke in good rhythm
  strokeCost: 6,
  staminaRegenRowing: 5,
  staminaRegenCoasting: 22,
  tiltDecay: 16,
  maxHull: 3,
  islandScale: 0.5,
};

export class SeaScene extends Phaser.Scene {
  private leg!: LegData;
  private islandData!: IslandData;
  private save!: SaveData;

  // Boat state
  private pos = new Phaser.Math.Vector2();
  private vel = new Phaser.Math.Vector2();
  private heading = 0; // radians, 0 = north, clockwise positive
  private spin = 0;
  private stamina = 100;
  private tilt = 0;
  private hull = TUNE.maxHull;
  private lastStroke = { side: null as Side | null, time: -10 };
  private oarSwing: Record<Side, number> = { left: 1, right: 1 }; // 0..1 progress of the last stroke
  private strokes = 0;
  private invulnerable = 0;
  private state: State = 'sailing';
  private firedWaves = new Set<WaveTrigger>();
  private waves: Wave[] = [];
  private nextRandomWave = 0;
  private trail: TrailDot[] = [];
  private trailTimer = 0;
  private elapsed = 0;

  // Display
  private water!: Phaser.GameObjects.TileSprite;
  private sparkle!: Phaser.GameObjects.TileSprite;
  private boat!: Phaser.GameObjects.Image;
  private rower!: Phaser.GameObjects.Image;
  private fx!: Phaser.GameObjects.Graphics;
  private oars!: Phaser.GameObjects.Graphics;
  private whirlSprites: { data: Whirlpool; img: Phaser.GameObjects.Image }[] = [];
  private hud!: Phaser.GameObjects.Graphics;
  private needle!: Phaser.GameObjects.Image;
  private hullIcons: Phaser.GameObjects.Image[] = [];
  private coinText!: Phaser.GameObjects.Text;
  private hint!: Phaser.GameObjects.Text;
  private banner!: Phaser.GameObjects.Text;
  private boatIcon!: Phaser.GameObjects.Image;
  private currentStreaks: { x: number; y: number; band: CurrentBand }[] = [];

  constructor() {
    super('Sea');
  }

  init(data: { legId?: number }): void {
    const leg = LEGS.find((l) => l.id === (data.legId ?? 1));
    if (!leg) throw new Error(`No leg ${data.legId}`);
    this.leg = leg;
    const isle = ISLANDS.find((i) => i.id === leg.islandId);
    if (!isle) throw new Error(`No island ${leg.islandId}`);
    this.islandData = isle;
    this.save = loadSave() ?? freshSave();
    this.whirlSprites = [];
    this.hullIcons = [];
    this.currentStreaks = [];
  }

  create(): void {
    const { width, height } = this.scale;
    const leg = this.leg;

    // Sea background: tile sprites fixed to the screen, scrolled with the camera.
    this.water = this.add.tileSprite(0, 0, width, height, 'water').setOrigin(0).setScrollFactor(0);
    this.sparkle = this.add.tileSprite(0, 0, width, height, 'sparkle').setOrigin(0).setScrollFactor(0).setAlpha(0.75);

    this.fx = this.add.graphics();

    // Hazards
    for (const h of leg.hazards) {
      if (h.kind === 'whirlpool') {
        const img = this.add.image(h.x, h.y, 'whirlpool').setScale((h.radius * 0.75) / 64);
        this.whirlSprites.push({ data: h, img });
      } else if (h.kind === 'rocks') {
        for (const r of h.rocks) this.add.image(r.x, r.y, 'rock').setScale(r.r / 9);
      } else if (h.kind === 'current') {
        const rand = new Phaser.Math.RandomDataGenerator([`current-${h.y}`]);
        for (let i = 0; i < Math.floor((leg.width * h.height) / 2200); i++) {
          this.currentStreaks.push({ x: rand.between(0, leg.width), y: h.y + rand.between(0, h.height), band: h });
        }
      }
    }

    // The first island, drawn from the same map the island scene walks on.
    this.add.image(leg.island.x, leg.island.y, `island-${this.islandData.id}`).setOrigin(0).setScale(TUNE.islandScale);

    this.oars = this.add.graphics();
    this.boat = this.add.image(0, 0, 'dinghy');
    this.rower = this.add.image(0, 0, 'rower');

    this.cameras.main.setBounds(0, 0, leg.width, leg.height);
    this.cameras.main.startFollow(this.boat, true, 0.12, 0.12);

    this.createHud();
    this.createInput();
    this.resetToStart(false);
    this.cameras.main.fadeIn(600, 0, 0, 0);
  }

  // ---------------------------------------------------------------- setup

  private createHud(): void {
    const { width, height } = this.scale;
    this.hud = this.add.graphics().setScrollFactor(0).setDepth(100);

    for (let i = 0; i < TUNE.maxHull; i++) {
      this.hullIcons.push(this.add.image(12 + i * 10, 12, 'plank').setScrollFactor(0).setDepth(101));
    }
    this.add.image(12, 46, 'coin').setScrollFactor(0).setDepth(101);
    this.coinText = label(this, 20, 40, `${this.save.coin}`, 10, PAL.gold).setScrollFactor(0).setDepth(101);

    this.add.image(width - 26, 28, 'compass').setScrollFactor(0).setDepth(101);
    this.needle = this.add.image(width - 26, 28, 'needle').setScrollFactor(0).setDepth(102);

    this.add.image(width / 2 + 84, 9, 'isle-icon').setScrollFactor(0).setDepth(101);
    this.boatIcon = this.add.image(width / 2 - 80, 9, 'boat-icon').setScrollFactor(0).setDepth(102);

    this.hint = label(this, width / 2, height - 22, 'Tap A and D (or Left and Right) in turn to row.\nTap one side only to turn that way.', 9)
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(101);
    this.banner = label(this, width / 2, height / 2 - 30, '', 16, PAL.white)
      .setOrigin(0.5)
      .setScrollFactor(0)
      .setDepth(110)
      .setAlpha(0);

    // On-screen oar buttons for touch.
    if (this.sys.game.device.input.touch) {
      label(this, 28, height - 26, 'OAR', 12).setOrigin(0.5).setScrollFactor(0).setDepth(101).setAlpha(0.7);
      label(this, width - 28, height - 26, 'OAR', 12).setOrigin(0.5).setScrollFactor(0).setDepth(101).setAlpha(0.7);
    }
  }

  private createInput(): void {
    const kb = this.input.keyboard;
    if (kb) {
      kb.on('keydown-A', () => this.stroke('left'));
      kb.on('keydown-LEFT', () => this.stroke('left'));
      kb.on('keydown-D', () => this.stroke('right'));
      kb.on('keydown-RIGHT', () => this.stroke('right'));
      kb.on('keydown-ESC', () => this.scene.start('Title'));
    }
    this.input.on('pointerdown', (p: Phaser.Input.Pointer) => {
      this.stroke(p.x < this.scale.width / 2 ? 'left' : 'right');
    });
  }

  private resetToStart(washedBack: boolean): void {
    const leg = this.leg;
    this.pos.set(leg.start.x, leg.start.y);
    this.vel.set(0, 0);
    this.heading = 0;
    this.spin = 0;
    this.stamina = 100;
    this.tilt = 0;
    this.hull = TUNE.maxHull;
    this.invulnerable = 1.5;
    this.waves = [];
    this.firedWaves.clear();
    this.trail = [];
    this.scheduleRandomWave();
    this.boat.setAlpha(1).setScale(1);
    this.rower.setAlpha(1);
    this.state = 'sailing';
    this.syncBoat();
    this.cameras.main.centerOn(this.pos.x, this.pos.y);
    if (washedBack) {
      this.showBanner('Washed back to the harbour', 2200);
    }
  }

  private scheduleRandomWave(): void {
    const [lo, hi] = this.leg.randomWaveEvery;
    this.nextRandomWave = lo > 0 ? this.elapsed + Phaser.Math.FloatBetween(lo, hi) : Infinity;
  }

  // -------------------------------------------------------------- rowing

  private stroke(side: Side): void {
    if (this.state !== 'sailing') return;
    const now = this.elapsed;
    const gap = now - this.lastStroke.time;
    const alternate = this.lastStroke.side !== null && this.lastStroke.side !== side;

    // Good rhythm: alternating sides at a steady beat. Mashing or one side only mostly turns.
    let quality: number;
    if (alternate && gap >= TUNE.goodRhythm[0] && gap <= TUNE.goodRhythm[1]) quality = 1;
    else if (alternate && gap < TUNE.goodRhythm[0]) quality = 0.4;
    else if (gap > TUNE.goodRhythm[1]) quality = 0.75; // first stroke after a rest
    else quality = 0.35; // same side again

    const tired = 0.35 + 0.65 * (this.stamina / 100);
    const thrust = TUNE.strokeImpulse * quality * tired;
    this.vel.x += Math.sin(this.heading) * thrust;
    this.vel.y += -Math.cos(this.heading) * thrust;

    // Tap left to turn left (counter-clockwise), right to turn right.
    const dir = side === 'left' ? -1 : 1;
    const turn = quality === 1 ? TUNE.wobblePerStroke : TUNE.turnPerStroke;
    this.spin += dir * turn * (0.5 + 0.5 * tired);

    this.stamina = Math.max(0, this.stamina - TUNE.strokeCost);
    this.oarSwing[side] = 0;
    this.lastStroke = { side, time: now };
    this.strokes++;
    if (this.strokes === 12) {
      this.tweens.add({ targets: this.hint, alpha: 0, duration: 1200 });
    }
  }

  // -------------------------------------------------------------- update

  update(_time: number, deltaMs: number): void {
    const dt = Math.min(deltaMs / 1000, 0.05);
    this.elapsed += dt;

    if (this.state === 'sailing') this.simulate(dt);
    else if (this.state === 'landing') {
      this.vel.scale(Math.exp(-2 * dt));
      this.pos.x += this.vel.x * dt;
      this.pos.y += this.vel.y * dt;
    }

    this.updateWaves(dt);
    this.syncBoat();
    this.drawFx(dt);
    this.drawHud();

    const cam = this.cameras.main;
    this.water.tilePositionX = cam.scrollX;
    this.water.tilePositionY = cam.scrollY;
    this.sparkle.tilePositionX = cam.scrollX + Math.sin(this.elapsed * 0.7) * 8;
    this.sparkle.tilePositionY = cam.scrollY + Math.cos(this.elapsed * 0.5) * 5;
    for (const w of this.whirlSprites) w.img.rotation += dt * 1.6;
  }

  private simulate(dt: number): void {
    const leg = this.leg;
    const fwdX = Math.sin(this.heading);
    const fwdY = -Math.cos(this.heading);

    // Keel: water resists sideways motion much more than forward motion.
    const along = this.vel.x * fwdX + this.vel.y * fwdY;
    const sideX = this.vel.x - along * fwdX;
    const sideY = this.vel.y - along * fwdY;
    const a = along * Math.exp(-TUNE.forwardDrag * dt);
    const s = Math.exp(-TUNE.sideDrag * dt);
    this.vel.set(a * fwdX + sideX * s, a * fwdY + sideY * s);

    this.spin *= Math.exp(-TUNE.spinDrag * dt);
    this.heading += this.spin * dt;

    // Stamina refills while coasting.
    const coasting = this.elapsed - this.lastStroke.time > 0.7;
    this.stamina = Math.min(100, this.stamina + (coasting ? TUNE.staminaRegenCoasting : TUNE.staminaRegenRowing) * dt);
    this.tilt = Math.max(0, this.tilt - TUNE.tiltDecay * dt);
    this.invulnerable = Math.max(0, this.invulnerable - dt);
    for (const side of ['left', 'right'] as Side[]) this.oarSwing[side] = Math.min(1, this.oarSwing[side] + dt / 0.35);

    // Hazards
    for (const h of leg.hazards) {
      if (h.kind === 'current') {
        if (this.pos.y >= h.y && this.pos.y <= h.y + h.height) {
          this.vel.x += h.dx * h.strength * dt;
          this.vel.y += h.dy * h.strength * dt;
        }
      } else if (h.kind === 'whirlpool') {
        const dx = h.x - this.pos.x;
        const dy = h.y - this.pos.y;
        const d = Math.hypot(dx, dy);
        if (d < h.core) {
          this.capsize('The whirlpool took you under');
          return;
        }
        if (d < h.radius) {
          const k = 1 - d / h.radius;
          const pull = h.pull * (0.25 + 0.75 * k);
          // Pull inward, plus a clockwise swirl.
          this.vel.x += (dx / d) * pull * dt + (-dy / d) * pull * 0.6 * k * dt;
          this.vel.y += (dy / d) * pull * dt + (dx / d) * pull * 0.6 * k * dt;
          this.tilt += 14 * k * dt * 2;
        }
      } else if (h.kind === 'rocks') {
        for (const r of h.rocks) {
          const dx = this.pos.x - r.x;
          const dy = this.pos.y - r.y;
          const d = Math.hypot(dx, dy) || 1;
          const reach = r.r + 7;
          if (d < reach) {
            const nx = dx / d;
            const ny = dy / d;
            this.pos.set(r.x + nx * reach, r.y + ny * reach);
            const vn = this.vel.x * nx + this.vel.y * ny;
            if (vn < 0) {
              this.vel.x -= 1.6 * vn * nx;
              this.vel.y -= 1.6 * vn * ny;
            }
            if (this.invulnerable <= 0) this.damage(1);
          }
        }
      } else if (h.kind === 'wave') {
        if (!this.firedWaves.has(h) && this.pos.y < h.triggerY) {
          this.firedWaves.add(h);
          this.spawnWave(h.from, h.speed, 1);
        }
      }
    }

    // Random swells, kept away from the set pieces.
    if (this.elapsed > this.nextRandomWave) {
      const nearWhirl = this.whirlSprites.some((w) => Math.hypot(w.data.x - this.pos.x, w.data.y - this.pos.y) < 450);
      if (!nearWhirl && this.waves.length === 0) {
        const from = Phaser.Utils.Array.GetRandom(['east', 'west', 'north'] as const);
        this.spawnWave(from, 55, 0.6);
      }
      this.scheduleRandomWave();
    }

    // Soft edges of the world.
    const margin = 24;
    if (this.pos.x < margin) this.vel.x += 120 * dt;
    if (this.pos.x > leg.width - margin) this.vel.x -= 120 * dt;
    if (this.pos.y > leg.height - margin) this.vel.y -= 120 * dt;

    this.pos.x += this.vel.x * dt;
    this.pos.y += this.vel.y * dt;
    this.pos.x = Phaser.Math.Clamp(this.pos.x, 4, leg.width - 4);
    this.pos.y = Phaser.Math.Clamp(this.pos.y, 4, leg.height - 4);

    // Foam trail
    this.trailTimer -= dt;
    if (this.vel.length() > 12 && this.trailTimer <= 0) {
      this.trailTimer = 0.06;
      this.trail.push({ x: this.pos.x - fwdX * 11, y: this.pos.y - fwdY * 11, life: 1 });
    }

    if (this.tilt >= 100) {
      this.capsize('Capsized!');
      return;
    }
    this.checkLanding();
  }

  private spawnWave(from: 'east' | 'west' | 'north', speed: number, strength: number): void {
    const { width, height } = this.scale;
    if (from === 'north') {
      this.waves.push({ dx: 0, dy: 1, pos: this.pos.y - height * 0.5 - 40, across: this.pos.x, half: width, speed, strength, hit: false, age: 0 });
    } else {
      const dx = from === 'east' ? -1 : 1;
      this.waves.push({ dx, dy: 0, pos: this.pos.x - dx * (width * 0.5 + 30), across: this.pos.y, half: height, speed, strength, hit: false, age: 0 });
    }
  }

  private updateWaves(dt: number): void {
    for (const w of this.waves) {
      w.pos += (w.dx !== 0 ? w.dx : w.dy) * w.speed * dt;
      w.age += dt;
      if (w.hit || this.state !== 'sailing') continue;
      const boatAlong = w.dy !== 0 ? this.pos.y * w.dy : this.pos.x * w.dx;
      const crestAlong = w.pos * (w.dy !== 0 ? w.dy : w.dx);
      const boatAcross = w.dy !== 0 ? this.pos.x : this.pos.y;
      if (Math.abs(boatAcross - w.across) > w.half) continue;
      if (crestAlong >= boatAlong - 4) {
        w.hit = true;
        // Side-on is dangerous, bow or stern into the wave is safe.
        const sideOn = Math.abs(Math.sin(this.heading) * w.dy - -Math.cos(this.heading) * w.dx);
        this.tilt += (15 + 95 * sideOn * sideOn) * w.strength;
        this.vel.x += w.dx * 40 * w.strength;
        this.vel.y += w.dy * 40 * w.strength;
        this.cameras.main.shake(260, 0.006 + 0.01 * sideOn * w.strength);
      }
    }
    this.waves = this.waves.filter((w) => w.age < 20);
  }

  private damage(n: number): void {
    this.hull -= n;
    this.invulnerable = 1.2;
    this.cameras.main.shake(200, 0.012);
    this.boat.setTint(hex(PAL.red));
    this.time.delayedCall(180, () => this.boat.clearTint());
    if (this.hull <= 0) this.capsize('Your boat sank');
  }

  private capsize(reason: string): void {
    if (this.state !== 'sailing') return;
    this.state = 'capsized';
    // Washing back costs 20 percent of carried coin (the spec's recommended penalty).
    this.save.coin = Math.floor(this.save.coin * 0.8);
    this.save.capsizes += 1;
    writeSave(this.save);
    this.coinText.setText(`${this.save.coin}`);
    this.showBanner(reason, 1800);
    this.tweens.add({ targets: [this.boat, this.rower], alpha: 0, angle: '+=200', duration: 1200, ease: 'Quad.easeIn' });
    this.cameras.main.shake(400, 0.01);
    this.time.delayedCall(1500, () => this.cameras.main.fadeOut(500, 0, 0, 0));
    this.time.delayedCall(2100, () => {
      this.resetToStart(true);
      this.cameras.main.fadeIn(500, 0, 0, 0);
    });
  }

  private checkLanding(): void {
    const fwdX = Math.sin(this.heading);
    const fwdY = -Math.cos(this.heading);
    const bx = this.pos.x + fwdX * 10;
    const by = this.pos.y + fwdY * 10;
    const tileSize = TILE * TUNE.islandScale;
    const tx = Math.floor((bx - this.leg.island.x) / tileSize);
    const ty = Math.floor((by - this.leg.island.y) / tileSize);
    const ch = this.islandData.map[ty]?.[tx];
    if (!ch || ch === '~') return;

    this.state = 'landing';
    this.vel.scale(0.3);
    // Landing saves silently: the player never sees the word checkpoint.
    this.save.islandReached = Math.max(this.save.islandReached, this.islandData.id);
    writeSave(this.save);
    this.time.delayedCall(700, () => this.cameras.main.fadeOut(900, 0, 0, 0));
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      if (this.state === 'landing') this.scene.start('Island', { islandId: this.islandData.id, arrived: true });
    });
  }

  // ------------------------------------------------------------- drawing

  private syncBoat(): void {
    if (this.state === 'capsized') return;
    // Tilt squashes the hull sideways, a cheap stand-in for a roll animation.
    const roll = 1 - Math.min(this.tilt, 100) / 260;
    const bob = Math.sin(this.elapsed * 3) * 0.04;
    this.boat.setPosition(this.pos.x, this.pos.y).setRotation(this.heading + bob * (1 + this.tilt / 40)).setScale(roll, 1);
    const blink = this.invulnerable > 0 && this.state === 'sailing' && Math.floor(this.elapsed * 10) % 2 === 0;
    this.boat.setAlpha(blink ? 0.55 : 1);
    // Rower sits just aft of centre.
    const fx = Math.sin(this.heading);
    const fy = -Math.cos(this.heading);
    this.rower.setPosition(this.pos.x - fx * 1, this.pos.y - fy * 1).setRotation(this.boat.rotation).setScale(roll, 1);

    // Oars: each sweeps from forward to aft during a stroke, then rests out to the side.
    this.oars.clear();
    for (const side of ['left', 'right'] as Side[]) {
      const sgn = side === 'left' ? -1 : 1;
      const t = this.oarSwing[side];
      const sweep = t < 1 ? Phaser.Math.Linear(-0.7, 0.6, Phaser.Math.Easing.Sine.Out(t)) : 0.15;
      const lockX = sgn * 6 * roll;
      const lockY = 1;
      // Local oar direction: straight out to the side, rotated toward the bow (negative) or stern.
      const ang = sgn * sweep;
      const ox = sgn * Math.cos(ang);
      const oy = Math.sin(ang);
      const len = 11;
      const rot = this.boat.rotation;
      const c = Math.cos(rot);
      const sn = Math.sin(rot);
      const wx = (lx: number, ly: number) => this.pos.x + lx * c - ly * sn;
      const wy = (lx: number, ly: number) => this.pos.y + lx * sn + ly * c;
      const x0 = wx(lockX - ox * 3, lockY - oy * 3);
      const y0 = wy(lockX - ox * 3, lockY - oy * 3);
      const x1 = wx(lockX + ox * len, lockY + oy * len);
      const y1 = wy(lockX + ox * len, lockY + oy * len);
      this.oars.lineStyle(1, hex(PAL.woodDark), 1).lineBetween(x0, y0, x1, y1);
      this.oars.fillStyle(hex(PAL.woodLight), 1).fillRect(Math.round(x1) - 1, Math.round(y1) - 1, 3, 3);
      if (t < 0.6 && this.state === 'sailing') {
        this.oars.fillStyle(hex(PAL.foam), 1 - t).fillRect(Math.round(x1) - 2, Math.round(y1) + 1, 2, 1);
      }
    }
  }

  private drawFx(dt: number): void {
    const g = this.fx;
    g.clear();
    const cam = this.cameras.main;
    const view = new Phaser.Geom.Rectangle(cam.scrollX - 20, cam.scrollY - 20, cam.width + 40, cam.height + 40);

    // Current bands: a darker stripe with streaks drifting along the flow.
    for (const h of this.leg.hazards) {
      if (h.kind !== 'current') continue;
      if (h.y > view.bottom || h.y + h.height < view.top) continue;
      g.fillStyle(hex(PAL.deepSea), 0.45).fillRect(view.x, h.y, view.width, h.height);
      g.fillStyle(hex(PAL.seaLight), 0.9);
      for (let x = Math.floor(view.x / 8) * 8; x < view.right; x += 8) {
        g.fillRect(x, h.y + ((x / 8) % 2) * 2, 4, 1);
        g.fillRect(x + 4, h.y + h.height - 1 - ((x / 8) % 2) * 2, 4, 1);
      }
    }
    g.fillStyle(hex(PAL.foam), 0.7);
    for (const s of this.currentStreaks) {
      const b = s.band;
      s.x += b.dx * b.strength * 1.4 * dt;
      s.y += b.dy * b.strength * 1.4 * dt;
      if (s.x < 0) s.x += this.leg.width;
      if (s.x > this.leg.width) s.x -= this.leg.width;
      if (s.y > b.y + b.height) s.y -= b.height;
      if (s.y < b.y) s.y += b.height;
      if (!view.contains(s.x, s.y)) continue;
      if (b.dx !== 0) g.fillRect(Math.round(s.x), Math.round(s.y), 10, 1);
      else g.fillRect(Math.round(s.x), Math.round(s.y), 1, 10);
    }

    // Foam trail
    for (const t of this.trail) {
      t.life -= dt * 0.9;
      if (t.life <= 0) continue;
      g.fillStyle(hex(PAL.foam), t.life * 0.8).fillRect(Math.round(t.x), Math.round(t.y), t.life > 0.5 ? 2 : 1, 1);
    }
    this.trail = this.trail.filter((t) => t.life > 0);

    // Waves: a jagged foam crest with a lighter swell trailing behind it.
    for (const w of this.waves) {
      const vertical = w.dx !== 0; // crest runs north-south
      const step = 3;
      const fade = Math.min(1, w.age / 0.5);
      const thick = w.strength >= 1 ? 16 : 10;
      for (let a = -w.half; a < w.half; a += step) {
        const acrossPos = w.across + a;
        const wob = Math.round(Math.sin(acrossPos * 0.08 + w.age * 4) * 2 + Math.sin(acrossPos * 0.31) * 1);
        const crest = w.pos + wob * (vertical ? 1 : 1);
        // Behind the crest is opposite the travel direction.
        const back = vertical ? -w.dx : -w.dy;
        for (let k = 0; k < thick; k += 2) {
          const alpha = (0.55 * (1 - k / thick)) * fade;
          g.fillStyle(hex(k < 2 ? PAL.white : k < 6 ? PAL.foam : PAL.seaLight), k < 2 ? fade : alpha);
          const p = crest + back * k;
          if (vertical) g.fillRect(Math.round(p), Math.round(acrossPos), 2, step);
          else g.fillRect(Math.round(acrossPos), Math.round(p), step, 2);
        }
      }
    }
  }

  private drawHud(): void {
    const { width } = this.scale;
    const g = this.hud;
    g.clear();

    // Hull planks
    this.hullIcons.forEach((icon, i) => icon.setTexture(i < this.hull ? 'plank' : 'plank-empty'));

    // Stamina and tilt bars
    const bar = (y: number, value: number, colour: string, warn = false) => {
      g.fillStyle(hex(PAL.ink), 0.8).fillRect(6, y, 54, 6);
      g.fillStyle(hex(warn ? PAL.red : colour), 1).fillRect(7, y + 1, Math.round(52 * Phaser.Math.Clamp(value, 0, 1)), 4);
    };
    bar(20, this.stamina / 100, PAL.green, this.stamina < 25);
    bar(29, this.tilt / 100, PAL.gold, this.tilt > 60);

    // Distance bar: fills as the boat nears the island.
    const target = this.islandTarget();
    const total = Phaser.Math.Distance.Between(this.leg.start.x, this.leg.start.y, target.x, target.y);
    const left = Phaser.Math.Distance.Between(this.pos.x, this.pos.y, target.x, target.y);
    const progress = Phaser.Math.Clamp(1 - left / total, 0, 1);
    const bx = width / 2 - 78;
    g.fillStyle(hex(PAL.ink), 0.8).fillRect(bx - 1, 6, 158, 6);
    g.fillStyle(hex(PAL.seaLight), 1).fillRect(bx, 7, Math.round(156 * progress), 4);
    this.boatIcon.setX(bx + Math.round(156 * progress));

    // Compass needle points at the island in world space (north is up on screen).
    this.needle.setRotation(Math.atan2(target.x - this.pos.x, -(target.y - this.pos.y)));
  }

  private islandTarget(): { x: number; y: number } {
    // The beach on the island's south side.
    const s = TILE * TUNE.islandScale;
    return { x: this.leg.island.x + (this.islandData.boat.col + 0.5) * s, y: this.leg.island.y + this.islandData.boat.row * s };
  }

  private showBanner(text: string, ms: number): void {
    this.banner.setText(text).setAlpha(0);
    this.tweens.killTweensOf(this.banner);
    this.tweens.chain({
      targets: this.banner,
      tweens: [
        { alpha: 1, duration: 300 },
        { alpha: 1, duration: ms },
        { alpha: 0, duration: 500 },
      ],
    });
  }

  /** Playtesting helper: `game.scene.getScene('Sea').debugTeleport(700, 3500)`. */
  debugTeleport(x: number, y: number): void {
    this.pos.set(x, y);
    this.vel.set(0, 0);
  }

  debugState(): Record<string, number | string> {
    return { x: this.pos.x, y: this.pos.y, heading: this.heading, speed: this.vel.length(), stamina: this.stamina, tilt: this.tilt, hull: this.hull, state: this.state };
  }
}
