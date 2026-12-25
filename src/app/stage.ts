/**
 * The page stage: how the overhead rink's integer-scaled pixel canvas and the 2.5D picture fit the window. The off-ice
 * screens lay themselves out (ui/ui.css).
 */
import type Phaser from 'phaser';
import { GAME_HEIGHT, GAME_WIDTH } from './config';
import { onTouchChange } from './touchControls';
import { gameArea } from './touchModel';

/** Largest whole-number zoom that fits the window (never below 1). */
export function integerZoom(windowWidth: number, windowHeight: number): number {
  return Math.max(1, Math.floor(Math.min(windowWidth / GAME_WIDTH, windowHeight / GAME_HEIGHT)));
}

/**
 * How the 480x320 picture fits a window: the largest whole-number zoom, never below 1, so pixels stay square. A window
 * smaller than that cannot be served by whole numbers: `shrink` scales the picture down to fit instead (1 when it is not
 * needed). The rest of the window is letterbox.
 */
export function stageFit(windowWidth: number, windowHeight: number): { zoom: number; shrink: number } {
  return { zoom: integerZoom(windowWidth, windowHeight), shrink: Math.min(1, windowWidth / GAME_WIDTH, windowHeight / GAME_HEIGHT) };
}

let share = 1;

/** On a phone held upright the 2.5D picture runs down behind the controls: how much of its height is the part to play in. */
export function pictureShare(): number {
  return share;
}

export function fitStage(game: Phaser.Game): void {
  const stage = document.getElementById('stage');
  if (!stage) return;
  const apply = (): void => {
    const [width, height] = [GAME_WIDTH, GAME_HEIGHT];
    // On a touch screen held upright, a game on the ice leaves the bottom of the screen to the thumbs.
    const playing = document.body.classList.contains('touch-playing');
    const area = gameArea(window.innerWidth, window.innerHeight, playing);
    document.body.classList.toggle('portrait', window.innerHeight > window.innerWidth);
    const fit = stageFit(area.width, area.height);
    const zoom = fit.zoom;
    // A phone needs the size more than it needs whole-number pixels: while a game is on the ice on a touch screen the
    // stage is stretched to fill the room it has. Everywhere else pixels stay square.
    const fill = Math.min(area.width / (width * zoom), area.height / (height * zoom));
    const shrink = playing ? fill : fit.shrink;
    // The 2.5D rink is drawn to whatever shape the room is.
    document.body.style.setProperty('--rink-w', `${area.width}px`);
    document.body.style.setProperty('--rink-h', `${area.height}px`);
    const deep = area.portrait ? window.innerHeight : area.height;
    document.body.style.setProperty('--canvas-h', `${deep}px`);
    share = area.height / Math.max(1, deep);
    stage.style.width = `${width * zoom}px`;
    stage.style.height = `${height * zoom}px`;
    stage.style.flexShrink = '0';
    stage.style.transform = shrink !== 1 ? `scale(${shrink})` : '';
    game.scale.setZoom(zoom);
    game.scale.refresh();
  };
  apply();
  window.addEventListener('resize', apply);
  window.addEventListener('orientationchange', apply);
  onTouchChange(apply);
}
