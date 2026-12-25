/**
 * What the season screens say, as data: who plays whom, the table, the leaders, a prospect's strong points. Pure: no
 * page and no browser, so it can be tested. The screens (SeasonScene) only lay it out.
 */
import { ATTRIBUTE_LABELS } from '../dynasty/attributes';
import { biggestGains, overall } from '../dynasty/development';
import { draftOpen, scoutGrade } from '../dynasty/draft';
import { SEASON, champion, createdPlace, nextUserGame, playerLine, ratingsNow, roundsIn, scorers, seasonStage, standings } from '../dynasty/season';
import type { GameStage, SeasonGame, SeasonState, SeasonTeam } from '../dynasty/season';

const team = (s: SeasonState, id: number): SeasonTeam => s.teams[id] as SeasonTeam;
export const ORDINAL = ['', '1st', '2nd', '3rd', '4th', '5th', '6th', '7th', '8th', '9th', '10th'];
const ordinal = (n: number): string => ORDINAL[n] ?? `${n}th`;
export const PLACES = ['C', 'LW', 'RW', 'LD', 'RD', 'G'] as const;
const STAGE_NAMES: Record<GameStage, string> = { regular: 'Next game', quarterfinal: 'First round', semifinal: 'Semifinal', final: 'The final' };

/** "Season 1  Round 3 of 18", "Season 1  Semifinals", "Season 1 is over". */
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

export interface FixtureSide { team: number; name: string; record: string; right: string }
export interface FixtureView { what: string; where: string; sides: FixtureSide[] }

/** The player's next game, or how the season ended: one or two team plates, the player's own team first. */
export function fixtureView(state: SeasonState): FixtureView {
  const table = standings(state);
  const side = (id: number, right = ''): FixtureSide => {
    const at = table.findIndex((r) => r.team === id);
    const r = table[at];
    return { team: id, name: team(state, id).name, record: !r ? '' : r.played ? `${r.wins}-${r.losses}-${r.overtimeLosses}, ${ordinal(at + 1)}` : 'First game', right };
  };
  const game = nextUserGame(state);
  if (game) {
    const home = game.home === state.userTeam;
    return { what: STAGE_NAMES[game.stage], where: game.stage === 'regular' ? `Round ${game.round}` : 'Playoffs', sides: [side(state.userTeam, home ? 'Home' : 'Away'), side(home ? game.away : game.home, home ? 'Away' : 'Home')] };
  }
  const champ = champion(state);
  if (champ !== null) return { what: champ === state.userTeam ? 'You won it' : 'Champions', where: `Season ${state.number}`, sides: champ === state.userTeam ? [side(champ, 'Champions')] : [side(champ, 'Champions'), side(state.userTeam, 'You')] };
  return { what: 'Your season is over', where: 'The rest play on', sides: [side(state.userTeam)] };
}

export interface TableRow { team: number; name: string; mine: boolean; played: number; wins: number; losses: number; overtimeLosses: number; points: number; goalsFor: number; goalsAgainst: number }

/** The standings, best first. */
export function tableView(state: SeasonState): TableRow[] {
  return standings(state).map((r) => ({ ...r, name: team(state, r.team).name, mine: r.team === state.userTeam }));
}

export interface LeaderRow { team: number; name: string; mine: boolean; games: number; goals: number; assists: number; points: number }

/** The scoring leaders: the regular season while it lasts, everything once the playoffs are on. */
export function leaderView(state: SeasonState, count: number): LeaderRow[] {
  const stages: readonly GameStage[] = seasonStage(state) === 'regular' ? ['regular'] : ['regular', 'quarterfinal', 'semifinal', 'final'];
  return scorers(state, stages)
    .filter((r) => r.points > 0)
    .slice(0, count)
    .map((r) => {
      const p = team(state, r.team).players[r.player];
      return { team: r.team, name: p ? `${p.first.charAt(0)}. ${p.last}` : '', mine: p?.createdId !== undefined, games: r.played, goals: r.goals, assists: r.assists, points: r.points };
    });
}

export interface ResultView { home: { name: string; score: number }; away: { name: string; score: number }; how: string }

const resultView = (state: SeasonState, g: SeasonGame): ResultView => ({
  home: { name: team(state, g.home).name, score: g.result?.home ?? 0 },
  away: { name: team(state, g.away).name, score: g.result?.away ?? 0 },
  how: g.result?.decided === 'overtime' ? 'Overtime' : g.result?.decided === 'shootout' ? 'Shootout' : '',
});

/** Finished games in groups, the latest first: the playoff rounds, then the last three rounds of the season. */
export function resultViews(state: SeasonState): { title: string; games: ResultView[] }[] {
  const done = state.games.filter((g) => g.result);
  const playoffs = (['final', 'semifinal', 'quarterfinal'] as const).map((stage) => ({ title: stage === 'final' ? 'The final' : stage === 'semifinal' ? 'Semifinals' : 'First round', games: done.filter((g) => g.stage === stage) }));
  const regular = done.filter((g) => g.stage === 'regular');
  const last = Math.max(0, ...regular.map((g) => g.round));
  const rounds = [last, last - 1, last - 2].filter((r) => r > 0).map((round) => ({ title: `Round ${round}`, games: regular.filter((g) => g.round === round) }));
  return [...playoffs, ...rounds].filter((g) => g.games.length).map((g) => ({ title: g.title, games: g.games.map((x) => resultView(state, x)) }));
}

/** One rating as a bar: how high it is, how high it may go, and what it has gained. */
export interface RatingBar { label: string; now: number; cap?: number; gain?: number }
export interface MyPlayerView { name: string; overall: string; rise: string; line: { label: string; value: string }[]; gains: RatingBar[] }

/** The created player's season so far (Decision 103): his line, his overall and what has grown most. Null when there is none. */
export function myPlayerView(state: SeasonState): MyPlayerView | null {
  const at = createdPlace(state);
  const p = at ? team(state, at.team).players[at.place] : undefined;
  if (!at || !p || Object.keys(p.ratings).length === 0) return null;
  const now = ratingsNow(state, at.team, at.place);
  const line = playerLine(state, at.team, at.place);
  const rise = overall(now) - overall(p.ratings);
  const goalie = at.place === SEASON.skaters;
  return {
    name: `#${p.number} ${p.first} ${p.last}`,
    overall: overall(now).toFixed(1),
    rise: rise >= 0.05 ? `overall, up ${rise.toFixed(1)} this season` : 'overall, no change yet',
    line: [{ label: goalie ? 'Games in goal' : 'Games', value: String(line.games) }, ...(goalie ? [] : [{ label: 'Goals', value: String(line.goals) }, { label: 'Assists', value: String(line.assists) }, { label: 'Points', value: String(line.goals + line.assists) }]), { label: 'Age', value: String(p.age) }],
    gains: biggestGains(p.ratings, now, 5).map((g) => ({ label: ATTRIBUTE_LABELS[g.key], now: g.now, gain: g.gain, cap: p.potential?.[g.key] })),
  };
}

/** The league's past, newest first: "Season 2: the Whites won. You were 4th, 9-7-2." */
export function historyView(state: SeasonState): string[] {
  return [...state.history].reverse().map((h) => {
    const r = h.userRecord;
    return `Season ${h.number}: the ${team(state, h.champion)?.name ?? '?'} won. You were ${ordinal(h.userRank)}, ${r.wins}-${r.losses}-${r.overtimeLosses}.`;
  });
}

/** Small facts about the league: how old it is, and who has just retired. */
export function leagueFacts(state: SeasonState): string[] {
  const ages = state.teams.flatMap((t) => t.players.map((p) => p.age));
  const mean = ages.reduce((a, b) => a + b, 0) / Math.max(1, ages.length);
  const gone = state.history[state.history.length - 1]?.retired ?? [];
  return [`Average age ${mean.toFixed(1)}.`, ...(gone.length ? [`Retired last summer: ${gone.map((g) => `${g.name} (${g.age})`).join(', ')}.`] : [])];
}

export interface ProspectView { name: string; full: string; last: string; position: string; age: number; now: number; grade: 'A' | 'B' | 'C' | 'D'; strengths: RatingBar[] }

const POSITION = { F: 'Forward', D: 'Defense', G: 'Goalie' } as const;

export function prospectView(state: SeasonState, index: number, strengths = 5): ProspectView {
  const p = state.draft?.prospects[index];
  if (!p) throw new Error(`no prospect ${index}`);
  const who = p.player;
  const best = (Object.entries(who.ratings) as [keyof typeof ATTRIBUTE_LABELS, number][]).sort((a, b) => b[1] - a[1]).slice(0, strengths);
  return { name: `${who.first.charAt(0)}. ${who.last}`, full: `${who.first} ${who.last}`, last: who.last, position: POSITION[p.position], age: who.age, now: Math.round(overall(who.ratings)), grade: scoutGrade(p), strengths: best.map(([key, value]) => ({ label: ATTRIBUTE_LABELS[key], now: value })) };
}

/** A team's six, by place; `gone` marks a place left empty by retirement. */
export function rosterView(state: SeasonState, id: number): { place: string; name: string; age: number; now: number; gone: boolean }[] {
  return team(state, id).players.map((p, i) => ({ place: PLACES[i] ?? '', name: `#${p.number} ${p.first.charAt(0)}. ${p.last}`, age: p.age, now: Math.round(overall(p.ratings)), gone: state.draft?.vacancies.some((v) => v.team === id && v.place === i) ?? false }));
}

/** The latest picks, newest first: "3. Greens: K. Halvorsen, forward". */
export function pickView(state: SeasonState, count: number): string[] {
  const d = state.draft;
  if (!d) return [];
  return d.picks
    .map((p, i) => {
      const who = p.prospect === null ? null : d.prospects[p.prospect];
      return `${i + 1}. ${team(state, p.team).name}: ${who ? `${who.player.first.charAt(0)}. ${who.player.last}, ${POSITION[who.position].toLowerCase()}` : 'passed'}`;
    })
    .reverse()
    .slice(0, count);
}
