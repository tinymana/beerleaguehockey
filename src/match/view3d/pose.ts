/**
 * How a skater, a goalie or the referee holds himself, worked out from what the simulation says he is doing.
 * Pure arithmetic, no three.js: a pose is a handful of points (pelvis, neck, hands, feet, stick) in the figure's own
 * space, and the elbows and knees follow from them. Units are rink pixels; +z is the way he faces, +y is up and +x is
 * his left. Temporary animation, code-drawn (Decision 108), until the creative director supplies something else.
 */
export type V3 = [number, number, number];

export const BODY = {
  hipHalf: 2.3, thigh: 6.2, shin: 6.2, ankle: 1.9,
  torso: 8.6, shoulderHalf: 4.7, shoulderDrop: 1.2, upperArm: 5, foreArm: 5.2,
  stick: 15.5,
} as const;

/** The points a pose is made of. Left is index 0. */
export interface Keys {
  pelvis: V3;
  neck: V3;
  /** Where he looks, as a point. */
  look: V3;
  feet: [V3, V3];
  hands: [V3, V3];
  /** The two ends of the stick: the butt and the heel of the blade. */
  butt: V3;
  heel: V3;
}

export interface Joints extends Keys {
  hips: [V3, V3];
  knees: [V3, V3];
  shoulders: [V3, V3];
  elbows: [V3, V3];
}

export interface SkaterLook {
  /** Seconds, for idle sway. */
  time: number;
  /** 0 standing to 1 at full speed (can pass 1 in a burst). */
  speed: number;
  /** Distance skated, for the stride. */
  stride: number;
  pushing: boolean;
  braking: boolean;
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
}

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const mul = (a: V3, k: number): V3 => [a[0] * k, a[1] * k, a[2] * k];
const dot = (a: V3, b: V3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const length = (a: V3): number => Math.hypot(a[0], a[1], a[2]);
const unit = (a: V3): V3 => mul(a, 1 / (length(a) || 1));
const mix = (a: V3, b: V3, k: number): V3 => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k, a[2] + (b[2] - a[2]) * k];
const clamp01 = (v: number): number => Math.max(0, Math.min(1, v));
export const smooth = (v: number): number => {
  const t = clamp01(v);
  return t * t * (3 - 2 * t);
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
  const along = (l1 * l1 - l2 * l2 + len * len) / (2 * len);
  const out = Math.sqrt(Math.max(0, l1 * l1 - along * along));
  let side = sub(pole, mul(dir, dot(pole, dir)));
  if (length(side) < 0.001) side = [0, 0, 1];
  return add(add(a, mul(dir, along)), mul(unit(side), out));
}

/** Two poses mixed: `k` of the second. */
export function blend(a: Keys, b: Keys, k: number): Keys {
  return {
    pelvis: mix(a.pelvis, b.pelvis, k), neck: mix(a.neck, b.neck, k), look: mix(a.look, b.look, k),
    feet: [mix(a.feet[0], b.feet[0], k), mix(a.feet[1], b.feet[1], k)],
    hands: [mix(a.hands[0], b.hands[0], k), mix(a.hands[1], b.hands[1], k)],
    butt: mix(a.butt, b.butt, k), heel: mix(a.heel, b.heel, k),
  };
}

/** Elbows, knees, hips and shoulders, and limbs that never stretch. */
export function joints(k: Keys): Joints {
  // The torso keeps its length whatever two poses were mixed.
  const neck = add(k.pelvis, mul(unit(sub(k.neck, k.pelvis)), BODY.torso));
  const up = unit(sub(neck, k.pelvis));
  const hips: [V3, V3] = [add(k.pelvis, [BODY.hipHalf, 0, 0]), add(k.pelvis, [-BODY.hipHalf, 0, 0])];
  const at = sub(neck, mul(up, BODY.shoulderDrop));
  const shoulders: [V3, V3] = [add(at, [BODY.shoulderHalf, 0, 0]), add(at, [-BODY.shoulderHalf, 0, 0])];
  const feet = k.feet.map((f, i) => reach(hips[i] as V3, f, BODY.thigh + BODY.shin - 0.05)) as [V3, V3];
  const hands = k.hands.map((h, i) => reach(shoulders[i] as V3, h, BODY.upperArm + BODY.foreArm - 0.05)) as [V3, V3];
  const knees = feet.map((f, i) => bend(hips[i] as V3, f, BODY.thigh, BODY.shin, [i === 0 ? 0.35 : -0.35, 0.2, 1])) as [V3, V3];
  const elbows = hands.map((h, i) => bend(shoulders[i] as V3, h, BODY.upperArm, BODY.foreArm, [i === 0 ? 1 : -1, -0.6, -0.8])) as [V3, V3];
  return { ...k, neck, feet, hands, hips, knees, shoulders, elbows };
}

/** Both gloves on the shaft: the top hand at the butt, the bottom one a third of the way down. */
function grip(butt: V3, heel: V3, hand: 1 | -1, low = 0.4): [V3, V3] {
  const top = mix(butt, heel, 0.05);
  const bottom = mix(butt, heel, low);
  // The bottom hand is on the side the blade is on.
  return hand === 1 ? [bottom, top] : [top, bottom];
}

const BLADE_Z = 8;

export function skaterKeys(s: SkaterLook): Keys {
  const good = clamp01((s.feet - 8) / 42);
  const speed = Math.min(1.15, s.speed);
  // A learner takes short quick steps; a good skater long ones.
  const phase = s.stride / (5 + 5 * good);
  const going = s.pushing && !s.braking ? smooth(speed * 2.2 + 0.25) : 0;
  const push = going * (0.45 + 0.55 * good) * (s.bursting ? 1.25 : 1);
  const h = s.hand;
  const idle = Math.sin(s.time * 1.7 + s.hand) * 0.15;
  const low = (0.7 + good * 2.1) * Math.min(1, 0.35 + speed) + (s.bursting ? 0.8 : 0);
  const forward = 1.2 + good * 2.4 * speed + 1.6 * going;
  const sway = Math.sin(phase) * push * 1.1;
  const pelvis: V3 = [sway * 0.7 + s.lean * 1.6, 12.6 - low + idle * 0.4, -0.8 - forward * 0.2];
  const neck: V3 = [pelvis[0] - sway * 0.5 + s.lean * 2.4, pelvis[1] + 8, pelvis[2] + forward];

  const foot = (side: 1 | -1): V3 => {
    // Each leg in turn: push out and back, then come through off the ice.
    const p = Math.sin(phase + (side === 1 ? 0 : Math.PI));
    const c = Math.cos(phase + (side === 1 ? 0 : Math.PI));
    const out = Math.max(0, p) * push;
    const through = Math.max(0, -c) * Math.max(0, p) * push;
    return [side * (2.3 + out * 4.2 + (1 - good) * 0.8) + s.lean * -1.8, BODY.ankle + through * 2.6, 0.6 - out * 6 + (1 - Math.max(0, p)) * push * 1.4];
  };
  const feet: [V3, V3] = [foot(1), foot(-1)];
  if (s.braking) {
    // Hockey stop: skates across, weight back.
    feet[0] = [4.4, BODY.ankle, 2.6];
    feet[1] = [-2.8, BODY.ankle, 3.4];
    pelvis[2] = -3;
    neck[2] = -1.2;
  }

  // The stick. Two hands and the blade on the ice in front, moving the puck side to side when he has it.
  const dangle = s.hasPuck ? Math.sin(s.time * 8) * 1.1 * Math.min(1, speed + 0.4) : 0;
  let heel: V3 = [h * 2.6 + dangle, 0.5, BLADE_Z];
  let butt: V3 = [-h * 1.6, 13.5 - low * 0.8, 3.2 + forward * 0.5];
  let lowGrip = 0.42;
  if (!s.hasPuck && going > 0.4 && s.charge === 0) {
    // Skating without it: the stick comes up a little and pumps with the arms.
    const pump = Math.sin(phase) * 2.6 * push;
    heel = [h * 3.6 + pump, 1.4, 8.4];
    butt = [-h * 2.6 + pump, butt[1] + 0.4, 3.8];
  }
  if (s.checking) {
    // Arms out in front to lean on somebody.
    heel = [h * 6.5, 11, 6.5];
    butt = [-h * 6.5, 12, 6.5];
    lowGrip = 0.75;
    neck[2] += 1.8;
  }
  if (s.charge > 0) {
    // Winding up: a little for a wrist shot, over the shoulder for a slap shot.
    const c = smooth(s.charge * 1.25);
    heel = [h * (2.6 + 5 * c), 0.5 + 15 * c * c, BLADE_Z - 14 * c];
    butt = [-h * 1.4 + h * 1.2 * c, 12.5 + c, 4 + c];
    neck[0] += h * 1.2 * c;
  }
  const sent = Math.min(s.sinceShot, s.sincePass);
  if (sent < 0.4) {
    // Follow through, up and across.
    const k = smooth(sent / 0.1) * (1 - smooth((sent - 0.2) / 0.2));
    const height = s.sinceShot < s.sincePass ? 11 : 4;
    heel = mix(heel, [-h * 4.5, height, 11], k);
    butt = mix(butt, [-h * 0.6, 11.5, 4.5], k);
    neck[2] += k * 1.4;
  }
  let keys: Keys = { pelvis, neck, look: [neck[0] + s.lean * 2, neck[1] - 1.5, neck[2] + 20], feet, hands: grip(butt, heel, h, lowGrip), butt, heel };

  if (s.wobble > 0) {
    // Arms out, hips going the other way: he saves it.
    const k = Math.min(1, s.wobble * 4);
    const w = Math.sin(s.time * 26);
    const flail: Keys = {
      pelvis: [w * 1.4, 11.4, -1.6], neck: [-w * 2.4, 19, 0.4], look: [0, 6, 14],
      feet: [[4.6 + w, BODY.ankle, 1.5 - w * 2], [-4.6 + w, BODY.ankle, 1.5 + w * 2]],
      hands: [[9, 17 + w * 3.5, 2], [-9, 17 - w * 3.5, 2]],
      butt: [-h * 9, 17 + w * h * 3.5, 2], heel: [-h * 9 + h * 11, 11, 11],
    };
    keys = blend(keys, flail, k);
  }
  if (s.celebrating) {
    const hop = Math.abs(Math.sin(s.time * 7)) * 1.6;
    const up: Keys = {
      pelvis: [0, 12.4 + hop, 0], neck: [0, 21 + hop, -0.6], look: [0, 27, 12],
      feet: [[2.8, BODY.ankle + hop, 0.5], [-2.8, BODY.ankle + hop, -0.5]],
      hands: [[7.5, 27 + hop, 1.5], [-7.5, 27 + hop, 1.5]],
      butt: [-h * 7.5, 26 + hop, 1.5], heel: [-h * 11, 39 + hop, -3],
    };
    keys = blend(keys, up, 1);
  }
  if (s.seated) {
    const sit: Keys = {
      pelvis: [0, 6.5, -1], neck: [0, 14.8, 0.8], look: [0, 12, 20],
      feet: [[2.8, BODY.ankle, 6], [-2.8, BODY.ankle, 6]],
      hands: [[2.6, 9.4, 5.4], [-2.6, 9.4, 5.4]],
      butt: [h * 2.6, 13, 5.4], heel: [h * 3.4, 0.6, 8],
    };
    return sit;
  }
  if (s.down > 0) {
    const t = 1 - s.down / Math.max(0.1, s.fell);
    const flat = smooth(t / 0.16) * (1 - smooth((t - 0.74) / 0.26));
    const kick = Math.sin(s.time * 9) * 0.5 * (1 - t);
    const lying: Keys = s.hit
      ? {
          // Put on his front, sliding.
          pelvis: [0, 3, -2.5], neck: [0, 3.6, 6], look: [0, 6, 24],
          feet: [[3.6, 3.4 + kick, -13.5], [-3.6, 3.2 - kick, -13.5]],
          hands: [[8, 2.2, 12], [-8, 2.2, 12]], butt: [-h * 8, 2, 12], heel: [h * 5, 1, 17],
        }
      : {
          // Feet gone from under him: on his backside, legs in the air.
          pelvis: [0, 2.8, -3], neck: [0, 9.4, -8.6], look: [0, 12, 10],
          feet: [[4.4, 5.6 + kick * 3, 7.6], [-4.4, 4.6 - kick * 3, 7.6]],
          hands: [[8.4, 2.4, -9.5], [-8.6, 9 + kick * 4, -4]], butt: [-h * 8.6, 8, -4], heel: [-h * 13, 1.5, 7],
        };
    keys = blend(keys, lying, flat);
  }
  return keys;
}

export type GoalieLook = { time: number; pose: 'ready' | 'shuffle' | 'glove' | 'blocker' | 'pad' | 'cover'; /** 0 to 1 into the save. */ k: number; slide: number; /** 1 if the catching glove is on his left. */ glove: 1 | -1; /** Which side the puck went: 1 his left. */ side: 1 | -1 };

export function goalieKeys(g: GoalieLook): Keys {
  const bob = Math.sin(g.time * 3) * 0.25;
  const f = g.glove;
  const step = g.pose === 'shuffle' ? Math.sin(g.time * 14) * 1.2 : 0;
  const ready: Keys = {
    pelvis: [0, 9.8 + bob, -2], neck: [0, 17.4 + bob, 1.6], look: [0, 10, 20],
    feet: [[4.8 + step, BODY.ankle, 0.5], [-4.8 + step, BODY.ankle, 0.5]],
    hands: [[f === 1 ? 8.6 : 7.4, 10.5 + bob, 5.4], [f === 1 ? -7.4 : -8.6, 10.5 + bob, 5.4]],
    butt: [-f * 7.6, 14.5, 4.6], heel: [-f * 1.2, 0.6, 8.2],
  };
  if (g.pose === 'ready' || g.pose === 'shuffle') return ready;
  const k = smooth(g.k);
  const s = g.side;
  const down: Keys = {
    pelvis: [0, 5.6, -1.6], neck: [0, 13.4, 1.6], look: [s * 6, 5, 18],
    feet: [[10.6, 1.6, -1], [-10.6, 1.6, -1]],
    hands: [[f === 1 ? 8.6 : 7, 6.5, 5], [f === 1 ? -7 : -8.6, 6.5, 5]],
    butt: [-f * 7, 10.5, 4.6], heel: [-f * 1, 0.6, 8.2],
  };
  if (g.pose === 'pad') return blend(ready, down, k);
  if (g.pose === 'cover') {
    const on: Keys = { ...down, pelvis: [0, 4.4, -2.4], neck: [0, 6.8, 5.6], look: [0, 1, 14], hands: [[3.4, 1.4, 11.4], [-3.4, 1.4, 11.4]], butt: [-f * 4, 3, 11], heel: [-f * 13, 0.8, 9] };
    return blend(ready, on, k);
  }
  const reachSide = g.pose === 'glove' ? f : -f;
  const save: Keys = {
    ...ready,
    pelvis: [reachSide * 2.4, 9.2, -2], neck: [reachSide * 3.4, 17, 1.4], look: [reachSide * 10, 15, 12],
    feet: [[reachSide === 1 ? 8.4 : 4, BODY.ankle, 0], [reachSide === 1 ? -4 : -8.4, BODY.ankle, 0]],
  };
  const hand: V3 = [reachSide * 12.6, 16.5, 5];
  save.hands = reachSide === 1 ? [hand, ready.hands[1]] : [ready.hands[0], hand];
  if (g.pose === 'blocker') [save.butt, save.heel] = [[reachSide * 12, 20, 5], [reachSide * 15, 5.5, 8]];
  return blend(ready, save, k);
}

export type RefLook = { time: number; speed: number; stride: number; signal: 'goal' | 'penalty' | 'washout' | null; dropping: boolean };

export function refereeKeys(r: RefLook): Keys {
  const phase = r.stride / 9;
  const push = Math.min(1, r.speed * 1.6) * 0.7;
  const foot = (side: 1 | -1): V3 => {
    const p = Math.max(0, Math.sin(phase + (side === 1 ? 0 : Math.PI))) * push;
    return [side * (2.2 + p * 3.4), BODY.ankle, 0.4 - p * 4.6];
  };
  const pelvis: V3 = [0, 12.2 - push, -0.6];
  const neck: V3 = [0, 20.4 - push, 0.6 + push * 2];
  const swing = Math.sin(phase) * push * 3;
  let hands: [V3, V3] = [[5.4, 11.6, 2 + swing], [-5.4, 11.6, 2 - swing]];
  if (r.signal === 'penalty') hands = [[5.2, 11.6, 1.5], [-5.4, 29.4, 0.6]];
  else if (r.signal === 'goal') hands = [[5.2, 11.6, 1.5], [-5, 17, 10.2]];
  else if (r.signal === 'washout') {
    const w = Math.sin(r.time * 10) * 2;
    hands = [[11 - Math.abs(w), 17, 4 + w], [-11 + Math.abs(w), 17, 4 + w]];
  } else if (r.dropping) hands = [[4, 11, 5], [-1, 8.4, 9]];
  return { pelvis, neck, look: [0, 16, 20], feet: [foot(1), foot(-1)], hands, butt: [0, -50, 0], heel: [0, -60, 0] };
}
