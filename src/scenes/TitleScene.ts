import Phaser from 'phaser';
import { PAL } from '../art/palette';
import { label } from '../ui/text';
import { clearSave, freshSave, loadSave, writeSave } from '../systems/save';
import { ISLANDS } from '../data/islands';

export class TitleScene extends Phaser.Scene {
  private water!: Phaser.GameObjects.TileSprite;
  private sparkle!: Phaser.GameObjects.TileSprite;
  private boat!: Phaser.GameObjects.Container;

  constructor() {
    super('Title');
  }

  create(): void {
    const { width, height } = this.scale;
    this.water = this.add.tileSprite(0, 0, width, height, 'water').setOrigin(0);
    this.sparkle = this.add.tileSprite(0, 0, width, height, 'sparkle').setOrigin(0).setAlpha(0.8);
    this.boat = this.add.container(width / 2, 150, [this.add.image(0, 0, 'dinghy'), this.add.image(0, -1, 'rower')]).setScale(2);

    label(this, width / 2, 46, "KING BEN'S VOYAGE", 26, PAL.gold).setOrigin(0.5);
    label(this, width / 2, 76, 'one small boat, one very big sea', 10).setOrigin(0.5);

    const save = loadSave();
    const canContinue = !!save && save.islandReached > 0;
    const options: { text: string; run: () => void }[] = [
      {
        text: canContinue ? 'New voyage (N)' : 'Set off (Space)',
        run: () => {
          clearSave();
          writeSave(freshSave());
          this.scene.start('Sea', { legId: 1 });
        },
      },
    ];
    if (canContinue && save) {
      const isle = ISLANDS.find((i) => i.id === save.islandReached);
      options.unshift({
        text: `Continue at ${isle?.name ?? 'the last island'} (Space)`,
        run: () => this.scene.start('Island', { islandId: save.islandReached }),
      });
    }

    options.forEach((opt, i) => {
      const t = label(this, width / 2, 196 + i * 18, opt.text, 12, i === 0 ? PAL.white : PAL.foam)
        .setOrigin(0.5)
        .setInteractive({ useHandCursor: true });
      t.on('pointerdown', opt.run);
      t.on('pointerover', () => t.setColor(PAL.gold));
      t.on('pointerout', () => t.setColor(i === 0 ? PAL.white : PAL.foam));
    });

    label(this, width / 2, height - 14, 'Row: tap A and D (or Left and Right) in turn', 9, PAL.foam).setOrigin(0.5);

    const kb = this.input.keyboard;
    kb?.once('keydown-SPACE', options[0].run);
    kb?.once('keydown-ENTER', options[0].run);
    if (canContinue) kb?.once('keydown-N', options[1].run);
  }

  update(time: number): void {
    this.water.tilePositionY -= 0.15;
    this.sparkle.tilePositionY -= 0.25;
    this.sparkle.tilePositionX = Math.sin(time / 1500) * 6;
    this.boat.setAngle(Math.sin(time / 700) * 3);
  }
}
