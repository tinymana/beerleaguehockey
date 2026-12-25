/**
 * How a skater, a goalie or the referee holds himself, worked out from what the simulation says he is doing.
 * Pure arithmetic, no three.js: a pose is a set of points in the figure's own space, on a real player's proportions
 * (four units to the foot). +z is the way he faces, +y is up and +x is his left.
 */
export type V3 = [number, number, number];

/** The lengths the figures were sculpted to (scripts/art/sculpt/pose_bind.py holds the same ones). */
export const BODY = {
  hipHalf: 1.45, thigh: 5.6, shin: 5.5, ankle: 1.9,
  torso: 7.3, shoulderHalf: 2.75, shoulderDrop: 0.95, upperArm: 4, foreArm: 4.5,
  stick: 16.5, blade: 4.1,
} as const;

/** The points a pose is made of. Left is index 0. */
export interface Keys {
  pelvis: V3;
  neck: V3;
  /** Turn of the shoulders about the spine, radians: positive brings the right shoulder forward. */
  twist: number;
  /** Which way he looks. */
  look: V3;
  /** Ankles, and the way each skate points. */
  feet: [V3, V3];
  toes: [V3, V3];
  hands: [V3, V3];
  /** For each hand: up the shaft it holds, or wherever its thumb points. */
  thumbs: [V3, V3];
  /** Which way each knee breaks. */
  poles: [V3, V3];
  /** The heel of the blade, the way up the shaft from it, and the way the blade lies. */
  heel: V3;
  shaft: V3;
  blade: V3;
}

export interface Joints extends Keys {
  up: V3;
  hips: [V3, V3];
  knees: [V3, V3];
  shoulders: [V3, V3];
  elbows: [V3, V3];
  head: V3;
}

export interface SkaterLook {
  /** Seconds, for idle sway. */
  time: number;
  /** 0 standing to 1 at full speed (can pass 1 in a burst). */
  speed: number;
  /** How far through his strides he is, in whole left-and-right cycles, and how hard he is striding: 0 gliding, 1 flat out. */
  cycle: number;
  drive: number;
  /** Skating backwards, 0 to 1. */
  backing: number;
  /** A hockey stop: -1 to 1, the way he is sliding (1 toward his left), and how deep he is into it. */
  slide: number;
  /** -1 leaning right to 1 leaning left. */
  lean: number;
  hasPuck: boolean;
  /** Wind-up, 0 to 1. */
  charge: number;
  /** Seconds since his last shot or pass (large when there was none). */
  sinceShot: number;
  sincePass: number;
  /** Seconds left down and how long the whole fall is; and whether he was knocked down rather than slipping. */
  down: number;
  fell: number;
  hit: boolean;
  wobble: number;
  bursting: boolean;
  checking: boolean;
  celebrating: boolean;
  seated: boolean;
  /** 1 shoots left (blade on his left), -1 shoots right. */
  hand: 1 | -1;
  /** How well he skates, 1 to 99: a learner stands stiff and upright with short choppy strides, a good one gets low and long. */
  feet: number;
  /** Which way the puck is from where he faces, radians, left positive: he keeps his eyes on it. */
  gaze: number;
  /** Something of his own, 0 to 1, so no two stand quite alike. */
  self: number;
  /** How he carries himself, each 0 to 1: bolt upright, bent over, feet far apart, ankles falling in. */
  form?: { stiff: number; hunch: number; wide: number; knock: number };
  /** Out of breath, 0 to 1: it shows in how he skates. */
  puff?: number;
  /** Stopped, and folded in half over his stick getting it back, 0 to 1. */
  winded?: number;
}

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const length = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V3): V3 => mul(a, 1 / (length(a) || 1));
const mix = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const cross = (a: V3, b: V3): V3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
export const smooth = (v: number): number => {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
};
const around = (v: V3, axis: V3, a: number): V3 => {
  const [c, s] = [Math.cos(a), Math.sin(a)];
  return add(add(mul(v, c), mul(cross(axis, v), s)), mul(axis, dot(axis, v) * (1 - c)));
};

/** The end of a limb kept within reach of its root. */
function reach(from: V3, to: V3, most: number): V3 {
  const d = sub(to, from);
  const l = length(d);
  return l <= most ? to : add(from, mul(d, most / l));
}

/** The middle joint of a two-part limb, bent toward `pole`. */
export function bend(a: V3, b: V3, l1: number, l2: number, pole: V3): V3 {
  const d = sub(b, a);
  const len = Math.max(0.001, Math.min(length(d), l1 + l2 - 0.001));
  const dir = unit(d);
  const along = Math.max(-l1, Math.min(l1, (l1 * l1 - l2 * l2 + len * len) / (2 * len)));
  const out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  let side = sub(pole, mul(dir, dot(pole, dir)));
  if (length(side) < 0.001) side = [0, 0, 1];
  return add(add(a, mul(dir, along)), mul(unit(side), out));
}

const pair = <T>(f: (i: 0 | 1, s: 1 | -1) => T): [T, T] => [f(0, 1), f(1, -1)];

/** Two poses mixed: `k` of the second. */
export function blend(a: Keys, b: Keys, k: number): Keys {
  const m = (x: V3, y: V3): V3 => mix(x, y, k);
  const two = (x: [V3, V3], y: [V3, V3]): [V3, V3] => [m(x[0], y[0]), m(x[1], y[1])];
  return {
    pelvis: m(a.pelvis, b.pelvis), neck: m(a.neck, b.neck), twist: a.twist + (b.twist - a.twist) * k, look: m(unit(a.look), unit(b.look)),
    feet: two(a.feet, b.feet), toes: two(a.toes, b.toes), hands: two(a.hands, b.hands), thumbs: two(a.thumbs, b.thumbs), poles: two(a.poles, b.poles),
    heel: m(a.heel, b.heel), shaft: m(a.shaft, b.shaft), blade: m(a.blade, b.blade),
  };
}

/** Everything the bones need: hips, shoulders, elbows and knees, with limbs that never stretch. */
export function joints(k: Keys): Joints {
  const up = unit(sub(k.neck, k.pelvis));
  const neck = add(k.pelvis, mul(up, BODY.torso));
  const hips = pair((_, s): V3 => add(k.pelvis, [s * BODY.hipHalf, 0, 0]));
  // The line of the shoulders: across, square to the spine, turned by the twist.
  const across = around(unit(sub([1, 0, 0], mul(up, up[0]))), up, k.twist);
  const at = sub(neck, mul(up, BODY.shoulderDrop));
  const shoulders = pair((_, s): V3 => add(at, mul(across, s * BODY.shoulderHalf)));
  const feet = pair((i): V3 => reach(hips[i], k.feet[i], BODY.thigh + BODY.shin - 0.05));
  const hands = pair((i): V3 => reach(shoulders[i], k.hands[i], BODY.upperArm + BODY.foreArm - 0.05));
  const knees = pair((i): V3 => bend(hips[i], feet[i], BODY.thigh, BODY.shin, k.poles[i]));
  const elbows = pair((i, s): V3 => bend(shoulders[i], hands[i], BODY.upperArm, BODY.foreArm, add(mul(across, s), add(mul(up, -0.55), [0, 0, -0.75]))));
  const look = unit(k.look);
  const head: V3 = add(neck, [up[0] * 1.3 + look[0] * 0.35, 2.3 * Math.max(0.35, up[1]) + 0.4, up[2] * 1.5 + look[2] * 0.3]);
  return { ...k, up, neck, hips, shoulders, feet, hands, knees, elbows, head };
}

/** Gloves on the shaft. `top` and `low` are how far up from the heel each is. */
function grip(heel: V3, shaft: V3, hand: 1 | -1, top: number, low: number): { hands: [V3, V3]; thumbs: [V3, V3] } {
  const u = unit(shaft);
  const [t, l] = [add(heel, mul(u, top)), add(heel, mul(u, low))];
  // The bottom hand is on the side the blade is on.
  return { hands: hand === 1 ? [l, t] : [t, l], thumbs: [u, u] };
}

/** One leg through a stride: `u` 0 to 1. It rides under him, pushes out and back to full stretch, lifts, and comes home low. */
function leg(u: number, side: 1 | -1, long: number, wide: number): { foot: V3; toe: V3 } {
  const t = u - Math.floor(u);
  const under: V3 = [side * (0.75 + 1.1 * (1 - long)), BODY.ankle, 1.9];
  const load: V3 = [side * (1.25 + 0.7 * (1 - long)), BODY.ankle, 0.2];
  const out: V3 = [side * (1.6 + wide * 5.4), BODY.ankle + 0.05, -1.2 - long * 5.2];
  const lift: V3 = [side * (1.3 + wide * 3.2), BODY.ankle + 0.7 + long * 1.1, -2.6 - long * 4.6];
  const home: V3 = [side * 0.9, BODY.ankle + 0.35, -0.6];
  const keys: [number, V3, number][] = [[0, under, 0.05], [0.34, load, 0.2], [0.6, out, 0.85], [0.7, lift, 0.8], [0.88, home, 0.25], [1, under, 0.05]];
  for (let i = 1; i < keys.length; i++) {
    const [t0, a, ta] = keys[i - 1] as [number, V3, number];
    const [t1, b, tb] = keys[i] as [number, V3, number];
    if (t <= t1) {
      const k = smooth((t - t0) / (t1 - t0));
      const turn = (ta + (tb - ta) * k) * side * long;
      return { foot: mix(a, b, k), toe: [Math.sin(turn), t > 0.62 && t < 0.86 ? -0.35 * long : 0, Math.cos(turn)] };
    }
  }
  return { foot: under, toe: [0, 0, 1] };
}

/**
 * One leg through a crossover, turning left (mirror it for right). The outside skate steps over in front of the other
 * and lands inside the turn; the inside one pushes away underneath him and comes home low.
 */
function crossover(u: number, outside: boolean): { foot: V3; toe: V3 } {
  const t = u - Math.floor(u);
  const A = BODY.ankle;
  const path: [number, V3][] = outside
    ? [[0, [-3.3, A, -1.6]], [0.2, [-1.9, A + 1.5, 0.6]], [0.42, [1.5, A + 0.5, 2.7]], [0.52, [1.5, A, 2.4]], [1, [-3.3, A, -1.6]]]
    : [[0, [2.0, A, 1.2]], [0.5, [-2.7, A, -2.7]], [0.62, [-2.2, A + 0.7, -2.6]], [0.86, [1.5, A + 0.45, 0.6]], [1, [2.0, A, 1.2]]];
  for (let i = 1; i < path.length; i++) {
    const [t0, a] = path[i - 1] as [number, V3];
    const [t1, b] = path[i] as [number, V3];
    if (t <= t1) return { foot: mix(a, b, smooth((t - t0) / (t1 - t0))), toe: [0.34, 0, 0.94] };
  }
  return { foot: path[0]?.[1] ?? [0, A, 0], toe: [0, 0, 1] };
}

/** One leg skating backwards: a cut out and round like the letter C, never leaving the ice. */
function cut(u: number, side: 1 | -1, long: number): { foot: V3; toe: V3 } {
  const a = u * Math.PI * 2;
  const out = Math.max(0, Math.sin(a));
  return { foot: [side * (1.7 + 2.5 * out * long), BODY.ankle, 0.9 - 2.3 * Math.cos(a) * long * (out > 0 ? 1 : 0.6)], toe: [side * (0.12 - 0.5 * Math.cos(a) * out * long), 0, 1] };
}

const KNEES: [V3, V3] = [[0.28, 0.15, 1], [-0.28, 0.15, 1]];

export function skaterKeys(s: SkaterLook): Keys {
  const good = clamp01((s.feet - 6) / 44);
  const speed = Math.min(1.2, s.speed);
  const h = s.hand;
  const { cycle } = s;
  const { stiff, hunch, wide, knock } = s.form ?? { stiff: 0, hunch: 0, wide: 0, knock: 0 };
  const puff = clamp01(s.puff ?? 0);
  const stop = clamp01(Math.abs(s.slide));
  const going = clamp01(s.drive) * (1 - stop) * (1 - smooth(s.charge * 3) * 0.8);
  const long = going * (0.38 + 0.62 * good) * (s.bursting ? 1.12 : 1) * (1 - 0.32 * stiff) * (1 - 0.24 * puff);
  const breath = Math.sin(s.time * 1.9 + s.self * 6) * 0.08;
  const crouch = (0.8 + good * 1.7) * clamp01(0.45 + speed * 0.8) + (s.bursting ? 0.5 : 0) + s.self * 0.5 - 1.5 * stiff + 0.5 * hunch - 0.5 * puff;
  const phase = cycle * Math.PI * 2;

  // ---- legs and hips
  const [a, b] = [leg(cycle, 1, long, long), leg(cycle + 0.5, -1, long, long)];
  // Round a turn at speed he does not stride, he crosses over: the harder the turn the more of it.
  const over = smooth((Math.abs(s.lean) - 0.26) / 0.34) * smooth(speed * 2 - 0.5) * (0.35 + 0.65 * good) * (1 - s.backing);
  if (over > 0 && going > 0) {
    const left = s.lean > 0;
    const [out, inn] = [crossover(cycle, true), crossover(cycle + 0.02, false)];
    const m = (p: V3): V3 => (left ? p : [-p[0], p[1], p[2]]);
    const [ca, cb] = left ? [inn, out] : [out, inn];
    const k = over * clamp01(going * 1.6);
    [a.foot, a.toe] = [mix(a.foot, m(ca.foot), k), mix(a.toe, m(ca.toe), k)];
    [b.foot, b.toe] = [mix(b.foot, m(cb.foot), k), mix(b.toe, m(cb.toe), k)];
  }
  if (s.backing > 0) {
    const [ca, cb] = [cut(cycle, 1, long), cut(cycle + 0.5, -1, long)];
    [a.foot, a.toe] = [mix(a.foot, ca.foot, s.backing), mix(a.toe, ca.toe, s.backing)];
    [b.foot, b.toe] = [mix(b.foot, cb.foot, s.backing), mix(b.toe, cb.toe, s.backing)];
  }
  // Coasting: one skate a little ahead of the other, weight over both.
  const ahead = (s.self > 0.5 ? 1 : -1) * 0.9;
  const width = 1.9 + 0.5 * (1 - good) + 0.5 * s.self + 1.3 * wide + 0.7 * knock;
  const glide: [V3, V3] = [[width, BODY.ankle, 0.3 + ahead], [-width, BODY.ankle, 0.3 - ahead]];
  const feet: [V3, V3] = [mix(glide[0], a.foot, going), mix(glide[1], b.foot, going)];
  // Feet apart, to be safe, stays apart while he strides.
  feet[0][0] += 0.9 * wide * going;
  feet[1][0] -= 0.9 * wide * going;
  const toes: [V3, V3] = [mix([0.18, 0, 1], a.toe, going), mix([-0.18, 0, 1], b.toe, going)];
  const sway = -Math.sin(phase + 0.5) * long * (1 - over * 0.7) * (1 - s.backing * 0.5);
  let bow = 0.42 + good * 0.24 * speed + 0.12 * going + (s.bursting ? 0.1 : 0) + s.self * 0.06 - 0.26 * stiff + 0.3 * hunch + 0.14 * puff;
  // Going backwards he sits down into it with his chest up.
  bow -= 0.2 * s.backing * bow;
  // Up and down with each push, a little: down as he loads the leg, up as it straightens.
  const pelvis: V3 = [sway * 1.0, 11.9 - crouch + breath - 0.35 * long * Math.cos(phase * 2) - 0.5 * over - 0.5 * s.backing, -1.5 - 0.9 * bow - 0.7 * s.backing];
  // Shoulders swing against the legs, and lead him into a turn.
  let twist = Math.sin(phase) * 0.22 * long * (1 - over * 0.6) - s.lean * 0.22;
  let roll = sway * 0.05;

  if (stop > 0) {
    // Hockey stop. He faces across the way he is sliding: both skates sideways to it and side by side, the leading leg out
    // straight and biting, the other bent under him, sat low, his weight thrown back against the slide.
    const to = s.slide > 0 ? 1 : -1;
    const [lead, back]: [0 | 1, 0 | 1] = to === 1 ? [0, 1] : [1, 0];
    feet[lead] = mix(feet[lead], [to * 4.3, BODY.ankle, 1.5], stop);
    feet[back] = mix(feet[back], [-to * 0.3, BODY.ankle, -0.9], stop);
    // Toes turned a little into the slide.
    toes[lead] = mix(toes[lead], [to * 0.16, 0, 1], stop);
    toes[back] = mix(toes[back], [to * 0.16, 0, 1], stop);
    const deep = 9.0 + 0.9 * (1 - good);
    pelvis[0] += (to * 0.4 - pelvis[0]) * stop;
    pelvis[1] += (deep - pelvis[1]) * stop;
    pelvis[2] += (-2.5 - pelvis[2]) * stop;
    bow += (0.6 - bow) * stop;
    // Shoulders stay more square to where he was going than his hips do.
    twist += (-to * 0.34 - twist) * stop;
  }

  // ---- stick
  const sent = Math.min(s.sinceShot, s.sincePass);
  const loaded = s.charge > 0 || sent < 0.5 || s.checking;
  // Moving the puck from side to side when he has it.
  const dangle = s.hasPuck ? Math.sin(s.time * 5.6) * 1.6 * clamp01(speed + 0.35) : 0;
  let heel: V3 = [h * 0.2 + dangle, 0.45, 10];
  let shaft: V3 = [-h * 4.7 - dangle * 0.4, 11.6 - crouch * 0.5, -8.6];
  let blade: V3 = [h * 0.46, 0, 0.89];
  let top = 15.6;
  let low = 9.6;
  if (!s.hasPuck && !loaded) {
    heel = [h * 1.6 + Math.sin(phase) * 0.8 * long, 0.5 + 0.5 * going, 10.2 - 0.6 * going];
    shaft = [-h * 5.0, 11.2 - crouch * 0.5, -8.4];
  }
  let free: V3 | null = null;
  const loose = !s.hasPuck && !loaded && good > 0.25 ? smooth((speed - 0.55) / 0.25) * smooth((going - 0.4) / 0.25) * (1 - s.backing) : 0;
  if (loose > 0) {
    // Flat out without the puck: top hand only, the other arm driving.
    const k = loose;
    const drive = Math.sin(phase + (h === 1 ? 0 : Math.PI));
    free = [h * (4.6 + 0.5 * drive), 10.6 + 1.6 * Math.max(0, drive), 1.6 + 5.2 * drive];
    heel = mix(heel, [-h * 1.2 - h * drive * 1.6, 0.9, 12.4], k);
    shaft = mix(shaft, [-h * 2.2, 9.6, -12.4], k);
    twist += drive * h * -0.12 * k;
  }
  if (s.checking) {
    // Hands up, shoulder down, driving through somebody.
    heel = [h * 7.4, 9.2, 5.6];
    shaft = [-h * 13, 4.2, 0.6];
    blade = [h * 0.5, 0, 0.87];
    top = 13.4;
    low = 6.6;
    bow += 0.22;
    pelvis[1] -= 0.6;
    twist -= h * 0.25;
  }
  if (s.charge > 0) {
    // A wrist shot is pulled back along the ice; a slap shot goes up behind him, shoulders turned.
    const c = smooth(s.charge * 1.15);
    const wrist: V3 = [h * 5.2, 0.45, 5.2];
    const slap: V3 = [h * 8.6, 14.5, -6.6];
    const k = smooth((s.charge - 0.22) / 0.5);
    heel = mix(heel, mix(wrist, slap, k), c);
    shaft = mix(shaft, mix([-h * 7.4, 11.4, -2.2], [-h * 9.4, 2.2, 12.6], k), c);
    blade = mix(blade, mix([h * 0.75, 0, 0.66], [h * 0.5, 0.75, -0.45], k), c);
    twist += h * (0.25 + 0.55 * k) * c;
    low = 9.6 - 1.6 * k;
    pelvis[0] += h * 0.6 * c;
    bow += 0.06 * c;
  }
  if (sent < 0.5) {
    // Through the puck and up after it.
    const hard = s.sinceShot <= s.sincePass;
    const go = smooth(sent / 0.09);
    const back = smooth((sent - 0.24) / 0.26);
    const at: V3 = hard ? [-h * 5.4, 9.8, 13.2] : [-h * 1.4, 1.6, 13.2];
    const dir: V3 = hard ? [-h * 0.6, 3.4, -14] : [-h * 4.4, 9.6, -11];
    const k = go * (1 - back);
    heel = mix(heel, at, k);
    shaft = mix(shaft, dir, k);
    blade = mix(blade, hard ? [-h * 0.55, 0.45, 0.7] : [-h * 0.2, 0, 1], k);
    twist += -h * (hard ? 0.55 : 0.25) * k;
    bow += 0.08 * k;
    if (hard && k > 0) {
      // Weight goes onto the front skate; the back one comes off the ice.
      const f = h === 1 ? 0 : 1;
      feet[f] = mix(feet[f], [h * 2.6, BODY.ankle + 1.6, -4.4], k * 0.8);
    }
  }

  const neckOf = (p: V3, angle: number, side: number): V3 => [p[0] + BODY.torso * Math.sin(side), p[1] + BODY.torso * Math.cos(angle), p[2] + BODY.torso * Math.sin(angle)];
  let neck = neckOf(pelvis, bow, roll);
  const held = grip(heel, shaft, h, top, low);
  if (free) {
    // The bottom hand is off the stick.
    const i = h === 1 ? 0 : 1;
    const k = loose;
    held.hands[i] = mix(held.hands[i], free, k);
    held.thumbs[i] = mix(held.thumbs[i], [-h * 0.2, 0.9, 0.3], k);
  }
  const eyes = Math.max(-1.15, Math.min(1.15, s.gaze));
  let keys: Keys = {
    pelvis, neck, twist, look: [Math.sin(eyes), -0.22 - 0.3 * puff, Math.cos(eyes)],
    feet, toes, hands: held.hands, thumbs: held.thumbs, poles: knock > 0 ? [[0.28 - 1.3 * knock, 0.15, 1], [-0.28 + 1.3 * knock, 0.15, 1]] : KNEES, heel, shaft, blade,
  };

  const spent = clamp01(s.winded ?? 0) * (1 - stop);
  if (spent > 0 && s.down <= 0) {
    // Nothing left. Either folded over with the stick across his knees, or hanging off the top of it like a coat.
    const heave = Math.sin(s.time * 4.4 + s.self * 6);
    const hang = s.self > 0.62;
    const p: V3 = [0, 10.7 + heave * 0.12, -2.9];
    const across: V3 = hang ? [h * 0.4, 0.45, 6.4] : [h * 12.4, 7.7 + heave * 0.12, 3.5];
    const lie: V3 = hang ? [-h * 0.5, 14.4, -1.1] : [-h * 14, 0.4, 0];
    const hold = hang ? grip(across, lie, h, 15.4, 14.1) : grip(across, lie, h, 15.4, 9.4);
    keys = blend(keys, {
      ...keys, pelvis: p, neck: neckOf(p, (hang ? 0.62 : 1.02) + heave * 0.05, 0), twist: 0, look: [Math.sin(eyes) * 0.4, hang ? -0.5 : -0.75, 0.7],
      feet: [[2.9, BODY.ankle, 0.4], [-2.9, BODY.ankle, -0.1]], toes: [[0.25, 0, 1], [-0.25, 0, 1]],
      hands: hold.hands, thumbs: hold.thumbs, heel: across, shaft: lie, blade: hang ? [h * 0.6, 0, 0.8] : [0, 0.1, 1],
    }, smooth(spent));
  }

  if (s.wobble > 0 && s.down <= 0) {
    // Arms out, hips the other way, one skate off the ice: he saves it.
    const k = Math.min(1, s.wobble * 5) * 0.9;
    const w = Math.sin(s.time * 21);
    const p: V3 = [w * 1.3, 10.4, -2.2];
    const n = neckOf(p, 0.18 + 0.25 * w, -w * 0.35);
    const hold = grip([-h * 3.4, 6.5 + w * 2, 11], [-h * 3.2, 7.5, -11.6], h, 15.4, 15.4);
    const arms: [V3, V3] = [[8.2, 14.5 + w * 3, 1.6], [-8.2, 14.5 - w * 3, 1.6]];
    arms[h === 1 ? 1 : 0] = hold.hands[h === 1 ? 1 : 0];
    keys = blend(keys, {
      ...keys, pelvis: p, neck: n, twist: w * 0.35,
      feet: [[3.4 + w, BODY.ankle + Math.max(0, w) * 1.8, 1.2 - w * 2], [-3.4 + w, BODY.ankle + Math.max(0, -w) * 1.8, 1.2 + w * 2]],
      hands: arms, thumbs: [[0, 0.8, 0.6], [0, 0.8, 0.6]], heel: [-h * 3.4, 6.5 + w * 2, 11], shaft: [-h * 3.2, 7.5, -11.6], blade: [0, 0, 1],
    }, k);
  }

  if (s.celebrating) {
    const pump = Math.sin(s.time * 6 + s.self * 5);
    const p: V3 = [0, 11.2 + Math.max(0, pump) * 0.35, -1.2];
    neck = neckOf(p, 0.14, 0);
    const both = s.self > 0.45;
    const lift = 22.6 + pump * 0.9;
    const stickHand = h === 1 ? 1 : 0;
    const hands: [V3, V3] = [[6.6, 21.8 + pump * 0.8, 2.6], [-6.6, 21.8 + pump * 0.8, 2.6]];
    hands[stickHand] = [-h * 6.2, lift, 2.4];
    if (!both) hands[1 - stickHand] = [h * 4.2, 14.6 + pump * 1.4, 5.6];
    const lean: V3 = [h * 3 + pump, -12.5, -4];
    keys = {
      pelvis: p, neck, twist: pump * 0.08, look: [Math.sin(eyes) * 0.5, 0.25, 1],
      feet: [[1.9, BODY.ankle, 0.8], [-1.9, BODY.ankle, -0.8]], toes: [[0.2, 0, 1], [-0.2, 0, 1]],
      hands, thumbs: [[0, 0.3, 1], [0, 0.3, 1]], poles: KNEES,
      heel: add(hands[stickHand], mul(unit(lean), -14.8)), shaft: lean, blade: [h * -0.6, 0.6, -0.5],
    };
  }

  if (s.seated) {
    const p: V3 = [0, 7.2, -1.2];
    const slump = 0.34 + 0.12 * s.self + breath * 0.3;
    const hold = grip([h * 1.6, 0.5, 6.2], [0.1, 14, 0.6], h, 9.6, 8.0);
    return {
      pelvis: p, neck: neckOf(p, slump, 0), twist: 0, look: [Math.sin(eyes), -0.15, Math.cos(eyes)],
      feet: [[2.3, BODY.ankle, 4.6], [-2.3, BODY.ankle, 5.2]], toes: [[0.2, 0, 1], [-0.2, 0, 1]],
      hands: hold.hands, thumbs: hold.thumbs, poles: [[0.4, 1, 0.6], [-0.4, 1, 0.6]], heel: [h * 1.6, 0.5, 6.2], shaft: [0.1, 14, 0.6], blade: [h * 0.4, 0, 0.9],
    };
  }

  if (s.down > 0) {
    const t = 1 - s.down / Math.max(0.1, s.fell);
    const flat = smooth(t / 0.17) * (1 - smooth((t - 0.72) / 0.28));
    const flail = Math.sin(s.time * 8 + s.self * 4) * (1 - t);
    let lying: Keys;
    if (s.hit) {
      // Put down on his front, sliding, arms ahead of him.
      const p: V3 = [0, 2.7, -3.4];
      lying = {
        pelvis: p, neck: [0.4, 3.9, p[2] + 7.2], twist: 0.22, look: [0.25, 0.15, 1],
        feet: [[2.5, 2.6 + flail * 0.8, -13.9], [-2.7, 3.4 - flail, -13.4]], toes: [[0.5, -0.8, -0.4], [-0.5, -0.8, -0.4]],
        hands: [[5.6, 1.5, 9.4], [-5.4, 1.6, 10.6]], thumbs: [[0.6, 0.2, 0.7], [-0.6, 0.2, 0.7]], poles: [[0.4, -1, 0], [-0.4, -1, 0]],
        heel: [h * 9, 0.45, 19], shaft: [-h * 12, 1.4, -11], blade: [h * 0.7, 0, 0.7],
      };
    } else {
      // Feet gone from under him: on his backside, one leg up, a hand back to catch himself.
      const p: V3 = [0, 2.4, -3.6];
      lying = {
        pelvis: p, neck: neckOf(p, -0.72, 0.12), twist: 0.2, look: [0.1, 0.12, 1],
        feet: [[2.9, 5.6 + flail * 1.4, 6.0], [-3.3, 2.6 - flail * 0.4, 6.4]], toes: [[0.35, 0.9, 0.35], [-0.35, 0.8, 0.45]],
        hands: [[6.2, 1.5, -9.4], [-6.0, 9.0 + flail * 2, -4.4]], thumbs: [[0.2, 0.2, 1], [0, 1, 0.3]], poles: [[0.35, 1, 0.3], [-0.35, 1, 0.3]],
        heel: [-h * 11, 3.4, 5], shaft: [h * 5, 6, -14], blade: [0, 0.2, 1],
      };
      if (h === 1) lying.hands = [lying.hands[0], [-6.4, 9.2 + flail * 2, -7.4]];
      else {
        // The stick is in his left hand: swap which arm catches him.
        lying.hands = [[6.4, 9.2 + flail * 2, -7.4], [-6.2, 1.5, -9.4]];
        lying.thumbs = [[0, 1, 0.3], [-0.2, 0.2, 1]];
      }
      lying.heel = add(lying.hands[h === 1 ? 1 : 0], [-h * 5.4, -6.6, 12.4]);
      lying.shaft = [h * 5.4, 6.6, -12.4];
    }
    keys = blend(keys, lying, flat);
  }
  return leaning(keys, s.down > 0 || s.celebrating ? 0 : s.lean * 0.5 * (1 - stop) - s.slide * 0.44);
}

/** The whole man tipped into a turn about his edges, with both skates still on the ice. */
function leaning(k: Keys, angle: number): Keys {
  if (Math.abs(angle) < 0.002) return k;
  const t = (p: V3): V3 => around(p, [0, 0, -1], angle);
  const foot = (p: V3): V3 => {
    const q = t(p);
    return [q[0], Math.max(BODY.ankle - 0.1, q[1]), q[2]];
  };
  const heel = t(k.heel);
  return {
    ...k, pelvis: t(k.pelvis), neck: t(k.neck), feet: [foot(k.feet[0]), foot(k.feet[1])], hands: [t(k.hands[0]), t(k.hands[1])], thumbs: [t(k.thumbs[0]), t(k.thumbs[1])],
    heel: [heel[0], Math.max(0.45, heel[1]), heel[2]], shaft: t(k.shaft), look: [k.look[0], k.look[1], k.look[2]],
  };
}

export type GoalieLook = { time: number; pose: 'ready' | 'shuffle' | 'glove' | 'blocker' | 'pad' | 'cover' | 'idle'; /** 0 to 1 into the save. */ k: number; slide: number; /** Which side the puck went: 1 his left. */ side: 1 | -1; gaze: number };

/** He catches with his left hand and holds the stick in his right. */
export function goalieKeys(g: GoalieLook): Keys {
  const bob = Math.sin(g.time * 2.6) * 0.15;
  const step = g.pose === 'shuffle' ? Math.sin(g.time * 13) : 0;
  const at = (p: V3, bow: number, side = 0): V3 => [p[0] + BODY.torso * Math.sin(side), p[1] + BODY.torso * Math.cos(bow), p[2] + BODY.torso * Math.sin(bow)];
  const eyes = Math.max(-0.9, Math.min(0.9, g.gaze));
  const look: V3 = [Math.sin(eyes), -0.18, Math.cos(eyes)];
  const p0: V3 = [step * 0.3, 9.5 + bob, -2.6];
  // The catching glove: palm to the shooter. The blocker: board to the shooter, stick straight down in front.
  const ready: Keys = {
    pelvis: p0, neck: at(p0, 0.62), twist: 0, look,
    feet: [[3.7 + step * 0.5, BODY.ankle, -0.4], [-3.7 + step * 0.5, BODY.ankle, -0.4]], toes: [[0.25, 0, 1], [-0.25, 0, 1]],
    hands: [[5.9, 10.4 + bob, 4.4], [-5.4, 9.2 + bob, 4.6]], thumbs: [[0.35, 0.9, -0.1], [-0.12, 1, -0.28]], poles: [[-0.12, 0.1, 1], [0.12, 0.1, 1]],
    heel: [-1.9, 0.45, 7.6], shaft: [-4.4, 13.5, -4.2], blade: [0.97, 0, 0.2],
  };
  if (g.pose === 'ready' || g.pose === 'shuffle') return ready;
  if (g.pose === 'idle') {
    // It is all happening at the other end. He stands up straight, puts a glove on his hip and thinks about wings.
    const p: V3 = [0.5 + Math.sin(g.time * 0.5) * 0.3, 12.2, -1.2];
    return {
      ...ready, pelvis: p, neck: at(p, 0.06, -0.05), look: [Math.sin(eyes) * 0.6 + Math.sin(g.time * 0.31) * 0.35, 0.02, 1],
      feet: [[2.7, BODY.ankle, 0.6], [-2.5, BODY.ankle, -0.4]], toes: [[0.4, 0, 1], [-0.3, 0, 1]],
      hands: [[4.6, 12.0, -0.6], [-5.2, 11.4, 3.0]], thumbs: [[-0.6, 0.7, 0.2], [-0.1, 1, -0.1]],
      heel: [-3.6, 0.45, 5.4], shaft: [-2.4, 13.8, -2.8], blade: [0.97, 0, 0.2],
    };
  }
  const k = smooth(g.k);
  const s = g.side;
  const p1: V3 = [s * 0.4, 6.4, -2.2];
  // The butterfly: knees down and together, pads out flat along the ice.
  const down: Keys = {
    ...ready, pelvis: p1, neck: at(p1, 0.42), look: [s * 0.35, -0.35, 1],
    feet: [[7.6, 1.95, -2.2], [-7.6, 1.95, -2.2]], toes: [[0.95, 0, 0.2], [-0.95, 0, 0.2]], poles: [[-0.7, -0.75, 0.9], [0.7, -0.75, 0.9]],
    hands: [[6.4, 6.6, 4.6], [-5.6, 6.0, 4.8]], heel: [-0.6, 0.45, 6.6], shaft: [-5.6, 11.5, -3], blade: [0.98, 0, 0.15],
  };
  if (g.pose === 'pad') return blend(ready, down, k);
  if (g.pose === 'cover') {
    const p: V3 = [0, 5.4, -3.2];
    return blend(ready, {
      ...down, pelvis: p, neck: at(p, 1.12), look: [0, -0.6, 1],
      hands: [[1.6, 1.4, 8.6], [-3.6, 2.6, 6.2]], thumbs: [[1, 0.1, 0.2], [-0.4, 0.6, -0.6]], heel: [3.4, 0.45, 8.4], shaft: [-11, 5, -3.5], blade: [0.98, 0, 0.1],
    }, k);
  }
  const r = g.pose === 'glove' ? 1 : -1;
  const p2: V3 = [r * 1.5, 8.4, -2.3];
  const save: Keys = {
    ...ready, pelvis: p2, neck: at(p2, 0.36, r * 0.18), twist: r * -0.15, look: [r * 0.7, 0.05, 0.8],
    feet: [[r === 1 ? 5.4 : 3.2, BODY.ankle, -0.4], [r === 1 ? -3.2 : -5.4, BODY.ankle, -0.4]],
  };
  if (r === 1) save.hands = [[9.4, 14.6, 3.4], ready.hands[1]];
  else {
    save.hands = [ready.hands[0], [-8.6, 13.2, 3.6]];
    save.thumbs = [ready.thumbs[0], [0.35, 0.9, -0.2]];
    save.heel = [-13, 1.2, 6.6];
    save.shaft = [4.6, 13.6, -3.4];
  }
  return blend(ready, save, k);
}

export type RefLook = { time: number; speed: number; stride: number; signal: 'goal' | 'penalty' | 'washout' | null; dropping: boolean; gaze: number };

export function refereeKeys(r: RefLook): Keys {
  const cycle = r.stride / 104;
  const going = smooth(r.speed * 2.2);
  const long = going * 0.72;
  const [a, b] = [leg(cycle, 1, long, long), leg(cycle + 0.5, -1, long, long)];
  const phase = cycle * Math.PI * 2;
  const p: V3 = [-Math.sin(phase + 0.5) * long * 0.7, 12.1 - going * 1.3 + Math.sin(r.time * 1.8) * 0.06, -0.9 - going * 0.6];
  let bow = 0.1 + going * 0.34;
  const swing = Math.sin(phase) * long;
  let hands: [V3, V3] = [[3.5, 11.6, 1.4 + swing * 4], [-3.5, 11.6, 1.4 - swing * 4]];
  let thumbs: [V3, V3] = [[0, 0.4, 0.9], [0, 0.4, 0.9]];
  if (going < 0.3) hands = [[2.9, 12.2, 2.2], [-2.9, 12.2, 2.2]];
  if (r.signal === 'penalty') hands = [[3.2, 11.8, 1.6], [-3.6, 27.2, 0.8]];
  else if (r.signal === 'goal') hands = [[3.2, 11.8, 1.6], [-3.4, 15.4, 9.0]];
  else if (r.signal === 'washout') {
    const w = Math.abs(Math.sin(r.time * 7)) * 3.2;
    hands = [[10.4 - w, 16.2, 3 + w], [-10.4 + w, 16.2, 3 + w]];
    thumbs = [[0, 0.1, 1], [0, 0.1, 1]];
  } else if (r.dropping) {
    bow = 0.62;
    hands = [[2.6, 9.6, 3.6], [-0.6, 7.4, 8.4]];
  }
  const eyes = Math.max(-1.1, Math.min(1.1, r.gaze));
  return {
    pelvis: p, neck: [p[0], p[1] + BODY.torso * Math.cos(bow), p[2] + BODY.torso * Math.sin(bow)], twist: swing * 0.14, look: [Math.sin(eyes), r.dropping ? -0.7 : -0.15, Math.cos(eyes)],
    feet: [mix([1.7, BODY.ankle, 0.5], a.foot, going), mix([-1.7, BODY.ankle, -0.2], b.foot, going)], toes: [mix([0.25, 0, 1], a.toe, going), mix([-0.25, 0, 1], b.toe, going)],
    hands, thumbs, poles: KNEES, heel: [0, -60, 0], shaft: [0, 1, 0], blade: [0, 0, 1],
  };
}
