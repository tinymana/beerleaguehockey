/**
 * How well people skate (creative director, Dec 24: bronze players are learning to skate and fall over; gold players
 * play harder and rougher; everyone skates by his own skill). Pure data and arithmetic, starting values, not balance.
 *
 * Two things decide what happens on the ice. The league level sets the pace, how rough the computer plays and how it
 * reads the game. Each skater's own ratings decide whether he keeps his feet and his handle: a good skater in a
 * bronze game does not fall like the rest of them, and a poor one in a gold game does.
 */
export type SkillLevel = 'bronze' | 'silver' | 'gold';
export const SKILL_LEVELS: readonly SkillLevel[] = ['bronze', 'silver', 'gold'];

export interface LevelRules {
  id: SkillLevel;
  label: string;
  /** Added to a throwaway pick-up player's ratings, skater and goalie. A created player and a season's players keep their own. */
  shift: number;
  /** How mismatched people are (creative director, Dec 24: less so the higher you go): a pick-up player is up to this many points better or worse than the level, all round. */
  mismatch: number;
  /** And how mismatched they look: the chance that each piece of a player's gear is not the team's. For the picture only. */
  oddGear: number;
  goalieShift: number;
  /** Multiplies everyone's top speed and push. */
  pace: number;
  /** The computer: chance a stick check is held into a hit, ticks between stick checks, chances per tick of passing under pressure and shooting. */
  rough: number;
  checkWait: readonly [number, number];
  passChance: number;
  shootChance: number;
  /** How loosely the computer aims when it just throws the puck at the net: the spread of where it is sent, in net half-widths. Above 1 some go wide. */
  wild: number;
  /** Chance per tick that a carrier with a man bearing down on him pulls up in a hockey stop and lets him go by. Learners cannot. */
  pullUp: number;
  /** How far the computer's skaters leave their positions and chase the puck, 0 to 1. */
  swarm: number;
  /** Chance per tick that a computer carrier with room ahead turns it on. */
  burst: number;
  /** Chance that running into an opponent at speed puts him down. */
  jar: number;
  /** Multiplies how likely the referee is to call a body foul: at the top level he lets them play. */
  bodyCalls: number;
}

export const LEVELS: Readonly<Record<SkillLevel, LevelRules>> = {
  bronze: { id: 'bronze', label: 'Bronze', shift: -16, mismatch: 17, oddGear: 0.9, goalieShift: -26, pace: 0.92, rough: 0.01, checkWait: [70, 60], passChance: 0.06, shootChance: 0.1, wild: 2.9, pullUp: 0, swarm: 0.45, burst: 0, jar: 0.3, bodyCalls: 1 },
  silver: { id: 'silver', label: 'Silver', shift: 0, mismatch: 9, oddGear: 0.7, goalieShift: -4, pace: 1, rough: 0.05, checkWait: [16, 22], passChance: 0.12, shootChance: 0.115, wild: 1.7, pullUp: 0.008, swarm: 0.1, burst: 0.006, jar: 0.18, bodyCalls: 1 },
  gold: { id: 'gold', label: 'Gold', shift: 26, mismatch: 3, oddGear: 0.2, goalieShift: 40, pace: 1.06, rough: 0.4, checkWait: [9, 12], passChance: 0.2, shootChance: 0.12, wild: 1.2, pullUp: 0.012, swarm: 0, burst: 0.015, jar: 0.4, bodyCalls: 0.55 },
};

/** One skater's own skill, 1 to 99. */
export interface SkaterSkill {
  /** Keeping his feet: speed, agility and balance. */
  feet: number;
  /** Keeping the puck: puck control. */
  hands: number;
  /** Winning a collision: checking and strength. */
  body: number;
}

export const ORDINARY_SKILL: Readonly<SkaterSkill> = Object.freeze({ feet: 30, hands: 30, body: 30 });

export const SKILL = {
  /** Chance that a hard turn or stop at speed puts a skater of rating 5 on the ice, and how fast that shrinks with rating (rating points per factor of e). */
  slip: 0.062,
  slipFade: 13,
  /** A near thing (he wobbles and loses speed) is this many times likelier than a fall. */
  wobble: 2,
  /** A turn is hard when he is above this share of his top speed and pushes this far off the way he is going (cosine). */
  hardSpeed: 0.55,
  hardTurn: 0.42,
  /** Below this rating he can also just catch an edge: chance a second at rating 1, at speed. */
  learner: 22,
  catchEdge: 0.03,
  /** The skater the player controls falls this much less than his rating says: it should be funny, not maddening. */
  yours: 0.6,
  /** Seconds down after a fall, seconds of a wobble, the speed kept through one, and seconds before he can lose his feet again. */
  downTime: [0.9, 1.5] as const,
  wobbleTime: 0.45,
  wobbleKeeps: 0.72,
  again: 2.5,
  /** Chance that a rating of 5 loses a hard pass off his stick, or fans on a shot; both shrink like a fall does. */
  fumble: 0.3,
  fan: 0.13,
  handsFade: 16,
  fanPower: 0.4,
  /** A burst: the contact button with the puck, or held without it. Seconds, wait before the next, and the lift in top speed and push. */
  burstTime: 0.55,
  burstWait: 2.6,
  burstSpeed: 1.24,
  burstPush: 1.8,
  /** Carrying the puck costs this share of top speed, so a chaser can catch him. */
  carry: 0.97,
  /** Two opponents closing faster than this is a collision, not a bump, and the seconds before either can be in another. */
  collide: 138,
  collideWait: 0.9,
  /** Chance a carrier who stays on his feet through a collision still loses the puck. */
  jarLoose: 0.4,
};

const fade = (base: number, rating: number, over: number): number => base * Math.exp(-(Math.max(1, rating) - 5) / over);

export const slipChance = (feet: number): number => fade(SKILL.slip, feet, SKILL.slipFade);
export const fumbleChance = (hands: number): number => fade(SKILL.fumble, hands, SKILL.handsFade);
export const fanChance = (hands: number): number => fade(SKILL.fan, hands, SKILL.handsFade);
/** Chance a second of catching an edge for no reason at all. */
export const edgeChance = (feet: number): number => (feet >= SKILL.learner ? 0 : (SKILL.catchEdge * (SKILL.learner - feet)) / (SKILL.learner - 1));

export function skillFromRatings(r: Partial<Record<string, number>>): SkaterSkill {
  const mean = (...keys: string[]): number => {
    const has = keys.map((k) => r[k]).filter((v): v is number => v !== undefined);
    return has.length ? has.reduce((a, b) => a + b, 0) / has.length : 30;
  };
  return { feet: mean('skatingSpeed', 'agility', 'balance'), hands: mean('puckControl'), body: mean('checking', 'strength') };
}

/** Who turned up: everyone's all-round offset from the level, -1 to 1 times its mismatch. Evenly spread, so every bronze game has a beginner and a ringer. */
export function turnout(count: number, mismatch: number, rng: { int(n: number): number }): number[] {
  const places = Array.from({ length: count }, (_, i) => (count > 1 ? (i / (count - 1)) * 2 - 1 : 0));
  for (let i = places.length - 1; i > 0; i--) {
    const j = rng.int(i + 1);
    [places[i], places[j]] = [places[j] as number, places[i] as number];
  }
  return places.map((p) => Math.round(p * mismatch));
}

/** A throwaway pick-up player's ratings moved to the level he plays at. */
export function atLevel<T extends Partial<Record<string, number>>>(ratings: T, shift: number): T {
  return Object.fromEntries(Object.entries(ratings).map(([k, v]) => [k, Math.max(2, Math.min(99, (v ?? 30) + shift))])) as T;
}
