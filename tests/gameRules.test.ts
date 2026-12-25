import { afterEach, describe, expect, it } from 'vitest';
import { DEFAULT_RULES, RULE_ROWS, applyRules, isDefault, parseRules, standardRules } from '../src/app/gameRules';
import { MATCH, penaltySeconds } from '../src/match/sim/match';
import { SkatingSim } from '../src/match/sim/skatingSim';
import { cloneTuning } from '../src/match/sim/tuning';

afterEach(() => {
  applyRules({ ...DEFAULT_RULES });
});

describe('Options: the Pick-Up rules (Decision 96)', () => {
  it('the standard rules are the rulings: 3:00 periods, icing, offside and penalties on, 2:00 overtime three on three', () => {
    expect(DEFAULT_RULES).toEqual({ periodSeconds: 180, icing: true, offside: true, penalties: true, overtimeSeconds: 120, overtimeSkaters: 3, level: 1, view3d: true, picture: 0, sound: true, chirps: true, lefty: false });
    expect([MATCH.periodSeconds, MATCH.overtimeSeconds, MATCH.overtimeSkaters]).toEqual([180, 120, 3]);
    for (const row of RULE_ROWS) expect(row.choices, row.key).toContain(DEFAULT_RULES[row.key]);
    expect(isDefault({ ...DEFAULT_RULES })).toBe(true);
  });

  it('every choice has words of its own, short enough for a row of buttons on a phone', () => {
    for (const row of RULE_ROWS) {
      const words = row.choices.map((c) => row.show(c));
      expect(new Set(words).size, row.key).toBe(row.choices.length);
      // 390 px wide less the margins, 19 px letters about 8.5 px wide, four buttons at most.
      expect(Math.max(...words.map((w) => w.length)) * 8.5 + 12, row.key).toBeLessThan((326 - 6 * (words.length - 1)) / words.length);
    }
    const show = (key: string, v: number | boolean) => RULE_ROWS.find((r) => r.key === key)!.show(v);
    expect([show('level', 1), show('periodSeconds', 180), show('overtimeSeconds', 0), show('overtimeSkaters', 3)]).toEqual(['Silver', '3:00', 'Off', '3 on 3']);
  });

  it('putting the standard rules back leaves the picture, the sound and the thumbs alone', () => {
    const mine = { ...DEFAULT_RULES, icing: false, periodSeconds: 60, sound: false, lefty: true, view3d: false };
    expect(isDefault(mine)).toBe(false);
    const back = standardRules(mine);
    expect(back).toEqual({ ...DEFAULT_RULES, sound: false, lefty: true, view3d: false });
    expect(isDefault(back)).toBe(true);
  });

  it('saved rules that are damaged or off the lists fall back to the standard ones', () => {
    expect(parseRules(null)).toEqual(DEFAULT_RULES);
    expect(parseRules('not json')).toEqual(DEFAULT_RULES);
    expect(parseRules('[1,2]')).toEqual(DEFAULT_RULES);
    expect(parseRules(JSON.stringify({ periodSeconds: 7, icing: 'no', offside: false, overtimeSkaters: 5, extra: 1 }))).toEqual({ ...DEFAULT_RULES, offside: false, overtimeSkaters: 5 });
    const custom = { periodSeconds: 60, icing: false, offside: false, penalties: false, overtimeSeconds: 0, overtimeSkaters: 4, level: 2, view3d: false, picture: 2, sound: false, chirps: false, lefty: true };
    expect(parseRules(JSON.stringify(custom))).toEqual(custom);
  });

  it('applied before a game, they set the clock, the penalty length, overtime and the switches', () => {
    const idle = { moveX: 0, moveY: 0, shoot: false };
    const sim = new SkatingSim(cloneTuning());
    sim.demo = true;
    sim.rules = applyRules({ ...DEFAULT_RULES, periodSeconds: 60, penalties: false, overtimeSeconds: 0 });
    sim.setTeams(true, true, 3);
    const m = sim.match;
    if (!m) throw new Error('no match');
    expect(m.clock).toBe(60);
    expect(penaltySeconds()).toBe(6);
    expect(sim.rules).toEqual({ icing: true, offside: true, penalties: false });
    // No overtime: a tie after three goes straight to the shootout.
    for (let i = 0; i < 400 && m.phase !== 'play'; i++) sim.step(idle);
    m.period = MATCH.periods;
    sim.score = [1, 1];
    m.clock = 0.05;
    for (let i = 0; i < 600 && m.phase !== 'shootout'; i++) sim.step(idle);
    expect(m.phase).toBe('shootout');

    // Four on four in overtime.
    const other = new SkatingSim(cloneTuning());
    other.demo = true;
    other.rules = applyRules({ ...DEFAULT_RULES, overtimeSkaters: 4, overtimeSeconds: 60 });
    other.setTeams(true, true, 3);
    const o = other.match;
    if (!o) throw new Error('no match');
    for (let i = 0; i < 400 && o.phase !== 'play'; i++) other.step(idle);
    o.period = MATCH.periods;
    other.score = [1, 1];
    o.clock = 0.05;
    for (let i = 0; i < 600 && o.phase !== 'intermission'; i++) other.step(idle);
    other.advance();
    expect(o.clock).toBe(60);
    expect(other.skaters.filter((s) => !s.out).length).toBe(8);
  });
});
