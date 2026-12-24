import { describe, expect, it } from 'vitest';
import { developmentLines, gameSides } from '../src/app/seasonGame';
import { startingArchetypesFor } from '../src/dynasty/archetypes';
import { confirmDraft, currentRatings, emptyDraft, emptyStore, parseStore, repairCareer, serializeStore } from '../src/dynasty/createdPlayer';
import type { CreatedPlayer } from '../src/dynasty/createdPlayer';
import { DEVELOPMENT, biggestGains, develop, effort, fasterFor, overall } from '../src/dynasty/development';
import { INFLUENCES } from '../src/dynasty/influences';
import { withCreatedPlayer, makePickupRoster } from '../src/dynasty/pickupRoster';
import { playStylesFor } from '../src/dynasty/playStyles';
import { SEASON_VERSION, bankSeason, createdPlace, finishDraft, newSeason, nextUserGame, parseSeason, playerLine, ratingsNow, recordResult, seasonStage, seededPotential, serializeSeason, simulateGame } from '../src/dynasty/season';
import type { SeasonState } from '../src/dynasty/season';

function created(position: 'forward' | 'goalie' = 'forward'): CreatedPlayer {
  const influence = INFLUENCES.find((i) => i.position === position);
  const style = playStylesFor(position)[0];
  const archetype = startingArchetypesFor(position, 'youth')[0];
  if (!influence || !style || !archetype) throw new Error('missing registry entries');
  const draft = { ...emptyDraft(), firstName: 'Dusty', lastName: 'Rhodes', position, primary: influence.id, playStyle: style.id, archetype: archetype.id };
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

describe('player development (Decision 103)', () => {
  it('ratings rise toward the ceiling, fast at first, never past it, never down, and not at all without play', () => {
    const start = { skatingSpeed: 30, passing: 40 };
    const potential = { skatingSpeed: 50, passing: 40 };
    expect(develop(start, potential, 0)).toEqual(start);
    const ten = develop(start, potential, 10);
    const twenty = develop(start, potential, 20);
    expect(ten.skatingSpeed).toBeCloseTo(30 + 20 * (1 - Math.exp(-DEVELOPMENT.perGame * 10)), 2);
    // A ten-game season closes about a ninth of the gap.
    expect((ten.skatingSpeed ?? 0) - 30).toBeGreaterThan(2);
    expect((ten.skatingSpeed ?? 0) - 30).toBeLessThan(2.6);
    // The second ten games add less than the first.
    expect((twenty.skatingSpeed ?? 0) - (ten.skatingSpeed ?? 0)).toBeLessThan((ten.skatingSpeed ?? 0) - 30);
    expect(develop(start, potential, 100000).skatingSpeed).toBe(50);
    // At his ceiling already: nothing to gain. A ceiling below the start (bad data) never pulls him down.
    expect(ten.passing).toBe(40);
    expect(develop({ passing: 40 }, { passing: 20 }, 50).passing).toBe(40);
    expect(develop(start, potential, -5)).toEqual(start);
  });

  it('points count as a little extra play, and a play style makes its own attributes rise faster and slows nothing', () => {
    expect(effort(10, 0)).toBe(10);
    expect(effort(10, 8)).toBe(10 + 8 * DEVELOPMENT.perPoint);
    const start = { skatingSpeed: 30, passing: 30 };
    const potential = { skatingSpeed: 50, passing: 50 };
    const plain = develop(start, potential, 10);
    const styled = develop(start, potential, 10, { passing: 0.2 });
    expect(styled.skatingSpeed).toBe(plain.skatingSpeed);
    expect(styled.passing ?? 0).toBeGreaterThan(plain.passing ?? 0);
    expect((styled.passing ?? 0) - 30).toBeCloseTo(20 * (1 - Math.exp(-DEVELOPMENT.perGame * 1.2 * 10)), 2);
    // A created player's style names at least one attribute, each 20% faster.
    const faster = fasterFor(created().dna);
    expect(Object.keys(faster).length).toBeGreaterThan(0);
    for (const v of Object.values(faster)) expect(v).toBeGreaterThan(0);
    expect(overall({ a: 10, b: 20 } as never)).toBe(15);
    expect(biggestGains({ skatingSpeed: 30, passing: 30 }, { skatingSpeed: 31, passing: 32.5 }, 3).map((g) => g.key)).toEqual(['passing', 'skatingSpeed']);
  });

  it('in a season everyone develops from the results alone: nothing before a game, more after each, the same however often it is asked', () => {
    const player = created();
    let s = newSeason(42, player);
    const at = createdPlace(s);
    if (!at) throw new Error('he is not in the season');
    const me = s.teams[at.team]?.players[at.place];
    expect(me?.ratings).toEqual(player.dna.start);
    expect(me?.potential).toEqual(player.dna.potential);
    expect(ratingsNow(s, at.team, at.place)).toEqual(player.dna.start);
    // A generated player has ceilings above every rating, the same for the same season.
    const other = s.teams[1]?.players[0];
    if (!other) throw new Error('no player');
    expect(other.potential).toEqual(seededPotential(42, 1, 0, other.ratings));
    for (const key of Object.keys(other.ratings) as (keyof typeof other.ratings)[]) {
      const room = (other.potential[key] ?? 0) - (other.ratings[key] ?? 0);
      expect(room >= DEVELOPMENT.generatedHeadroom[0] && room <= DEVELOPMENT.generatedHeadroom[1]).toBe(true);
    }
    let last = overall(ratingsNow(s, at.team, at.place));
    for (let round = 1; round <= 3; round++) {
      const game = nextUserGame(s);
      if (!game) throw new Error('no game');
      s = recordResult(s, game.id, simulateGame(s, game)).state;
      const now = overall(ratingsNow(s, at.team, at.place));
      expect(now).toBeGreaterThan(last);
      expect(overall(ratingsNow(s, at.team, at.place))).toBe(now);
      last = now;
      expect(playerLine(s, at.team, at.place).games).toBe(round);
    }
    // The ice gets the developed ratings; the save still holds where he started.
    const next = nextUserGame(s);
    if (!next) throw new Error('no game');
    expect(gameSides(s, next).roster[at.place]?.ratings).toEqual(ratingsNow(s, at.team, at.place));
    expect(s.teams[at.team]?.players[at.place]?.ratings).toEqual(player.dna.start);
    // The screen's lines fit the right-hand column (200 px, 6 px a letter).
    const lines = developmentLines(s);
    expect(lines[0]).toMatch(/Rhodes$/);
    expect(lines[1]).toMatch(/^3 GP/);
    for (const text of lines) expect(text.length * 6).toBeLessThanOrEqual(200);
    expect(developmentLines(newSeason(42, null))).toEqual([]);
  });

  it('a finished season goes into his career once: better ratings, his games and points, and a second count changes nothing', () => {
    const player = created();
    const s = simToEnd(newSeason(42, player));
    expect(seasonStage(s)).toBe('complete');
    const at = createdPlace(s);
    if (!at) throw new Error('he is not in the season');
    const line = playerLine(s, at.team, at.place);
    const after = bankSeason(player, s);
    expect(after.career).toEqual({ ratings: ratingsNow(s, at.team, at.place), seasons: [42], games: line.games, goals: line.goals, assists: line.assists });
    expect(line.games).toBeGreaterThanOrEqual(9);
    expect(overall(currentRatings(after))).toBeGreaterThan(overall(player.dna.start));
    for (const key of Object.keys(player.dna.start) as (keyof typeof player.dna.start)[]) {
      expect(currentRatings(after)[key] ?? 0).toBeGreaterThanOrEqual(player.dna.start[key] ?? 0);
      expect(currentRatings(after)[key] ?? 0).toBeLessThanOrEqual(player.dna.potential[key] ?? 99);
    }
    expect(bankSeason(after, s)).toBe(after);
    // An unfinished season, or somebody else's, adds nothing.
    expect(bankSeason(player, newSeason(42, player))).toBe(player);
    expect(bankSeason({ ...player, id: player.id + 1 }, s)).toEqual({ ...player, id: player.id + 1 });
    // His next season starts from what he has become, and so does Pick-Up.
    const second = newSeason(43, after);
    const again = createdPlace(second);
    expect(again && second.teams[again.team]?.players[again.place]?.ratings).toEqual(after.career?.ratings);
    expect(withCreatedPlayer(makePickupRoster(11), after)[0]?.ratings).toEqual(after.career?.ratings);
    const twice = bankSeason(after, simToEnd(second));
    expect(twice.career?.seasons).toEqual([42, 43]);
    expect(twice.career?.games ?? 0).toBeGreaterThan(after.career?.games ?? 0);
    expect(overall(currentRatings(twice))).toBeGreaterThan(overall(currentRatings(after)));
  });

  it('his career is saved with him, and a damaged career is repaired or dropped, never trusted', () => {
    const player = created();
    const banked = bankSeason(player, simToEnd(newSeason(42, player)));
    const store = { ...emptyStore(), nextId: 2, players: [banked] };
    expect(parseStore(serializeStore(store)).players[0]?.career).toEqual(banked.career);
    // A store from before careers existed reads as it always did.
    expect(parseStore(serializeStore({ ...store, players: [player] })).players[0]?.career).toBeUndefined();
    const key = Object.keys(player.dna.start)[0] as keyof typeof player.dna.start;
    const wild = repairCareer({ ratings: { [key]: 999 }, seasons: [1, 'x'], games: -3, goals: 2.5, assists: 4 }, player.dna);
    expect(wild?.ratings[key]).toBe(player.dna.potential[key]);
    expect(wild).toMatchObject({ seasons: [1], games: 0, goals: 0, assists: 4 });
    expect(repairCareer('nonsense', player.dna)).toBeUndefined();
    expect(repairCareer({ ratings: {} }, player.dna)).toBeUndefined();
  });

  it('a version 1 season save is brought up to date: every player gets the ceilings a new season would give him', () => {
    const s = newSeason(42, null);
    const old = JSON.parse(serializeSeason(s)) as { version: number; teams: { players: { potential?: unknown }[] }[] };
    old.version = 1;
    for (const t of old.teams) for (const p of t.players) delete p.potential;
    const read = parseSeason(JSON.stringify(old));
    expect(read.version).toBe(SEASON_VERSION);
    expect(read).toEqual(s);
    // A version 2 save with a player missing his ceilings is damaged, not guessed at.
    const broken = JSON.parse(serializeSeason(s)) as { teams: { players: { potential?: unknown }[] }[] };
    delete broken.teams[3]?.players[2]?.potential;
    expect(() => parseSeason(JSON.stringify(broken))).toThrow(/team 3 has no ceilings/);
  });

  it('a created goalie develops too: his goalie ratings rise with games in goal and go into his career', () => {
    const goalie = created('goalie');
    const s = simToEnd(newSeason(42, goalie));
    const at = createdPlace(s);
    expect(at?.place).toBe(5);
    const lines = developmentLines(s);
    expect(lines[1]).toMatch(/GP in goal$/);
    for (const text of lines) expect(text.length * 6).toBeLessThanOrEqual(200);
    const after = bankSeason(goalie, s);
    expect(after.career?.seasons).toEqual([42]);
    expect(after.career?.ratings.reflexes ?? 0).toBeGreaterThan(goalie.dna.start.reflexes ?? 0);
    expect(after.career?.ratings.reflexes ?? 0).toBeLessThanOrEqual(goalie.dna.potential.reflexes ?? 99);
  });
});
