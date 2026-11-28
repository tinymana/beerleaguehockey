/**
 * Player development (Decision 103): ratings rise toward a player's ceiling as he plays.
 * Pure arithmetic. Nothing here stores anything: a player's ratings at any moment are worked out from where he
 * started, his ceilings and how much hockey he has played, so nothing can be counted twice.
 * Every number is a starting value for hands-on testing, not approved balance.
 */
import type { AttributeKey, Ratings } from './attributes';
import { DNA_CONFIG } from './dna';
import type { PlayerDNA } from './dna';
import { developmentBonus, playStyleById } from './playStyles';

export const DEVELOPMENT = {
  /**
   * The share of the gap between a rating and its ceiling that one game closes. At 0.012 a ten-game season closes
   * about 11% of the gap, and it takes roughly six seasons to close half.
   */
  perGame: 0.012,
  /** A goal or an assist counts as this much extra of a game: playing well teaches more. */
  perPoint: 0.25,
  /** A generated league player's ceilings sit this far above where he starts, drawn evenly, for each rating. */
  generatedHeadroom: [4, 14] as const,
};

/** How much hockey a player has played, in games: games played, plus a little for every point. */
export function effort(games: number, points: number): number {
  return Math.max(0, games) + Math.max(0, points) * DEVELOPMENT.perPoint;
}

/**
 * Ratings after this much hockey. Each rating moves from its start toward its ceiling, quickly at first and ever
 * more slowly, never past the ceiling and never down. `faster` gives the attributes that develop quicker and by how
 * much (0.2 is 20% quicker); nothing is ever slowed (Decision 57). Kept to two decimals; show them rounded.
 */
export function develop(start: Ratings, potential: Ratings, played: number, faster: Partial<Record<AttributeKey, number>> = {}): Ratings {
  const out: Ratings = {};
  for (const key of Object.keys(start) as AttributeKey[]) {
    const from = start[key] ?? 0;
    const ceiling = Math.max(from, potential[key] ?? from);
    const pace = DEVELOPMENT.perGame * (1 + (faster[key] ?? 0));
    out[key] = Math.round((from + (ceiling - from) * (1 - Math.exp(-pace * Math.max(0, played)))) * 100) / 100;
  }
  return out;
}

/** The attributes a created player's play style develops faster, and by how much (Decisions 48, 57). */
export function fasterFor(dna: PlayerDNA): Partial<Record<AttributeKey, number>> {
  const style = dna.playStyle ? playStyleById(dna.playStyle) : undefined;
  if (!style) return {};
  const out: Partial<Record<AttributeKey, number>> = {};
  for (const key of Object.keys(dna.start) as AttributeKey[]) {
    const bonus = developmentBonus(style, key, DNA_CONFIG.playStyleDevelopment);
    if (bonus > 0) out[key] = bonus;
  }
  return out;
}

/** The mean of a set of ratings: a player's overall, for showing progress. */
export function overall(ratings: Ratings): number {
  const values = Object.values(ratings).filter((v): v is number => typeof v === 'number');
  return values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0;
}

/** The attributes that have risen most, biggest first, with how much. */
export function biggestGains(before: Ratings, after: Ratings, count: number): { key: AttributeKey; gain: number; now: number }[] {
  return (Object.keys(after) as AttributeKey[])
    .map((key) => ({ key, now: after[key] ?? 0, gain: (after[key] ?? 0) - (before[key] ?? 0) }))
    .filter((g) => g.gain > 0.004)
    .sort((a, b) => b.gain - a.gain || a.key.localeCompare(b.key))
    .slice(0, count);
}
