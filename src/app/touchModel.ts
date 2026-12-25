/**
 * Touch controls: the pure parts. No DOM here, so they can be tested.
 * Layout and feel are starting values (creative director, Nov 26: touch controls for mobile, landscape and portrait).
 */

export const TOUCH = {
  /** How far the thumb travels from the centre of the stick for full tilt, in CSS px, and the dead zone as a share of that. */
  stickRadius: 46,
  deadZone: 0.2,
  /** The stick follows a thumb that goes this many times its reach. */
  lead: 1.35,
  /** Portrait: the share of the screen height kept for the controls under the game. */
  portraitControls: 0.4,
  /** Portrait controls are never shorter than this, in CSS px. */
  portraitMin: 210,
};

/** The stick's tilt from a thumb offset: each axis from -1 to 1, zero inside the dead zone. */
export function stickVector(dx: number, dy: number, radius = TOUCH.stickRadius, deadZone = TOUCH.deadZone): { x: number; y: number } {
  const len = Math.hypot(dx, dy);
  if (len < radius * deadZone) return { x: 0, y: 0 };
  const scale = Math.min(1, len / radius) / len;
  return { x: dx * scale, y: dy * scale };
}

/** Where the stick is centred for a thumb that lands at `p`: there, but never so near an edge that it cannot be pushed that way. */
export function stickPlace(p: { x: number; y: number }, zone: { left: number; top: number; right: number; bottom: number }): { x: number; y: number } {
  const keep = (v: number, lo: number, hi: number): number => (hi < lo ? (lo + hi) / 2 : Math.max(lo, Math.min(hi, v)));
  const r = TOUCH.stickRadius;
  return { x: keep(p.x, zone.left + r, zone.right - r), y: keep(p.y, zone.top + r, zone.bottom - r) };
}

/**
 * The room the game may use. On a touch screen held upright the play is framed in the top of the screen, above the thumbs
 * (the 2.5D ice runs on down behind them); held sideways the game keeps the lot.
 */
export function gameArea(width: number, height: number, touch: boolean): { width: number; height: number; portrait: boolean } {
  const portrait = touch && height > width;
  if (!portrait) return { width, height, portrait: false };
  const controls = Math.max(TOUCH.portraitMin, Math.round(height * TOUCH.portraitControls));
  return { width, height: Math.max(120, height - controls), portrait: true };
}
