/**
 * What the puck does, over many computer games: every place where it moves in a way a real puck could not, and how often.
 * For checking any change to the puck (npx vite-node scripts/measure_puck.ts [games] [level]).
 */
import { GOALIE_INDEX, makePickupRoster } from '../src/dynasty/pickupRoster';
import { goalLineY, netBox } from '../src/match/sim/rink';
import { goalieModsFromRatings, modsFromRatings } from '../src/match/sim/skaterMods';
import { LEVELS, atLevel, skillFromRatings } from '../src/match/sim/skill';
import type { SkillLevel } from '../src/match/sim/skill';
import { SIM_DT, SkatingSim } from '../src/match/sim/skatingSim';
import { FEEL, cloneTuning } from '../src/match/sim/tuning';

const IDLE = { moveX: 0, moveY: 0, shoot: false };
const games = Number(process.argv[2] ?? 20);
const level = (process.argv[3] ?? 'silver') as SkillLevel;
const n: Record<string, number> = {};
const add = (k: string, v = 1): void => void (n[k] = (n[k] ?? 0) + v);
let minutes = 0;
const top: number[] = [];

for (let g = 0; g < games; g++) {
  const sim = new SkatingSim(cloneTuning());
  sim.demo = true;
  sim.setLevel(level);
  sim.setTeams(true, true, 300 + g);
  const l = LEVELS[level];
  const ratings = makePickupRoster(300 + g).map((p, i) => atLevel(p.ratings, i >= 10 ? l.goalieShift : l.shift));
  ratings.slice(0, 10).forEach((r, i) => {
    sim.setSkaterMods(i, modsFromRatings(r));
    sim.setSkaterSkill(i, skillFromRatings(r));
  });
  for (const t of [0, 1] as const) sim.setGoalieMods(t, goalieModsFromRatings(ratings[GOALIE_INDEX[t]] ?? {}));
  const p = sim.puck;
  let was = { ...p };
  let flying = 0;
  let high = 0;
  let inside: number[] = [];
  let caged = false;
  for (let i = 0; i < 60 * 1500 && sim.match?.phase !== 'final'; i++) {
    if (sim.match?.phase === 'intermission') sim.advance();
    const phase = sim.match?.phase;
    const owner = sim.carrier()?.index ?? -1;
    const events = sim.step(IDLE);
    const kinds = events.map((e) => (e.type === 'save' ? `save ${e.kind}` : e.type));
    const now = { ...p };
    if (phase === 'play') minutes += SIM_DT / 60;
    if (phase === 'play' || sim.match?.phase === 'play') {
      const moved = Math.hypot(now.x - was.x, now.y - was.y);
      const could = Math.max(Math.hypot(was.vx, was.vy), Math.hypot(now.vx, now.vy)) * SIM_DT;
      const c = sim.carrier();
      // Turning on the spot swings the blade: allow for a quick pair of hands.
      const slack = now.state === 'carried' && c?.index === owner ? 3 : 1.5;
      if (moved > could + slack) {
        const why = kinds.find((k) => /shot|pass|save|goal|post|crossbar|fumble|poke|pickup|whistle|fall|hit/.test(k)) ?? (now.state === 'carried' && was.state === 'carried' ? 'on the stick' : `${was.state} to ${now.state}`);
        add(`leaps: ${why}`);
        add('leaps, all');
        if (moved > could + 6) add('leaps over 6 px');
      }
      if (Math.abs(now.z - was.z) > 1.8) add(`height snaps: ${kinds.find((k) => /shot|save|goal|whistle/.test(k)) ?? 'other'}`);
      if (was.z > 0 && now.z === 0 && now.state === 'free' && now.vz <= 0 && Math.abs(was.vz) > 27) add('lands dead');
    }
    if (phase === 'play' && kinds.some((k) => k === 'whistle') && Math.hypot(was.vx, was.vy) > 40 && Math.hypot(now.vx, now.vy) < 1 && now.state === 'held') add('stops dead at a whistle');
    if (kinds.includes('goal') && Math.hypot(was.vx, was.vy) > 60 && Math.hypot(now.vx, now.vy) < 1) add('stops dead in the net');
    if (phase === 'play') {
      if (now.state === 'free' && now.z > 0) {
        flying += SIM_DT;
        high = Math.max(high, now.z);
      } else if (flying > 0) {
        add('flights');
        add('flight seconds', flying);
        if (flying > 0.8) add('flights over 0.8 s');
        top.push(high);
        flying = high = 0;
      }
      // Straight through somebody: in one side of him and out of the other as if he were not there.
      if (now.state === 'free') {
        const here = sim.skaters.filter((s) => !s.out && s.down <= 0 && now.z < 18 && Math.hypot(now.x - s.x, now.y - s.y) < FEEL.skaterRadius).map((s) => s.index);
        for (const k of here) {
          if (inside.includes(k) || (sim.skaters[k]?.shotTick ?? -99) > sim.tick - 20 || (sim.skaters[k]?.pickupCooldown ?? 0) > 0.2) continue;
          add(`through a skater, ${now.z > 4 ? 'in the air' : 'on the ice'}, ${Math.hypot(now.vx, now.vy) > 250 ? 'fast' : 'slow'}`);
        }
        inside = here;
      } else inside = [];
      const box = (['top', 'bottom'] as const).find((e) => {
        const b = netBox(sim.rink, e);
        return now.x > b.left && now.x < b.right && now.y > b.top && now.y < b.bottom;
      });
      if (box && now.state === 'carried') {
        add('ticks on a stick inside the net');
        if (!caged) add('carried into the net');
        const line = goalLineY(sim.rink, box);
        const front = box === 'top' ? was.y > line : was.y < line;
        if (!caged && front) add('carried over the goal line, no goal');
      }
      caged = !!box && now.state === 'carried';
    }
    was = now;
  }
}
console.log(`${level}, ${games} games, ${minutes.toFixed(0)} minutes of play. A game:`);
for (const k of Object.keys(n).sort()) console.log(`  ${k.padEnd(48)} ${((n[k] as number) / games).toFixed(2)}`);
top.sort((a, b) => a - b);
console.log(`  how high a flight goes, px (typical, one in ten, highest): ${[0.5, 0.9, 0.999].map((q) => (top[Math.floor(top.length * q)] ?? 0).toFixed(1)).join(', ')}`);
