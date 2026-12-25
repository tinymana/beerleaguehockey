/**
 * Between the season and the ice: who is on the ice for a season game, and what its result is when it ends. Pure: no
 * Phaser, no browser, so it can be tested. What the season screens say is in seasonView.ts.
 */
import type { RosterPlayer } from '../dynasty/pickupRoster';
import { SEASON, ratingsNow } from '../dynasty/season';
import type { GameResult, ResultGoal, SeasonGame, SeasonState, SeasonTeam } from '../dynasty/season';
import type { GoalRecord, MatchState } from '../match/sim/match';

export interface GameSides {
  /** The twelve on the ice, in the order the game holds them: the player's five, the other five, his goalie, theirs. */
  roster: RosterPlayer[];
  /** The player's team first: it is always the side he controls. */
  teams: [SeasonTeam, SeasonTeam];
  /** Which side of the schedule the player's team is on in this game. */
  userSide: 'home' | 'away';
}

/** The line-ups for a season game. The player's team is always on-ice team 0, at home or away. */
export function gameSides(state: SeasonState, game: SeasonGame): GameSides {
  const userSide = game.home === state.userTeam ? 'home' : 'away';
  const mine = state.teams[state.userTeam] as SeasonTeam;
  const theirs = state.teams[userSide === 'home' ? game.away : game.home] as SeasonTeam;
  // Each skater plays by his ratings as developed so far this season.
  const card = (t: SeasonTeam, place: number): RosterPlayer => {
    const p = t.players[place] as SeasonTeam['players'][number];
    return { number: p.number, first: p.first, last: p.last, face: p.face, ratings: ratingsNow(state, t.id, place), age: p.age, ...(p.createdId !== undefined ? { createdId: p.createdId } : {}) };
  };
  const skaters = (t: SeasonTeam): RosterPlayer[] => Array.from({ length: SEASON.skaters }, (_, place) => card(t, place));
  const goalie = (t: SeasonTeam): RosterPlayer => card(t, SEASON.skaters);
  return { roster: [...skaters(mine), ...skaters(theirs), goalie(mine), goalie(theirs)], teams: [mine, theirs], userSide };
}

/** A seed for the on-ice game, so each season game has its own bounces and referee. */
export const gameSeed = (state: SeasonState, game: SeasonGame): number => ((state.seed * 31 + game.id * 7919) >>> 0) % 2147483647;

/**
 * The result of a game played on the ice. On-ice team 0 is the player's team. Goals off a defender (no scorer) go to
 * the centre of the team that was credited, so the goals listed still add up to the score.
 */
export function resultFromMatch(userSide: 'home' | 'away', score: readonly [number, number], m: MatchState): GameResult {
  const other = userSide === 'home' ? 'away' : 'home';
  const sideOf = (team: 0 | 1): 'home' | 'away' => (team === 0 ? userSide : other);
  const place = (index: number): number => (index >= SEASON.skaters ? index - SEASON.skaters : index);
  // Only the scoring team's own skaters are credited: a goal that went in off the other side goes to its centre.
  const own = (team: 0 | 1, index: number): boolean => index >= team * SEASON.skaters && index < (team + 1) * SEASON.skaters;
  const goals: ResultGoal[] = m.goals.map((g: GoalRecord) => {
    const scorer = own(g.team, g.scorer) ? place(g.scorer) : 0;
    const assists = [...new Set(g.assists.filter((a) => own(g.team, a)).map(place))].filter((a) => a !== scorer);
    return { team: sideOf(g.team), scorer, assists };
  });
  const tally: Record<'home' | 'away', number> = { home: 0, away: 0 };
  tally[sideOf(0)] = score[0];
  tally[sideOf(1)] = score[1];
  let decided: GameResult['decided'] = 'regulation';
  if (m.shootout && m.winner !== null) {
    decided = 'shootout';
    tally[sideOf(m.winner)]++;
  } else if (m.goals.some((g) => g.period > 3)) {
    decided = 'overtime';
  }
  return { home: tally.home, away: tally.away, decided, goals, played: true };
}
