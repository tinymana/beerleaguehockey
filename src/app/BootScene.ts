import { FAN_SHEET } from '../match/view/arena/config';
import Phaser from 'phaser';
import { loadArena } from './arenaArt';
import { GOALIE_SHEET } from '../match/view/goalieSprite';
import { REFEREE_FRAMES } from '../match/sim/referee';
import { SKATER_SHEET } from '../match/view/skaterSprite';
import { SCENES } from './config';
import { registerPixelFont } from './pixelFont';

/** Loads the small supplied art every game uses, builds the font, then opens the title screen. */
export class BootScene extends Phaser.Scene {
  constructor() {
    super(SCENES.boot);
  }

  preload(): void {
    this.load.spritesheet(SKATER_SHEET.key, SKATER_SHEET.url, { frameWidth: SKATER_SHEET.cell, frameHeight: SKATER_SHEET.cell });
    this.load.spritesheet(GOALIE_SHEET.key, GOALIE_SHEET.url, { frameWidth: GOALIE_SHEET.cell, frameHeight: GOALIE_SHEET.cell });
    // Broadcast graphics: three of the supplied batch 01 overlays reduced to game size (temporary, until the re-issue).
    for (const name of ['goal_splash', 'tag_power_play', 'tag_faceoff']) this.load.image(`ui/${name}`, `assets/ui/broadcast/${name}.png`);
    // Portraits for the goal and penalty cards: the preset faces at half size.
    this.load.spritesheet('face32', 'assets/character/face32.png', { frameWidth: 32, frameHeight: 32 });
    // The crowd: 64 fans at 16x24, reduced from the Nov 28 concept sheet (stopgap, Decision 100).
    this.load.spritesheet(FAN_SHEET.key, FAN_SHEET.url, { frameWidth: FAN_SHEET.cell[0], frameHeight: FAN_SHEET.cell[1] });
    // The referee, drawn at the 32 px scale: one file a frame, shown unchanged.
    for (const frame of REFEREE_FRAMES) this.load.image(`ref/${frame}`, `assets/referee/32/${frame}.png`);
    // The overhead rink's art waits until something wants it; the developer screens do.
    if (['#arena-lab', '#locker-room'].includes(window.location.hash)) loadArena(this);
    this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, (file: Phaser.Loader.File) => {
      console.error(`[assets] failed to load ${file.key} (${String(file.url)})`);
    });
  }

  create(): void {
    registerPixelFont(this);
    // A dedicated development route: open the page with #arena-lab to land in the Arena Asset Lab.
    const hash = window.location.hash;
    this.scene.start(hash === '#arena-lab' ? SCENES.arenaLab : hash === '#creator' ? SCENES.creator : hash === '#locker-room' ? SCENES.lockerRoom : SCENES.title);
  }
}
