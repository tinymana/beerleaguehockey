/**
 * Between the season and the ice: who is on the ice for a season game, what its result is when it ends, and the
 * words on the season screen. Pure: no Phaser, no browser, so it can be tested.
 */
import type { RosterPlayer } from '../dynasty/pickupRoster';
import { draftOpen, scoutGrade } from '../dynasty/draft';
import type { Prospect } from '../dynasty/draft';
import { ATTRIBUTE_LABELS } from '../dynasty/attributes';
import { biggestGains, overall } from '../dynasty/development';
import { SEASON, champion, createdPlace, nextUserGame, playerLine, ratingsNow, roundsIn, scorers, seasonStage, standings } from '../dynasty/season';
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
    return { number: p.number, first: p.first, last: p.last, face: p.face, ratings: ratingsNow(state, t.id, place), ...(p.createdId !== undefined ? { createdId: p.createdId } : {}) };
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

const pad = (v: string | number, n: number): string => String(v).padStart(n);

/** "Round 3 of 10", "Semifinals", "Final", "Season over". */
export function stageTitle(state: SeasonState): string {
  const stage = seasonStage(state);
  const season = `Season ${state.number}`;
  if (stage === 'complete') return `${season} is over`;
  if (stage === 'final') return `${season}  The final`;
  if (draftOpen(state.draft)) return `${season}  The rookie draft`;
  if (stage === 'semifinal') return `${season}  Semifinals`;
  if (stage === 'quarterfinal') return `${season}  First round`;
  const next = state.games.find((g) => g.stage === 'regular' && !g.result);
  return `${season}  Round ${next ? next.round : roundsIn(state)} of ${roundsIn(state)}`;
}

export const STANDINGS_HEAD = '    Team     GP  W  L OTL PTS  GF  GA';

/** One line a team, best first; the top six make the playoffs. */
export function standingsLines(state: SeasonState): { text: string; team: number }[] {
  return standings(state).map((r, i) => {
    const t = state.teams[r.team] as SeasonTeam;
    return { team: r.team, text: `${pad(i + 1, 2)}. ${t.name.padEnd(8)}${pad(r.played, 3)}${pad(r.wins, 3)}${pad(r.losses, 3)}${pad(r.overtimeLosses, 4)}${pad(r.points, 4)}${pad(r.goalsFor, 4)}${pad(r.goalsAgainst, 4)}` };
  });
}

/** The scoring leaders: "1. #19 D. Rhodes    RED  6 G  4 A 10 P". */
export function scorerLines(state: SeasonState, count: number): { text: string; team: number; mine: boolean }[] {
  const stages = seasonStage(state) === 'regular' ? (['regular'] as const) : (['regular', 'quarterfinal', 'semifinal', 'final'] as const);
  return scorers(state, stages)
    .filter((r) => r.points > 0)
    .slice(0, count)
    .map((r, i) => {
      const t = state.teams[r.team] as SeasonTeam;
      const p = t.players[r.player];
      const name = p ? `#${p.number} ${p.first.charAt(0)}. ${p.last}` : '';
      return { team: r.team, mine: p?.createdId !== undefined, text: `${i + 1}. ${name.padEnd(18).slice(0, 18)} ${t.abbr} ${pad(r.goals, 2)} G ${pad(r.assists, 2)} A ${pad(r.points, 2)} P` };
    });
}

/** "RED 3  BLU 2 (OT)" for a finished game. */
export function resultLine(state: SeasonState, game: SeasonGame): string {
  const r = game.result;
  const [home, away] = [state.teams[game.home] as SeasonTeam, state.teams[game.away] as SeasonTeam];
  if (!r) return `${away.abbr} at ${home.abbr}`;
  return `${away.abbr} ${r.away}  ${home.abbr} ${r.home}${r.decided === 'overtime' ? ' (OT)' : r.decided === 'shootout' ? ' (SO)' : ''}`;
}

/** The games most recently finished: the last round played, or the playoff games so far. */
export function lastResults(state: SeasonState): { title: string; lines: string[] } {
  const playoffs = state.games.filter((g) => g.stage !== 'regular' && g.result);
  if (playoffs.length) return { title: 'Playoffs', lines: playoffs.map((g) => `${g.stage === 'final' ? 'Final: ' : g.stage === 'semifinal' ? 'Semi:  ' : 'First: '}${resultLine(state, g)}`) };
  const finished = state.games.filter((g) => g.stage === 'regular' && g.result);
  const round = Math.max(0, ...finished.map((g) => g.round));
  return { title: round ? `Round ${round} results` : '', lines: finished.filter((g) => g.round === round).map((g) => resultLine(state, g)) };
}

/** What comes next for the player: his game, or how the season ended. */
export function nextLine(state: SeasonState): string {
  const game = nextUserGame(state);
  if (game) {
    const [home, away] = [state.teams[game.home] as SeasonTeam, state.teams[game.away] as SeasonTeam];
    const what = game.stage === 'final' ? 'The final' : game.stage === 'semifinal' ? 'Semifinal' : game.stage === 'quarterfinal' ? 'First round' : 'Next game';
    return `${what}: ${away.name} at ${home.name}`;
  }
  const champ = champion(state);
  if (champ !== null) return `Champions: ${(state.teams[champ] as SeasonTeam).name}${champ === state.userTeam ? '. That is you!' : ''}`;
  return draftOpen(state.draft) ? 'Your pick in the draft' : 'Your season is over';
}

/**
 * The created player's season so far, for the season screen: his line, his overall and how far it has risen, and
 * the ratings that have risen most. Empty when there is no created skater in the season.
 */
export function developmentLines(state: SeasonState): string[] {
  const at = createdPlace(state);
  const p = at ? state.teams[at.team]?.players[at.place] : undefined;
  if (!at || !p || Object.keys(p.ratings).length === 0) return [];
  const goalie = at.place === SEASON.skaters;
  const now = ratingsNow(state, at.team, at.place);
  const line = playerLine(state, at.team, at.place);
  const rise = overall(now) - overall(p.ratings);
  return [
    `#${p.number} ${p.first.charAt(0)}. ${p.last}`.slice(0, 33),
    goalie ? `${line.games} GP in goal` : `${line.games} GP  ${line.goals} G  ${line.assists} A`,
    `Overall ${overall(now).toFixed(1)}  (${rise >= 0.05 ? `+${rise.toFixed(1)}` : 'no change yet'})`,
    ...biggestGains(p.ratings, now, 3).map((g) => `${ATTRIBUTE_LABELS[g.key].padEnd(20).slice(0, 20)}${Math.round(g.now).toString().padStart(3)} +${g.gain.toFixed(1)}`),
  ];
}

const ORDINAL = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th'];

/** The league's past seasons, newest first: "S2 Whites won. You 4th 3-3-4". */
export function historyLines(state: SeasonState, count: number): string[] {
  return [...state.history]
    .reverse()
    .slice(0, count)
    .map((h) => {
      const champ = state.teams[h.champion]?.name ?? '?';
      const r = h.userRecord;
      return `S${h.number} ${champ} won. You ${ORDINAL[h.userRank] ?? `${h.userRank}th`} ${r.wins}-${r.losses}-${r.overtimeLosses}`;
    });
}

/** The oldest and youngest facts worth a line: the league's best team and its age, for the season screen's small print. */
export function leagueLine(state: SeasonState): string {
  const ages = state.teams.flatMap((t) => t.players.map((p) => p.age));
  const mean = ages.reduce((a, b) => a + b, 0) / Math.max(1, ages.length);
  return `League average age ${mean.toFixed(1)}`;
}

/** Who hung them up after last season: "Retired: 3 (J. Smith 49, ...)", short enough for the column; empty when nobody did. */
export function retiredLine(state: SeasonState): string {
  const gone = state.history[state.history.length - 1]?.retired ?? [];
  if (gone.length === 0) return '';
  const first = gone[0];
  return `Retired: ${gone.length}${first ? ` (${first.name} ${first.age}${gone.length > 1 ? '...' : ''})` : ''}`.slice(0, 34);
}

/** One draft row: "F K. Halvorsen       20  Now 26  Scouts A". */
export function prospectLine(p: Prospect): string {
  const who = p.player;
  return `${p.position} ${`${who.first.charAt(0)}. ${who.last}`.padEnd(15).slice(0, 15)} ${who.age}  Now ${pad(Math.round(overall(who.ratings)), 2)}  Scouts ${scoutGrade(p)}`;
}

/** What a prospect does best, for the panel beside the list. */
export function prospectStrengths(p: Prospect, count: number): string[] {
  return (Object.entries(p.player.ratings) as [keyof typeof ATTRIBUTE_LABELS, number][])
    .sort((a, b) => b[1] - a[1])
    .slice(0, count)
    .map(([key, value]) => `${ATTRIBUTE_LABELS[key].padEnd(20).slice(0, 20)}${pad(Math.round(value), 3)}`);
}

const PLACE = ['C', 'LW', 'RW', 'LD', 'RD', 'G'];

/** A team's players for the draft page: "LW  #17 T. Moss         41  29", with "retired" where a place is empty. */
export function rosterLines(state: SeasonState, team: number): string[] {
  const t = state.teams[team] as SeasonTeam;
  return t.players.map((p, i) => {
    const gone = state.draft?.vacancies.some((v) => v.team === team && v.place === i);
    const name = `#${p.number} ${p.first.charAt(0)}. ${p.last}`.padEnd(17).slice(0, 17);
    return `${(PLACE[i] ?? '').padEnd(3)}${gone ? 'retired, must fill'.padEnd(17) : name}${gone ? '' : ` ${p.age}  ${pad(Math.round(overall(p.ratings)), 2)}`}`;
  });
}

/** The latest picks, newest last: "RED K. Halvorsen (F)". */
export function pickLines(state: SeasonState, count: number): string[] {
  const d = state.draft;
  if (!d) return [];
  return d.picks
    .map((p, i) => {
      const who = p.prospect === null ? null : d.prospects[p.prospect];
      return `${pad(i + 1, 2)}. ${(state.teams[p.team] as SeasonTeam).abbr} ${who ? `${who.player.first.charAt(0)}. ${who.player.last} (${who.position})` : 'passed'}`;
    })
    .slice(-count);
}
