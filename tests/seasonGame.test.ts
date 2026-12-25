import { describe, expect, it } from 'vitest';
import { gameSeed, gameSides, resultFromMatch } from '../src/app/seasonGame';
import { fixtureView, leaderView, resultViews, stageTitle, tableView } from '../src/app/seasonView';
import { GOALIE_INDEX } from '../src/dynasty/pickupRoster';
import { newSeason, nextUserGame, recordResult, resultProblems, seasonStage, simulateGame } from '../src/dynasty/season';
import type { SeasonState } from '../src/dynasty/season';
import { modsFromRatings } from '../src/match/sim/skaterMods';
import { SkatingSim } from '../src/match/sim/skatingSim';
import { cloneTuning } from '../src/match/sim/tuning';

const IDLE = { moveX: 0, moveY: 0, shoot: false };

/** Play the player's next game on the ice with the computer on both sides, and return what the season would record. */
function playOnIce(state: SeasonState): { id: number; result: ReturnType<typeof resultFromMatch>; score: [number, number] } {
  const game = nextUserGame(state);
  if (!game) throw new Error('no game');
  const sides = gameSides(state, game);
  const sim = new SkatingSim(cloneTuning());
  sim.demo = true;
  sim.setTeams(true, true, gameSeed(state, game));
  sides.roster.slice(0, 10).forEach((p, i) => sim.setSkaterMods(i, modsFromRatings(p.ratings)));
  const m = sim.match;
  if (!m) throw new Error('no match');
  for (let i = 0; i < 60 * 60 * 20 && m.phase !== 'final'; i++) {
    sim.step(IDLE);
    if (m.phase === 'intermission') sim.advance();
  }
  expect(m.phase).toBe('final');
  return { id: game.id, result: resultFromMatch(sides.userSide, [sim.score[0], sim.score[1]], m), score: [sim.score[0], sim.score[1]] };
}

describe('season games on the ice (Decision 102)', () => {
  it("the player's team is always the side he controls, with its goalie and theirs after the ten skaters", () => {
    const s = newSeason(42, null);
    for (const game of s.games.filter((g) => g.home === s.userTeam || g.away === s.userTeam).slice(0, 4)) {
      const sides = gameSides(s, game);
      expect(sides.roster.length).toBe(12);
      expect(sides.teams[0].id).toBe(s.userTeam);
      expect(sides.userSide).toBe(game.home === s.userTeam ? 'home' : 'away');
      const who = (p: { number: number; last: string } | undefined): string => `${p?.number} ${p?.last}`;
      expect(sides.roster.slice(0, 5).map(who)).toEqual(s.teams[s.userTeam]?.players.slice(0, 5).map(who));
      expect(sides.roster[0]?.ratings).toEqual(s.teams[s.userTeam]?.players[0]?.ratings);
      expect(who(sides.roster[GOALIE_INDEX[0]])).toBe(who(s.teams[s.userTeam]?.players[5]));
      expect(who(sides.roster[GOALIE_INDEX[1]])).toBe(who(sides.teams[1].players[5]));
    }
    const [a, b] = [s.games[0], s.games[1]];
    if (a && b) expect(gameSeed(s, a)).not.toBe(gameSeed(s, b));
  });

  it('three real games in a row: each result is well formed, is accepted by the season, and moves it on a round', () => {
    let s = newSeason(42, null);
    for (let round = 1; round <= 3; round++) {
      const { id, result, score } = playOnIce(s);
      expect(resultProblems(result)).toEqual([]);
      expect(result.played).toBe(true);
      // The score on the ice is the score recorded, plus one for a shootout winner.
      const mine = nextUserGame(s)?.home === s.userTeam ? result.home : result.away;
      expect(mine - score[0]).toBe(result.decided === 'shootout' && mine > (nextUserGame(s)?.home === s.userTeam ? result.away : result.home) ? 1 : 0);
      const out = recordResult(s, id, result);
      expect(out.problems).toEqual([]);
      s = out.state;
      expect(s.games.filter((g) => g.round === round).every((g) => g.result)).toBe(true);
      expect(nextUserGame(s)?.round).toBe(round + 1);
    }
  });

  it('the season screen says what is next, who leads and what happened, from the first round to the last', () => {
    let s = newSeason(42, null);
    expect(stageTitle(s)).toBe('Season 1  Round 1 of 18');
    expect(resultViews(s)).toEqual([]);
    expect(fixtureView(s)).toMatchObject({ what: 'Next game', where: 'Round 1' });
    for (let i = 0; i < 30 && nextUserGame(s); i++) {
      const game = nextUserGame(s);
      if (!game) break;
      const f = fixtureView(s);
      // His own team first, and one of the two at home.
      expect(f.sides[0]?.team).toBe(s.userTeam);
      expect(f.sides.map((x) => x.right).sort()).toEqual(['Away', 'Home']);
      expect(f.sides.find((x) => x.right === 'Home')?.team).toBe(game.home);
      s = recordResult(s, game.id, simulateGame(s, game)).state;
      expect(tableView(s).filter((r) => r.mine).length).toBe(1);
      const leaders = leaderView(s, 20);
      expect(leaders.every((r, k) => r.points === r.goals + r.assists && (k === 0 || r.points <= (leaders[k - 1]?.points ?? 0)))).toBe(true);
      expect(resultViews(s)[0]?.games.length).toBeGreaterThan(0);
    }
    expect(seasonStage(s)).toBe('complete');
    expect(stageTitle(s)).toBe('Season 1 is over');
    expect(['Champions', 'You won it']).toContain(fixtureView(s).what);
    const groups = resultViews(s);
    expect(groups.slice(0, 3).map((g) => [g.title, g.games.length])).toEqual([['The final', 1], ['Semifinals', 2], ['First round', 2]]);
    expect(groups.length).toBe(6);
    expect(tableView(s).length).toBe(10);
  });
});
