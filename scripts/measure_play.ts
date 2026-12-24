/**
 * Computer against computer, many games: what a game comes to, and how people move in it. For reporting measured
 * rates with a change to the ice (npx vite-node scripts/measure_play.ts [games] [levels]).
 */
import { Rng } from '../src/core/rng';
import { GOALIE_INDEX, makePickupRoster } from '../src/dynasty/pickupRoster';
import { goalieModsFromRatings, modsFromRatings } from '../src/match/sim/skaterMods';
import { LEVELS, atLevel, skillFromRatings, turnout } from '../src/match/sim/skill';
import type { SkillLevel } from '../src/match/sim/skill';
import { SIM_DT, SkatingSim } from '../src/match/sim/skatingSim';
import { cloneTuning } from '../src/match/sim/tuning';

const IDLE = { moveX: 0, moveY: 0, shoot: false };
const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));
const games = Number(process.argv[2] ?? 12);
const levels = (process.argv[3]?.split(',') ?? ['bronze', 'silver', 'gold']) as SkillLevel[];

for (const level of levels) {
  const n: Record<string, number> = {};
  const add = (k: string, v = 1): void => void (n[k] = (n[k] ?? 0) + v);
  const move = { ticks: 0, still: 0, going: 0, ruler: 0, curving: 0, snap: 0, speed: 0, stops: 0, turn: 0 };
  let home = 0;
  for (let g = 0; g < games; g++) {
    const sim = new SkatingSim(cloneTuning());
    sim.demo = true;
    sim.setLevel(level);
    sim.setTeams(true, true, 300 + g);
    const l = LEVELS[level];
    const rng = new Rng(300 + g).fork('turnout');
    const off = [...turnout(5, l.mismatch, rng), ...turnout(5, l.mismatch, rng)];
    const ratings = makePickupRoster(300 + g).map((p, i) => atLevel(p.ratings, i >= 10 ? l.goalieShift : l.shift + (off[i] ?? 0)));
    ratings.slice(0, 10).forEach((r, i) => {
      sim.setSkaterMods(i, modsFromRatings(r));
      sim.setSkaterSkill(i, skillFromRatings(r));
    });
    for (const t of [0, 1] as const) sim.setGoalieMods(t, goalieModsFromRatings(ratings[GOALIE_INDEX[t]] ?? {}));
    const last = sim.skaters.map(() => ({ way: NaN, slow: true }));
    for (let i = 0; i < 60 * 1500 && sim.match?.phase !== 'final'; i++) {
      if (sim.match?.phase === 'intermission') sim.advance();
      for (const e of sim.step(IDLE)) {
        if (e.type === 'whistle') add(`whistle:${e.reason}`);
        else if (e.type === 'save') add('save');
        else add(e.type === 'hit' && e.clean ? 'collision' : e.type);
      }
      if (sim.match?.phase !== 'play') {
        last.forEach((q) => (q.way = NaN));
        continue;
      }
      sim.skaters.forEach((s, k) => {
        const q = last[k];
        if (!q || s.out || s.toBox || s.down > 0) return;
        const v = Math.hypot(s.vx, s.vy);
        move.ticks++;
        move.speed += v;
        if (v < 15) {
          move.still++;
          if (!q.slow) move.stops++;
          q.slow = true;
          q.way = NaN;
          return;
        }
        if (v > 60) q.slow = false;
        const way = Math.atan2(s.vy, s.vx);
        move.going++;
        const eighth = Math.abs(wrap(way * 8)) / 8;
        if (eighth < 0.035) move.ruler++;
        if (!Number.isNaN(q.way)) {
          const turn = Math.abs(wrap(way - q.way)) / SIM_DT;
          move.turn += turn;
          if (turn > 0.35 && turn < 8) move.curving++;
          if (turn > 14) move.snap++;
        }
        q.way = way;
      });
    }
    home += (sim.score[0] ?? 0) > (sim.score[1] ?? 0) ? 1 : 0;
  }
  const pct = (a: number, b: number): string => `${((100 * a) / b).toFixed(1)}%`;
  const mean = (k: string): string => ((n[k] ?? 0) / games).toFixed(1);
  console.log(`\n${level}, ${games} games, a game: goals ${mean('goal')} shots ${mean('shot')} saves ${mean('save')} passes ${mean('pass')} falls ${mean('fall')} wobbles ${mean('wobble')} fumbles ${mean('fumble')} collisions ${mean('collision')} hits ${mean('hit')} bursts ${mean('burst')} hockey stops ${mean('stop')} home wins ${home}`);
  console.log('  ' + Object.keys(n).filter((k) => k.startsWith('whistle')).sort().map((k) => `${k.slice(8)} ${mean(k)}`).join('  '));
  console.log(`  moving: on one of the eight lines ${pct(move.ruler, move.going)} (chance alone 8.9%), curving ${pct(move.curving, move.going)}, snapped round ${pct(move.snap, move.going)}, standing ${pct(move.still, move.ticks)}, stops a skater a minute ${((move.stops * 3600) / move.ticks).toFixed(1)}, mean speed ${(move.speed / move.ticks).toFixed(0)}`);
}
