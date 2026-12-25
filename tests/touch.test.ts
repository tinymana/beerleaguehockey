import { describe, expect, it } from 'vitest';
import { stageFit } from '../src/app/stage';
import { TOUCH, gameArea, stickPlace, stickVector } from '../src/app/touchModel';

describe('touch controls (creative director, Nov 26: mobile, landscape and portrait)', () => {
  it('reads the stick: nothing inside the dead zone, full tilt at the edge and beyond, direction kept', () => {
    expect(stickVector(0, 0)).toEqual({ x: 0, y: 0 });
    expect(stickVector(TOUCH.stickRadius * TOUCH.deadZone * 0.9, 0)).toEqual({ x: 0, y: 0 });
    expect(stickVector(TOUCH.stickRadius, 0).x).toBeCloseTo(1, 6);
    expect(stickVector(TOUCH.stickRadius * 3, 0).x).toBeCloseTo(1, 6);
    const diag = stickVector(-200, 200);
    expect(diag.x).toBeCloseTo(-Math.SQRT1_2, 6);
    expect(diag.y).toBeCloseTo(Math.SQRT1_2, 6);
    const half = stickVector(0, -TOUCH.stickRadius / 2);
    expect(half.y).toBeCloseTo(-0.5, 6);
  });

  it('held sideways the game keeps the whole screen; held upright it gets the top and the controls the rest', () => {
    expect(gameArea(844, 390, true)).toEqual({ width: 844, height: 390, portrait: false });
    const upright = gameArea(390, 844, true);
    expect(upright.portrait).toBe(true);
    expect(upright.width).toBe(390);
    expect(844 - upright.height).toBeGreaterThanOrEqual(TOUCH.portraitMin);
    // The ice still fits in what is left, whole.
    const fit = stageFit(upright.width, upright.height);
    expect(320 * fit.shrink).toBeLessThanOrEqual(upright.height);
    expect(480 * fit.shrink).toBeLessThanOrEqual(390);
    // No touch, or not playing: nothing is taken away, whichever way up.
    expect(gameArea(390, 844, false)).toEqual({ width: 390, height: 844, portrait: false });
  });

  it('the stick comes up under the thumb, but never so near an edge that it cannot be pushed that way', () => {
    const zone = { left: 0, top: 400, right: 200, bottom: 800 };
    expect(stickPlace({ x: 100, y: 600 }, zone)).toEqual({ x: 100, y: 600 });
    expect(stickPlace({ x: 3, y: 799 }, zone)).toEqual({ x: TOUCH.stickRadius, y: 800 - TOUCH.stickRadius });
    // A zone too small for it: the middle.
    expect(stickPlace({ x: 0, y: 0 }, { left: 0, top: 0, right: 40, bottom: 60 })).toEqual({ x: 20, y: 30 });
  });

  it('the overhead picture keeps square pixels where it can and shrinks where it cannot', () => {
    expect(stageFit(1920, 1080)).toEqual({ zoom: 3, shrink: 1 });
    expect(stageFit(400, 300).zoom).toBe(1);
    expect(stageFit(400, 300).shrink).toBeCloseTo(400 / 480, 9);
  });

  it('keeps room for the controls on a short upright screen', () => {
    const small = gameArea(320, 480, true);
    expect(480 - small.height).toBeGreaterThanOrEqual(TOUCH.portraitMin);
    expect(small.height).toBeGreaterThanOrEqual(120);
  });
});
