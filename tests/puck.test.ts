import { describe, expect, it } from 'vitest';
import { GOALIE_INDEX, makePickupRoster } from '../src/dynasty/pickupRoster';
import { fly, gather, inNetting, offBoards, offLegs } from '../src/match/sim/puck';
import { RINK, goalLineY, netBox } from '../src/match/sim/rink';
import { goalieModsFromRatings, modsFromRatings } from '../src/match/sim/skaterMods';
import { SIM_DT, SkatingSim } from '../src/match/sim/skatingSim';
import type { SimEvent, Skater } from '../src/match/sim/skatingSim';
import { FEEL, PUCK, SHOOT, cloneTuning } from '../src/match/sim/tuning';

const IDLE = { moveX: 0, moveY: 0, shoot: false };
const line = goalLineY(RINK, 'top');

function game(seed = 5): SkatingSim {
  const sim = new SkatingSim(cloneTuning());
  sim.demo = true;
  sim.setLevel('silver');
  sim.setTeams(true, true, seed);
  const r = makePickupRoster(seed).map((p) => p.ratings);
  r.slice(0, 10).forEach((q, i) => sim.setSkaterMods(i, modsFromRatings(q)));
  for (const t of [0, 1] as const) sim.setGoalieMods(t, goalieModsFromRatings(r[GOALIE_INDEX[t]] ?? {}));
  return sim;
}

/** A game under way with only one skater near the puck. */
function alone(): { sim: SkatingSim; s: Skater } {
  const sim = game();
  for (let i = 0; i < 900 && sim.match?.phase !== 'play'; i++) sim.step(IDLE);
  sim.skaters.forEach((k, i) => {
    k.hasPuck = false;
    if (i > 0) [k.out, k.x] = [true, -200];
  });
  const s = sim.skaters[0] as Skater;
  Object.assign(s, { x: RINK.centerX, y: RINK.centerY - 150, vx: 0, vy: 0, facing: -Math.PI / 2, pickupCooldown: 0 });
  sim.puck.state = 'free';
  return { sim, s };
}

describe('the puck never jumps (Decision 117)', () => {
  it('through whole games it only ever moves as far as something could have moved it', () => {
    let worst = 0;
    let far = 0;
    for (const seed of [11, 12, 13]) {
      const sim = game(seed);
      let was = { ...sim.puck };
      for (let i = 0; i < 60 * 600 && sim.match?.phase !== 'final'; i++) {
        if (sim.match?.phase === 'intermission') sim.advance();
        const before = sim.match?.phase;
        sim.step(IDLE);
        const p = sim.puck;
        if (before === 'play' || before === 'whistle') {
          if (sim.match?.phase === 'play' || sim.match?.phase === 'whistle') {
            const could = Math.max(Math.hypot(was.vx, was.vy), Math.hypot(p.vx, p.vy)) * SIM_DT;
            const over = Math.hypot(p.x - was.x, p.y - was.y) - could;
            worst = Math.max(worst, over);
            if (over > 6) far++;
          }
        }
        was = { ...p };
      }
    }
    // A hard turn swings the blade a few pixels in a step. Before this it was over 150 jumps of more than 6 px a game.
    expect(far).toBeLessThan(9);
    expect(worst).toBeLessThan(16);
  }, 60000);

  it('a puck gathered off his skates is drawn in to the blade over a few steps', () => {
    const { sim, s } = alone();
    Object.assign(sim.puck, { x: s.x + 5, y: s.y + 3, vx: 0, vy: 0, z: 0, vz: 0 });
    let steps = 0;
    let most = 0;
    let was = { ...sim.puck };
    for (let i = 0; i < 40; i++) {
      sim.step(IDLE);
      if (!s.hasPuck) continue;
      steps++;
      most = Math.max(most, Math.hypot(sim.puck.x - was.x, sim.puck.y - was.y));
      was = { ...sim.puck };
      if (Math.hypot(sim.offBlade.x, sim.offBlade.y) < 0.5) break;
    }
    expect(steps).toBeGreaterThan(5);
    expect(steps).toBeLessThan(25);
    expect(most).toBeLessThan(6);
  });

  it('draws in what is left of the way, and arrives', () => {
    let at = { x: 12, y: -9 };
    let n = 0;
    while ((at.x !== 0 || at.y !== 0) && n < 100) {
      const next = gather(at, SIM_DT);
      expect(Math.hypot(next.x, next.y)).toBeLessThan(Math.hypot(at.x, at.y));
      at = next;
      n++;
    }
    expect(n * SIM_DT).toBeLessThan(0.35);
  });
});

describe('the puck in the air', () => {
  it('comes down with a skip, not dead, and then lies flat', () => {
    const p = { x: 0, y: 0, vx: 100, vy: 0, z: 0, vz: SHOOT.wristLift };
    let landings = 0;
    let second = 0;
    let time = 0;
    for (let i = 0; i < 300; i++) {
      const up = p.z > 0;
      fly(p, SIM_DT);
      if (p.z > 0 || p.vz > 0) time += SIM_DT;
      if (up && p.z === 0) landings++;
      if (landings === 1) second = Math.max(second, p.z);
    }
    expect(landings).toBeGreaterThan(1);
    expect(second).toBeGreaterThan(1);
    expect(second).toBeLessThan(5);
    expect(p.z).toBe(0);
    expect(p.vz).toBe(0);
    // It used to float for a second and a half.
    expect(time).toBeLessThan(1.6);
  });
});

describe('the puck and the boards', () => {
  const into = (speed: number) => {
    const p = { x: RINK.right, y: RINK.centerY, vx: speed, vy: 0, z: 0, vz: 0 };
    offBoards(p, RINK, 0.42);
    return -p.vx / speed;
  };

  it('take more out of a hard one than a soft one, and never throw it back hard', () => {
    expect(into(80)).toBeGreaterThan(0.36);
    expect(into(500)).toBeLessThan(0.24);
    expect(into(500) * 500).toBeLessThan(120);
  });

  it('a hard shot wide of the net stays down there: it does not come back out past the blue line', () => {
    const { sim, s } = alone();
    s.out = true;
    s.x = -200;
    sim.setGoalies(false);
    Object.assign(sim.puck, { x: RINK.centerX + 60, y: line + 150, vx: 0, vy: -540, z: 0, vz: 0 });
    let hit = false;
    let back = 0;
    for (let i = 0; i < 60 * 6; i++) {
      hit = sim.step(IDLE).some((e) => e.type === 'boards') || hit;
      if (hit) back = Math.max(back, sim.puck.y);
    }
    expect(hit).toBe(true);
    expect(back).toBeLessThan(RINK.centerY - RINK.blueLineOffset - 40);
  });

  it('still rims round a corner', () => {
    const p = { x: RINK.right - FEEL.puckRadius, y: RINK.top + RINK.cornerRadius + 20, vx: 0, vy: -400, z: 0, vz: 0 };
    for (let i = 0; i < 60; i++) {
      p.x += p.vx * SIM_DT;
      p.y += p.vy * SIM_DT;
      offBoards(p, RINK, 0.42);
    }
    expect(p.y).toBeLessThan(RINK.top + 40);
    expect(p.vx).toBeLessThan(-240);
  });

  it('dies in the outside of the net', () => {
    const { sim, s } = alone();
    s.out = true;
    s.x = -200;
    Object.assign(sim.puck, { x: RINK.centerX, y: RINK.top + 6, vx: 0, vy: 300, z: 0, vz: 0 });
    for (let i = 0; i < 20; i++) sim.step(IDLE);
    expect(Math.hypot(sim.puck.vx, sim.puck.vy)).toBeLessThan(40);
  });
});

describe('the puck and people', () => {
  const man = { x: 100, y: 100, vx: 0, vy: 0 };

  it('comes back off a man it hits square, glances off one it brushes, and misses one it misses', () => {
    const square = { x: 100, y: 96, vx: 0, vy: 500, z: 0, vz: 0 };
    expect(offLegs(square, 100, 88, man, 5, SIM_DT)).toBeGreaterThan(400);
    expect(square.vy).toBeLessThan(0);
    expect(Math.hypot(square.vx, square.vy)).toBeLessThan(200);
    expect(Math.hypot(square.x - man.x, square.y - man.y)).toBeCloseTo(5, 5);
    const glance = { x: 104.6, y: 100, vx: 0, vy: 500, z: 0, vz: 0 };
    expect(offLegs(glance, 104.6, 91.7, man, 5, SIM_DT)).toBeGreaterThan(0);
    expect(glance.vy).toBeGreaterThan(150);
    expect(glance.vx).toBeGreaterThan(0);
    const wide = { x: 107, y: 100, vx: 0, vy: 500, z: 0, vz: 0 };
    expect(offLegs(wide, 107, 91.7, man, 5, SIM_DT)).toBe(0);
    expect(wide.vy).toBe(500);
  });

  it('a hard shot does not go through a defender standing in front of it', () => {
    const { sim } = alone();
    const d = sim.skaters[5] as Skater;
    Object.assign(d, { out: false, x: RINK.centerX, y: RINK.centerY + 20, vx: 0, vy: 0, facing: Math.PI / 2, pickupCooldown: 0 });
    Object.assign(sim.puck, { x: RINK.centerX, y: RINK.centerY + 70, vx: 0, vy: -540, z: 0, vz: 0 });
    const events: SimEvent[] = [];
    for (let i = 0; i < 12; i++) events.push(...sim.step(IDLE));
    expect(events.some((e) => e.type === 'block' && e.skater === 5)).toBe(true);
    expect(sim.puck.y).toBeGreaterThan(d.y - 4);
  });
});

describe('the puck and the net', () => {
  it('a goal goes on into the back of the net, drops, and stays in', () => {
    const p = { x: RINK.centerX + 4, y: line - 1, vx: 60, vy: -480, z: 14, vz: 10 };
    let deepest = 0;
    for (let i = 0; i < 180; i++) {
      inNetting(p, RINK, 'top', SIM_DT);
      deepest = Math.max(deepest, line - p.y);
      expect(p.y).toBeLessThan(line);
      expect(p.y).toBeGreaterThan(line - RINK.netDepth);
      expect(Math.abs(p.x - RINK.centerX)).toBeLessThanOrEqual(RINK.mouthHalfWidth);
    }
    expect(deepest).toBeCloseTo(RINK.netDepth - FEEL.puckRadius, 5);
    expect([p.vx, p.vy, p.z]).toEqual([0, 0, 0]);
  });

  it('carried over the line past the goalie it is a goal; it cannot be pulled through the netting from behind', () => {
    const front = alone();
    const g = front.sim.goalies.find((k) => k.end === 'top');
    if (!g) throw new Error('no goalie');
    g.x = RINK.centerX - 12;
    Object.assign(front.s, { x: RINK.centerX + 11, y: line + 12, hasPuck: true, possessTick: 0 });
    front.sim.puck.state = 'carried';
    [front.sim.puck.x, front.sim.puck.y] = [front.s.x, front.s.y - FEEL.stickReach];
    const shots = front.sim.match?.stats[0].shots ?? 0;
    const events: SimEvent[] = [];
    for (let i = 0; i < 30 && !events.some((e) => e.type === 'goal'); i++) {
      Object.assign(front.s, { x: RINK.centerX + 11, vx: 0, vy: -70, facing: -Math.PI / 2 });
      g.x = RINK.centerX - 12;
      events.push(...front.sim.step(IDLE));
    }
    expect(events.some((e) => e.type === 'goal')).toBe(true);
    expect(front.sim.score[0]).toBe(1);
    expect(front.sim.match?.stats[0].shots).toBeGreaterThan(shots);

    const back = alone();
    const box = netBox(RINK, 'top');
    Object.assign(back.s, { x: RINK.centerX, y: box.top - 8, facing: Math.PI / 2, hasPuck: true, possessTick: 0 });
    back.sim.puck.state = 'carried';
    [back.sim.puck.x, back.sim.puck.y] = [back.s.x, box.top - 3];
    for (let i = 0; i < 60; i++) {
      const p = back.sim.puck;
      back.sim.step(IDLE);
      expect(p.x > box.left && p.x < box.right && p.y > box.top && p.y < box.bottom).toBe(false);
    }
  });
});

describe('the puck after a whistle', () => {
  it('runs out along the ice instead of stopping dead', () => {
    const { sim } = alone();
    Object.assign(sim.puck, { state: 'held', x: RINK.centerX, y: RINK.centerY, vx: 200, vy: 0, z: 0, vz: 0 });
    // A held puck nobody has is a dead one: the whistle goes on the next step.
    sim.step(IDLE);
    expect(sim.match?.phase).toBe('whistle');
    for (let i = 0; i < 20; i++) sim.step(IDLE);
    expect(sim.puck.x).toBeGreaterThan(RINK.centerX + 30);
    expect(Math.hypot(sim.puck.vx, sim.puck.vy)).toBeLessThan(170);
  });

  it('is dropped at a faceoff from the referee’s hand, not put there', () => {
    const sim = game(3);
    let height = 0;
    for (let i = 0; i < 900 && sim.match?.phase !== 'play'; i++) {
      const e = sim.step(IDLE);
      if (e.some((x) => x.type === 'drop')) height = sim.puck.z;
    }
    expect(height).toBeGreaterThan(PUCK.dropFrom * 0.8);
  });
});

describe('a stick check on a man who has only just got the puck', () => {
  it('is nothing at all, not a trip', () => {
    const { sim, s } = alone();
    const o = sim.skaters[5] as Skater;
    Object.assign(o, { out: false, x: s.x + 1, y: s.y + 10, vx: 0, vy: 0, facing: -Math.PI / 2, checkCooldown: 0, checkHeld: true, checkTime: 0.05, pickupCooldown: 1 });
    Object.assign(s, { hasPuck: true, possessTick: sim.tick });
    sim.puck.state = 'carried';
    const slow = Math.hypot(s.vx, s.vy);
    const events: SimEvent[] = [];
    for (let i = 0; i < 6; i++) events.push(...sim.step(IDLE));
    expect(events.some((e) => e.type === 'call' || e.type === 'poke')).toBe(false);
    expect(Math.hypot(s.vx, s.vy)).toBeGreaterThanOrEqual(slow);
  });
});
