/**
 * The 2.5D camera: behind and above the play, looking up the ice, the way the 16-bit games did it. Pure arithmetic.
 * It moves up and down the rink with the puck, leads it a little, and drifts sideways with it. View only: the
 * simulation is a flat sheet and never hears about any of this.
 */
import type { RinkGeometry } from '../sim/rink';

export const CAMERA3D = {
  fov: 27,
  /** Angle down from level, degrees. */
  pitch: 47,
  /** Width of ice across the middle of the picture. */
  across: 366,
  /** A phone's picture is small, so the camera comes in: this share of the width. */
  phone: 0.84,
  /** How far it drifts with the puck: this share of the puck's distance from the middle, to this many px. */
  drift: 0.42,
  driftMost: 48,
  /** How close the middle of the picture may come to the end boards. */
  topStop: 128,
  bottomStop: 96,
  /** Moving in on play near a net: this share closer at the goal line. */
  close: 0.1,
  follow: 5,
};

export interface CameraState { x: number; y: number; zoom: number }

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/** Where the middle of the picture wants to be, in rink coordinates. */
export function cameraAim(rink: RinkGeometry, puck: { x: number; y: number; vy: number }, lead: number): CameraState {
  const off = Math.abs(puck.y - rink.centerY) / (rink.centerY - rink.top);
  return {
    x: rink.centerX + clamp((puck.x - rink.centerX) * CAMERA3D.drift, -CAMERA3D.driftMost, CAMERA3D.driftMost),
    y: clamp(puck.y + clamp(puck.vy * lead, -55, 55), rink.top + CAMERA3D.topStop, rink.bottom - CAMERA3D.bottomStop),
    zoom: 1 - CAMERA3D.close * clamp((off - 0.55) / 0.35, 0, 1),
  };
}

export function followCamera(at: CameraState, aim: CameraState, dt: number): CameraState {
  const k = 1 - Math.exp(-CAMERA3D.follow * dt);
  const slow = 1 - Math.exp(-2 * dt);
  return { x: at.x + (aim.x - at.x) * k, y: at.y + (aim.y - at.y) * k, zoom: at.zoom + (aim.zoom - at.zoom) * slow };
}

/** How far the lens is from the ice it is looking at, for a picture of this shape (width over height). */
export function cameraDistance(aspect: number, zoom: number): number {
  const half = Math.tan((CAMERA3D.fov * Math.PI) / 360) * Math.max(1.2, aspect);
  return (CAMERA3D.across * zoom) / 2 / half;
}
