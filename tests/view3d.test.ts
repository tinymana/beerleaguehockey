import { describe, expect, it } from 'vitest';
import { PLACEHOLDER_TEAMS } from '../src/dynasty/season';
import { RINK } from '../src/match/sim/rink';
import { CAMERA3D, cameraAim, cameraDistance, followCamera } from '../src/match/view3d/camera3d';
import { PICKUP_COLOURS, apart, kitsFor, mismatched } from '../src/match/view3d/kits';
import { BODY, goalieKeys, joints, refereeKeys, skaterKeys } from '../src/match/view3d/pose';
import type { GoalieLook, Joints, SkaterLook, V3 } from '../src/match/view3d/pose';
import { drive, parked, route } from '../src/match/view3d/resurfacer';

const far = (a: V3, b: V3): number => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

/** Limbs are their own length, nothing is through the ice, and every number is a number. */
function sound(j: Joints, what: string): void {
  for (const i of [0, 1] as const) {
    expect(far(j.hips[i], j.knees[i]), what).toBeCloseTo(BODY.thigh, 1);
    expect(far(j.knees[i], j.feet[i]), what).toBeCloseTo(BODY.shin, 1);
    expect(far(j.shoulders[i], j.elbows[i]), what).toBeCloseTo(BODY.upperArm, 1);
    expect(far(j.elbows[i], j.hands[i]), what).toBeCloseTo(BODY.foreArm, 1);
    expect(j.feet[i][1], what).toBeGreaterThan(1);
  }
  expect(far(j.pelvis, j.neck), what).toBeCloseTo(BODY.torso, 3);
  for (const p of [j.pelvis, j.neck, j.heel, j.shaft, j.head, ...j.knees, ...j.elbows]) for (const v of p) expect(Number.isFinite(v), what).toBe(true);
}

describe('the 2.5D view (Decision 108)', () => {
  const base: SkaterLook = { time: 1, speed: 0, cycle: 0.2, drive: 0, backing: 0, slide: 0, lean: 0, hasPuck: false, charge: 0, sinceShot: 9, sincePass: 9, down: 0, fell: 0, hit: false, wobble: 0, bursting: false, checking: false, celebrating: false, seated: false, hand: 1, feet: 30, gaze: 0.4, self: 0.3 };

  it('no pose stretches a limb or puts one through the ice, whatever he is doing', () => {
    const doing: Partial<SkaterLook>[] = [{}, { hasPuck: true }, { charge: 1, hasPuck: true }, { sinceShot: 0.12 }, { slide: 1 }, { slide: -1 }, { slide: 0.4 }, { checking: true }, { wobble: 0.4 }, { celebrating: true }, { seated: true }, { bursting: true }, ...[1.3, 0.9, 0.4, 0.05].flatMap((down) => [{ down, fell: 1.3 }, { down, fell: 1.3, hit: true }])];
    for (const d of doing) {
      for (const hand of [1, -1] as const) {
        for (const feet of [5, 90]) for (const lean of [-1, 0, 0.6]) for (const backing of [0, 1]) for (let cycle = 0; cycle < 1; cycle += 0.09) sound(joints(skaterKeys({ ...base, ...d, hand, feet, cycle, drive: 1, speed: 1, backing, lean, time: cycle * 9 })), JSON.stringify(d));
      }
    }
    for (const pose of ['ready', 'shuffle', 'glove', 'blocker', 'pad', 'cover'] as GoalieLook['pose'][]) for (const side of [1, -1] as const) for (const k of [0, 0.5, 1]) sound(joints(goalieKeys({ time: 2, pose, k, slide: 0, side, gaze: 0.3 })), pose);
    for (const signal of [null, 'goal', 'penalty', 'washout'] as const) sound(joints(refereeKeys({ time: 3, speed: 0.8, stride: 20, signal, dropping: false, gaze: 0 })), String(signal));
  });

  it('a good skater gets lower than a beginner, and a man who is down is down', () => {
    const at = (feet: number): number => skaterKeys({ ...base, feet, speed: 1, drive: 1, cycle: 10 }).pelvis[1];
    expect(at(80)).toBeLessThan(at(6) - 1);
    expect(skaterKeys({ ...base, down: 0.7, fell: 1.3 }).pelvis[1]).toBeLessThan(4);
  });

  it('the two sides can always be told apart, whoever plays whom and whatever they dug out of the garage', () => {
    const colours = PLACEHOLDER_TEAMS.map((t) => t.colour);
    for (const [i, a] of colours.entries()) for (const [k, b] of colours.entries()) if (i !== k) expect(apart(...(kitsFor(a, b).map((x) => x.jersey) as [number, number]))).toBeGreaterThan(0.4);
    const [home] = kitsFor(...PICKUP_COLOURS);
    expect(mismatched(home, 0, () => 0.5)).toEqual(home);
    const odd = mismatched(home, 1, () => 0.4);
    expect([odd.trim, odd.number]).toEqual([home.trim, home.number]);
    // Washed two hundred times, but still plainly the same shirt; and a white one stays white.
    let roll = 5;
    const dice = (): number => (roll = (roll * 16807) % 2147483647) / 2147483647;
    for (const a of colours) for (const b of colours) {
      if (a === b) continue;
      const kits = kitsFor(a, b);
      const worn = kits.map((k) => mismatched(k, 1, dice));
      worn.forEach((k, i) => expect(apart(k.jersey, (kits[i] as { jersey: number }).jersey)).toBeLessThan(0.28));
      expect(apart((worn[0] as { jersey: number }).jersey, (worn[1] as { jersey: number }).jersey)).toBeGreaterThan(0.35);
    }
    expect(odd.helmet).not.toBe(home.helmet);
  });

  it('the camera follows the puck, stays over the rink, and never jumps', () => {
    for (const y of [RINK.top, RINK.centerY, RINK.bottom]) {
      const aim = cameraAim(RINK, { x: RINK.right, y, vy: 500 }, 0.35);
      expect(aim.y).toBeGreaterThanOrEqual(RINK.top + CAMERA3D.topStop);
      expect(aim.y).toBeLessThanOrEqual(RINK.bottom - CAMERA3D.bottomStop);
      expect(Math.abs(aim.x - RINK.centerX)).toBeLessThanOrEqual(CAMERA3D.driftMost);
      expect(followCamera({ x: 240, y: 440, zoom: 1 }, aim, 0)).toEqual({ x: 240, y: 440, zoom: 1 });
    }
    expect(cameraDistance(1.5, 0.9)).toBeLessThan(cameraDistance(1.5, 1));
  });

  it('the ice machine comes out, stays off the boards, covers both ends and gets home in good time', () => {
    const [w, l] = [(RINK.right - RINK.left) / 2, (RINK.bottom - RINK.top) / 2];
    const path = route(w, l, w, -212);
    let t = { ...parked(w, -212), home: false };
    let time = 0;
    const seen = { up: 0, down: 0 };
    while (!t.home && time < 200) {
      t = drive(t, path, 1 / 30);
      time += 1 / 30;
      seen.up = Math.min(seen.up, t.z);
      seen.down = Math.max(seen.down, t.z);
      // Inside the boards, or in the mouth of its own garage.
      if (t.x > w - 14) expect(Math.abs(t.z + 212)).toBeLessThan(16);
      expect(t.x).toBeGreaterThan(-w + 12);
      expect(Math.abs(t.z)).toBeLessThan(l - 20);
    }
    expect(t.home).toBe(true);
    expect(time).toBeGreaterThan(20);
    expect(time).toBeLessThan(120);
    expect(seen.up).toBeLessThan(-l * 0.7);
    expect(seen.down).toBeGreaterThan(l * 0.7);
  });
});
