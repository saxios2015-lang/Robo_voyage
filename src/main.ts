import Phaser from 'phaser';
import { BootScene } from './scenes/BootScene';
import { TitleScene } from './scenes/TitleScene';
import { SeaScene } from './scenes/SeaScene';
import { IslandScene } from './scenes/IslandScene';

// Rendered at 480 x 270 and scaled up with nearest-neighbour filtering (see the spec's art direction).
const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: 480,
  height: 270,
  backgroundColor: '#16304f',
  pixelArt: true,
  roundPixels: true,
  scale: {
    mode: Phaser.Scale.FIT,
    autoCenter: Phaser.Scale.CENTER_BOTH,
  },
  input: { activePointers: 3 },
  scene: [BootScene, TitleScene, SeaScene, IslandScene],
});

// Handy for playtesting from the browser console.
(window as unknown as { game: Phaser.Game }).game = game;
