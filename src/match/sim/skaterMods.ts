/**
 * How a skater's ratings change the way he plays. Pure data and arithmetic.
 *
 * The simulation knows nothing about careers or player creation: it takes plain ratings by name (1 to 99)
 * and turns them into multipliers. A skater with no modifiers plays exactly as the tuning says.
 * Every number here is a starting value for hands-on testing, not approved balance (Decision 101).
 */

/** The ratings the ice uses so far. Names match the attribute list; anything missing counts as average. */
export const ICE_RATINGS = ['skatingSpeed', 'acceleration', 'agility', 'wristShotPower', 'wristShotAccuracy', 'slapShotPower', 'slapShotAccuracy', 'passing', 'puckControl', 'checking'] as const;
export type IceRating = (typeof ICE_RATINGS)[number];
export type IceRatings = Partial<Record<IceRating, number>>;

export const MODS = {
  /**
   * The rating that plays exactly as the tuning says: an ordinary beer-league skater. A newly created player's
   * ratings average about 28 (measured over 30 created forwards: 23 to 32), so he starts near it.
   */
  average: 30,
  /** How far a rating of 99 (or 1) moves each thing from the tuning: 0.12 is 12% faster at 99, 12% slower at 1. */
  span: {
    speed: 0.25,
    accel: 0.4,
    turn: 0.4,
    wristPower: 0.2,
    slapPower: 0.2,
    passSpeed: 0.2,
    checkReach: 0.3,
    /** Puck control: how much harder (or easier) he is to stick-check. */
    control: 0.3,
    /** A goalie's side-to-side speed (positioning). */
    goalieSpeed: 0.25,
  },
  /**
   * Accuracy: the most a shot or pass can stray from where it was aimed, in radians, for an average player.
   * A 99 strays about a third as much, a 1 about twice as much.
   */
  shotError: 0.035,
  passError: 0.03,
  errorAt99: 0.25,
  errorAt1: 2.5,
  /**
   * A goalie's reflexes scale how long he takes to react, and his glove, blocker and pads how long each takes to
   * reach full stretch: this share of the tuning's time at 99, this multiple of it at 1.
   */
  goalieTimeAt99: 0.55,
  goalieTimeAt1: 1.6,
};

/** What the simulation applies to one skater. All 1 (and the errors at the average) for an average player. */
export interface SkaterMods {
  speed: number;
  accel: number;
  turn: number;
  wristPower: number;
  slapPower: number;
  passSpeed: number;
  checkReach: number;
  /** Above 1 he is harder to stick-check: a checker's reach on him is divided by this. */
  control: number;
  /** Largest stray angle, radians. */
  wristError: number;
  slapError: number;
  passError: number;
}

const clamp = (r: number): number => Math.min(99, Math.max(1, r));
/** -1 at a rating of 1, 0 at the average, +1 at 99. */
const lean = (r: number | undefined): number => {
  const v = clamp(r ?? MODS.average);
  return v >= MODS.average ? (v - MODS.average) / (99 - MODS.average) : (v - MODS.average) / (MODS.average - 1);
};
const scale = (r: number | undefined, span: number): number => 1 + lean(r) * span;
const stray = (r: number | undefined, base: number): number => {
  const l = lean(r);
  return base * (l >= 0 ? 1 + l * (MODS.errorAt99 - 1) : 1 - l * (MODS.errorAt1 - 1));
};

export function modsFromRatings(r: IceRatings): SkaterMods {
  return {
    speed: scale(r.skatingSpeed, MODS.span.speed),
    accel: scale(r.acceleration, MODS.span.accel),
    turn: scale(r.agility, MODS.span.turn),
    wristPower: scale(r.wristShotPower, MODS.span.wristPower),
    slapPower: scale(r.slapShotPower, MODS.span.slapPower),
    passSpeed: scale(r.passing, MODS.span.passSpeed),
    checkReach: scale(r.checking, MODS.span.checkReach),
    control: scale(r.puckControl, MODS.span.control),
    wristError: stray(r.wristShotAccuracy, MODS.shotError),
    slapError: stray(r.slapShotAccuracy, MODS.shotError),
    passError: stray(r.passing, MODS.passError),
  };
}

/** A skater the tuning describes exactly: no change, no stray. Used where a skater has no ratings. */
export const NO_MODS: Readonly<SkaterMods> = Object.freeze({ speed: 1, accel: 1, turn: 1, wristPower: 1, slapPower: 1, passSpeed: 1, checkReach: 1, control: 1, wristError: 0, slapError: 0, passError: 0 });

/** The goalie ratings the ice uses (Decision 104). Anything missing counts as average. */
export const GOALIE_RATINGS = ['reflexes', 'positioning', 'gloveHand', 'blocker', 'padSaves'] as const;
export type GoalieRating = (typeof GOALIE_RATINGS)[number];
export type GoalieRatings = Partial<Record<GoalieRating, number>>;

/** What the simulation applies to one goalie. All 1 for an average goalie: he plays exactly as the tuning says. */
export interface GoalieMods {
  /** Multiplies the time before he reacts to a shot and how stale his view of the puck is. Below 1 is quicker. */
  reaction: number;
  /** Multiplies how fast he moves across his crease. */
  speed: number;
  /** Multiply the time each takes to reach full stretch. Below 1 is quicker. */
  glove: number;
  blocker: number;
  pad: number;
}

const time = (r: number | undefined): number => {
  const l = lean(r);
  return l >= 0 ? 1 + l * (MODS.goalieTimeAt99 - 1) : 1 - l * (MODS.goalieTimeAt1 - 1);
};

export function goalieModsFromRatings(r: GoalieRatings): GoalieMods {
  return { reaction: time(r.reflexes), speed: scale(r.positioning, MODS.span.goalieSpeed), glove: time(r.gloveHand), blocker: time(r.blocker), pad: time(r.padSaves) };
}

export const NO_GOALIE_MODS: Readonly<GoalieMods> = Object.freeze({ reaction: 1, speed: 1, glove: 1, blocker: 1, pad: 1 });
