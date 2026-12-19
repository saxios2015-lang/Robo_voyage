import Phaser from 'phaser';
import { PAL } from '../art/palette';

// Small, high-contrast text for a 480 x 270 canvas.
export function label(
  scene: Phaser.Scene,
  x: number,
  y: number,
  text: string,
  size = 10,
  colour: string = PAL.foam,
): Phaser.GameObjects.Text {
  return scene.add
    .text(x, y, text, {
      fontFamily: '"Courier New", Courier, monospace',
      fontSize: `${size}px`,
      fontStyle: 'bold',
      color: colour,
      stroke: PAL.ink,
      strokeThickness: 3,
      align: 'center',
    })
    .setResolution(1);
}
