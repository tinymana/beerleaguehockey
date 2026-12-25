/**
 * How the puck itself moves when nobody is telling it to: through the air, onto the ice, onto a blade, off somebody's
 * legs, into the netting (creative director, Dec 24: "The puck is behaving weird"). One rule above all: it never jumps.
 * Wherever it is going, it goes there. Pure rules, no rendering; every number is data (`PUCK` in tuning.ts).
 */
import type { RinkEnd, RinkGeometry } from './rink';
import { collideWithBoards, goalLineY } from './rink';
import { FEEL, PUCK, SHOOT } from './tuning';

export interface Flying {
  x: number;
  y: number;
  vx: number;
  vy: number;
  /** Height above the ice, and how fast it is climbing. */
  z: number;
  vz: number;
}

/** Up, over and down. It comes down on the ice with a small skip or two, not dead. */
export function fly(p: Flying, dt: number, bounce: number = PUCK.bounce): void {
  if (p.z <= 0 && p.vz <= 0) return;
  p.z += p.vz * dt - 0.5 * SHOOT.gravity * dt * dt;
  p.vz -= SHOOT.gravity * dt;
  if (p.z > 0) return;
  p.z = 0;
  const up = -p.vz * bounce;
  if (up < PUCK.skip) {
    p.vz = 0;
    return;
  }
  p.vz = up;
  p.vx *= PUCK.landKeep;
  p.vy *= PUCK.landKeep;
}

/** Off the boards: they take most of a hard one, it rubs along them, and out of the air it drops. Returns how hard it hit, or 0. */
export function offBoards(p: Flying, rink: RinkGeometry, lively: number): number {
  const [inX, inY] = [p.vx, p.vy];
  const into = collideWithBoards(p, FEEL.puckRadius, 0, rink);
  if (into <= 0) return 0;
  // What the boards stopped is what it had into them; what is left runs along them.
  const [nx, ny] = [(inX - p.vx) / into, (inY - p.vy) / into];
  const back = into * lively * (1 - (1 - PUCK.hardShare) * Math.min(1, into / PUCK.hardSpeed));
  const along = Math.hypot(p.vx, p.vy);
  const keep = along > 0 ? Math.max(0, 1 - (PUCK.rub * (into + back)) / along) : 0;
  p.vx = p.vx * keep - nx * back;
  p.vy = p.vy * keep - ny * back;
  if (p.z > 0) p.vz = Math.min(p.vz, 0) + Math.max(0, p.vz) * PUCK.offGlass;
  return into;
}

/** What is left of the way from the blade to the puck he has just got hold of, a moment later: he draws it in. */
export function gather(from: { x: number; y: number }, dt: number): { x: number; y: number } {
  const d = Math.hypot(from.x, from.y);
  const left = Math.min(d * Math.exp(-PUCK.gather * dt), d - PUCK.gatherLeast * dt);
  return left <= 0.05 ? { x: 0, y: 0 } : { x: (from.x / d) * left, y: (from.y / d) * left };
}

/**
 * Does the puck, going from where it was to where it is, run into a man standing at `at`? If so it comes off him: most of
 * its speed is gone if it hit him square, little of it if it only brushed him. Returns how hard it hit, or 0.
 */
export function offLegs(p: Flying, wasX: number, wasY: number, at: { x: number; y: number; vx: number; vy: number }, radius: number, dt: number): number {
  // Seen from him, since he is moving too: where it came from, and how far it came.
  const [mx, my] = [at.vx * dt, at.vy * dt];
  const [dx, dy] = [p.x - wasX - mx, p.y - wasY - my];
  const long = dx * dx + dy * dy;
  if (long === 0) return 0;
  const [fx, fy] = [wasX - at.x + mx, wasY - at.y + my];
  // Already in among his skates: let it out again rather than bounce it about in there.
  if (fx * fx + fy * fy < radius * radius) return 0;
  const b = fx * dx + fy * dy;
  const gap = b * b - long * (fx * fx + fy * fy - radius * radius);
  if (!(gap > 0)) return 0;
  const t = (-b - Math.sqrt(gap)) / long;
  if (t < 0 || t > 1) return 0;
  const [nx, ny] = [(fx + dx * t) / radius, (fy + dy * t) / radius];
  [p.x, p.y] = [at.x + nx * radius, at.y + ny * radius];
  const [rx, ry] = [p.vx - at.vx, p.vy - at.vy];
  const into = -(rx * nx + ry * ny);
  if (into <= 0) return 0;
  const [tx, ty] = [rx + nx * into, ry + ny * into];
  p.vx = at.vx + tx * PUCK.graze + nx * into * PUCK.offLegs;
  p.vy = at.vy + ty * PUCK.graze + ny * into * PUCK.offLegs;
  p.vz = p.z > 1 ? Math.min(0, p.vz) * 0.4 : Math.min(PUCK.popMost, into * PUCK.pop);
  return into;
}

/** In the net: it hits the twine, the twine gives, and it drops to the ice and lies there. */
export function inNetting(p: Flying, rink: RinkGeometry, end: RinkEnd, dt: number): void {
  const away = end === 'top' ? -1 : 1;
  const line = goalLineY(rink, end);
  fly(p, dt, 0.12);
  const drag = Math.exp(-(p.z > 0 ? 1 : PUCK.netFriction) * dt);
  p.vx *= drag;
  p.vy *= drag;
  if (Math.hypot(p.vx, p.vy) < 2) p.vx = p.vy = 0;
  p.x += p.vx * dt;
  let deep = (p.y - line) * away + p.vy * away * dt;
  const back = rink.netDepth - FEEL.puckRadius;
  if (deep > back) {
    deep = back;
    if (p.vy * away > 0) p.vy *= -PUCK.twine;
    p.vx *= 0.35;
  } else if (deep < FEEL.puckRadius) {
    // It is in: it does not roll back out.
    deep = FEEL.puckRadius;
    if (p.vy * away < 0) p.vy = 0;
  }
  p.y = line + away * deep;
  const side = rink.mouthHalfWidth - FEEL.puckRadius;
  const off = p.x - rink.centerX;
  if (Math.abs(off) > side) {
    p.x = rink.centerX + Math.sign(off) * side;
    if (p.vx * off > 0) p.vx *= -PUCK.twine;
  }
  // The roof slopes down to the back bar.
  const roof = rink.netFrontHeight + (rink.netBackHeight - rink.netFrontHeight) * (deep / rink.netDepth) - SHOOT.barThickness;
  if (p.z > roof) {
    p.z = roof;
    p.vz = Math.min(0, p.vz);
  }
}
