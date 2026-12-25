/**
 * The canvas the 2.5D rink is drawn on. It lies under the game's own transparent canvas, which keeps the pixel-font
 * words and panels, and it is drawn at the size it is shown at, or less on a machine that cannot keep up.
 */
import { loadModels, models } from '../match/view3d/model';
import type { Models } from '../match/view3d/model';

const MOST = 1920;

/** The official logo for centre ice, loaded with the page so it is there when a game starts. */
const crest = typeof Image === 'undefined' ? null : new Image();
if (crest) crest.src = './assets/rink3d/centre_logo.webp';

let asked: Promise<Models | null> | null = null;

/** Fetch the figures and the lettering the 2.5D rink needs. Asked for as the page opens, so a game rarely waits. */
export function readyRink(): Promise<Models | null> {
  const fonts = ['600 20px "Barlow Condensed"', '800 20px "Barlow Condensed"', '20px Lobster'].map((f) => document.fonts.load(f).catch(() => []));
  asked ??= Promise.all([loadModels('./assets/rink3d'), ...fonts]).then(([m]) => m);
  return asked;
}

export const rinkModels = (): Models | null => models();

export function crestImage(): HTMLImageElement | null {
  return crest && crest.complete && crest.naturalWidth > 0 ? crest : null;
}

export function rinkCanvas(): HTMLCanvasElement | null {
  return document.getElementById('rink3d') as HTMLCanvasElement | null;
}

export function showRink(visible: boolean): void {
  const c = rinkCanvas();
  if (c) c.style.visibility = visible ? 'visible' : 'hidden';
  // The 3D picture is sharp at any size, so the stage may fill the window instead of stopping at a whole-number zoom.
  document.body.classList.toggle('rink3d', visible);
  window.dispatchEvent(new Event('resize'));
}

/** Watches the frame rate and trades sharpness for speed: a step down after a slow spell, never back up in the same game. */
const SLOW_KEY = 'blh.plainRink';

/** Did the last game struggle even at its softest? Then the next one gets the plainer rink phones get. */
export function plainRink(): boolean {
  try {
    return window.localStorage.getItem(SLOW_KEY) === '1';
  } catch {
    return false;
  }
}

/** Give the full rink another chance: changing the rink view in Options does this. */
export function forgetPlainRink(): void {
  try {
    window.localStorage.removeItem(SLOW_KEY);
  } catch {
    // Nothing was kept.
  }
}

/** Remember that this computer needs the plainer rink. */
function keepPlain(): void {
  try {
    window.localStorage.setItem(SLOW_KEY, '1');
  } catch {
    // No storage: it will find out again next time.
  }
}

export class Sharpness {
  private scale = 1;
  private slow = 0;
  private last = 0;
  private stalls = 0;
  /** Even a soft picture was too much: the full rink has to give way to the plain one. */
  struggling = false;

  /** `floor`: how soft the picture may get before the plain rink is the better bargain. A phone's is small already. */
  constructor(private readonly floor = 0.45) {}

  /** Call once a frame. Its own clock, because Phaser evens out the times it hands on. */
  note(now = performance.now()): void {
    const took = this.last > 0 ? now - this.last : 0;
    this.last = now;
    // One long gap is a tab coming back from the background. Several running are a slow machine.
    this.stalls = took > 250 ? this.stalls + 1 : 0;
    if (this.stalls === 1 || this.stalls === 2) return;
    const ms = Math.min(took, 500);
    this.slow = ms > 27 ? this.slow + ms : Math.max(0, this.slow - ms * 0.5);
    if (this.slow < 1500) return;
    this.slow = 0;
    if (this.scale > this.floor) this.scale *= ms > 80 ? 0.5 : 0.75;
    if (this.scale < this.floor && !this.struggling) {
      this.struggling = true;
      keepPlain();
    }
  }

  /** The plain rink is up: it can afford to be sharper. */
  eased(): void {
    this.scale = 0.7;
    this.slow = 0;
    this.stalls = 0;
  }

  size(): [number, number] {
    const box = rinkCanvas()?.getBoundingClientRect();
    const shown = (box?.width || 960) * Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(320, Math.round(Math.min(MOST, shown) * this.scale));
    const shape = box && box.height > 0 ? box.width / box.height : 1.5;
    return [w, Math.round(w / shape)];
  }
}
