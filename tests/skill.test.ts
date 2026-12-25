import { describe, expect, it } from 'vitest';
import { Rng } from '../src/core/rng';
import { GOALIE_INDEX, makePickupRoster } from '../src/dynasty/pickupRoster';
import { goalieModsFromRatings, modsFromRatings } from '../src/match/sim/skaterMods';
import { LEVELS, SKILL, atLevel, edgeChance, fumbleChance, skillFromRatings, slipChance, turnout } from '../src/match/sim/skill';
import type { SkillLevel } from '../src/match/sim/skill';
import { SIM_DT, SkatingSim } from '../src/match/sim/skatingSim';
import type { SimEvent } from '../src/match/sim/skatingSim';
import { cloneTuning } from '../src/match/sim/tuning';

const IDLE = { moveX: 0, moveY: 0, shoot: false };

function game(level: SkillLevel | null, seed: number): SkatingSim {
  const sim = new SkatingSim(cloneTuning());
  sim.demo = true;
  sim.setLevel(level);
  sim.setTeams(true, true, seed);
  const l = level ? LEVELS[level] : null;
  const rng = new Rng(seed).fork('turnout');
  const off = l ? [...turnout(5, l.mismatch, rng), ...turnout(5, l.mismatch, rng)] : [];
  const ratings = makePickupRoster(seed).map((p, i) => atLevel(p.ratings, l ? (i >= 10 ? l.goalieShift : l.shift + (off[i] ?? 0)) : 0));
  ratings.slice(0, 10).forEach((r, i) => {
    sim.setSkaterMods(i, modsFromRatings(r));
    sim.setSkaterSkill(i, skillFromRatings(r));
  });
  for (const t of [0, 1] as const) sim.setGoalieMods(t, goalieModsFromRatings(ratings[GOALIE_INDEX[t]] ?? {}));
  return sim;
}

function count(level: SkillLevel | null, games: number, seconds: number): Record<string, number> {
  const n: Record<string, number> = {};
  for (let g = 0; g < games; g++) {
    const sim = game(level, 300 + g);
    for (let i = 0; i < seconds / SIM_DT && sim.match?.phase !== 'final'; i++) {
      if (sim.match?.phase === 'intermission') sim.advance();
      for (const e of sim.step(IDLE)) {
        const key = e.type === 'hit' && e.clean ? 'collision' : e.type;
        n[key] = (n[key] ?? 0) + 1;
      }
    }
  }
  return n;
}

describe('skating by skill (Decision 107)', () => {
  it('the worse he skates the likelier he falls; only a learner falls for no reason; good hands keep the puck', () => {
    for (const f of [slipChance, fumbleChance]) {
      expect(f(5)).toBeGreaterThan(f(15) * 1.5);
      expect(f(15)).toBeGreaterThan(f(50) * 3);
      expect(f(99)).toBeLessThan(0.002);
    }
    expect(edgeChance(5)).toBeGreaterThan(0);
    expect(edgeChance(SKILL.learner)).toBe(0);
    expect(skillFromRatings({ skatingSpeed: 10, agility: 20, puckControl: 40, checking: 50 })).toEqual({ feet: 15, hands: 40, body: 50 });
    expect(skillFromRatings({})).toEqual({ feet: 30, hands: 30, body: 30 });
  });

  it('people are mismatched in bronze and much of a muchness in gold; every bronze side has a beginner and a ringer', () => {
    for (const seed of [1, 2, 3]) {
      const [bronze, gold] = (['bronze', 'gold'] as const).map((l) => turnout(5, LEVELS[l].mismatch, new Rng(seed).fork('t')));
      expect([...(bronze ?? [])].sort((a, b) => a - b)).toEqual([-17, -8, 0, 9, 17]);
      expect(Math.max(...(gold ?? [])) - Math.min(...(gold ?? []))).toBe(6);
    }
    expect(LEVELS.bronze.mismatch).toBeGreaterThan(LEVELS.silver.mismatch);
    expect(LEVELS.silver.mismatch).toBeGreaterThan(LEVELS.gold.mismatch);
    expect(LEVELS.gold.oddGear).toBeLessThanOrEqual(0.2);
    // Never off the scale.
    expect(atLevel({ passing: 5 }, -40)).toEqual({ passing: 2 });
    expect(atLevel({ passing: 95 }, 40)).toEqual({ passing: 99 });
  });

  it('in play: bronze falls over most and gold least, gold hits hardest, and with no level nothing changes', () => {
    const [bronze, silver, gold, none] = [count('bronze', 2, 330), count('silver', 2, 330), count('gold', 2, 330), count(null, 1, 120)];
    expect(bronze.fall ?? 0).toBeGreaterThan((silver.fall ?? 0) * 2);
    expect(silver.fall ?? 0).toBeGreaterThan(gold.fall ?? 0);
    expect(gold.collision ?? 0).toBeGreaterThan((bronze.collision ?? 0) + (silver.collision ?? 0));
    expect(bronze.fumble ?? 0).toBeGreaterThan(gold.fumble ?? 0);
    for (const key of ['fall', 'wobble', 'fumble', 'burst', 'collision']) expect(none[key] ?? 0).toBe(0);
  }, 60000);

  it('the same game twice is the same game', () => {
    const [a, b] = [game('bronze', 9), game('bronze', 9)];
    for (let i = 0; i < 3000; i++) {
      a.step(IDLE);
      b.step(IDLE);
    }
    expect(a.snapshot()).toBe(b.snapshot());
  });

  it('a burst: pressing contact with the puck lifts his top speed for a moment, then it has to come back', () => {
    const run = (check: boolean): { top: number; bursts: number } => {
      const sim = game('silver', 4);
      for (let i = 0; i < 1200 && sim.match?.phase !== 'play'; i++) sim.step(IDLE);
      sim.demo = false;
      sim.level = { ...LEVELS.silver, jar: 0 };
      const me = sim.skaters[0];
      if (!me) throw new Error('no skater');
      // Alone on open ice with the puck, going up it.
      sim.skaters.forEach((s, i) => {
        if (i) s.out = true;
      });
      Object.assign(me, { x: sim.rink.centerX, y: sim.rink.centerY + 150, vx: 0, vy: 0, hasPuck: true, skill: { feet: 99, hands: 99, body: 99 } });
      sim.controlled = 0;
      sim.puck.state = 'carried';
      let top = 0;
      const events: SimEvent[] = [];
      for (let i = 0; i < 100; i++) {
        events.push(...sim.step({ moveX: 0, moveY: -1, shoot: false, check: check && i > 40 }));
        top = Math.max(top, Math.hypot(me.vx, me.vy));
      }
      return { top, bursts: events.filter((e) => e.type === 'burst').length };
    };
    const [plain, quick] = [run(false), run(true)];
    expect(plain.bursts).toBe(0);
    // Held down it is still one burst: the next one has to be waited for.
    expect(quick.bursts).toBe(1);
    expect(quick.top).toBeGreaterThan(plain.top * 1.15);
  });
});
