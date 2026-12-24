/**
 * The rookie draft (Decision 106): every summer a class of 19 to 22-year-olds, picked worst team first.
 * Pure data and rules. The season file owns the league; this file owns the class, the order, and each pick.
 *
 * A pick takes the place of a player who retired. A team that lost nobody may still pick, and lets a player of the
 * same position go to make room, or passes. Every number is a starting value, not approved balance.
 */
import { Rng } from '../core/rng';
import type { AttributeKey, Ratings } from './attributes';
import { overall } from './development';
import { randomName } from './names';
import { PICKUP_ROSTER } from './pickupRoster';
import type { SeasonPlayer, SeasonTeam } from './season';

export type DraftPosition = 'F' | 'D' | 'G';

export const DRAFT = {
  /** The smallest class; more if the league has more places to fill. */
  classSize: 14,
  /** At least this many of each position beyond the places that must be filled, so there is always a choice. */
  spare: { F: 3, D: 2, G: 1 } as const,
  ages: [19, 22] as const,
  /** How good a prospect is today, and how much room he has: each prospect draws one of each, then every rating varies around it. */
  level: [17, 27] as const,
  headroom: [5, 17] as const,
  ratingSpread: 5,
  headroomSpread: 4,
  /** The scouts' grade, from his average ceiling: A at this or better, then B, then C, else D. */
  grades: [41, 36, 31] as const,
  /** A computer team with nobody to replace takes a prospect only over a player at least this old... */
  letGoAge: 40,
  /** ...and only when the prospect, halfway to his ceiling, is better than that player by this much. */
  letGoBy: 3,
};

export interface Prospect {
  position: DraftPosition;
  player: SeasonPlayer;
}

export interface DraftPick {
  team: number;
  /** Which prospect, or null when the team passed. */
  prospect: number | null;
  /** The place he took and who had it. */
  place: number | null;
  replaced: string | null;
}

export interface Draft {
  prospects: Prospect[];
  /** Team ids in the order they pick; a team with two places to fill picks twice. */
  order: number[];
  /** Picks made so far. The draft is over when there are as many as in `order`. */
  picks: DraftPick[];
  /** Places left empty by retirement. The retired player stays on the list until his place is filled. */
  vacancies: { team: number; place: number }[];
}

export const positionOf = (place: number): DraftPosition => (place <= 2 ? 'F' : place <= 4 ? 'D' : 'G');
export const placesOf = (position: DraftPosition): readonly number[] => (position === 'F' ? [0, 1, 2] : position === 'D' ? [3, 4] : [5]);

export const draftOpen = (d: Draft | null): d is Draft => d !== null && d.picks.length < d.order.length;
export const onTheClock = (d: Draft | null): number | null => (draftOpen(d) ? (d.order[d.picks.length] ?? null) : null);
export const isTaken = (d: Draft, prospect: number): boolean => d.picks.some((p) => p.prospect === prospect);

/** The scouts' letter for a prospect: what he could become, not what he is. */
export function scoutGrade(p: Prospect): 'A' | 'B' | 'C' | 'D' {
  const ceiling = overall(p.player.potential);
  const [a, b, c] = DRAFT.grades;
  return ceiling >= a ? 'A' : ceiling >= b ? 'B' : ceiling >= c ? 'C' : 'D';
}

function makeProspect(rng: Rng, position: DraftPosition, names: Set<string>): Prospect {
  let name = randomName(rng);
  while (names.has(`${name.first} ${name.last}`)) name = randomName(rng);
  names.add(`${name.first} ${name.last}`);
  const keys = position === 'G' ? PICKUP_ROSTER.ratedGoalie : PICKUP_ROSTER.rated;
  const level = rng.range(DRAFT.level[0], DRAFT.level[1]);
  const room = rng.range(DRAFT.headroom[0], DRAFT.headroom[1]);
  const around = (centre: number, spread: number): number => centre - spread + rng.range(0, spread * 2);
  const ratings: Ratings = Object.fromEntries(keys.map((key) => [key, Math.max(1, Math.round(around(level, DRAFT.ratingSpread)))]));
  const potential: Ratings = Object.fromEntries(
    (Object.keys(ratings) as AttributeKey[]).map((key) => [key, Math.min(99, Math.max(ratings[key] ?? 1, Math.round((ratings[key] ?? 1) + around(room, DRAFT.headroomSpread))))]),
  );
  const age = DRAFT.ages[0] + rng.int(DRAFT.ages[1] - DRAFT.ages[0] + 1);
  return { position, player: { number: 0, first: name.first, last: name.last, face: rng.int(PICKUP_ROSTER.faces), age, ratings, potential } };
}

/**
 * This summer's draft. `worstFirst` is every team, last season's worst first. The class always has more of each
 * position than there are places to fill, sorted by the scouts' order: ceiling first.
 */
export function makeDraft(seed: number, teams: readonly SeasonTeam[], vacancies: Draft['vacancies'], worstFirst: readonly number[]): Draft {
  const rng = new Rng(seed).fork('draft-class');
  const names = new Set(teams.flatMap((t) => t.players.map((p) => `${p.first} ${p.last}`)));
  const prospects: Prospect[] = [];
  for (const position of ['F', 'D', 'G'] as const) {
    const need = vacancies.filter((v) => positionOf(v.place) === position).length + DRAFT.spare[position];
    for (let i = 0; i < need; i++) prospects.push(makeProspect(rng, position, names));
  }
  while (prospects.length < DRAFT.classSize) prospects.push(makeProspect(rng, rng.next() < 0.6 ? 'F' : rng.next() < 0.75 ? 'D' : 'G', names));
  prospects.sort((a, b) => overall(b.player.potential) - overall(a.player.potential));
  const order = [...worstFirst];
  const holes = (team: number): number => vacancies.filter((v) => v.team === team).length;
  for (let round = 2; worstFirst.some((t) => holes(t) >= round); round++) order.push(...worstFirst.filter((t) => holes(t) >= round));
  return { prospects, order, picks: [], vacancies: [...vacancies] };
}

/** Where a team could put this prospect: an empty place of his position if it has one, else any of that position but the created player's. */
export function openPlaces(d: Draft, team: SeasonTeam, prospect: number): number[] {
  const p = d.prospects[prospect];
  if (!p || isTaken(d, prospect)) return [];
  const places = placesOf(p.position);
  const empty = places.filter((place) => d.vacancies.some((v) => v.team === team.id && v.place === place));
  if (empty.length) return empty;
  return places.filter((place) => team.players[place]?.createdId === undefined);
}

/** What a computer team (or your scouts) would do now: the best prospect for a place it must fill, else an upgrade over an old player, else pass. */
export function scoutsChoice(d: Draft, team: SeasonTeam): { prospect: number; place: number } | null {
  const free = d.prospects.map((_, i) => i).filter((i) => !isTaken(d, i));
  const worth = (i: number): number => {
    const p = d.prospects[i]?.player;
    return p ? (overall(p.ratings) + overall(p.potential)) / 2 : 0;
  };
  const best = (list: number[]): number | undefined => [...list].sort((a, b) => worth(b) - worth(a) || a - b)[0];
  const holes = d.vacancies.filter((v) => v.team === team.id);
  if (holes.length) {
    const fits = free.filter((i) => holes.some((h) => positionOf(h.place) === d.prospects[i]?.position));
    const pick = best(fits);
    const place = holes.find((h) => positionOf(h.place) === d.prospects[pick ?? -1]?.position)?.place;
    return pick === undefined || place === undefined ? null : { prospect: pick, place };
  }
  let choice: { prospect: number; place: number; gain: number } | null = null;
  for (const i of free) {
    for (const place of openPlaces(d, team, i)) {
      const old = team.players[place];
      if (!old || old.age < DRAFT.letGoAge) continue;
      const gain = worth(i) - overall(old.ratings);
      if (gain >= DRAFT.letGoBy && (!choice || gain > choice.gain)) choice = { prospect: i, place, gain };
    }
  }
  return choice && { prospect: choice.prospect, place: choice.place };
}

/** The rookie in his new sweater: the number of the man he replaces, and a face nobody else on the team has if there is one. */
export function suitUp(team: SeasonTeam, place: number, rookie: SeasonPlayer): SeasonTeam {
  const taken = new Set(team.players.filter((_, i) => i !== place).map((p) => p.face));
  let face = rookie.face;
  for (let i = 0; i < PICKUP_ROSTER.faces && taken.has(face); i++) face = (face + 1) % PICKUP_ROSTER.faces;
  return { ...team, players: team.players.map((p, i) => (i === place ? { ...rookie, face, number: p.number } : p)) };
}
