/**
 * The scorebug and the player's own plate, for a game on the ice. Code-drawn in the game's font and palette:
 * temporary until the broadcast graphics are re-issued at game size. The layout follows 16-bit sports games:
 * a small solid block out of the way of the play.
 */
import Phaser from 'phaser';
import { GAME_HEIGHT, UI } from './config';
import { addText, fontText } from './pixelFont';

export interface BugState {
  names: readonly [string, string];
  score: readonly [number, number];
  period: string;
  clock: string;
  /** What time it is on the wall of the rink (the television graphics only). */
  night?: string;
  /** "Power play 0:12" and whose, or null. */
  extra: { text: string; team: 0 | 1 | -1 } | null;
  /** Shootout marks instead of a score, when there is one. */
  marks: readonly [string, string] | null;
}

export interface PlateState { name: string; detail: string; face: number; /** 0 to 1: how ready the next burst is. */ burst: number; charge: number }

const X = 6;
const Y = 6;
const ROW = 13;
const NAME = 62;

export class Hud {
  private readonly box: Phaser.GameObjects.Graphics;
  private readonly words: Phaser.GameObjects.BitmapText[];
  private readonly plate: Phaser.GameObjects.Graphics;
  private readonly plateWords: Phaser.GameObjects.BitmapText[];
  private readonly face: Phaser.GameObjects.Image;
  private drawn = '';
  private plateDrawn = '';

  constructor(scene: Phaser.Scene, depth: number, private readonly colours: readonly [number, number]) {
    this.box = scene.add.graphics().setScrollFactor(0).setDepth(depth);
    const word = (x: number, y: number, tint: number, origin = 0): Phaser.GameObjects.BitmapText => addText(scene, x, y, '', tint).setOrigin(origin, 0).setScrollFactor(0).setDepth(depth + 1);
    this.words = [
      word(X + 9, Y + 4, UI.white), word(X + 9, Y + 4 + ROW, UI.white),
      word(X + NAME + 21, Y + 4, UI.navy, 1), word(X + NAME + 21, Y + 4 + ROW, UI.navy, 1),
      word(X + NAME + 45, Y + 4, UI.gold, 0.5), word(X + NAME + 45, Y + 4 + ROW, UI.white, 0.5),
      word(X + 9, Y + 5 + ROW * 2, UI.navy),
    ];
    this.plate = scene.add.graphics().setScrollFactor(0).setDepth(depth);
    this.plateWords = [word(44, GAME_HEIGHT - 33, UI.gold), word(44, GAME_HEIGHT - 22, UI.ice)];
    this.face = scene.add.image(8, GAME_HEIGHT - 39, 'face32', 0).setOrigin(0, 0).setScrollFactor(0).setDepth(depth + 1);
    this.showPlate(null);
  }

  /** What it says now, for the television graphics. */
  last: BugState | null = null;

  update(s: BugState): void {
    this.last = s;
    const key = JSON.stringify(s);
    if (key === this.drawn) return;
    this.drawn = key;
    const g = this.box.clear();
    const wide = NAME + 68;
    const tall = ROW * 2 + (s.extra ? ROW + 1 : 0);
    g.fillStyle(0x05071a, 0.55).fillRect(X + 2, Y + 2, wide, tall);
    g.fillStyle(UI.navy, 0.96).fillRect(X, Y, wide, ROW * 2);
    for (const t of [0, 1] as const) {
      const y = Y + t * ROW;
      g.fillStyle(this.colours[t], 1).fillRect(X, y, 5, ROW);
      g.fillStyle(0xffffff, 0.35).fillRect(X, y, 5, 1);
      g.fillStyle(t ? 0xdfe8f6 : 0xf6f9ff, 1).fillRect(X + NAME + 5, y, 19, ROW);
    }
    g.lineStyle(1, UI.navyLight, 1).lineBetween(X + 5, Y + ROW + 0.5, X + NAME + 5, Y + ROW + 0.5);
    if (s.extra) {
      g.fillStyle(UI.gold, 1).fillRect(X, Y + ROW * 2 + 1, wide, ROW);
      if (s.extra.team !== -1) g.fillStyle(this.colours[s.extra.team], 1).fillRect(X, Y + ROW * 2 + 1, 5, ROW);
    }
    const marks = s.marks;
    [s.names[0], s.names[1], marks ? marks[0] : String(s.score[0]), marks ? marks[1] : String(s.score[1]), s.period, s.clock, s.extra?.text ?? ''].forEach((text, i) => this.words[i]?.setText(fontText(text)));
  }

  /** The skater he controls: his face, his name, and how soon he can turn it on again. Null hides it. */
  showPlate(p: PlateState | null): void {
    const key = p ? `${p.name}|${p.detail}|${p.face}|${Math.round(p.burst * 24)}|${Math.round(p.charge * 24)}` : '';
    this.face.setVisible(p !== null);
    for (const w of this.plateWords) w.setVisible(p !== null);
    if (key === this.plateDrawn) return;
    this.plateDrawn = key;
    const g = this.plate.clear();
    if (!p) return;
    const y = GAME_HEIGHT - 40;
    g.fillStyle(0x05071a, 0.55).fillRect(8, y + 2, 128, 35);
    g.fillStyle(UI.navy, 0.94).fillRect(6, y, 128, 35);
    g.fillStyle(this.colours[0], 1).fillRect(6, y, 128, 2);
    g.fillStyle(0x8fb6ea, 1).fillRect(8, y + 2, 32, 32);
    this.face.setFrame(p.face);
    this.plateWords[0]?.setText(fontText(p.name.slice(0, 14)));
    this.plateWords[1]?.setText(fontText(p.detail.slice(0, 14)));
    // Winding up shows the shot; otherwise the bar is the burst.
    const [k, tint] = p.charge > 0 ? [p.charge, p.charge >= 1 ? UI.red : UI.gold] : [p.burst, p.burst >= 1 ? 0x4fd18b : UI.dim];
    g.fillStyle(0x05071a, 1).fillRect(44, y + 28, 86, 4);
    g.fillStyle(tint, 1).fillRect(45, y + 29, Math.round(84 * k), 2);
  }
}
