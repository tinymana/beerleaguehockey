/**
 * Season mode (Decision 102): a short league season with a schedule, standings, player statistics and playoffs.
 * Pure data and arithmetic: no Phaser, no DOM, no clock. Everything random comes from seeded named streams.
 *
 * The save holds the teams, the schedule and each game's result, and nothing else. Standings and player statistics
 * are worked out from the results every time they are asked for, so a result recorded twice cannot be counted twice.
 * Team names and colours are labelled placeholders, and every number here is a starting value, not approved balance.
 */
import { Rng } from '../core/rng';
import type { AttributeKey, Ratings } from './attributes';
import { currentRatings } from './createdPlayer';
import type { CreatedPlayer, PlayerCareer } from './createdPlayer';
import { DEVELOPMENT, develop, effort, fasterFor, overall } from './development';
import { randomName } from './names';
import { draftOpen, isTaken, makeDraft, onTheClock, openPlaces, scoutsChoice, suitUp } from './draft';
import type { Draft } from './draft';
import { PICKUP_ROSTER, portraitOf } from './pickupRoster';

export const SEASON_VERSION = 4;

export const SEASON = {
  /** How many times each team plays every other team: home and away, eighteen games in a ten-team league (Decision 106). */
  meetings: 2,
  /** The top six play off (Decision 106): the first two wait in the semifinals. A league of fewer than eight teams sends four. */
  playoffTeams: 6,
  /**
   * A season's development was approved as about four overall points, measured over ten games (Decision 104). However
   * long the schedule is, a season is worth this many games of development.
   */
  developmentGames: 10,
  points: { win: 2, overtimeLoss: 1, loss: 0 },
  /** Skaters a side, then one goalie: C, LW, RW, LD, RD, G. */
  skaters: 5,
  /** Where a created player goes on his team. */
  place: { forward: 0, defense: 3, goalie: 5 } as const,
  /** A team's skaters are rated around its own level; levels are spread evenly over this range, in a seeded order. */
  teamLevels: [25, 35] as const,
  /** Each rating is the team's level plus or minus this. */
  ratingSpread: 7,
  /** A simulated game: goals a team scores on average, and how much a rating point of difference moves that. */
  simGoals: 4,
  simPerPoint: 0.035,
  /** The most assists counted on one simulated goal, and the chance of each. */
  simAssist: [0.75, 0.45] as const,
  /** A generated player's age when a league starts, drawn evenly: the whole range a beer league has, so it starts as it will go on. */
  ages: [19, 46] as const,
  /** A league player whose next birthday would be this plays no more (Decision 105). */
  retireAge: 50,
};

/**
 * Age (Decision 104): the young improve quickly, the middle-aged slowly, and the old lose a little every summer.
 * Starting values. A created player is not aged by these rules yet: that is the creative director's call.
 */
export const AGING = {
  /** How much of the normal development a player gets at each age: [from this age, share]. The last that applies wins. */
  pace: [
    [0, 1],
    [25, 0.6],
    [30, 0.3],
    [36, 0.1],
  ] as const,
  /** What each summer takes from a rating, by age in the season just ended: [from this age, points]. The last that applies wins. */
  decline: [
    [0, 0],
    [36, 0.5],
    [43, 1],
  ] as const,
  /** Legs and reflexes go first: these ratings lose this many times as much. */
  physical: ['skatingSpeed', 'acceleration', 'agility', 'reflexes'] as readonly string[],
  physicalTimes: 2,
  /**
   * A created player ages by his DNA (Decision 105): the mean of his durability and endurance ceilings is his
   * longevity. Each ten points above 50 puts every age above a year later, each ten below a year earlier (at most
   * four either way), and scales what a summer takes: half as much at 99, half as much again at 1.
   */
  longevityYears: 4,
  longevitySpan: 0.5,
};

/** How a player ages: how many years later than the table everything happens to him, and how hard a summer hits. */
export interface AgingProfile {
  later: number;
  rate: number;
}

export const ORDINARY_AGING: Readonly<AgingProfile> = Object.freeze({ later: 0, rate: 1 });

/** A created player's aging, from his DNA: durable, tireless players last longer and lose less. */
export function agingFor(dna: { potential: Ratings }): AgingProfile {
  const values = [dna.potential.durability, dna.potential.endurance].filter((v): v is number => typeof v === 'number');
  if (values.length === 0) return { ...ORDINARY_AGING };
  const longevity = values.reduce((a, b) => a + b, 0) / values.length;
  const lean = Math.max(-1, Math.min(1, (longevity - 50) / 49));
  return { later: Math.max(-AGING.longevityYears, Math.min(AGING.longevityYears, Math.round((longevity - 50) / 10))), rate: 1 - lean * AGING.longevitySpan };
}

/** The share of normal development a player of this age gets. */
export function agePace(age: number, profile: AgingProfile = ORDINARY_AGING): number {
  let share = 1;
  for (const [from, value] of AGING.pace) if (age - profile.later >= from) share = value;
  return share;
}

/** What one off-season takes from a player of this age (his age in the season just ended): nothing before his decline begins. */
export function offSeasonDecline(ratings: Ratings, age: number, profile: AgingProfile = ORDINARY_AGING): Ratings {
  let points = 0;
  for (const [from, value] of AGING.decline) if (age - profile.later >= from) points = value;
  if (points <= 0) return { ...ratings };
  const out: Ratings = {};
  for (const key of Object.keys(ratings) as AttributeKey[]) {
    const loss = points * profile.rate * (AGING.physical.includes(key) ? AGING.physicalTimes : 1);
    out[key] = Math.max(1, Math.round(((ratings[key] ?? 0) - loss) * 100) / 100);
  }
  return out;
}

/** Placeholder teams (not approved): plain colour names until the creative director supplies identities. */
export const PLACEHOLDER_TEAMS: readonly { name: string; abbr: string; colour: number }[] = [
  { name: 'Reds', abbr: 'RED', colour: 0xd8343c },
  { name: 'Blues', abbr: 'BLU', colour: 0x2f6fe0 },
  { name: 'Greens', abbr: 'GRN', colour: 0x2e9a57 },
  { name: 'Golds', abbr: 'GLD', colour: 0xffc83a },
  { name: 'Blacks', abbr: 'BLK', colour: 0x30343f },
  { name: 'Whites', abbr: 'WHT', colour: 0xe8eef6 },
  { name: 'Oranges', abbr: 'ORG', colour: 0xf08a24 },
  { name: 'Purples', abbr: 'PUR', colour: 0x8a4fd0 },
  { name: 'Greys', abbr: 'GRY', colour: 0x8a93a3 },
  { name: 'Teals', abbr: 'TEL', colour: 0x1fa6a0 },
];

/** A team's placeholder colour. */
export const teamColour = (id: number): number => PLACEHOLDER_TEAMS[id]?.colour ?? 0x888888;

export interface SeasonPlayer {
  number: number;
  first: string;
  last: string;
  /** A place on the 24-face portrait sheet. */
  face: number;
  /** His age this season. */
  age: number;
  /** His ratings when the season started. Empty for a goalie: goalie ratings are not used on the ice yet. They never change:
   *  what he is today is worked out from them, his ceilings, his age and the games played (`ratingsNow`). A goalie has goalie ratings. */
  ratings: Ratings;
  /** The ceiling for each rating (Decision 103). */
  potential: Ratings;
  /** Ratings that develop faster, and by how much: a created player's play style. */
  faster?: Partial<Record<AttributeKey, number>>;
  /** How he ages, when it is not the ordinary way: a created player's DNA (Decision 105). */
  aging?: AgingProfile;
  createdId?: number;
}

export interface SeasonTeam {
  id: number;
  name: string;
  abbr: string;
  colour: number;
  /** C, LW, RW, LD, RD, G. */
  players: SeasonPlayer[];
}

/** A goal in a result: who scored and who helped, as places on that team's player list. */
export interface ResultGoal {
  team: 'home' | 'away';
  scorer: number;
  assists: number[];
}

export interface GameResult {
  /** Goals in regulation and overtime. A shootout adds one to the winner here, as hockey scores it. */
  home: number;
  away: number;
  /** How it was decided. */
  decided: 'regulation' | 'overtime' | 'shootout';
  goals: ResultGoal[];
  /** Whether the player played it or it was simulated. */
  played: boolean;
}

export type GameStage = 'regular' | 'quarterfinal' | 'semifinal' | 'final';

export interface SeasonGame {
  id: number;
  stage: GameStage;
  /** 1 to rounds for the regular season; 1 for semifinals, 2 for the final. */
  round: number;
  home: number;
  away: number;
  result: GameResult | null;
}

/** One finished season, as the league remembers it. Written once, when the next season is drawn up; never changed. */
export interface SeasonSummary {
  number: number;
  seed: number;
  champion: number;
  /** Team ids, best first, as the regular season ended. */
  order: number[];
  /** The player's team: where it finished and its record. */
  userRank: number;
  userRecord: { wins: number; losses: number; overtimeLosses: number };
  /** The scoring leader of the regular season. */
  topScorer: { name: string; team: number; points: number } | null;
  /** The created player's line over the whole season, playoffs included. */
  created: { games: number; goals: number; assists: number } | null;
  /** Who retired after it (Decision 105). Rookies are in the next season's draft; older saves name them here. Absent in seasons from before retirement existed. */
  retired?: { name: string; team: number; age: number; rookie?: string }[];
}

export interface SeasonState {
  version: number;
  seed: number;
  /** 1 for a league's first season, 2 for its second... */
  number: number;
  /** The league's past seasons, oldest first. Only ever added to. */
  history: SeasonSummary[];
  teams: SeasonTeam[];
  games: SeasonGame[];
  /** The team the player plays for. */
  userTeam: number;
  /** The created player on that team, if there is one. */
  createdId: number | null;
  /** The summer's draft (Decision 106): no game is played until every pick is in. Kept afterwards to say who was picked. Null in a first season. */
  draft: Draft | null;
}

export interface StandingRow {
  team: number;
  played: number;
  wins: number;
  losses: number;
  overtimeLosses: number;
  points: number;
  goalsFor: number;
  goalsAgainst: number;
}

export interface ScorerRow {
  team: number;
  player: number;
  played: number;
  goals: number;
  assists: number;
  points: number;
}

/** Rounds in a regular season of `teams` teams. */
export const regularRounds = (teams: number): number => (teams - 1) * SEASON.meetings;

/** Rounds in this season's schedule, whatever rules it was drawn up under. */
export const roundsIn = (state: { games: { stage: string; round: number }[] }): number => Math.max(0, ...state.games.filter((g) => g.stage === 'regular').map((g) => g.round));

/** A round robin by the circle method: every team plays once a round; the second half swaps home and away. */
export function makeSchedule(teams: number, meetings: number = SEASON.meetings): { round: number; home: number; away: number }[] {
  const ring = Array.from({ length: teams }, (_, i) => i);
  const out: { round: number; home: number; away: number }[] = [];
  const half = teams - 1;
  for (let r = 0; r < half; r++) {
    for (let i = 0; i < teams / 2; i++) {
      const a = ring[i] as number;
      const b = ring[teams - 1 - i] as number;
      // Who is at home: the lower-numbered team when the two numbers add to an odd one, the higher when even.
      // Every team ends within one game of half its games at home.
      const [lo, hi] = a < b ? [a, b] : [b, a];
      const [home, away] = (lo + hi) % 2 === 1 ? [lo, hi] : [hi, lo];
      for (let m = 0; m < meetings; m++) out.push({ round: r + 1 + m * half, home: m % 2 === 0 ? home : away, away: m % 2 === 0 ? away : home });
    }
    // Hold the first team, turn the rest.
    ring.splice(1, 0, ring.pop() as number);
  }
  return out.sort((x, y) => x.round - y.round);
}

/** A generated player's ceilings: each rating's start plus some headroom, seeded by the season, his team and his place. */
export function seededPotential(seed: number, team: number, place: number, ratings: Ratings): Ratings {
  const rng = new Rng(seed).fork(`potential-${team}-${place}`);
  const [lo, hi] = DEVELOPMENT.generatedHeadroom;
  // In the order the ice lists them, so the draw does not depend on how the save happened to order its keys.
  return Object.fromEntries([...PICKUP_ROSTER.rated, ...PICKUP_ROSTER.ratedGoalie].filter((key) => ratings[key] !== undefined).map((key) => [key, Math.min(99, (ratings[key] as number) + lo + rng.int(hi - lo + 1))]));
}

/** A generated player's age when his league starts, seeded by the season, his team and his place. */
export function seededAge(seed: number, team: number, place: number): number {
  return SEASON.ages[0] + new Rng(seed).fork(`age-${team}-${place}`).int(SEASON.ages[1] - SEASON.ages[0] + 1);
}

/** A generated goalie's ratings around his team's level, seeded by the season and his team. */
export function seededGoalie(seed: number, team: number, level: number): Ratings {
  const rng = new Rng(seed).fork(`goalie-${team}`);
  return Object.fromEntries(PICKUP_ROSTER.ratedGoalie.map((key) => [key, Math.max(1, Math.round(level - SEASON.ratingSpread + rng.range(0, SEASON.ratingSpread * 2)))]));
}

function makeTeam(seed: number, id: number, level: number, rng: Rng, names: Set<string>): SeasonTeam {
  const look = PLACEHOLDER_TEAMS[id] ?? { name: `Team ${id + 1}`, abbr: `T${id + 1}`, colour: 0x888888 };
  const players: SeasonPlayer[] = [];
  const numbers = new Set<number>();
  const faces = new Set<number>();
  for (let i = 0; i <= SEASON.skaters; i++) {
    const goalie = i === SEASON.skaters;
    let number = goalie ? (PICKUP_ROSTER.goalieNumbers.find((n) => !numbers.has(n)) ?? 1) : 0;
    while (!goalie && (number === 0 || numbers.has(number))) number = PICKUP_ROSTER.numbers[0] + rng.int(PICKUP_ROSTER.numbers[1] - PICKUP_ROSTER.numbers[0] + 1);
    numbers.add(number);
    let name = randomName(rng);
    while (names.has(`${name.first} ${name.last}`)) name = randomName(rng);
    names.add(`${name.first} ${name.last}`);
    // No two on a team share a face.
    let face = rng.int(PICKUP_ROSTER.faces);
    while (faces.has(face)) face = rng.int(PICKUP_ROSTER.faces);
    faces.add(face);
    const ratings: Ratings = goalie ? seededGoalie(seed, id, level) : Object.fromEntries(PICKUP_ROSTER.rated.map((key) => [key, Math.round(level - SEASON.ratingSpread + rng.range(0, SEASON.ratingSpread * 2))]));
    players.push({ number, first: name.first, last: name.last, face, age: seededAge(seed, id, i), ratings, potential: seededPotential(seed, id, i, ratings) });
  }
  return { id, ...look, players };
}

/** Put a created player on a team in place of whoever held his position. A teammate wearing his number takes the old one. */
export function joinTeam(team: SeasonTeam, player: CreatedPlayer): SeasonTeam {
  const place = SEASON.place[player.dna.position];
  const old = team.players[place];
  if (!old) return team;
  const number = player.profile.number ?? old.number;
  const face = portraitOf(player);
  const players = team.players.map((p, i) => {
    if (i === place) {
      // He starts the season as he is today, with his own ceilings and the faster development of his play style.
      return { number, first: player.firstName, last: player.lastName, face: face ?? old.face, age: player.age + (player.career?.seasons.length ?? 0), ratings: currentRatings(player), potential: { ...player.dna.potential }, faster: fasterFor(player.dna), aging: agingFor(player.dna), createdId: player.id };
    }
    return { ...p, number: p.number === number ? old.number : p.number, face: face !== null && p.face === face ? old.face : p.face };
  });
  return { ...team, players };
}

const freshSchedule = (teamCount: number): SeasonGame[] => makeSchedule(teamCount).map((g, i) => ({ id: i + 1, stage: 'regular', round: g.round, home: g.home, away: g.away, result: null }));

/** A new season: the teams, the whole regular schedule, nothing played. The player's team is the first one. */
export function newSeason(seed: number, created: CreatedPlayer | null, teamCount: number = PLACEHOLDER_TEAMS.length): SeasonState {
  const rng = new Rng(seed).fork('season-teams');
  const names = new Set<string>();
  // Levels evenly spread, handed out in a seeded order: a different pecking order each season.
  const [lo, hi] = SEASON.teamLevels;
  const levels = Array.from({ length: teamCount }, (_, i) => lo + ((hi - lo) * i) / Math.max(1, teamCount - 1));
  for (let i = levels.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [levels[i], levels[j]] = [levels[j] as number, levels[i] as number];
  }
  const teams = levels.map((level, id) => makeTeam(seed, id, level, rng.fork(`team-${id}`), names));
  if (created) teams[0] = joinTeam(teams[0] as SeasonTeam, created);
  return { version: SEASON_VERSION, seed, number: 1, history: [], teams, games: freshSchedule(teamCount), userTeam: 0, createdId: created?.id ?? null, draft: null };
}

/** A player's games and points so far this season, from the results. */
export function playerLine(state: SeasonState, team: number, place: number): { games: number; goals: number; assists: number } {
  const line = { games: 0, goals: 0, assists: 0 };
  for (const g of state.games) {
    if (!g.result || (g.home !== team && g.away !== team)) continue;
    line.games++;
    const side = g.home === team ? 'home' : 'away';
    for (const goal of g.result.goals) {
      if (goal.team !== side) continue;
      if (goal.scorer === place) line.goals++;
      if (goal.assists.includes(place)) line.assists++;
    }
  }
  return line;
}

/** A player's ratings today: where he started the season, developed by the games he has played and the points he has (Decision 103). */
export function ratingsNow(state: SeasonState, team: number, place: number): Ratings {
  const p = state.teams[team]?.players[place];
  if (!p) return {};
  const line = playerLine(state, team, place);
  // Age slows development: by the ordinary table, or by a created player's own DNA (Decision 105).
  const pace = agePace(p.age, p.aging ?? ORDINARY_AGING);
  return develop(p.ratings, p.potential, ((effort(line.games, line.goals + line.assists) * SEASON.developmentGames) / Math.max(1, roundsIn(state))) * pace, p.faster ?? {});
}

/** How good a team is today: the mean of its six players' overalls as developed so far, the goalie counting as one of them. */
export function teamRating(state: SeasonState, team: number): number {
  const overalls = (state.teams[team]?.players ?? []).map((_, place) => overall(ratingsNow(state, team, place))).filter((v) => v > 0);
  return overalls.length ? overalls.reduce((a, b) => a + b, 0) / overalls.length : 0;
}

function poisson(rng: Rng, mean: number): number {
  const limit = Math.exp(-mean);
  let k = 0;
  let p = rng.next();
  while (p > limit && k < 20) {
    k++;
    p *= rng.next();
  }
  return k;
}

/** A game nobody watched: goals from the two teams' ratings, a tie settled in overtime or a shootout. Seeded by the game. */
export function simulateGame(state: SeasonState, game: SeasonGame): GameResult {
  const rng = new Rng(state.seed).fork(`sim-game-${game.id}`);
  const edge = (teamRating(state, game.home) - teamRating(state, game.away)) * SEASON.simPerPoint;
  const scored: Record<'home' | 'away', number> = { home: poisson(rng, Math.max(0.5, SEASON.simGoals * (1 + edge))), away: poisson(rng, Math.max(0.5, SEASON.simGoals * (1 - edge))) };
  const goals: ResultGoal[] = [];
  const one = (side: 'home' | 'away'): void => {
    const skaters = Array.from({ length: SEASON.skaters }, (_, i) => i);
    const scorer = rng.int(SEASON.skaters);
    const assists: number[] = [];
    for (const chance of SEASON.simAssist) {
      if (rng.next() >= chance) break;
      const others = skaters.filter((i) => i !== scorer && !assists.includes(i));
      assists.push(others[rng.int(others.length)] as number);
    }
    goals.push({ team: side, scorer, assists });
  };
  for (const side of ['home', 'away'] as const) for (let i = 0; i < scored[side]; i++) one(side);
  let decided: GameResult['decided'] = 'regulation';
  if (scored.home === scored.away) {
    // Overtime half the time, with a goal that counts; otherwise a shootout, which adds one to the winner's score.
    const winner = rng.next() < 0.5 + edge ? 'home' : 'away';
    decided = rng.next() < 0.5 ? 'overtime' : 'shootout';
    if (decided === 'overtime') one(winner);
    scored[winner]++;
  }
  return { home: scored.home, away: scored.away, decided, goals, played: false };
}

const done = (g: SeasonGame): boolean => g.result !== null;

/** How many teams play off in this league. */
export const playoffTeams = (state: { teams: unknown[] }): number => (state.teams.length >= 8 ? SEASON.playoffTeams : 4);

/** The stage the season is in, from what has been played. */
export function seasonStage(state: SeasonState): GameStage | 'complete' {
  const of = (stage: GameStage): SeasonGame[] => state.games.filter((g) => g.stage === stage);
  if (!of('regular').every(done)) return 'regular';
  const semis = of('semifinal');
  // A league that had already drawn up its semifinals under the old top-four rule plays them out as they are.
  if (semis.length === 0 && playoffTeams(state) > 4) {
    const quarters = of('quarterfinal');
    if (quarters.length === 0 || !quarters.every(done)) return 'quarterfinal';
  }
  if (semis.length === 0 || !semis.every(done)) return 'semifinal';
  const final = of('final');
  return final.length > 0 && final.every(done) ? 'complete' : 'final';
}

const winnerOf = (g: SeasonGame): number | null => (g.result ? (g.result.home > g.result.away ? g.home : g.away) : null);

/** Standings from the regular-season results: points, then wins, goal difference, goals for, then team order. */
export function standings(state: SeasonState): StandingRow[] {
  const rows: StandingRow[] = state.teams.map((t) => ({ team: t.id, played: 0, wins: 0, losses: 0, overtimeLosses: 0, points: 0, goalsFor: 0, goalsAgainst: 0 }));
  for (const g of state.games) {
    if (g.stage !== 'regular' || !g.result) continue;
    const sides: [number, number, number][] = [
      [g.home, g.result.home, g.result.away],
      [g.away, g.result.away, g.result.home],
    ];
    for (const [team, scored, allowed] of sides) {
      const row = rows[team] as StandingRow;
      row.played++;
      row.goalsFor += scored;
      row.goalsAgainst += allowed;
      if (scored > allowed) row.wins++;
      else if (g.result.decided === 'regulation') row.losses++;
      else row.overtimeLosses++;
    }
  }
  for (const row of rows) row.points = row.wins * SEASON.points.win + row.overtimeLosses * SEASON.points.overtimeLoss + row.losses * SEASON.points.loss;
  return rows.sort((a, b) => b.points - a.points || b.wins - a.wins || b.goalsFor - b.goalsAgainst - (a.goalsFor - a.goalsAgainst) || b.goalsFor - a.goalsFor || a.team - b.team);
}

/** Scoring leaders from every result of the given stages: points, then goals, then fewer games, then team and place. */
export function scorers(state: SeasonState, stages: readonly GameStage[] = ['regular']): ScorerRow[] {
  const rows = new Map<string, ScorerRow>();
  const row = (team: number, player: number): ScorerRow => {
    const key = `${team}:${player}`;
    let r = rows.get(key);
    if (!r) rows.set(key, (r = { team, player, played: 0, goals: 0, assists: 0, points: 0 }));
    return r;
  };
  for (const g of state.games) {
    if (!g.result || !stages.includes(g.stage)) continue;
    for (const team of [g.home, g.away]) for (let p = 0; p < SEASON.skaters; p++) row(team, p).played++;
    for (const goal of g.result.goals) {
      const team = goal.team === 'home' ? g.home : g.away;
      row(team, goal.scorer).goals++;
      for (const a of goal.assists) row(team, a).assists++;
    }
  }
  const out = [...rows.values()];
  for (const r of out) r.points = r.goals + r.assists;
  return out.sort((a, b) => b.points - a.points || b.goals - a.goals || a.played - b.played || a.team - b.team || a.player - b.player);
}

/** The next game the player's team has to play, or null when it has none left at this point. */
export function nextUserGame(state: SeasonState): SeasonGame | null {
  // Nobody plays until the draft is done.
  if (draftOpen(state.draft)) return null;
  return state.games.find((g) => !g.result && (g.home === state.userTeam || g.away === state.userTeam)) ?? null;
}

/** A result is well formed for its game: a winner, and the goals listed add up (a shootout adds one that nobody scored). */
export function resultProblems(result: GameResult): string[] {
  const problems: string[] = [];
  if (!Number.isInteger(result.home) || !Number.isInteger(result.away) || result.home < 0 || result.away < 0) problems.push('scores must be whole numbers');
  if (result.home === result.away) problems.push('a game cannot end tied');
  const listed = { home: result.goals.filter((g) => g.team === 'home').length, away: result.goals.filter((g) => g.team === 'away').length };
  const extra = result.decided === 'shootout' ? 1 : 0;
  const winner = result.home > result.away ? 'home' : 'away';
  for (const side of ['home', 'away'] as const) {
    if (listed[side] + (side === winner ? extra : 0) !== result[side]) problems.push(`${side} goals listed do not add up to the score`);
  }
  for (const g of result.goals) {
    if (g.scorer < 0 || g.scorer >= SEASON.skaters || g.assists.some((a) => a < 0 || a > SEASON.skaters || a === g.scorer)) problems.push('a goal names a player who is not on the team');
  }
  return problems;
}

/**
 * Record a result. A game that already has one is left exactly as it is (recording twice changes nothing), and a
 * malformed result is refused. Then the season moves on: the rest of the round is simulated once the player's game
 * is in, and the playoff games are drawn up when the stage before them is finished.
 */
export function recordResult(state: SeasonState, gameId: number, result: GameResult): { state: SeasonState; problems: string[] } {
  const game = state.games.find((g) => g.id === gameId);
  if (!game) return { state, problems: [`no game ${gameId}`] };
  if (game.result) return { state, problems: [] };
  const problems = resultProblems(result);
  if (problems.length) return { state, problems };
  const games = state.games.map((g) => (g.id === gameId ? { ...g, result } : g));
  return { state: settle({ ...state, games }), problems: [] };
}

/** Simulate every game the player's team is not waiting on, and draw up the playoffs when they are due. */
export function settle(state: SeasonState): SeasonState {
  let next = state;
  for (let guard = 0; guard < 12; guard++) {
    const stage = seasonStage(next);
    if (stage === 'complete') return next;
    const open = next.games.filter((g) => g.stage === stage && !g.result);
    if (open.length === 0) {
      // The stage is finished (or not drawn up yet): make the next one's games.
      const made = drawPlayoffs(next, stage);
      if (made === next) return next;
      next = made;
      continue;
    }
    // His own next game waits for him; everything in earlier rounds is played without him. With no game of his
    // left in this stage, everything is.
    const mine = open.find((g) => g.home === next.userTeam || g.away === next.userTeam);
    const toPlay = mine ? open.filter((g) => g.round < mine.round) : open;
    if (toPlay.length === 0) return next;
    const ids = new Set(toPlay.map((g) => g.id));
    const base = next;
    next = { ...next, games: next.games.map((g) => (ids.has(g.id) ? { ...g, result: simulateGame(base, g) } : g)) };
  }
  return next;
}

function drawPlayoffs(state: SeasonState, stage: GameStage | 'complete'): SeasonState {
  const lastId = Math.max(0, ...state.games.map((g) => g.id));
  const seeds = standings(state).slice(0, playoffTeams(state)).map((r) => r.team);
  const add = (at: GameStage, round: number, pairs: [number, number][]): SeasonState => ({
    ...state,
    games: [...state.games, ...pairs.map(([home, away], i): SeasonGame => ({ id: lastId + 1 + i, stage: at, round, home, away, result: null }))],
  });
  // The higher seed is always at home.
  const bySeed = (a: number, b: number): number => seeds.indexOf(a) - seeds.indexOf(b);
  if (stage === 'quarterfinal' && !state.games.some((g) => g.stage === 'quarterfinal')) {
    if (seeds.length < 6) return state;
    // Third against sixth, fourth against fifth; first and second have earned the night off.
    return add('quarterfinal', 1, [
      [seeds[2] as number, seeds[5] as number],
      [seeds[3] as number, seeds[4] as number],
    ]);
  }
  if (stage === 'semifinal' && !state.games.some((g) => g.stage === 'semifinal')) {
    if (seeds.length < 4) return state;
    if (seeds.length === 4) {
      return add('semifinal', 1, [
        [seeds[0] as number, seeds[3] as number],
        [seeds[1] as number, seeds[2] as number],
      ]);
    }
    const through = state.games.filter((g) => g.stage === 'quarterfinal').map(winnerOf);
    if (through.length !== 2 || through.some((w) => w === null)) return state;
    // First gets the lower of the two that came through, second the other.
    const [upper, lower] = (through as number[]).sort(bySeed) as [number, number];
    return add('semifinal', 2, [
      [seeds[0] as number, lower],
      [seeds[1] as number, upper],
    ]);
  }
  if (stage === 'final' && !state.games.some((g) => g.stage === 'final')) {
    const winners = state.games.filter((g) => g.stage === 'semifinal').map(winnerOf);
    if (winners.length !== 2 || winners.some((w) => w === null)) return state;
    const order = standings(state).map((r) => r.team);
    return add('final', 3, [(winners as number[]).sort((a, b) => order.indexOf(a) - order.indexOf(b)) as [number, number]]);
  }
  return state;
}

/** The champions, once the final has been played. */
export function champion(state: SeasonState): number | null {
  const final = state.games.find((g) => g.stage === 'final');
  return final ? winnerOf(final) : null;
}

/** Is this created player on a team in this season? (He must not be deleted while he is.) */
export function inSeason(state: SeasonState | null, createdId: number): boolean {
  return state !== null && state.createdId === createdId && seasonStage(state) !== 'complete';
}

/** Where the created player is in this season: his team and place, or null. */
export function createdPlace(state: SeasonState): { team: number; place: number } | null {
  for (const t of state.teams) {
    const place = t.players.findIndex((p) => p.createdId !== undefined && p.createdId === state.createdId);
    if (place >= 0) return { team: t.id, place };
  }
  return null;
}

/**
 * Add a finished season to a created player's career: his ratings as the season left them, and his games and points.
 * Only a complete season counts, only for the player who was in it, and only once: a season already in his career
 * (by seed) changes nothing. Returns the same player when there is nothing to add.
 */
export function bankSeason(player: CreatedPlayer, state: SeasonState): CreatedPlayer {
  const at = createdPlace(state);
  if (!at || state.createdId !== player.id || seasonStage(state) !== 'complete') return player;
  const before: PlayerCareer = player.career ?? { ratings: { ...player.dna.start }, seasons: [], games: 0, goals: 0, assists: 0 };
  if (before.seasons.includes(state.seed)) return player;
  const line = playerLine(state, at.team, at.place);
  // Ratings the season does not carry (a save from before goalies had any) stay as they were.
  const ratings = { ...before.ratings, ...ratingsNow(state, at.team, at.place) };
  return { ...player, career: { ratings, seasons: [...before.seasons, state.seed], games: before.games + line.games, goals: before.goals + line.goals, assists: before.assists + line.assists } };
}

/** How a finished season is remembered. */
export function summarize(state: SeasonState): SeasonSummary | null {
  const champ = champion(state);
  if (champ === null) return null;
  const table = standings(state);
  const mine = table.find((r) => r.team === state.userTeam);
  const top = scorers(state)[0];
  const who = top ? state.teams[top.team]?.players[top.player] : undefined;
  const at = createdPlace(state);
  return {
    number: state.number,
    seed: state.seed,
    champion: champ,
    order: table.map((r) => r.team),
    userRank: table.findIndex((r) => r.team === state.userTeam) + 1,
    userRecord: { wins: mine?.wins ?? 0, losses: mine?.losses ?? 0, overtimeLosses: mine?.overtimeLosses ?? 0 },
    topScorer: top && who && top.points > 0 ? { name: `${who.first.charAt(0)}. ${who.last}`, team: top.team, points: top.points } : null,
    created: at ? playerLine(state, at.team, at.place) : null,
  };
}

/**
 * The league's next season (Decision 104): the same teams and the same players, a year older. Each starts from what
 * last season made of him, less what age takes from those past their best; a new schedule; last season written into
 * the league's history. Only a finished season can be followed. `created` is the created player as he is now (after
 * his season was added to his career), or null if he is gone: then his place is an ordinary player's.
 */
export function nextSeason(state: SeasonState, created: CreatedPlayer | null): SeasonState {
  const summary = summarize(state);
  if (seasonStage(state) !== 'complete' || !summary) return state;
  const stays = created !== null && created.id === state.createdId;
  const seed = (state.seed * 48271 + 12345) % 2147483647;
  const retired: NonNullable<SeasonSummary['retired']> = [];
  const vacancies: Draft['vacancies'] = [];
  const teams = state.teams.map((t) => ({
    ...t,
    players: t.players.map((p, place): SeasonPlayer => {
      const mine = p.createdId !== undefined;
      if (mine && stays && created) {
        // He is what his career says he is, less what the summer took: he ages by his own DNA (Decision 105). He does not retire.
        return { ...p, age: p.age + 1, ratings: offSeasonDecline(currentRatings(created), p.age, p.aging ?? ORDINARY_AGING), potential: { ...created.dna.potential } };
      }
      if (p.age + 1 >= SEASON.retireAge) {
        // He hangs them up. His name stays on the list until the draft fills his place.
        retired.push({ name: `${p.first.charAt(0)}. ${p.last}`, team: t.id, age: p.age });
        vacancies.push({ team: t.id, place });
        return p;
      }
      const now = ratingsNow(state, t.id, place);
      const ratings = offSeasonDecline(now, p.age, p.aging ?? ORDINARY_AGING);
      // A ceiling never sits below what he is.
      const potential = Object.fromEntries((Object.keys(ratings) as AttributeKey[]).map((key) => [key, Math.max(ratings[key] ?? 0, p.potential[key] ?? 0)]));
      const { createdId: _gone, faster: _style, ...rest } = p;
      return { ...rest, age: p.age + 1, ratings, potential };
    }),
  }));
  summary.retired = retired;
  // Last season's worst picks first.
  const draft = makeDraft(seed, teams, vacancies, [...summary.order].reverse());
  return runDraft({ version: SEASON_VERSION, seed, number: state.number + 1, history: [...state.history, summary], teams, games: freshSchedule(teams.length), userTeam: state.userTeam, createdId: stays ? state.createdId : null, draft });
}

/** Make the pick that is due. Returns the season unchanged when it is not allowed: not his turn, already taken, or a place he may not take. */
function applyPick(state: SeasonState, team: number, choice: { prospect: number; place: number } | null): SeasonState {
  const d = state.draft;
  const t = state.teams[team];
  if (!d || !t || onTheClock(d) !== team) return state;
  if (choice === null) return { ...state, draft: { ...d, picks: [...d.picks, { team, prospect: null, place: null, replaced: null }] } };
  const prospect = d.prospects[choice.prospect];
  const old = t.players[choice.place];
  if (!prospect || !old || isTaken(d, choice.prospect) || !openPlaces(d, t, choice.prospect).includes(choice.place)) return state;
  const teams = state.teams.map((x) => (x.id === team ? suitUp(x, choice.place, prospect.player) : x));
  const draft: Draft = {
    ...d,
    picks: [...d.picks, { team, prospect: choice.prospect, place: choice.place, replaced: `${old.first.charAt(0)}. ${old.last}` }],
    vacancies: d.vacancies.filter((v) => v.team !== team || v.place !== choice.place),
  };
  return { ...state, teams, draft };
}

/** Let the computer teams pick until it is the player's turn, or everyone has picked. */
function runDraft(state: SeasonState): SeasonState {
  let next = state;
  for (let team = onTheClock(next.draft); team !== null && team !== next.userTeam; team = onTheClock(next.draft)) {
    next = applyPick(next, team, scoutsChoice(next.draft as Draft, next.teams[team] as SeasonTeam));
  }
  return next;
}

/** Must the player pick (he has a place to fill), or may he pass? */
export function mayPass(state: SeasonState): boolean {
  const d = state.draft;
  return d !== null && !d.vacancies.some((v) => v.team === state.userTeam);
}

/** The player's pick: a prospect and the place he takes, or null to pass. Then the others pick until his next turn. */
export function draftPick(state: SeasonState, choice: { prospect: number; place: number } | null): SeasonState {
  if (onTheClock(state.draft) !== state.userTeam) return state;
  if (choice === null && !mayPass(state)) return state;
  const picked = applyPick(state, state.userTeam, choice);
  return picked === state ? state : runDraft(picked);
}

/** Leave the rest of the draft to the scouts: they pick for the player's team as the computer teams do. */
export function finishDraft(state: SeasonState): SeasonState {
  let next = state;
  while (onTheClock(next.draft) === next.userTeam) next = draftPick(next, scoutsChoice(next.draft as Draft, next.teams[next.userTeam] as SeasonTeam));
  return next;
}

export function serializeSeason(state: SeasonState): string {
  return JSON.stringify(state);
}

/** Read a saved season. Anything that is not a whole, consistent season of this version throws: nothing is guessed. */
export function parseSeason(text: string): SeasonState {
  const raw = JSON.parse(text) as Partial<SeasonState> | null;
  if (typeof raw !== 'object' || raw === null) throw new Error('not a season');
  if (raw.version !== 1 && raw.version !== 2 && raw.version !== 3 && raw.version !== SEASON_VERSION) throw new Error(`season version ${String(raw.version)} is not ${SEASON_VERSION}`);
  if (!Number.isInteger(raw.seed)) throw new Error('no seed');
  // Migration 1 -> 2 (Decision 103): players had no ceilings. Each gets the seeded ceilings a new season would give him;
  // a created player in a version 1 season is treated the same (his own ceilings come back with his next season).
  const migrating = raw.version === 1;
  // Migration 2 -> 3 (Decision 104): players had no ages, goalies no ratings, and a league no history or season number.
  // Ages are the seeded ones a new league would give; a goalie gets seeded ratings at the level of his team's skaters.
  const older = raw.version === 1 || raw.version === 2;
  if (!Array.isArray(raw.teams) || raw.teams.length < 4 || raw.teams.length % 2 !== 0) throw new Error('teams are missing');
  const teams = raw.teams;
  for (const [i, t] of teams.entries()) {
    if (typeof t !== 'object' || t === null || t.id !== i || typeof t.name !== 'string' || typeof t.abbr !== 'string' || !Array.isArray(t.players) || t.players.length !== SEASON.skaters + 1) throw new Error(`team ${i} is damaged`);
    for (const p of t.players) {
      if (typeof p !== 'object' || p === null || typeof p.first !== 'string' || typeof p.last !== 'string' || !Number.isInteger(p.number) || !Number.isInteger(p.face) || typeof p.ratings !== 'object' || p.ratings === null) throw new Error(`a player on team ${i} is damaged`);
      const place = t.players.indexOf(p);
      if (older && p.age === undefined) p.age = seededAge(raw.seed as number, i, place);
      if (older && place === SEASON.skaters && Object.keys(p.ratings).length === 0) {
        const skaters = t.players.slice(0, SEASON.skaters).map((x) => overall((x?.ratings ?? {}) as Ratings)).filter((v) => v > 0);
        p.ratings = seededGoalie(raw.seed as number, i, skaters.length ? skaters.reduce((a, b) => a + b, 0) / skaters.length : SEASON.teamLevels[0]);
        p.potential = seededPotential(raw.seed as number, i, place, p.ratings);
      }
      if (migrating && p.potential === undefined) p.potential = seededPotential(raw.seed as number, i, place, p.ratings);
      if (!Number.isInteger(p.age)) throw new Error(`a player on team ${i} has no age`);
      if (typeof p.potential !== 'object' || p.potential === null) throw new Error(`a player on team ${i} has no ceilings`);
    }
  }
  if (!Array.isArray(raw.games) || raw.games.length < (teams.length - 1) * (teams.length / 2)) throw new Error('the schedule is missing');
  const ids = new Set<number>();
  for (const g of raw.games) {
    const ok = typeof g === 'object' && g !== null && Number.isInteger(g.id) && !ids.has(g.id) && ['regular', 'quarterfinal', 'semifinal', 'final'].includes(g.stage) && Number.isInteger(g.round) && g.home !== g.away && [g.home, g.away].every((t) => Number.isInteger(t) && t >= 0 && t < teams.length);
    if (!ok) throw new Error('a game is damaged');
    ids.add(g.id);
    if (g.result !== null) {
      const r = g.result;
      if (typeof r !== 'object' || !Array.isArray(r.goals) || !['regulation', 'overtime', 'shootout'].includes(r.decided) || typeof r.played !== 'boolean') throw new Error(`the result of game ${g.id} is damaged`);
      const problems = resultProblems(r);
      if (problems.length) throw new Error(`the result of game ${g.id} is damaged: ${problems[0]}`);
    }
  }
  if (!Number.isInteger(raw.userTeam) || (raw.userTeam as number) < 0 || (raw.userTeam as number) >= teams.length) throw new Error('no team for the player');
  const createdId = typeof raw.createdId === 'number' ? raw.createdId : null;
  const number = older && raw.number === undefined ? 1 : raw.number;
  const history = older && raw.history === undefined ? [] : raw.history;
  if (!Number.isInteger(number) || (number as number) < 1) throw new Error('no season number');
  if (!Array.isArray(history) || history.some((h) => typeof h !== 'object' || h === null || !Number.isInteger(h.number) || !Number.isInteger(h.champion) || !Array.isArray(h.order))) throw new Error('the league history is damaged');
  // Migration 3 -> 4 (Decision 106): no draft had been held. A league under way keeps the schedule it has.
  const draft = raw.version === SEASON_VERSION ? (raw.draft ?? null) : null;
  if (draft !== null && (!Array.isArray(draft.prospects) || !Array.isArray(draft.order) || !Array.isArray(draft.picks) || !Array.isArray(draft.vacancies) || draft.picks.length > draft.order.length || draft.prospects.some((p) => !p || typeof p.player !== 'object' || p.player === null || !['F', 'D', 'G'].includes(p.position)))) throw new Error('the draft is damaged');
  return { version: SEASON_VERSION, seed: raw.seed as number, number: number as number, history, teams, games: raw.games, userTeam: raw.userTeam as number, createdId, draft };
}
