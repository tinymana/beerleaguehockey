import { describe, expect, it } from 'vitest';
import { GOALIE_INDEX, makePickupRoster } from '../src/dynasty/pickupRoster';
import { GOALIE_KINDS, KIND_OF_ARCHETYPE, PICKUP_TEAMS, SKATER_KINDS, buildOf, hockeyNick, pickupTeams, regulars } from '../src/dynasty/regulars';
import { STARTING_ARCHETYPES } from '../src/dynasty/archetypes';
import { LINES, REFEREE, TALK, Talk } from '../src/app/talk';
import type { Cue } from '../src/app/talk';
import { NOTICES, barTab, calledLine, foulQuip, goalQuip, lifeLine, nightClock, notice } from '../src/app/matchText';
import { emptyStats } from '../src/match/sim/match';
import type { MatchState } from '../src/match/sim/match';
import { SkatingSim } from '../src/match/sim/skatingSim';
import { cloneTuning } from '../src/match/sim/tuning';

const IDLE = { moveX: 0, moveY: 0, shoot: false };
const cast = (seed: number) => {
  const roster = makePickupRoster(seed);
  return { roster, who: regulars(roster, (i) => i >= 10) };
};

describe('the regulars (Decision 118)', () => {
  it('the same man is always the same man', () => {
    expect(cast(7930).who).toEqual(cast(7930).who);
    const alone = regulars([{ first: 'Oleg', last: 'Rodovich' }], () => false)[0];
    expect(regulars([{ first: 'Oleg', last: 'Rodovich' }, { first: 'Sam', last: 'Hurst' }], () => false)[0]).toEqual(alone);
  });

  it('no two in one game share a nickname, a job or a line, and a side is five different kinds of man', () => {
    for (let seed = 1; seed < 60; seed++) {
      const { who } = cast(seed * 7919 + 11);
      for (const of of [(w: (typeof who)[number]) => w.nick, (w: (typeof who)[number]) => w.job, (w: (typeof who)[number]) => w.line]) expect(new Set(who.map(of)).size, `${seed}`).toBe(12);
      for (const side of [who.slice(0, 5), who.slice(5, 10)]) expect(new Set(side.map((w) => w.kind.id)).size).toBe(5);
      for (const g of GOALIE_INDEX) expect(GOALIE_KINDS).toContain(who[g]?.kind);
      for (const w of who) {
        expect(w.age).toBeGreaterThanOrEqual(21);
        expect(w.build.width).toBeGreaterThan(0.9);
        expect(w.build.width).toBeLessThan(1.25);
        expect(w.nick.length).toBeLessThanOrEqual(14);
      }
    }
  });

  it('makes nicknames the way hockey does', () => {
    for (const [last, nicks] of [['Rodovich', ['Rodder', 'Rodsy', 'Roddy']], ['Holm', ['Holmer', 'Holmsy', 'Holmy']], ['Kowalski', ['Kower', 'Kowsy', 'Kowy']]] as const) {
      for (const roll of [0, 0.4, 0.9]) expect(nicks).toContain(hockeyNick(last, roll));
    }
    for (const p of makePickupRoster(5)) expect(hockeyNick(p.last, 0.5)).toMatch(/^[A-Z][a-z]{2,}$/);
  });

  it('a created player looks the way he was made, and his archetype is a kind there is', () => {
    expect(buildOf(71, 185)).toEqual({ tall: 1, width: 1, belly: 0.25 });
    expect(buildOf(68, 260).belly).toBeGreaterThan(0.9);
    expect(buildOf(78, 185).tall).toBeGreaterThan(1.05);
    for (const a of STARTING_ARCHETYPES) expect([...SKATER_KINDS, ...GOALIE_KINDS].some((k) => k.id === KIND_OF_ARCHETYPE[a.id]), a.id).toBe(true);
    const [him] = regulars([{ first: 'A', last: 'Bender', kind: 'junior', age: 52, build: { width: 1.2 } }], () => false);
    expect([him?.kind.id, him?.age, him?.build.width]).toEqual(['junior', 52, 1.2]);
  });

  it('two different sides turn up, and every name fits on a phone', () => {
    const seen = new Set<string>();
    for (let g = 1; g < 80; g++) {
      const [a, b] = pickupTeams(11 + g * 7919);
      expect(a.name).not.toBe(b.name);
      seen.add(a.name).add(b.name);
    }
    expect(seen.size).toBe(PICKUP_TEAMS.length);
    for (const t of PICKUP_TEAMS) expect(t.name.length).toBeLessThanOrEqual(18);
  });
});

describe('what they shout', () => {
  it('every line is short enough to read on the way past, and there are enough of them not to wear out', () => {
    for (const [cue, lines] of Object.entries(LINES)) {
      expect(new Set(lines).size, cue).toBe(lines.length);
      expect(lines.length, cue).toBeGreaterThanOrEqual(4);
      for (const line of lines) expect(line.length, line).toBeLessThanOrEqual(42);
    }
  });

  it('through a whole game: one at a time while play is on, only people in the picture, never a wall of it', () => {
    const sim = new SkatingSim(cloneTuning());
    sim.demo = true;
    sim.setLevel('silver');
    sim.setTeams(true, true, 77);
    const talk = new Talk(77, (who) => who !== 3);
    const said: Partial<Record<Cue, number>> = {};
    let [play, talking] = [0, 0];
    let last = '';
    for (let i = 0; i < 60 * 900 && sim.match?.phase !== 'final'; i++) {
      if (sim.match?.phase === 'intermission') sim.advance();
      talk.hear(sim.step(IDLE), sim);
      talk.step(1 / 60, sim, () => 0.8);
      expect(talk.up.length).toBeLessThanOrEqual(TALK.stopped);
      for (const b of talk.up) {
        expect(b.who).not.toBe(3);
        expect(b.who).toBeLessThanOrEqual(REFEREE);
        expect(b.left).toBeLessThanOrEqual(TALK.most);
      }
      const now = talk.up.map((b) => b.text).join();
      if (now && now !== last) for (const b of talk.up) said[b.cue] = (said[b.cue] ?? 0) + 1;
      last = now;
      if (sim.match?.phase === 'play') {
        play++;
        if (talk.up.length) talking++;
        expect(talk.up.length).toBeLessThanOrEqual(TALK.playing);
      }
    }
    expect(talking / play).toBeGreaterThan(0.12);
    expect(talking / play).toBeLessThan(0.48);
    for (const cue of ['draw', 'fall', 'open', 'gassed'] as const) expect(said[cue] ?? 0, cue).toBeGreaterThan(0);
  }, 60000);

  it('never touches the game: the same game comes out with it on and with it off', () => {
    const play = (on: boolean): string => {
      const sim = new SkatingSim(cloneTuning());
      sim.demo = true;
      sim.setTeams(true, true, 9);
      const talk = new Talk(9, () => true);
      for (let i = 0; i < 4000; i++) {
        const e = sim.step(IDLE);
        if (on) {
          talk.hear(e, sim);
          talk.step(1 / 60, sim, () => 1);
        }
      }
      return JSON.stringify([sim.puck, sim.skaters.map((s) => [s.x, s.y])]);
    };
    expect(play(true)).toBe(play(false));
  });
});

describe('the words on Channel 9', () => {
  it('puts the nickname in the middle, the job and the age under it', () => {
    const { roster, who } = cast(7930);
    expect(calledLine(roster[2]!, who[2])).toBe('#79 "Two Beers" Rodovich');
    expect(lifeLine(who[2])).toBe('Mortician, 50');
    expect(calledLine(roster[2]!, undefined)).toBe('#79 Oleg Rodovich');
  });

  it('starts at 10:45 on a Tuesday, only ever gets later, and overtime is a work night', () => {
    expect(nightClock({ period: 1, clock: 180, phase: 'play' }, 180)).toBe('Tue 10:45 PM');
    const at = (period: number, clock: number): number => {
      const [, h = '', m = '', half = ''] = /(\d+):(\d+) (\w+)/.exec(nightClock({ period, clock, phase: 'play' }, 180)) ?? [];
      return (Number(h) % 12) * 60 + Number(m) + (half === 'AM' ? 720 : 0);
    };
    let was = 0;
    for (const p of [1, 2, 3, 4]) for (let c = 180; c >= 0; c -= 30) {
      expect(at(p, c)).toBeGreaterThanOrEqual(was);
      was = at(p, c);
    }
    expect(nightClock({ period: 4, clock: 0, phase: 'play' }, 120)).toMatch(/^Wed 12:\d\d AM$/);
  });

  it('has a remark for every goal and every call, the same one each time it is asked, and a tab that adds up', () => {
    const goal = { team: 0 as const, scorer: 2, assists: [], period: 1, time: 101, powerPlay: false };
    expect(goalQuip(goal, 1, 5)).toBe(goalQuip(goal, 1, 5));
    expect(goalQuip(goal, 2, 5)).not.toBe('');
    for (const foul of ['tripping', 'hooking', 'slashing', 'roughing', 'boarding'] as const) expect(foulQuip({ skater: 4, team: 0, foul, left: 9 }, 3)).not.toBe('');
    for (let i = 0; i < 40; i++) expect(NOTICES).toContain(notice(11 + i * 7919, i));
    const stats = [{ ...emptyStats(), pim: 4 }, emptyStats()];
    expect(barTab({ stats } as unknown as MatchState, [3, 1], [9, 3])).toEqual([1 + 2 + 2, 3]);
  });
});
