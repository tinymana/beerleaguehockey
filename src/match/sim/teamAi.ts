/**
 * Computer-controlled skaters for the 5-on-5 test game. Pure rules: each skater is given the same
 * stick and buttons the player has, so the computer plays by the player's physics.
 *
 * This is a first, simple team: a formation that follows the puck, one skater who goes to the puck,
 * a carrier who skates in, passes under pressure and shoots when he is in range. There are no
 * offsides, icing, penalties, line changes or body checks yet. Every number is a starting value.
 */
import type { Rng } from '../../core/rng';
import type { Goalie } from './goalie';
import { CONTACT } from './match';
import type { SimInput } from './input';
import { goalLineY, netBox } from './rink';
import type { RinkEnd, RinkGeometry } from './rink';
import type { LevelRules } from './skill';

export type Role = 'C' | 'LW' | 'RW' | 'LD' | 'RD';

export const AI = {
  /**
   * Keeping his place: how hard he closes on it (1/s), how much of the play's own speed he goes along with (across and
   * up the ice), the most of the puck's speed that counts, and the pace below which he just glides.
   */
  close: 1.9,
  withPlay: [0.3, 0.75] as const,
  playPace: 150,
  idle: 16,
  /** Room he gives teammates, and the room a carrier gives an opponent ahead of him, in px, and how sharply each bends his course. */
  room: 26,
  roomHard: 0.7,
  swerve: 58,
  swerveHard: 1.15,
  /** Clearance round a net, beyond its frame. */
  netRoom: 9,
  /** A defender backs up, facing the play, while the puck is nearer than this. */
  backOff: 210,
  /** A chaser takes a line this much goal-side of the carrier (share of the distance, and the most in px): he angles him off. */
  angle: 0.22,
  angleMost: 22,
  /** Whoever is already going to the puck keeps going unless somebody else is this much nearer. */
  sticky: 14,
  /** Coming about, a man with this far to go back stops and goes; for less he curls round. And seconds between one stop and the next. */
  stopFor: 70,
  betweenStops: 5,
  /** Pulling up: a man this close and coming on is worth it, above this speed, and he keeps it on this many ticks. */
  pullRoom: 62,
  pullSpeed: 95,
  pullTicks: 26,
  /** A carrier in open ice weaves this many px either side of his lane, over this many seconds. */
  weave: 15,
  weaveTime: 2.3,
  /** The carrier may shoot from inside this distance of the goal line, and not from closer than `tooClose`. */
  shootRange: 115,
  tooClose: 22,
  /** Chance per tick of taking the shot once in range (about a quarter of a second on average). */
  shootChance: 0.07,
  /** A man this close to the line of the shot (px) is in the way of it, and he shoots into him this share as often: it only hits his legs. */
  laneWidth: 7,
  intoLegs: 0.25,
  /** From farther out than this he winds up a slap shot. */
  slapFrom: 70,
  /** Ticks the shoot button is held: a wrist shot, and the shortest and longest slap shot wind-ups. */
  wristTicks: 3,
  slapTicks: [20, 34] as const,
  /** An opponent this close ahead of the carrier is pressure; a teammate with no opponent this close is open. */
  pressure: 30,
  open: 24,
  /** Ticks between the computer's stick checks, least and the extra at random; and the chance one of them is held into a check. */
  checkWait: [16, 22] as const,
  rough: 0.05,
  /** How often the computer's shooter picks a corner; otherwise he just shoots where he is facing. */
  pickCorner: 0.5,
  /** How loosely he throws it at the net when he is not picking a corner, where no level says (in net half-widths). */
  wild: 2.1,
  /** Attackers without the puck wait this far short of the blue line until it is in the zone. */
  onside: 18,
  /** Chance per tick of passing when pressured and a teammate is open. */
  passChance: 0.12,
  /** Ticks a carrier waits after a decision before making another. */
  wait: 24,
  /** Seconds the computer's skaters take to react to a puck drop, least and most: drawn afresh for each team at each drop. */
  drawDelay: [0.12, 0.4] as const,
  /** A skater pushing at under this speed for `stuckTicks` steps sideways for `dodgeTicks`. A carrier stuck that long gets rid of the puck. */
  stuckSpeed: 14,
  stuckTicks: 30,
  dodgeTicks: 22,
  /** A teammate goes to a loose puck only if he is this much nearer than the player's own skater. */
  helpMargin: 40,
};

export interface AiSkater {
  x: number;
  y: number;
  vx: number;
  vy: number;
  index: number;
  team: 0 | 1;
  role: Role;
  hasPuck: boolean;
  aiHold: number;
  aiSide: -1 | 0 | 1;
  aiWait: number;
  aiStill: number;
  aiDodge: number;
  aiCheck: number;
  aiBack: boolean;
  aiChase: boolean;
  aiStop: number;
  aiCurl: number;
  out: boolean;
  facing: number;
}

export interface TeamView {
  rink: RinkGeometry;
  skaters: AiSkater[];
  puck: { x: number; y: number; vx: number; vy: number; state: string };
  goalies: Goalie[];
  controlled: number;
  passTarget: number;
  aiRng: Rng;
  tuning: { maxSpeed: number };
  tick: number;
  dropTick: number;
  drawDelay: [number, number];
  /** Every skater is the computer's: nobody is treated as the player's. For tests and measurements. */
  demo: boolean;
  /** The league level, or null: it sets how rough, how quick and how well-drilled the computer is (skill.ts). */
  level: LevelRules | null;
  /** A full game: the computer uses the contact button, and attackers stay onside. */
  contact: boolean;
  offside: boolean;
}

/** +1 if the team attacks down the screen, -1 if up. Team 0 attacks the top net. */
export function attackDir(team: 0 | 1): 1 | -1 {
  return team === 0 ? -1 : 1;
}

export function attackEnd(team: 0 | 1): RinkEnd {
  return team === 0 ? 'top' : 'bottom';
}

const FACEOFF: Record<Role, { x: number; back: number }> = {
  C: { x: 0, back: 24 },
  LW: { x: -80, back: 22 },
  RW: { x: 80, back: 22 },
  LD: { x: -45, back: 85 },
  RD: { x: 45, back: 85 },
};

/** Where a skater lines up for the puck drop at centre: each team on its own side of the red line. */
export function faceoffSpot(rink: RinkGeometry, team: 0 | 1, role: Role): { x: number; y: number } {
  const spot = FACEOFF[role];
  return { x: rink.centerX + spot.x, y: rink.centerY - attackDir(team) * spot.back };
}

const clamp = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));

/**
 * Where a skater without the puck wants to be. Positions are worked out as "how far up the ice toward
 * the net we attack" so both teams share one set of numbers.
 */
export function formationSpot(rink: RinkGeometry, s: Pick<AiSkater, 'team' | 'role'>, puck: { x: number; y: number }, possession: 0 | 1 | -1, onside = false): { x: number; y: number } {
  const dir = attackDir(s.team);
  const half = goalLineY(rink, 'bottom') - rink.centerY;
  const up = (puck.y - rink.centerY) * dir;
  const side = puck.x - rink.centerX;
  const left = s.role === 'LW' || s.role === 'LD' ? -1 : 1;
  let x = 0;
  let u = 0;
  if (possession === s.team) {
    // Attacking: wingers wide and ahead, centre in the slot away from the puck, defence at the points.
    if (s.role === 'C') [x, u] = [-side * 0.35, up + 40];
    else if (s.role === 'LW' || s.role === 'RW') [x, u] = [left * 85, up + 28];
    else [x, u] = [left * 50, Math.min(up - 70, half - 150)];
    if (s.role !== 'LD' && s.role !== 'RD') u = Math.min(u, half - 26);
  } else if (possession === -1) {
    if (s.role === 'C') [x, u] = [side * 0.5, up];
    else if (s.role === 'LW' || s.role === 'RW') [x, u] = [left * 80, up + 5];
    else [x, u] = [left * 45, up - 70];
  } else {
    // Defending: centre between the puck and our net, wingers on the points, defence in front of the net.
    if (s.role === 'C') [x, u] = [side * 0.5, up - 30];
    else if (s.role === 'LW' || s.role === 'RW') [x, u] = [left * 70, up - 5];
    else [x, u] = [left * 28 + side * 0.3, up - 75];
  }
  // Onside: nobody waits inside the attacking zone for a puck that is still outside it.
  if (onside && up < rink.blueLineOffset) u = Math.min(u, rink.blueLineOffset - AI.onside);
  u = clamp(u, -half + 22, half - 20);
  return { x: clamp(rink.centerX + x, rink.left + 16, rink.right - 16), y: rink.centerY + dir * u };
}

type Go = { moveX: number; moveY: number; effort: number };
const STAY: Go = { moveX: 0, moveY: 0, effort: 0 };

/** Straight at a point as hard as he can, or a glide once he is there. */
function toward(s: AiSkater, x: number, y: number, arrive: number): Go {
  const dx = x - s.x;
  const dy = y - s.y;
  const d = Math.hypot(dx, dy);
  return d <= arrive || d === 0 ? STAY : { moveX: dx / d, moveY: dy / d, effort: 1 };
}

/**
 * Into a moving place and along with it: he hurries when he is far off, eases in as he gets there, and then keeps
 * pace with the play instead of stopping and starting.
 */
function drift(v: TeamView, s: AiSkater, x: number, y: number): Go {
  const { puck } = v;
  const fast = Math.hypot(puck.vx, puck.vy);
  const k = fast > AI.playPace ? AI.playPace / fast : 1;
  const wx = (x - s.x) * AI.close + puck.vx * k * AI.withPlay[0];
  const wy = (y - s.y) * AI.close + puck.vy * k * AI.withPlay[1];
  const pace = Math.hypot(wx, wy);
  if (pace < AI.idle) return STAY;
  return { moveX: wx / pace, moveY: wy / pace, effort: Math.min(1, pace / v.tuning.maxSpeed) };
}

/** Bend a course round whoever is ahead of him: teammates always, opponents when he has the puck. */
function giveRoom(v: TeamView, s: AiSkater, go: Go): Go {
  if (go.effort === 0) return go;
  let [x, y] = [go.moveX, go.moveY];
  for (const o of v.skaters) {
    if (o === s || o.out) continue;
    const foe = o.team !== s.team;
    // An opponent is only in the way of a man with the puck; everybody else plays the body.
    if (foe && !s.hasPuck) continue;
    const near = foe && s.hasPuck ? AI.swerve : AI.room;
    const dx = o.x + o.vx * 0.15 - s.x;
    const dy = o.y + o.vy * 0.15 - s.y;
    const d = Math.hypot(dx, dy);
    if (d >= near || d === 0 || dx * go.moveX + dy * go.moveY <= 0) continue;
    // Which side of his course the other man is on; he goes by on the other.
    const side = go.moveX * dy - go.moveY * dx >= 0 ? 1 : -1;
    const w = (foe && s.hasPuck ? AI.swerveHard : AI.roomHard) * (1 - d / near);
    x += go.moveY * side * w;
    y += -go.moveX * side * w;
  }
  const len = Math.hypot(x, y) || 1;
  return { moveX: x / len, moveY: y / len, effort: go.effort };
}

/** If a net is between him and where he is going, the corner of it to go round by. */
export function roundNet(rink: RinkGeometry, s: { x: number; y: number }, x: number, y: number): { x: number; y: number } {
  for (const end of ['top', 'bottom'] as const) {
    const net = netBox(rink, end);
    const m = AI.netRoom;
    const [l, r, t, b] = [net.left - m, net.right + m, net.top - m, net.bottom + m];
    if (!crosses(s.x, s.y, x, y, l + 1, r - 1, t + 1, b - 1)) continue;
    let best = { x, y };
    let least = Infinity;
    for (const [cx, cy] of [[l, t], [r, t], [l, b], [r, b]] as const) {
      const c = { x: cx + Math.sign(cx - rink.centerX) * 3, y: cy + (cy === t ? -3 : 3) };
      if (crosses(s.x, s.y, c.x, c.y, l + 1, r - 1, t + 1, b - 1)) continue;
      const far = Math.hypot(c.x - s.x, c.y - s.y);
      // Standing on that corner already: it has done its job.
      if (far < 5) continue;
      const total = far + Math.hypot(x - c.x, y - c.y);
      if (total < least) [least, best] = [total, c];
    }
    return best;
  }
  return { x, y };
}

/** Does the line from a to b pass through a box? */
function crosses(ax: number, ay: number, bx: number, by: number, l: number, r: number, t: number, b: number): boolean {
  let [from, to] = [0, 1];
  for (const [p, d, lo, hi] of [[ax, bx - ax, l, r], [ay, by - ay, t, b]] as const) {
    if (Math.abs(d) < 1e-9) {
      if (p <= lo || p >= hi) return false;
      continue;
    }
    const [k0, k1] = [(lo - p) / d, (hi - p) / d];
    from = Math.max(from, Math.min(k0, k1));
    to = Math.min(to, Math.max(k0, k1));
  }
  return from < to;
}

/** Where he looks: a defender giving ground keeps his face to the play, and so does anybody with nowhere to be. */
function watching(v: TeamView, s: AiSkater, go: Go, retreating: boolean): number | undefined {
  const [px, py] = [v.puck.x - s.x, v.puck.y - s.y];
  const d = Math.hypot(px, py) || 1;
  const away = go.effort > 0 ? -(go.moveX * px + go.moveY * py) / d : 0;
  s.aiBack = retreating && d < AI.backOff && away > (s.aiBack ? 0.1 : 0.5);
  return s.aiBack || go.effort < 0.25 ? Math.atan2(py, px) : undefined;
}

/** One step of buttons for every skater: the player's own for the skater he controls, the computer's for the rest. */
export function teamInputs(v: TeamView, human: SimInput): SimInput[] {
  const { puck, rink } = v;
  const mine = v.demo ? -1 : v.controlled;
  const on = v.skaters.filter((s) => !s.out);
  const carrier = on.find((s) => s.hasPuck) ?? null;
  const possession: 0 | 1 | -1 = carrier ? carrier.team : -1;
  const dist = (s: AiSkater): number => Math.hypot(s.x - puck.x, s.y - puck.y);

  const keen = (s: AiSkater): number => dist(s) - (s.aiChase ? AI.sticky : 0);

  // One skater a team goes to the puck: its nearest. The player's own skater counts as his team's first choice.
  const chaser: [number, number] = [-1, -1];
  for (const team of [0, 1] as const) {
    if (possession === team) continue;
    let best: AiSkater | null = null;
    for (const s of on) {
      if (s.team !== team || s.index === mine) continue;
      if (!best || keen(s) < keen(best)) best = s;
    }
    if (!best) continue;
    if (team === 0) {
      const me = v.skaters[mine];
      const defending = possession === 1 && (puck.y - rink.centerY) * attackDir(0) < 0;
      if (me && !defending && dist(best) + AI.helpMargin > dist(me)) continue;
    }
    chaser[team] = best.index;
  }
  for (const s of v.skaters) s.aiChase = s.index === chaser[s.team];

  return v.skaters.map((s) => {
    if (s.out) return { moveX: 0, moveY: 0, shoot: false };
    if (s.index === mine) return human;
    // Nobody jumps the puck drop: each team's computer skaters react a moment after it.
    if (v.tick - v.dropTick < v.drawDelay[s.team]) return { moveX: 0, moveY: 0, shoot: false };
    if (s.aiCurl > 0) s.aiCurl--;
    const act = unstick(v, s, decide(s));
    return act.stop || (s.aiCurl === 0 && (act.effort ?? 1) > 0.9) ? act : { ...act, curl: true };
  });

  function decide(s: AiSkater): SimInput {
    if (!s.hasPuck) s.aiHold = 0;
    if (s.aiWait > 0) s.aiWait--;
    if (s.hasPuck) return carry(v, s);
    if (puck.state === 'free' && (s.index === v.passTarget || s.index === chaser[s.team])) {
      // Go to where the puck will be, not where it is.
      const t = Math.min(0.6, dist(s) / v.tuning.maxSpeed);
      // A pass coming to him in shooting range: he winds up and one-times it.
      const out = (goalLineY(rink, attackEnd(s.team)) - s.y) * attackDir(s.team);
      const oneTime = s.index === v.passTarget && out > AI.tooClose && out < AI.shootRange && Math.abs(s.x - rink.centerX) < out * 1.1 + 18;
      const at = roundNet(rink, s, puck.x + puck.vx * t, puck.y + puck.vy * t);
      return { ...giveRoom(v, s, toward(s, at.x, at.y, 0)), shoot: oneTime };
    }
    if (carrier && s.index === chaser[s.team]) {
      // To where he is going, a little on our net's side of him: he is steered off, not run after.
      const t = Math.min(0.5, (dist(s) / v.tuning.maxSpeed) * 0.6 + 0.1);
      const side = -attackDir(s.team) * Math.min(AI.angleMost, Math.max(0, dist(s) - 24) * AI.angle);
      const at = roundNet(rink, s, puck.x + carrier.vx * t, puck.y + carrier.vy * t + side);
      const move = giveRoom(v, s, toward(s, at.x, at.y, 0));
      if (!v.contact) return { ...move, shoot: false };
      // In a game the puck does not come off on touch: he has to use his stick.
      if (s.aiCheck > 0) {
        s.aiCheck--;
        return { ...move, shoot: false, check: true };
      }
      const bx = s.x + Math.cos(s.facing) * 8;
      const by = s.y + Math.sin(s.facing) * 8;
      const reach = Math.min(Math.hypot(puck.x - bx, puck.y - by), Math.hypot(puck.x - s.x, puck.y - s.y));
      if (reach <= CONTACT.reach * 0.8 && s.aiWait === 0) {
        const wait = v.level?.checkWait ?? AI.checkWait;
        s.aiWait = wait[0] + v.aiRng.int(wait[1]);
        // Now and then he does not let go, and it becomes a hit.
        if (v.aiRng.next() < (v.level?.rough ?? AI.rough)) s.aiCheck = Math.ceil(CONTACT.checkAfter * 60) + 6;
        return { ...move, shoot: false, check: true };
      }
      return { ...move, shoot: false };
    }
    const spot = formationSpot(rink, s, puck, possession, v.offside);
    // Beginners forget where they are meant to be and go where the puck is; the defence a little less.
    const pull = (v.level?.swarm ?? 0) * (s.role === 'LD' || s.role === 'RD' ? 0.5 : 1);
    const early = v.offside && possession === s.team && (puck.y - rink.centerY) * attackDir(s.team) < rink.blueLineOffset;
    if (pull > 0 && !early) [spot.x, spot.y] = [spot.x + (puck.x - spot.x) * pull, spot.y + (puck.y - spot.y) * pull];
    const at = roundNet(rink, s, spot.x, spot.y);
    const go = giveRoom(v, s, drift(v, s, at.x, at.y));
    const beaten = (puck.y - s.y) * attackDir(s.team) < 8;
    const face = watching(v, s, go, possession !== s.team && !beaten);
    const near = Math.hypot(at.x - s.x, at.y - s.y) < AI.stopFor;
    return { ...go, ...(face !== undefined ? { face } : {}), ...(near ? { curl: true } : {}), shoot: false };
  }
}

/** A skater who is pushing and going nowhere (a body or the net in the way) steps around it; a stuck carrier moves the puck. */
function unstick(v: TeamView, s: AiSkater, input: SimInput): SimInput {
  const pushing = input.moveX !== 0 || input.moveY !== 0;
  s.aiStill = pushing && Math.hypot(s.vx, s.vy) < AI.stuckSpeed ? s.aiStill + 1 : 0;
  if (s.aiDodge === 0 && s.aiStill >= AI.stuckTicks) {
    s.aiStill = 0;
    s.aiDodge = AI.dodgeTicks * (v.aiRng.next() < 0.5 ? -1 : 1);
    if (s.hasPuck && s.aiHold === 0) {
      const line = goalLineY(v.rink, attackEnd(s.team));
      const out = (line - s.y) * attackDir(s.team);
      // Near the net: jam it on goal. Otherwise: move it to a teammate.
      if (out > 4 && out < AI.shootRange) {
        s.aiHold = AI.wristTicks;
        s.aiSide = s.x > v.rink.centerX ? -1 : 1;
        return { ...input, shoot: true };
      }
      return { ...input, pass: true };
    }
  }
  if (s.aiDodge !== 0 && pushing && s.aiHold === 0) {
    const side = Math.sign(s.aiDodge);
    s.aiDodge -= side;
    // An eighth of a turn off the way he wants to go.
    const [x, y] = [input.moveX - side * input.moveY, input.moveY + side * input.moveX];
    const { face: _, ...rest } = input;
    return { ...rest, moveX: x * Math.SQRT1_2, moveY: y * Math.SQRT1_2, effort: 1 };
  }
  if (!pushing) s.aiDodge = 0;
  return input;
}

/** Can he see the net? Nobody's legs between him and the middle of it. */
function laneOpen(v: TeamView, s: AiSkater, line: number): boolean {
  const [dx, dy] = [v.rink.centerX - s.x, line - s.y];
  const long = Math.hypot(dx, dy) || 1;
  return !v.skaters.some((o) => {
    if (o === s || o.out) return false;
    const along = ((o.x - s.x) * dx + (o.y - s.y) * dy) / long;
    return along > 6 && along < long - 4 && Math.abs((o.x - s.x) * dy - (o.y - s.y) * dx) / long < AI.laneWidth;
  });
}

/** The computer's puck carrier: skate in, pass if pressured, shoot when in range. */
function carry(v: TeamView, s: AiSkater): SimInput {
  const { rink } = v;
  const dir = attackDir(s.team);
  const line = goalLineY(rink, attackEnd(s.team));
  const out = (line - s.y) * dir;
  const off = s.x - rink.centerX;

  if (s.aiHold > 0) {
    // Winding up. On the last tick the button is let go with a diagonal held toward the chosen corner.
    s.aiHold--;
    if (s.aiHold === 0) {
      s.aiWait = AI.wait;
      // He lets it go at a corner, or (aiSide 0) straight at the net from where he is.
      if (s.aiSide === 0) return { ...toward(s, rink.centerX + (v.aiRng.next() * 2 - 1) * rink.mouthHalfWidth * (v.level?.wild ?? AI.wild), line, 0), shoot: false };
      return { moveX: s.aiSide * Math.SQRT1_2, moveY: dir * Math.SQRT1_2, shoot: false };
    }
    return { ...toward(s, rink.centerX, line - dir * 30, 0), shoot: true };
  }

  // Pulled up: the other man goes sliding by, and then he is off again.
  if (s.aiStop > 0) {
    s.aiStop--;
    if (Math.hypot(s.vx, s.vy) > 30) return { ...STAY, shoot: false, stop: true };
    s.aiStop = 0;
  }
  const pace = Math.hypot(s.vx, s.vy);
  if (v.level && v.level.pullUp > 0 && pace > AI.pullSpeed && out > 45 && v.aiRng.next() < v.level.pullUp) {
    const onHim = v.skaters.some((o) => {
      if (o.out || o.team === s.team) return false;
      const [dx, dy] = [o.x - s.x, o.y - s.y];
      const d = Math.hypot(dx, dy);
      return d < AI.pullRoom && d > 16 && (dx * s.vx + dy * s.vy) / (d * pace) > 0.1 && (o.vx - s.vx) * dx + (o.vy - s.vy) * dy < 0;
    });
    if (onHim) {
      s.aiStop = AI.pullTicks;
      return { ...STAY, shoot: false, stop: true };
    }
  }

  const inRange = out > AI.tooClose && out < AI.shootRange && Math.abs(off) < out * 1.1 + 18;
  if (inRange && s.aiWait === 0 && v.aiRng.next() < (v.level?.shootChance ?? AI.shootChance) * (laneOpen(v, s, line) ? 1 : AI.intoLegs)) {
    const slap = out > AI.slapFrom;
    s.aiHold = slap ? AI.slapTicks[0] + v.aiRng.int(AI.slapTicks[1] - AI.slapTicks[0] + 1) : AI.wristTicks;
    // He picks a side without reading the goalie: a coin toss.
    s.aiSide = v.aiRng.next() < 0.5 ? -1 : 1;
    if (v.aiRng.next() >= AI.pickCorner) s.aiSide = 0;
    // Without aim help a diagonal goes exactly 45 degrees: he only tries it when that line ends between the posts.
    if (s.aiSide !== 0 && Math.abs(off + s.aiSide * out) > rink.mouthHalfWidth - 2) s.aiSide = 0;
    return { ...toward(s, rink.centerX, line - dir * 30, 0), shoot: true };
  }

  if (s.aiWait === 0) {
    const on = v.skaters.filter((o) => !o.out);
    const pressed = on.some((o) => o.team !== s.team && Math.hypot(o.x - s.x, o.y - s.y) < AI.pressure && (o.y - s.y) * dir > -6);
    if (pressed && v.aiRng.next() < (v.level?.passChance ?? AI.passChance)) {
      let mate: AiSkater | null = null;
      for (const m of on) {
        if (m.team !== s.team || m === s) continue;
        if ((m.y - s.y) * dir < -10) continue;
        if (on.some((o) => o.team !== s.team && Math.hypot(o.x - m.x, o.y - m.y) < AI.open)) continue;
        if (!mate || (m.y - mate.y) * dir > 0) mate = m;
      }
      if (mate) {
        s.aiWait = AI.wait;
        return { ...toward(s, mate.x, mate.y, 0), shoot: false, pass: true };
      }
    }
  }

  // Onside: with a teammate still inside the zone and the puck outside it, he holds up short of the blue line.
  if (v.offside) {
    const blue = rink.centerY + dir * rink.blueLineOffset;
    const outside = (s.y - blue) * dir < 0;
    const mateAhead = v.skaters.some((m) => m.team === s.team && m !== s && !m.out && (m.y - blue) * dir > 2);
    if (outside && mateAhead && (blue - s.y) * dir < 30) return { ...toward(s, s.x + (off > 0 ? -40 : 40), blue - dir * 22, 6), shoot: false };
  }

  // Skate in: up his own lane, bending in to the slot on his side as he gets there. In open ice he weaves.
  const far = Math.max(0, Math.min(1, (out - 95) / 80));
  const bend = far * far * (3 - 2 * far);
  const weave = Math.sin((v.tick / 60 / AI.weaveTime + s.index * 0.37) * Math.PI * 2) * AI.weave * bend;
  const tx = rink.centerX + Math.sign(off || 1) * 18 * (1 - bend) + (clamp(off, -75, 75) + weave) * bend;
  const ty = line - dir * (50 + 70 * bend);
  const at = roundNet(rink, s, tx, out > 130 ? Math.min(Math.max(s.y + dir * 70, Math.min(s.y, ty)), Math.max(s.y, ty)) : ty);
  const go = giveRoom(v, s, toward(s, at.x, at.y, 4));
  // Open ice ahead: he turns it on.
  if (v.level && v.level.burst > 0 && v.contact && out > 60 && v.aiRng.next() < v.level.burst && !v.skaters.some((o) => !o.out && o.team !== s.team && Math.abs(o.x - s.x) < 30 && (o.y - s.y) * dir > 0 && (o.y - s.y) * dir < 70)) return { ...go, shoot: false, check: true };
  return { ...go, shoot: false };
}
