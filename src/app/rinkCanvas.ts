/**
 * The canvas the 2.5D rink is drawn on. It lies under the game's own transparent canvas, which keeps the pixel-font
 * words and panels, and it is drawn at the size it is shown at, or less on a machine that cannot keep up.
 */
const MOST = 1440;

/** The official crest for centre ice, loaded with the page so it is there when a game starts. */
const crest = typeof Image === 'undefined' ? null : new Image();
if (crest) crest.src = './assets/arena/ice/logos/09.13/center_logo.png';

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
export class Sharpness {
  private scale = 1;
  private slow = 0;

  /** Milliseconds the last frame took. */
  note(ms: number): void {
    // A tab coming back from the background is not a slow machine.
    if (ms > 250) return;
    this.slow = ms > 27 ? this.slow + ms : Math.max(0, this.slow - ms * 0.5);
    if (this.slow > 1500 && this.scale > 0.4) {
      this.scale *= 0.75;
      this.slow = 0;
    }
  }

  size(): [number, number] {
    const box = rinkCanvas()?.getBoundingClientRect();
    const shown = (box?.width || 960) * Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(320, Math.round(Math.min(MOST, shown) * this.scale));
    const shape = box && box.height > 0 ? box.width / box.height : 1.5;
    return [w, Math.round(w / shape)];
  }
}
