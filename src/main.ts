import './app/broadcast.css';
import './app/touch.css';
import { gameRules } from './app/session';
import { readyRink } from './app/rinkCanvas';
import { sound } from './app/sound';
import Phaser from 'phaser';
import { ArenaLabScene } from './app/ArenaLabScene';
import { BootScene } from './app/BootScene';
import { CreatorScene } from './app/CreatorScene';
import { TitleScene } from './app/TitleScene';
import { GAME_HEIGHT, GAME_WIDTH } from './app/config';
import { LockerRoomTestScene } from './app/LockerRoomTestScene';
import { fitStage } from './app/stage';
import { installTouchControls } from './app/touchControls';
import { SeasonScene } from './app/SeasonScene';
import { SkatingScene } from './app/SkatingScene';

const game = new Phaser.Game({
  type: Phaser.AUTO,
  parent: 'game',
  width: GAME_WIDTH,
  height: GAME_HEIGHT,
  transparent: true,
  pixelArt: true,
  roundPixels: true,
  banner: false,
  input: { gamepad: true },
  scale: { mode: Phaser.Scale.NONE, zoom: 1 },
  scene: [BootScene, TitleScene, SkatingScene, ArenaLabScene, CreatorScene, LockerRoomTestScene, SeasonScene],
});

installTouchControls();
fitStage(game);

// The figures for the 2.5D rink: on their way before anyone presses play.
void readyRink();

// Browsers only let a page make noise once someone has touched it.
sound.setOn(gameRules.current.sound);
for (const type of ['keydown', 'pointerdown', 'touchend']) window.addEventListener(type, () => sound.wake(), { capture: true });

// Debug handle for automated browser checks.
(window as unknown as { __blh: unknown }).__blh = { game };
