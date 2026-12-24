/**
 * How a skater moves over the ice (creative director, Dec 24: "less rigid, straight line and more smooth and flowing").
 *
 * He is always travelling somewhere, and he bends that travel: he leans in, the turn builds, he carves round on his
 * edges keeping his speed, and he comes out of it gradually. The faster he goes the wider the turn. Speed comes in
 * strides that bite hard at first and ease off near the top. With nothing held he glides, and a turn he was in unwinds
 * instead of stopping dead.
 *
 * Pushed straight back the way he came at speed, he makes a hockey stop (creative director, Dec 24: "slide stops are a
 * huge thing in hockey"): hips snap round, both skates go sideways across the ice, he slides on, throwing snow, and with
 * his weight loaded over his edges he pushes off hard the other way.
 *
 * Pure arithmetic. The feel is in `Tuning` (edgeGrip, turnResponse) and `CARVE`; all starting values.
 */
import { rotateToward } from '../../core/math';

export const CARVE = {
  /** The quickest anybody comes round, radians a second, however slowly he is going. */
  turnMost: 8.5,
  /** Seconds to lean into a turn, and to straighten up out of one when nothing is held. */
  leanIn: 0.075,
  unwind: 0.16,
  /** Below this speed there is no edge to carve on: he turns his body and pushes off. */
  slow: 26,
  /** Radians a second he pivots on the spot. */
  pivot: 13,
  /** He eases off his stride over the last this-share of his top speed, and never pushes with less than `trickle`. */
  easeOff: 0.4,
  trickle: 0.07,
  /** A turn at the limit of his edges costs this share of his top speed. */
  scrub: 0.2,
  /**
   * The hockey stop. It starts when he is pushed this far (radians) off the way he is going, above this speed, and he
   * stays in it until he is pushed less than `slideHold` off it or is down to `slideDone`.
   */
  slide: 2.45,
  slideFrom: 58,
  slideHold: 1.75,
  slideDone: 24,
  /** How far round his body goes from the way he is sliding (radians), and how fast his hips get there (radians a second). */
  sideways: 1.4,
  hips: 15,
  /** The edges take this long (seconds) to bite, from this share of the brake to all of it: he slides, then he stops. */
  biteTime: 0.16,
  biteFrom: 0.3,
  /** He still drifts a little toward where he wants to go (radians a second). */
  slideDrift: 0.7,
  /** Out of a stop he is loaded up: this long, his push is this much harder, and he can use it before he has turned round. */
  launchTime: 0.3,
  launchPush: 1.6,
  launchBite: 0.7,
  /** Coming back on himself in a curl costs him this share of a full brake. */
  curl: 0.45,
  /** Slowing down to a gentler pace than he is going, px/s2: standing up out of the stride, not a stop. */
  settle: 210,
  /** How quickly his body comes round to where he is going (1/s, and never faster than so many radians a second), and how far it leads into the turn (radians). */
  body: 13,
  bodyMost: 9,
  lead: 0.95,
  /** Skating backwards: this share of his speed and push. */
  back: 0.84,
};

/** What `skate` needs of a skater. */
export interface OnEdges {
  vx: number;
  vy: number;
  facing: number;
  /** How hard he is turning, radians a second: positive is clockwise on the screen. */
  turn: number;
  /** In a hockey stop: which way his body has gone round from the way he is sliding (1 clockwise on the screen), or 0. */
  slide: -1 | 0 | 1;
  /** Seconds he has been sliding. */
  slid: number;
  /** Seconds left of the push-off out of a stop. */
  launch: number;
}

export interface Stride {
  /** Which way he wants to go, a unit vector, or zeros to glide. */
  x: number;
  y: number;
  /** How much of his top speed he wants, 0 to 1. */
  effort: number;
  /** Where he looks while he goes (radians), when that is not where he is going: a defender backing up. */
  face?: number | undefined;
  /** Stop, whatever the direction: a hockey stop if he is going fast enough for one. */
  stop?: boolean | undefined;
  /** Come about in a tight curl rather than a stop. */
  curl?: boolean | undefined;
  /** Which way he would rather turn his body in a stop, when nothing else decides it. */
  open?: -1 | 1 | undefined;
}

export interface Legs {
  top: number;
  push: number;
  brake: number;
  /** 1/s: how strongly he steers toward where he wants to go. */
  steer: number;
  /** px/s2 across his travel: at speed v the tightest turn is grip / v. */
  grip: number;
  friction: number;
  rest: number;
}

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

export function skate(s: OnEdges, want: Stride, legs: Legs, dt: number): void {
  let speed = Math.hypot(s.vx, s.vy);
  let way = speed > 0.001 ? Math.atan2(s.vy, s.vx) : s.facing;
  if (s.launch > 0) s.launch = Math.max(0, s.launch - dt);

  // ---- the hockey stop
  const held = want.x !== 0 || want.y !== 0;
  const against = held ? wrap(Math.atan2(want.y, want.x) - way) : 0;
  const asked = want.stop === true || (held && !want.curl && Math.abs(against) > (s.slide ? CARVE.slideHold : CARVE.slide));
  if (!s.slide && asked && speed > CARVE.slideFrom) {
    // Round the way he is already turning, or the shorter way to where he is off to, or the way that suits him.
    s.slide = Math.abs(s.turn) > 0.8 ? (s.turn > 0 ? 1 : -1) : held && Math.abs(against) < 2.9 ? (against > 0 ? 1 : -1) : (want.open ?? 1);
    s.slid = 0;
  }
  if (s.slide && asked && speed > CARVE.slideDone) {
    s.slid += dt;
    s.turn = 0;
    if (held && Math.abs(against) < 3) way += Math.sign(against) * CARVE.slideDrift * dt;
    speed -= legs.brake * (CARVE.biteFrom + (1 - CARVE.biteFrom) * Math.min(1, s.slid / CARVE.biteTime)) * dt;
    s.vx = Math.cos(way) * Math.max(0, speed);
    s.vy = Math.sin(way) * Math.max(0, speed);
    s.facing = rotateToward(s.facing, way + s.slide * CARVE.sideways, CARVE.hips * dt);
    return;
  }
  if (s.slide) {
    // Out of it. If he got it nearly stopped he has his legs under him to go.
    if (speed <= CARVE.slideDone * 1.5 && held) s.launch = CARVE.launchTime;
    s.slide = 0;
  }

  if (want.x === 0 && want.y === 0) {
    // Glide. The turn he was in runs out over a moment.
    s.turn *= Math.exp(-dt / CARVE.unwind);
    way += s.turn * dt;
    speed *= Math.exp(-legs.friction * dt * (want.stop ? 9 : 1));
    if (speed < legs.rest) speed = 0;
    s.vx = Math.cos(way) * speed;
    s.vy = Math.sin(way) * speed;
    if (want.face !== undefined) s.facing = ease(s.facing, want.face, dt);
    else if (speed > CARVE.slow) s.facing = ease(s.facing, way, dt);
    return;
  }

  const to = Math.atan2(want.y, want.x);
  const backing = want.face !== undefined && Math.abs(wrap(want.face - to)) > 1.6;
  const top = legs.top * clamp(want.effort, 0, 1) * (backing ? CARVE.back : 1);
  const push = legs.push * (backing ? CARVE.back : 1) * (s.launch > 0 ? CARVE.launchPush : 1);

  if (speed < CARVE.slow) {
    // From next to nothing: come round, and push as soon as the skates point somewhere useful.
    if (want.face !== undefined) s.facing = ease(s.facing, want.face, dt);
    else s.facing = rotateToward(s.facing, to, CARVE.pivot * dt);
    const off = want.face !== undefined ? 0 : Math.abs(wrap(to - s.facing));
    const bite = Math.max(s.launch > 0 ? CARVE.launchBite : 0, Math.cos(off));
    s.turn *= Math.exp(-dt / CARVE.leanIn);
    // What little way he had on dies as he turns, and the push builds along the new line.
    const keep = Math.exp(-6 * dt);
    const [ax, ay] = [want.x * push * bite * dt, want.y * push * bite * dt];
    const along = s.vx * want.x + s.vy * want.y;
    s.vx = want.x * along + (s.vx - want.x * along) * keep + ax;
    s.vy = want.y * along + (s.vy - want.y * along) * keep + ay;
    const now = Math.hypot(s.vx, s.vy);
    if (now > top && now > speed) {
      s.vx *= top / now;
      s.vy *= top / now;
    }
    return;
  }

  // On his edges: bend the way he is going toward the way he wants to go.
  const off = wrap(to - way);
  const most = Math.min(CARVE.turnMost, legs.grip / speed);
  s.turn += (clamp(off * legs.steer, -most, most) - s.turn) * (1 - Math.exp(-dt / CARVE.leanIn));
  let step = s.turn * dt;
  if (step * off > 0 && Math.abs(step) > Math.abs(off)) step = off;
  way += step;

  const hard = Math.min(1, (Math.abs(s.turn) * speed) / legs.grip);
  const pace = top * (1 - CARVE.scrub * hard);
  const ahead = Math.cos(off);
  if (ahead < -0.1) {
    // Curling back on himself: he drags his edges round, and the slower he gets the tighter he comes.
    speed = Math.max(Math.min(speed, CARVE.slow), speed + legs.brake * CARVE.curl * ahead * dt);
  } else if (speed <= pace) {
    const bite = clamp((pace - speed) / (CARVE.easeOff * legs.top), CARVE.trickle, 1);
    speed = Math.min(pace, speed + push * bite * (0.35 + 0.65 * Math.max(0, ahead)) * dt);
  } else {
    speed = Math.max(pace, speed - CARVE.settle * dt);
  }
  s.vx = Math.cos(way) * speed;
  s.vy = Math.sin(way) * speed;
  s.facing = ease(s.facing, want.face ?? way + clamp(off, -CARVE.lead, CARVE.lead), dt);
}

/** The body comes round quickly at first and settles, never at a constant clockwork rate. */
function ease(from: number, to: number, dt: number): number {
  const most = CARVE.bodyMost * dt;
  return wrap(from + clamp(wrap(to - from) * (1 - Math.exp(-CARVE.body * dt)), -most, most));
}
