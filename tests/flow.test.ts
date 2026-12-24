import { describe, expect, it } from 'vitest';
import { quantize8, stickMove } from '../src/match/sim/input';
import { RINK, netBox } from '../src/match/sim/rink';
import { SIM_DT, SkatingSim } from '../src/match/sim/skatingSim';
import type { SimInput } from '../src/match/sim/input';
import { roundNet } from '../src/match/sim/teamAi';
import { cloneTuning } from '../src/match/sim/tuning';
import { CAMERA3D, followCamera } from '../src/match/view3d/camera3d';

const IDLE: SimInput = { moveX: 0, moveY: 0, shoot: false };
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const hold = (x: number, y: number): SimInput => ({ moveX: x, moveY: y, shoot: false });

function alone(): SkatingSim {
  const sim = new SkatingSim(cloneTuning());
  [sim.puck.x, sim.puck.y] = [sim.rink.left + 60, sim.rink.bottom - 60];
  sim.skater.y = sim.rink.centerY + 150;
  return sim;
}

/** Hold something for a while and note which way he was going, how fast, and which way he faced, every step. */
function track(sim: SkatingSim, input: SimInput, seconds: number): { way: number; speed: number; facing: number }[] {
  return Array.from({ length: Math.round(seconds / SIM_DT) }, () => {
    sim.step(input);
    const { vx, vy, facing } = sim.skater;
    return { way: Math.atan2(vy, vx), speed: Math.hypot(vx, vy), facing };
  });
}

describe('flowing skating (Decision 112)', () => {
  it('a turn is a curve: it builds, holds and eases out, he keeps most of his speed, and nothing snaps', () => {
    const sim = alone();
    track(sim, hold(0, -1), 1);
    const path = track(sim, hold(1, 0), 0.9);
    const turns = path.map((p, i) => wrap(p.way - (path[i - 1]?.way ?? -Math.PI / 2)) / SIM_DT);
    // It takes a moment to lean into it, and it never comes round faster than a pair of legs could.
    expect(turns[0]).toBeLessThan(2);
    expect(Math.max(...turns)).toBeGreaterThan(3);
    expect(Math.max(...turns.map(Math.abs))).toBeLessThan(9);
    // Smooth: the turning itself never changes abruptly.
    for (let i = 1; i < turns.length; i++) expect(Math.abs((turns[i] as number) - (turns[i - 1] as number))).toBeLessThan(1.6);
    expect(Math.min(...path.map((p) => p.speed))).toBeGreaterThan(175 * 0.75);
    expect(path[path.length - 1]?.way).toBeCloseTo(0, 1);
    // His body comes round with him, never in one go.
    for (let i = 1; i < path.length; i++) expect(Math.abs(wrap((path[i]?.facing ?? 0) - (path[i - 1]?.facing ?? 0)))).toBeLessThan(0.16);
  });

  it('the faster he goes the wider he turns', () => {
    const width = (runUp: number): number => {
      const sim = alone();
      track(sim, hold(0, -1), runUp);
      const y = sim.skater.y;
      track(sim, hold(1, 0), 1);
      return y - sim.skater.y;
    };
    expect(width(1)).toBeGreaterThan(width(0.25) * 1.5);
  });

  it('coming about is one movement: he digs in, swings round and is away again in about half a second without stopping dead', () => {
    const sim = alone();
    track(sim, hold(0, -1), 1);
    const back = track(sim, hold(0, 1), 0.8);
    expect(Math.min(...back.map((p) => p.speed))).toBeGreaterThan(15);
    const away = back.findIndex((p) => Math.sin(p.way) * p.speed > 100);
    expect(away * SIM_DT).toBeGreaterThan(0.25);
    expect(away * SIM_DT).toBeLessThan(0.65);
  });

  it('let go in a turn, the turn runs out; it does not stop dead', () => {
    const sim = alone();
    track(sim, hold(0, -1), 1);
    const before = track(sim, hold(1, 0), 0.15).pop()?.way ?? 0;
    const after = track(sim, IDLE, 0.6).pop()?.way ?? 0;
    expect(wrap(after - before)).toBeGreaterThan(0.1);
    expect(sim.skater.turn).toBeLessThan(0.2);
  });

  it('a stick goes any way it is pushed, and a light push is an easy pace; keys are still eight ways', () => {
    const r = 0.35;
    const m = stickMove(Math.cos(r), Math.sin(r));
    expect(Math.atan2(m.y, m.x)).toBeCloseTo(r, 6);
    expect(m.effort).toBe(1);
    expect(stickMove(0.4, 0).effort).toBeLessThan(0.7);
    expect(stickMove(0.1, 0.1)).toEqual({ x: 0, y: 0, effort: 0 });
    expect(Math.atan2(quantize8(1, 0.35).y, quantize8(1, 0.35).x)).toBe(0);
    const [easy, hard] = [alone(), alone()];
    track(easy, { ...hold(0, -1), effort: 0.5 }, 1.5);
    track(hard, hold(0, -1), 1.5);
    expect(Math.hypot(easy.skater.vx, easy.skater.vy)).toBeCloseTo(87.5, 1);
    expect(Math.hypot(hard.skater.vx, hard.skater.vy)).toBeCloseTo(175, 1);
  });

  it('nobody plans a path through a net', () => {
    const net = netBox(RINK, 'top');
    const [cy, x] = [(net.top + net.bottom) / 2, RINK.centerX];
    const via = roundNet(RINK, { x: net.left - 40, y: cy }, net.right + 40, cy);
    expect(via.y < net.top || via.y > net.bottom).toBe(true);
    // Out in the open he goes straight there.
    expect(roundNet(RINK, { x, y: RINK.centerY }, x + 50, RINK.centerY + 60)).toEqual({ x: x + 50, y: RINK.centerY + 60 });
  });

  it('the computer skates curves, not ruler lines, and defenders back up facing the play', () => {
    const sim = new SkatingSim(cloneTuning());
    sim.demo = true;
    sim.setLevel('silver');
    sim.setTeams(true, true, 5);
    const n = { going: 0, ruler: 0, backwards: 0 };
    for (let i = 0; i < 60 * 100; i++) {
      sim.step(IDLE);
      if (sim.match?.phase !== 'play') continue;
      for (const s of sim.skaters) {
        const speed = Math.hypot(s.vx, s.vy);
        if (s.out || s.down > 0 || speed < 30) continue;
        n.going++;
        // Chance alone puts 9% this close to one of the eight. Before Decision 112 it was nearly half.
        if (Math.abs(wrap(Math.atan2(s.vy, s.vx) * 8)) / 8 < 0.035) n.ruler++;
        if ((Math.cos(s.facing) * s.vx + Math.sin(s.facing) * s.vy) / speed < -0.6) n.backwards++;
      }
    }
    expect(n.ruler / n.going).toBeLessThan(0.2);
    expect(n.backwards / n.going).toBeGreaterThan(0.01);
    expect(n.backwards / n.going).toBeLessThan(0.3);
  });

  it('after a whistle they skate to their places instead of appearing there', () => {
    const sim = new SkatingSim(cloneTuning());
    sim.demo = true;
    sim.setLevel('silver');
    sim.setTeams(true, true, 11);
    let [lineups, far, all] = [0, 0, 0];
    for (let i = 0; i < 60 * 240 && lineups < 6; i++) {
      const before = sim.skaters.map((s) => ({ x: s.x, y: s.y, out: s.out }));
      const phase = sim.match?.phase;
      sim.step(IDLE);
      if (phase !== 'whistle' || sim.match?.phase !== 'faceoff' || i < 5) continue;
      lineups++;
      sim.skaters.forEach((s, k) => {
        const was = before[k];
        if (!was || was.out || s.out) return;
        all++;
        if (Math.hypot(s.x - was.x, s.y - was.y) > 20) far++;
      });
    }
    expect(lineups).toBeGreaterThan(2);
    expect(far / all).toBeLessThan(0.1);
  });

  it('the camera has weight: it gathers speed, arrives, and does not go past', () => {
    let at = { x: 0, y: 0, zoom: 1 } as ReturnType<typeof followCamera>;
    const seen = [0];
    for (let i = 0; i < 180; i++) seen.push((at = followCamera(at, { x: 100, y: 0, zoom: 1 }, SIM_DT)).x);
    const step = (i: number): number => (seen[i + 1] as number) - (seen[i] as number);
    expect(step(0)).toBeLessThan(step(6));
    expect(Math.max(...seen)).toBeLessThanOrEqual(100);
    expect(seen[180]).toBeCloseTo(100, 1);
    // The same whatever the frame rate.
    let slow = { x: 0, y: 0, zoom: 1 } as ReturnType<typeof followCamera>;
    for (let i = 0; i < 15; i++) slow = followCamera(slow, { x: 100, y: 0, zoom: 1 }, SIM_DT * 4);
    expect(slow.x).toBeCloseTo(seen[60] as number, 5);
    expect(CAMERA3D.stroll).toBeGreaterThan(CAMERA3D.follow);
  });
});
