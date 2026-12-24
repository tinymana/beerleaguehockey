/**
 * The 2.5D camera: behind and above the play, looking up the ice, the way the 16-bit games did it. Pure arithmetic.
 * It moves up and down the rink with the puck, leads it a little, and drifts sideways with it. View only: the
 * simulation is a flat sheet and never hears about any of this.
 */
import type { RinkGeometry } from '../sim/rink';

export const CAMERA3D = {
  fov: 26,
  /** Angle down from level, degrees. */
  pitch: 39,
  /** Width of ice across the middle of the picture. */
  across: 306,
  /** A phone's picture is small, so the camera comes in: this share of the width. */
  phone: 0.84,
  /** Going in on a scorer: how much of the usual width, and how low. */
  closeUp: 0.42,
  closePitch: 17,
  /** How far it drifts with the puck: this share of the puck's distance from the middle, to this many px. */
  drift: 0.42,
  driftMost: 48,
  /** How close the middle of the picture may come to the end boards. */
  topStop: 112,
  bottomStop: 104,
  /** Moving in on play near a net: this share closer at the goal line. */
  close: 0.1,
  /** Seconds the camera takes to catch up. It speeds up and slows down like something with weight, and never jerks. */
  follow: 0.42,
  /** And when play is stopped: it strolls over to the next faceoff with everybody else. */
  stroll: 0.95,
};

export interface CameraState { x: number; y: number; zoom: number; /** How fast it is moving. */ vx?: number; vy?: number }

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** Where the middle of the picture wants to be, in rink coordinates. */
export function cameraAim(rink: RinkGeometry, puck: { x: number; y: number; vy: number }, lead: number, aspect = 1.5): CameraState {
  // What a narrow picture cannot take in, the camera makes up for by moving across.
  const seen = acrossFor(aspect) / 2;
  const most = Math.max(CAMERA3D.driftMost, (rink.right - rink.left) / 2 + 14 - seen);
  const drift = Math.max(CAMERA3D.drift, most / ((rink.right - rink.left) / 2 - 30));
  const off = Math.abs(puck.y - rink.centerY) / (rink.centerY - rink.top);
  return {
    x: rink.centerX + clamp((puck.x - rink.centerX) * drift, -most, most),
    y: clamp(puck.y + clamp(puck.vy * lead, -55, 55), rink.top + CAMERA3D.topStop, rink.bottom - CAMERA3D.bottomStop),
    zoom: 1 - CAMERA3D.close * clamp((off - 0.55) / 0.35, 0, 1),
  };
}

/** A critically damped spring, exact for any length of frame: there as soon as it can be without going past. */
function settle(at: number, to: number, v: number, dt: number, time: number): [number, number] {
  const w = 2 / time;
  const e = Math.exp(-w * dt);
  const off = at - to;
  const t = (v + w * off) * dt;
  return [to + (off + t) * e, (v - w * t) * e];
}

export function followCamera(at: CameraState, aim: CameraState, dt: number, time = CAMERA3D.follow): CameraState {
  if (dt <= 0) return at;
  const slow = 1 - Math.exp(-2 * dt);
  const [x, vx] = settle(at.x, aim.x, at.vx ?? 0, dt, time);
  const [y, vy] = settle(at.y, aim.y, at.vy ?? 0, dt, time);
  return { x, y, zoom: at.zoom + (aim.zoom - at.zoom) * slow, vx, vy };
}

/** Width of ice across the middle of a picture of this shape: less in an upright one, more in a wide one, but not in proportion. */
export const acrossFor = (aspect: number): number => CAMERA3D.across * Math.pow(aspect / 1.5, 0.55);

/** How far the lens is from the ice it is looking at, for a picture of this shape (width over height). */
export function cameraDistance(aspect: number, zoom: number): number {
  const half = Math.tan((CAMERA3D.fov * Math.PI) / 360) * aspect;
  return (acrossFor(aspect) * zoom) / 2 / half;
}
