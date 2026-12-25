import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { Sharpness } from '../src/app/rinkCanvas';
import { RINK } from '../src/match/sim/rink';
import { HEADS } from '../src/match/view3d/figure';
import { CAMERA3D, acrossFor, cameraAim } from '../src/match/view3d/camera3d';
import { MODEL_FILES, joinGroups, readModel, unpack } from '../src/match/view3d/model';

const load = (name: string): ReturnType<typeof readModel> => readModel(unpack(JSON.parse(readFileSync(`public/assets/rink3d/${name}.json`, 'utf8')) as { data: string }));

describe('the sculpted figures (Decision 111)', () => {
  it('every file reads: points in range, triangles that exist, bones that exist, weights that add up', () => {
    for (const name of MODEL_FILES) {
      const m = load(name);
      expect(m.groups.length, name).toBeGreaterThan(0);
      for (const g of m.groups) {
        const n = g.material.length;
        expect(g.index.length % 3, name).toBe(0);
        expect(Array.from(g.index).reduce((a, b) => Math.max(a, b), 0), name).toBeLessThan(n);
        expect(g.material.reduce((a, b) => Math.max(a, b), 0), name).toBeLessThan(m.mats.length);
        // Fans and the machine are stiff: one piece, nothing to hang on.
        for (let i = 0; i < n && m.bones.length > 1; i++) {
          let sum = 0;
          for (let k = 0; k < 4; k++) {
            const w = g.weights[i * 4 + k] as number;
            sum += w;
            if (w > 0 && (g.bones[i * 4 + k] as number) >= m.bones.length) throw new Error(`${name}: point ${i} hangs on a bone that is not there`);
          }
          if (sum !== 255) throw new Error(`${name}: point ${i} is held by ${sum}, not 255`);
        }
      }
    }
  });

  it('nothing is longer than its file can say: the ice machine keeps its tail behind it', () => {
    const g = joinGroups(load('machine'), load('machine').groups.map((x) => x.name));
    let [front, back] = [-Infinity, Infinity];
    for (let i = 2; i < g.position.length; i += 3) {
      front = Math.max(front, g.position[i] as number);
      back = Math.min(back, g.position[i] as number);
    }
    // About fourteen feet, at four units a foot. Wrapped round, it would be 64 long.
    expect(front - back).toBeGreaterThan(40);
    expect(front - back).toBeLessThan(62);
  });

  it('a player is worth looking at, and his plain copy is worth a phone\'s while', () => {
    for (const name of ['skater', 'goalie', 'referee'] as const) {
      const tris = (n: string): number => load(n).groups.reduce((a, g) => a + g.index.length / 3, 0);
      expect(tris(name)).toBeGreaterThan(25000);
      expect(tris(`${name}_lo`)).toBeLessThan(tris(name) / 2);
    }
  });
});

describe('who the figures are (Decision 116)', () => {
  it('six heads with a beard for each, two heads of hair, and nobody on the ice without a face', () => {
    for (const copy of ['', '_lo']) {
      const groups = (n: string): string[] => load(n + copy).groups.map((g) => g.name);
      const skater = groups('skater');
      for (let i = 0; i < HEADS; i++) expect(skater).toEqual(expect.arrayContaining([`face${i}`, `beard${i}`]));
      for (const name of ['skater', 'goalie', 'referee']) {
        const has = groups(name);
        expect(has, name).toEqual(expect.arrayContaining(['body', 'hair', 'flow', 'helmet']));
        // Every face a figure has comes with its beard.
        const faces = has.filter((g) => g.startsWith('face'));
        expect(faces.length, name).toBeGreaterThan(0);
        for (const f of faces) expect(has, name).toContain(f.replace('face', 'beard'));
      }
    }
  });
});

describe('the picture in any shape of window (Decision 111)', () => {
  it('a narrow picture sees less ice across, and moves across to make up for it', () => {
    expect(acrossFor(0.9)).toBeLessThan(acrossFor(1.5));
    expect(acrossFor(1.5)).toBeCloseTo(CAMERA3D.across);
    for (const aspect of [0.6, 0.9, 1.5, 2.2]) {
      const aim = cameraAim(RINK, { x: RINK.right - 20, y: RINK.centerY, vy: 0 }, 0, aspect);
      // The puck in the corner is always in the picture.
      expect(aim.x + acrossFor(aspect) / 2).toBeGreaterThan(RINK.right - 20);
    }
  });
});

describe('a computer the rink is too much for (Decision 111)', () => {
  const run = (s: Sharpness, ms: number, frames: number, from = 0): number => {
    let t = from;
    for (let i = 0; i < frames; i++) s.note((t += ms));
    return t;
  };

  it('a fast one is left alone, even when its tab was away', () => {
    const s = new Sharpness();
    const t = run(s, 16, 600, 1);
    s.note(t + 60000);
    run(s, 16, 600, t + 60000);
    expect(s.struggling).toBe(false);
  });

  it('a slow one softens first, then asks for the plain rink; a very slow one gets there in seconds', () => {
    const slow = new Sharpness();
    run(slow, 40, 60, 1);
    expect(slow.struggling).toBe(false);
    run(slow, 40, 200, 2401);
    expect(slow.struggling).toBe(true);
    const crawling = new Sharpness();
    run(crawling, 500, 12, 1);
    expect(crawling.struggling).toBe(true);
  });
});
