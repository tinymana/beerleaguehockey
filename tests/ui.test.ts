import { describe, expect, it } from 'vitest';
import { pickNext } from '../src/app/ui/nav';
import type { Box } from '../src/app/ui/nav';

const box = (left: number, top: number, width = 100, height = 40): Box => ({ left, top, right: left + width, bottom: top + height });

describe('moving about a screen with keys or a pad (Decision 114)', () => {
  // Two tabs, a wide button under them, then a pair.
  const screen = [box(0, 0), box(110, 0), box(0, 50, 210), box(0, 100), box(110, 100)];

  it('goes to the neighbour that was pushed at, and nowhere when there is none', () => {
    expect(pickNext(screen, 0, 'right')).toBe(1);
    expect(pickNext(screen, 1, 'left')).toBe(0);
    expect(pickNext(screen, 0, 'left')).toBe(-1);
    expect(pickNext(screen, 0, 'up')).toBe(-1);
    expect(pickNext(screen, 1, 'down')).toBe(2);
    expect([3, 4]).toContain(pickNext(screen, 2, 'down'));
    expect(pickNext(screen, 4, 'up')).toBe(2);
    expect(pickNext(screen, 4, 'down')).toBe(-1);
  });

  it('sideways never jumps to another row, and down prefers what lines up over what is merely near', () => {
    const list = [box(0, 0), box(300, 44), box(0, 90)];
    expect(pickNext(list, 0, 'right')).toBe(-1);
    expect(pickNext(list, 0, 'down')).toBe(2);
  });

  it('every box of a grid can be reached from the first', () => {
    const grid = Array.from({ length: 24 }, (_, i) => box((i % 5) * 110, Math.floor(i / 5) * 50));
    const seen = new Set([0]);
    const todo = [0];
    while (todo.length) {
      const at = todo.pop() as number;
      for (const way of ['up', 'down', 'left', 'right'] as const) {
        const next = pickNext(grid, at, way);
        if (next >= 0 && !seen.has(next)) {
          seen.add(next);
          todo.push(next);
        }
      }
    }
    expect(seen.size).toBe(24);
  });
});
