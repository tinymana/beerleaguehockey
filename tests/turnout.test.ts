import { describe, expect, it } from 'vitest';
import { turnoutFor } from '../src/app/turnout';
import { TURNOUT } from '../src/match/view3d/arena3d';

describe('who turns up (Decision 115)', () => {
  it('is never more than ten people outside the playoffs', () => {
    for (let seed = 0; seed < 400; seed++) {
      for (const stage of [null, 'regular'] as const) {
        const n = turnoutFor(stage, seed);
        expect(n).toBeGreaterThan(0);
        expect(n).toBeLessThanOrEqual(TURNOUT);
      }
    }
    expect(TURNOUT).toBe(10);
  });

  it('fills the place for the playoffs, the final most of all, and is the same for the same game', () => {
    const [q, s, f] = (['quarterfinal', 'semifinal', 'final'] as const).map((x) => turnoutFor(x, 5)) as [number, number, number];
    expect(q).toBeGreaterThan(TURNOUT);
    expect(s).toBeGreaterThan(q);
    expect(f).toBeGreaterThan(s);
    expect(turnoutFor('regular', 12)).toBe(turnoutFor('regular', 12));
  });
});
