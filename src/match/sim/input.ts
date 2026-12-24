/** Input for one simulation step. `moveX`/`moveY` form a unit vector or zero. */
export interface SimInput {
  moveX: number;
  moveY: number;
  shoot: boolean;
  /** How much of his top speed he wants, 0 to 1: a light push on a stick, or a computer skater easing into his place. Left out, all of it. */
  effort?: number;
  /** Computer skaters only: where he looks while he goes, radians, when he is backing up. */
  face?: number;
  /** Computer skaters, and everybody at a whistle: a hockey stop, whichever way he is going. The player gets his by pushing straight back. */
  stop?: boolean;
  /** Computer skaters only: come about in a curl, not a stop. */
  curl?: boolean;
  /** Pass to a teammate; without the puck, take control of the teammate nearest it. 5-on-5 only. */
  pass?: boolean;
  /** The contact button, in a full game: tap to stick check, hold to bump, hold too long and it is a check. */
  check?: boolean;
  /**
   * Shot aim help for this input. Left out, it is on. The game switches it off when the direction comes from
   * a stick (gamepad or touch): the help is for keyboards (Decision 98).
   */
  aimHelp?: boolean;
  /**
   * The exact direction a stick is pushed, as a unit vector, when the input comes from a gamepad or touch stick.
   * A shot goes exactly this way (Decision 99), and since Decision 112 so does he. Left out for a keyboard.
   */
  aimX?: number;
  aimY?: number;
}

/** The exact stick direction of an input, or null when it has none (a keyboard, or the stick at rest). */
export function stickAim(input: SimInput): { x: number; y: number } | null {
  const x = input.aimX ?? 0;
  const y = input.aimY ?? 0;
  const len = Math.hypot(x, y);
  return len > 0.001 ? { x: x / len, y: y / len } : null;
}

export const NO_INPUT: Readonly<SimInput> = Object.freeze({ moveX: 0, moveY: 0, shoot: false });

const DIAGONAL = Math.SQRT1_2;

/** A stick's push as a direction and how much of his speed it asks for: any direction at all, full speed from most of the way out. */
export function stickMove(x: number, y: number, deadzone = 0.28): { x: number; y: number; effort: number } {
  const len = Math.hypot(x, y);
  if (len < deadzone) return { x: 0, y: 0, effort: 0 };
  return { x: x / len, y: y / len, effort: Math.min(1, 0.45 + (0.55 * (len - deadzone)) / (0.8 - deadzone)) };
}

/**
 * Snap a key vector to one of eight directions (or none). Only keys are eight-way: what the skater does with a
 * direction is a curve (skating.ts), and sticks go any way they are pushed (stickMove).
 */
export function quantize8(x: number, y: number, deadzone = 0.35): { x: number; y: number } {
  if (Math.hypot(x, y) < deadzone) return { x: 0, y: 0 };
  const index = ((Math.round(Math.atan2(y, x) / (Math.PI / 4)) % 8) + 8) % 8;
  switch (index) {
    case 0:
      return { x: 1, y: 0 };
    case 1:
      return { x: DIAGONAL, y: DIAGONAL };
    case 2:
      return { x: 0, y: 1 };
    case 3:
      return { x: -DIAGONAL, y: DIAGONAL };
    case 4:
      return { x: -1, y: 0 };
    case 5:
      return { x: -DIAGONAL, y: -DIAGONAL };
    case 6:
      return { x: 0, y: -1 };
    default:
      return { x: DIAGONAL, y: -DIAGONAL };
  }
}
