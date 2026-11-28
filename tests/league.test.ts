import { describe, expect, it } from 'vitest';
import { historyLines, leagueLine, stageTitle } from '../src/app/seasonGame';
import { startingArchetypesFor } from '../src/dynasty/archetypes';
import { confirmDraft, currentRatings, emptyDraft, emptyStore } from '../src/dynasty/createdPlayer';
import type { CreatedPlayer } from '../src/dynasty/createdPlayer';
import { overall } from '../src/dynasty/development';
import { INFLUENCES } from '../src/dynasty/influences';
import { playStylesFor } from '../src/dynasty/playStyles';
import { AGING, SEASON_VERSION, agePace, bankSeason, champion, createdPlace, newSeason, nextSeason, nextUserGame, offSeasonDecline, parseSeason, ratingsNow, recordResult, seasonStage, serializeSeason, simulateGame, standings, summarize } from '../src/dynasty/season';
import type { SeasonState } from '../src/dynasty/season';
import { GOALIE, makeGoalie, reachShare, resolveShot, stepGoalie } from '../src/match/sim/goalie';
import { RINK } from '../src/match/sim/rink';
import { MODS, NO_GOALIE_MODS, goalieModsFromRatings, modsFromRatings } from '../src/match/sim/skaterMods';
import { SkatingSim } from '../src/match/sim/skatingSim';
import { cloneTuning } from '../src/match/sim/tuning';

function created(): CreatedPlayer {
  const influence = INFLUENCES.find((i) => i.position === 'forward');
  const style = playStylesFor('forward')[0];
  const archetype = startingArchetypesFor('forward', 'youth')[0];
  if (!influence || !style || !archetype) throw new Error('missing registry entries');
  const draft = { ...emptyDraft(), firstName: 'Dusty', lastName: 'Rhodes', position: 'forward' as const, primary: influence.id, playStyle: style.id, archetype: archetype.id };
  const { player, problems } = confirmDraft({ ...emptyStore(), draft }, 77);
  if (!player) throw new Error(problems.join('; '));
  return player;
}

function simToEnd(state: SeasonState): SeasonState {
  let s = state;
  for (let i = 0; i < 40; i++) {
    const game = nextUserGame(s);
    if (!game) break;
    s = recordResult(s, game.id, simulateGame(s, game)).state;
  }
  return s;
}

describe('goalies are not all the same (Decision 104)', () => {
  it('an average goalie plays exactly as the tuning says; a better one reacts sooner, moves faster and reaches quicker', () => {
    expect(goalieModsFromRatings({})).toEqual({ reaction: 1, speed: 1, glove: 1, blocker: 1, pad: 1 });
    expect(makeGoalie(RINK, 'top').mods).toBe(NO_GOALIE_MODS);
    const best = goalieModsFromRatings({ reflexes: 99, positioning: 99, gloveHand: 99, blocker: 99, padSaves: 99 });
    const worst = goalieModsFromRatings({ reflexes: 1, positioning: 1, gloveHand: 1, blocker: 1, padSaves: 1 });
    expect(best.reaction).toBeCloseTo(MODS.goalieTimeAt99, 6);
    expect(worst.reaction).toBeCloseTo(MODS.goalieTimeAt1, 6);
    expect(best.speed).toBeCloseTo(1 + MODS.span.goalieSpeed, 6);
    expect(worst.speed).toBeCloseTo(1 - MODS.span.goalieSpeed, 6);
    // A shot that gives him a fifth of a second: the good goalie has stretched further than the average, the poor one less.
    const t = 0.2;
    expect(reachShare(t, best.reaction, best.glove)).toBeGreaterThan(reachShare(t));
    expect(reachShare(t)).toBeGreaterThan(reachShare(t, worst.reaction, worst.glove));
    expect(reachShare(t, 1, 1)).toBe(reachShare(t));
  });

  it('the same shot to the glove side: stopped by a good glove, past a poor one; and each tool has its own rating', () => {
    const shot = (ratings: Parameters<typeof goalieModsFromRatings>[0], side: 1 | -1, height: number): boolean => {
      const g = makeGoalie(RINK, 'top');
      g.mods = goalieModsFromRatings(ratings);
      // Just inside full stretch, with a quarter of a second to get there.
      const reach = GOALIE.halfBody + (side === g.gloveSide ? GOALIE.gloveReach : GOALIE.blockerReach) * 0.7;
      return resolveShot(g, side * reach, height, 0.25).saved !== null;
    };
    const high = GOALIE.padHeight + 4;
    const top = makeGoalie(RINK, 'top').gloveSide;
    expect(shot({ gloveHand: 95 }, top, high)).toBe(true);
    expect(shot({ gloveHand: 5 }, top, high)).toBe(false);
    // A great glove does nothing for the blocker side.
    expect(shot({ gloveHand: 95, blocker: 5 }, top === 1 ? -1 : 1, high)).toBe(false);
    expect(shot({ gloveHand: 5, blocker: 95 }, top === 1 ? -1 : 1, high)).toBe(true);
  });

  it('a better-positioned goalie gets across his crease sooner', () => {
    const across = (positioning: number): number => {
      const g = makeGoalie(RINK, 'top');
      g.mods = goalieModsFromRatings({ positioning });
      // Three frames toward a puck far to his right: not long enough for anyone to arrive.
      for (let i = 0; i < 3; i++) stepGoalie(RINK, g, RINK.centerX + 200, g.y + 60, 1 / 60);
      return g.x - RINK.centerX;
    };
    expect(across(90)).toBeGreaterThan(across(30));
    expect(across(30)).toBeGreaterThan(across(5));
  });

  it("the game keeps each side's goalie as he was set, through line-ups and new goalies", () => {
    const sim = new SkatingSim(cloneTuning());
    sim.setTeams(true, true, 3);
    const good = goalieModsFromRatings({ reflexes: 90 });
    sim.setGoalieMods(0, good);
    expect(sim.goalies.find((g) => g.end === 'bottom')?.mods).toBe(good);
    expect(sim.goalies.find((g) => g.end === 'top')?.mods).toBe(NO_GOALIE_MODS);
    sim.setGoalies(false);
    sim.setGoalies(true);
    expect(sim.goalies.find((g) => g.end === 'bottom')?.mods).toBe(good);
  });

  it('puck control keeps the stick-checker away: the same check lands on poor hands and misses good ones', () => {
    expect(modsFromRatings({ puckControl: 99 }).control).toBeCloseTo(1 + MODS.span.control, 6);
    expect(modsFromRatings({ puckControl: 1 }).control).toBeCloseTo(1 - MODS.span.control, 6);
    expect(modsFromRatings({}).control).toBe(1);
  });
});

describe('a league that carries over (Decision 104)', () => {
  it('age: the young develop at full pace, the old barely, and only those past thirty lose ground in the summer', () => {
    expect([18, 24, 25, 28, 29, 31, 32, 40].map(agePace)).toEqual([1, 1, 0.6, 0.6, 0.3, 0.3, 0.1, 0.1]);
    const r = { skatingSpeed: 40, passing: 40 };
    expect(offSeasonDecline(r, 30)).toEqual(r);
    const at31 = offSeasonDecline(r, AGING.declineFrom);
    expect(at31.passing).toBeCloseTo(40 - AGING.declinePerYear, 1);
    expect(at31.skatingSpeed).toBeCloseTo(40 - AGING.declinePerYear * AGING.physicalTimes, 1);
    // Every year it is a little more, and nothing goes below 1.
    expect((offSeasonDecline(r, 36).skatingSpeed ?? 0) < (at31.skatingSpeed ?? 0)).toBe(true);
    expect(offSeasonDecline({ skatingSpeed: 2 }, 45).skatingSpeed).toBe(1);
  });

  it('next season: the same teams and players a year older, a new schedule, last season in the history; only a finished season can be followed', () => {
    const first = newSeason(42, null);
    expect(nextSeason(first, null)).toBe(first);
    const done = simToEnd(first);
    const second = nextSeason(done, null);
    expect(second.number).toBe(2);
    expect(second.seed).not.toBe(done.seed);
    expect(seasonStage(second)).toBe('regular');
    expect(second.games.length).toBe(30);
    expect(second.games.every((g) => g.result === null)).toBe(true);
    expect(standings(second).every((r) => r.played === 0)).toBe(true);
    for (const [t, team] of second.teams.entries()) {
      for (const [i, p] of team.players.entries()) {
        const before = done.teams[t]?.players[i];
        if (!before) throw new Error('missing player');
        expect([p.first, p.last, p.number, p.face]).toEqual([before.first, before.last, before.number, before.face]);
        expect(p.age).toBe(before.age + 1);
        // He starts from what last season made of him, less what age took.
        expect(p.ratings).toEqual(offSeasonDecline(ratingsNow(done, t, i), before.age));
        for (const key of Object.keys(p.ratings) as (keyof typeof p.ratings)[]) expect(p.potential[key] ?? 0).toBeGreaterThanOrEqual(p.ratings[key] ?? 0);
      }
    }
    expect(second.history.length).toBe(1);
    expect(second.history[0]).toEqual(summarize(done));
    expect(second.history[0]).toMatchObject({ number: 1, seed: 42, champion: champion(done) });
    expect(second.history[0]?.order.length).toBe(6);
    expect(stageTitle(second)).toBe('Season 2  Round 1 of 10');
  });

  it('rivals grow or decline: over five seasons the young rise, the old fall, and the league keeps a history of all of it', () => {
    let s = newSeason(42, null);
    const young = s.teams.flatMap((t) => t.players.map((p, i) => ({ team: t.id, place: i, age: p.age }))).filter((p) => p.age <= 21);
    const old = s.teams.flatMap((t) => t.players.map((p, i) => ({ team: t.id, place: i, age: p.age }))).filter((p) => p.age >= 31);
    expect(young.length).toBeGreaterThan(0);
    expect(old.length).toBeGreaterThan(0);
    const level = (state: SeasonState, who: { team: number; place: number }[]): number => who.reduce((n, p) => n + overall(state.teams[p.team]?.players[p.place]?.ratings ?? {}), 0) / who.length;
    const [youngBefore, oldBefore] = [level(s, young), level(s, old)];
    for (let year = 1; year <= 5; year++) s = nextSeason(simToEnd(s), null);
    expect(s.number).toBe(6);
    expect(s.history.map((h) => h.number)).toEqual([1, 2, 3, 4, 5]);
    expect(level(s, young)).toBeGreaterThan(youngBefore + 3);
    expect(level(s, old)).toBeLessThan(oldBefore);
    // The words for the screen fit the right-hand column.
    const lines = historyLines(s, 3);
    expect(lines.length).toBe(3);
    expect(lines[0]).toMatch(/^S5 \w+ won\. You \d(st|nd|rd|th) \d+-\d+-\d+$/);
    for (const text of [...lines, leagueLine(s)]) expect(text.length * 6).toBeLessThanOrEqual(206);
  });

  it('a created player carries his career into the next season of the same league, and is not aged by the league yet', () => {
    const player = created();
    const done = simToEnd(newSeason(42, player));
    const banked = bankSeason(player, done);
    const second = nextSeason(done, banked);
    const at = createdPlace(second);
    if (!at) throw new Error('he is not in the next season');
    const me = second.teams[at.team]?.players[at.place];
    expect(me?.ratings).toEqual(currentRatings(banked));
    expect(me?.potential).toEqual(player.dna.potential);
    expect(me?.faster).toEqual(done.teams[at.team]?.players[at.place]?.faster);
    expect(second.createdId).toBe(player.id);
    expect(second.history[0]?.created?.games).toBe(banked.career?.games);
    // Deleted between seasons: his place becomes an ordinary player's, with what he had.
    const without = nextSeason(done, null);
    expect(without.createdId).toBe(null);
    expect(createdPlace(without)).toBe(null);
    expect(without.teams[at.team]?.players[at.place]?.last).toBe('Rhodes');
    // The second season counts once too.
    const twice = bankSeason(banked, simToEnd(second));
    expect(twice.career?.seasons.length).toBe(2);
    expect(bankSeason(twice, simToEnd(second))).toBe(twice);
  });

  it('a league saves and loads whole across seasons, and a version 2 save is brought up to date', () => {
    const s = nextSeason(simToEnd(newSeason(42, null)), null);
    expect(parseSeason(serializeSeason(s))).toEqual(s);
    const old = JSON.parse(serializeSeason(newSeason(42, null))) as { version: number; number?: number; history?: unknown; teams: { players: { age?: number; ratings: object; potential: object }[] }[] };
    old.version = 2;
    delete old.number;
    delete old.history;
    for (const t of old.teams) {
      for (const p of t.players) delete p.age;
      const goalie = t.players[5];
      if (goalie) [goalie.ratings, goalie.potential] = [{}, {}];
    }
    const read = parseSeason(JSON.stringify(old));
    expect(read.version).toBe(SEASON_VERSION);
    expect(read.number).toBe(1);
    expect(read.history).toEqual([]);
    for (const t of read.teams) {
      for (const p of t.players) expect(Number.isInteger(p.age)).toBe(true);
      expect(Object.keys(t.players[5]?.ratings ?? {}).length).toBe(5);
      expect(Object.keys(t.players[5]?.potential ?? {}).length).toBe(5);
    }
    // It plays on from there.
    expect(seasonStage(simToEnd(read))).toBe('complete');
    const broken = JSON.parse(serializeSeason(s)) as { history: unknown };
    broken.history = [{ nonsense: true }];
    expect(() => parseSeason(JSON.stringify(broken))).toThrow(/history/);
  });
});
