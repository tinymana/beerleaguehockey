import { describe, expect, it } from 'vitest';
import { historyView, leagueFacts, pickView, prospectView, rosterView, stageTitle } from '../src/app/seasonView';
import { startingArchetypesFor } from '../src/dynasty/archetypes';
import { confirmDraft, currentRatings, emptyDraft, emptyStore } from '../src/dynasty/createdPlayer';
import type { CreatedPlayer } from '../src/dynasty/createdPlayer';
import { isTaken, onTheClock, openPlaces } from '../src/dynasty/draft';
import { overall } from '../src/dynasty/development';
import { INFLUENCES } from '../src/dynasty/influences';
import { playStylesFor } from '../src/dynasty/playStyles';
import { AGING, ORDINARY_AGING, SEASON, SEASON_VERSION, agePace, agingFor, bankSeason, champion, createdPlace, draftPick, finishDraft, makeSchedule, newSeason, nextSeason, nextUserGame, offSeasonDecline, parseSeason, ratingsNow, recordResult, seasonStage, serializeSeason, settle, simulateGame, standings, summarize } from '../src/dynasty/season';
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
  let s = finishDraft(state);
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
  it('age: the young develop at full pace, the old barely; from 36 a summer takes a little, from 43 more, legs and reflexes twice as much', () => {
    expect([18, 24, 25, 29, 30, 35, 36, 49].map((age) => agePace(age))).toEqual([1, 1, 0.6, 0.6, 0.3, 0.3, 0.1, 0.1]);
    const r = { skatingSpeed: 40, passing: 40 };
    expect(offSeasonDecline(r, 35)).toEqual(r);
    expect(offSeasonDecline(r, 36)).toEqual({ skatingSpeed: 40 - 0.5 * AGING.physicalTimes, passing: 39.5 });
    expect(offSeasonDecline(r, 43)).toEqual({ skatingSpeed: 40 - 1 * AGING.physicalTimes, passing: 39 });
    expect(offSeasonDecline({ skatingSpeed: 1.5 }, 45).skatingSpeed).toBe(1);
  });

  it('a created player ages by his DNA: durable and tireless lasts longer and loses less (Decision 105)', () => {
    expect(agingFor({ potential: { durability: 50, endurance: 50 } })).toEqual({ later: 0, rate: 1 });
    const iron = agingFor({ potential: { durability: 90, endurance: 90 } });
    const glass = agingFor({ potential: { durability: 10, endurance: 10 } });
    expect(iron.later).toBe(4);
    expect(glass.later).toBe(-4);
    expect(iron.rate).toBeLessThan(1);
    expect(glass.rate).toBeGreaterThan(1);
    // No such ratings in the DNA: the ordinary way.
    expect(agingFor({ potential: {} })).toEqual(ORDINARY_AGING);
    // At 38 the iron man is still developing at the pace of a 34-year-old and loses nothing; the glass man is losing more than most.
    expect(agePace(38, iron)).toBe(agePace(34));
    const r = { passing: 40 };
    expect(offSeasonDecline(r, 38, iron)).toEqual(r);
    expect(offSeasonDecline(r, 38).passing).toBe(39.5);
    expect(offSeasonDecline(r, 38, glass).passing ?? 0).toBeLessThan(39.5);
    // His own profile is on him in the season, and the summer after it takes from him by it.
    const player = created();
    const done = simToEnd(newSeason(42, player));
    const at = createdPlace(done);
    if (!at) throw new Error('he is not in the season');
    const me = done.teams[at.team]?.players[at.place];
    expect(me?.aging).toEqual(agingFor(player.dna));
    const banked = bankSeason(player, done);
    const next = nextSeason(done, banked);
    expect(next.teams[at.team]?.players[at.place]?.ratings).toEqual(offSeasonDecline(currentRatings(banked), me?.age ?? 0, me?.aging));
    expect(next.teams[at.team]?.players[at.place]?.age).toBe((me?.age ?? 0) + 1);
  });

  it('next season: the same teams and players a year older, a new schedule, last season in the history; only a finished season can be followed', () => {
    const first = newSeason(42, null);
    expect(nextSeason(first, null)).toBe(first);
    const done = simToEnd(first);
    const second = finishDraft(nextSeason(done, null));
    expect(second.number).toBe(2);
    expect(second.seed).not.toBe(done.seed);
    expect(seasonStage(second)).toBe('regular');
    expect(second.games.length).toBe(90);
    expect(second.games.every((g) => g.result === null)).toBe(true);
    expect(standings(second).every((r) => r.played === 0)).toBe(true);
    for (const [t, team] of second.teams.entries()) {
      for (const [i, p] of team.players.entries()) {
        const before = done.teams[t]?.players[i];
        if (!before) throw new Error('missing player');
        expect(p.number).toBe(before.number);
        // Someone new from the draft, for a man who retired or was let go.
        if (second.draft?.picks.some((d) => d.team === t && d.place === i)) continue;
        expect([p.first, p.last, p.face]).toEqual([before.first, before.last, before.face]);
        expect(p.age).toBe(before.age + 1);
        // He starts from what last season made of him, less what age took.
        expect(p.ratings).toEqual(offSeasonDecline(ratingsNow(done, t, i), before.age));
        for (const key of Object.keys(p.ratings) as (keyof typeof p.ratings)[]) expect(p.potential[key] ?? 0).toBeGreaterThanOrEqual(p.ratings[key] ?? 0);
      }
    }
    expect(second.history.length).toBe(1);
    expect(second.history[0]).toEqual({ ...summarize(done), retired: second.history[0]?.retired });
    expect(second.history[0]).toMatchObject({ number: 1, seed: 42, champion: champion(done) });
    expect(second.history[0]?.order.length).toBe(10);
    expect(stageTitle(second)).toBe('Season 2  Round 1 of 18');
  });

  it('rivals grow or decline: over five seasons the young rise, the old fall, and the league keeps a history of all of it', () => {
    let s = newSeason(42, null);
    const young = s.teams.flatMap((t) => t.players.map((p, i) => ({ team: t.id, place: i, age: p.age }))).filter((p) => p.age <= 21);
    const old = s.teams.flatMap((t) => t.players.map((p, i) => ({ team: t.id, place: i, age: p.age }))).filter((p) => p.age >= 38 && p.age <= 43);
    expect(young.length).toBeGreaterThan(0);
    expect(old.length).toBeGreaterThan(0);
    const level = (state: SeasonState, who: { team: number; place: number }[]): number => who.reduce((n, p) => n + overall(state.teams[p.team]?.players[p.place]?.ratings ?? {}), 0) / who.length;
    const start = s;
    const youngBefore = level(s, young);
    for (let year = 1; year <= 5; year++) s = nextSeason(simToEnd(s), null);
    expect(s.number).toBe(6);
    expect(s.history.map((h) => h.number)).toEqual([1, 2, 3, 4, 5]);
    expect(level(s, young)).toBeGreaterThan(youngBefore + 3);
    // The old hands who are still there (some retired, some were let go for a rookie) are not what they were.
    const stayed = old.filter((p) => s.teams[p.team]?.players[p.place]?.last === start.teams[p.team]?.players[p.place]?.last);
    expect(stayed.length).toBeGreaterThan(0);
    expect(level(s, stayed)).toBeLessThan(level(start, stayed));
    const lines = historyView(s);
    expect(lines.length).toBe(5);
    expect(lines[0]).toMatch(/^Season 5: the \w+ won\. You were \d+(st|nd|rd|th), \d+-\d+-\d+\.$/);
    expect(leagueFacts(s)[0]).toMatch(/^Average age \d\d\.\d\.$/);
  });

  it('a created player carries his career into the next season of the same league, and is not aged by the league yet', () => {
    const player = created();
    const done = simToEnd(newSeason(42, player));
    const banked = bankSeason(player, done);
    const second = nextSeason(done, banked);
    const at = createdPlace(second);
    if (!at) throw new Error('he is not in the next season');
    const me = second.teams[at.team]?.players[at.place];
    // At his age the summer takes nothing yet.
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
    expect(without.teams[at.team]?.players[at.place]?.aging).toEqual(agingFor(player.dna));
    // The second season counts once too.
    const twice = bankSeason(banked, simToEnd(second));
    expect(twice.career?.seasons.length).toBe(2);
    expect(bankSeason(twice, simToEnd(second))).toBe(twice);
  });

  it('retirement and the draft (Decision 106): places left at 50 are filled by draft picks, worst team first, and nobody plays until it is done', () => {
    let s = newSeason(42, null);
    let seen = 0;
    for (let year = 1; year <= 8; year++) {
      const done = simToEnd(s);
      const summer = nextSeason(done, null);
      const d = summer.draft;
      if (!d) throw new Error('no draft');
      const gone = summer.history[summer.history.length - 1]?.retired ?? [];
      // Worst first, and a team with two holes picks twice.
      expect(d.order.slice(0, 10)).toEqual([...(summer.history[summer.history.length - 1]?.order ?? [])].reverse());
      for (const g of gone) expect(d.order.filter((t) => t === g.team).length).toBeGreaterThanOrEqual(gone.filter((x) => x.team === g.team).length);
      // It is the player's turn: no game until he has picked.
      expect(onTheClock(d)).toBe(summer.userTeam);
      expect(nextUserGame(summer)).toBe(null);
      expect(settle(summer)).toBe(summer);
      const next = finishDraft(summer);
      expect(next.draft && next.draft.picks.length === next.draft.order.length && next.draft.vacancies.length === 0).toBe(true);
      expect(nextUserGame(next)).not.toBe(null);
      for (const pick of next.draft?.picks ?? []) {
        if (pick.prospect === null || pick.place === null) continue;
        const man = next.teams[pick.team]?.players[pick.place];
        const before = done.teams[pick.team]?.players[pick.place];
        expect(man?.last).toBe(next.draft?.prospects[pick.prospect]?.player.last);
        expect(man?.number).toBe(before?.number);
        expect(Object.keys(man?.ratings ?? {}).sort()).toEqual(Object.keys(before?.ratings ?? {}).sort());
      }
      seen += gone.length;
      const names = next.teams.flatMap((t) => t.players.map((p) => `${p.first} ${p.last}`));
      expect(new Set(names).size).toBe(names.length);
      expect(next.teams.every((t) => t.players.every((p) => p.age < SEASON.retireAge && new Set(t.players.map((x) => x.number)).size === 6))).toBe(true);
      expect(finishDraft(nextSeason(done, null))).toEqual(next);
      s = next;
    }
    expect(seen).toBeGreaterThan(0);
    expect(leagueFacts(s)[1]).toMatch(/^Retired last summer: /);
  });

  it('the player drafts for his team: a legal pick joins at the place he chose; a taken prospect, a wrong place or the created player is refused', () => {
    const summer = nextSeason(simToEnd(newSeason(42, created())), created());
    const d = summer.draft;
    const team = summer.teams[summer.userTeam];
    if (!d || !team) throw new Error('no draft');
    const free = d.prospects.findIndex((p, i) => p.position === 'F' && !isTaken(d, i) && openPlaces(d, team, i).length > 0);
    // The created forward is never one of the men let go.
    expect(openPlaces(d, team, free).some((place) => team.players[place]?.createdId !== undefined)).toBe(false);
    const place = openPlaces(d, team, free)[0] as number;
    expect(draftPick(summer, { prospect: free, place: 5 })).toBe(summer);
    const taken = d.picks.find((p) => p.prospect !== null)?.prospect;
    if (taken !== undefined && taken !== null) expect(draftPick(summer, { prospect: taken, place })).toBe(summer);
    const after = draftPick(summer, { prospect: free, place });
    expect(after.teams[after.userTeam]?.players[place]?.last).toBe(d.prospects[free]?.player.last);
    // A half-finished draft saves and loads; a damaged one is refused.
    expect(parseSeason(serializeSeason(summer))).toEqual(summer);
    expect(() => parseSeason(JSON.stringify({ ...summer, draft: { prospects: 3 } }))).toThrow(/draft/);
    // The draft page: every prospect has a grade and strong points, best first, and the picks are newest first.
    d.prospects.forEach((_, i) => {
      const p = prospectView(summer, i);
      expect('ABCD').toContain(p.grade);
      expect(p.strengths.every((g, k) => k === 0 || g.now <= (p.strengths[k - 1]?.now ?? 0))).toBe(true);
    });
    expect(rosterView(after, after.userTeam).map((p) => p.place)).toEqual(['C', 'LW', 'RW', 'LD', 'RD', 'G']);
    expect(rosterView(after, after.userTeam)[place]?.name).toContain(d.prospects[free]?.player.last);
    expect(pickView(after, 3).length).toBe(3);
  });

  it('a version 3 league in the middle of its nine-game season is brought up to date and plays on, with six in the playoffs', () => {
    const old = newSeason(42, null);
    const v3 = JSON.parse(serializeSeason({ ...old, games: makeSchedule(10, 1).map((g, i) => ({ ...g, id: i + 1, stage: 'regular' as const, result: null })) })) as Record<string, unknown>;
    v3.version = 3;
    delete v3.draft;
    const read = parseSeason(JSON.stringify(v3));
    expect(read.version).toBe(SEASON_VERSION);
    expect(read.draft).toBe(null);
    const done = simToEnd(read);
    expect(seasonStage(done)).toBe('complete');
    expect(done.games.filter((g) => g.stage === 'regular').length).toBe(45);
    expect(done.games.filter((g) => g.stage === 'quarterfinal').length).toBe(2);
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
