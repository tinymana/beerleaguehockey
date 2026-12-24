/**
 * The 2.5D view of a game (Decision 108): a 3D rink and 3D people seen from the 16-bit games' camera, drawn from the
 * same flat simulation as the overhead view. It reads the simulation and never writes to it. The scene that owns it
 * keeps the clock, the input and every word on the screen.
 */
import * as THREE from 'three';
import { lerp, rotateToward } from '../../core/math';
import { dropSpot } from '../sim/referee';
import { SIM_DT } from '../sim/skatingSim';
import type { SimEvent, SkatingSim, Skater } from '../sim/skatingSim';
import { attackEnd } from '../sim/teamAi';
import { Arena3D, GATE } from './arena3d';
import { Resurfacer } from './resurfacer';
import { CAMERA3D, cameraAim, cameraDistance, followCamera } from './camera3d';
import type { CameraState } from './camera3d';
import { Effects } from './effects';
import { Figure } from './figure';
import { kitsFor, mismatched } from './kits';
import { goalieKeys, refereeKeys, skaterKeys } from './pose';
import type { GoalieLook } from './pose';

/** The figures are modelled a touch larger than the rink's own 32 px player and shown at this scale. */
const SCALE = 1.08;

export interface Player3D { number: number; hand: 1 | -1 }

export interface Setup3D {
  sim: SkatingSim;
  colours: readonly [number, number];
  /** Roster places: ten skaters, then the two goalies. */
  players: readonly Player3D[];
  crest: CanvasImageSource | null;
  /** Chance that each piece of a skater's gear is not his team's: high in bronze, none in gold. */
  oddGear: number;
  /** A phone: fewer people in the stands, no reflections or cast shadows. */
  light: boolean;
}

export interface Frame3D {
  alpha: number;
  dt: number;
  prev: readonly { x: number; y: number }[];
  prevPuck: { x: number; y: number };
  poses: readonly { pose: GoalieLook['pose']; time: number }[];
  /** The teammate a pass would go to, or -1. */
  mate: number;
  lead: number;
  /** The team that is celebrating a goal, or -1. */
  celebrating: 0 | 1 | -1;
}

interface Actor {
  figure: Figure;
  yaw: number;
  lean: number;
  /** Seconds since his last pass, and whether this fall was a hit. */
  passed: number;
  hit: boolean;
  wasX: number;
  wasZ: number;
  spray: number;
}

const SKINS = [0xf0c8a0, 0xd9a577, 0xf5d6b8, 0xa8714a, 0xe8b88e, 0x7a4c32];
const HAIR = [0x3a2616, 0x7a4b22, 0x1c1815, 0xb8803a, 0x8a8a8a, 0x9c3f1c];

let shared: THREE.WebGLRenderer | null = null;

/** One renderer for the life of the page: browsers only allow a few. Null where 3D is not available. */
function renderer(canvas: HTMLCanvasElement): THREE.WebGLRenderer | null {
  if (shared && shared.domElement === canvas) return shared;
  try {
    shared = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
    shared.shadowMap.enabled = true;
    shared.shadowMap.type = THREE.PCFShadowMap;
    return shared;
  } catch {
    return null;
  }
}

export class Rink3D {
  private readonly scene = new THREE.Scene();
  private readonly lens = new THREE.PerspectiveCamera(CAMERA3D.fov, 1.5, 40, 2600);
  private readonly sun = new THREE.DirectionalLight(0xffffff, 1.55);
  private readonly arena: Arena3D;
  private readonly effects: Effects;
  private readonly actors: Actor[] = [];
  private readonly goalies: { figure: Figure; k: number; side: 1 | -1; yaw: number }[] = [];
  private readonly referee: Figure;
  private refYaw = 0;
  private readonly puck: THREE.Mesh;
  private readonly puckDot: THREE.Mesh;
  private readonly trail: THREE.Line<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  private readonly trailAt: { x: number; y: number; z: number }[] = [];
  private readonly you: THREE.Mesh;
  private readonly mate: THREE.Mesh;
  private readonly blobs: THREE.InstancedMesh;
  private readonly machine: Resurfacer;
  private readonly junk: { dispose(): void }[] = [];
  private view: CameraState;
  private time = 0;
  private kick = 0;
  private wasBreak = false;
  /** The machine is back in its garage. */
  private done = false;
  private readonly sim: SkatingSim;

  static create(canvas: HTMLCanvasElement, setup: Setup3D): Rink3D | null {
    const r = renderer(canvas);
    return r ? new Rink3D(r, setup) : null;
  }

  private constructor(private readonly gl: THREE.WebGLRenderer, private readonly setup: Setup3D) {
    const { sim, light } = setup;
    this.sim = sim;
    const full = !light;
    this.scene.background = new THREE.Color(0x141a31);
    this.scene.fog = new THREE.Fog(0x141a31, 900, 1700);
    this.scene.add(new THREE.HemisphereLight(0xffffff, 0x8fa9d6, 1.75));
    this.sun.castShadow = full;
    this.sun.shadow.mapSize.set(2048, 2048);
    const reach = 250;
    Object.assign(this.sun.shadow.camera, { left: -reach, right: reach, top: reach, bottom: -reach, near: 100, far: 900 });
    this.sun.shadow.bias = -0.0008;
    this.sun.shadow.intensity = 0.6;
    this.scene.add(this.sun, this.sun.target);

    this.arena = new Arena3D(sim.rink, setup.colours, setup.crest, { reflect: full, fans: light ? 0.38 : 0.62 });
    this.effects = new Effects(3);
    this.scene.add(this.arena.root, this.effects.root);

    const half = (sim.rink.right - sim.rink.left) / 2;
    this.machine = new Resurfacer(half, (sim.rink.bottom - sim.rink.top) / 2, GATE, setup.colours[0]);
    this.scene.add(this.machine.root);
    const kits = kitsFor(setup.colours[0], setup.colours[1]);
    const options = { reflect: full, shadow: full };
    const person = (seed: number): { skin: number; hair: number; beard: boolean; face: 'cage' | 'visor' | 'open' } => ({
      skin: SKINS[(seed * 7 + 1) % SKINS.length] as number,
      hair: HAIR[(seed * 5 + 2) % HAIR.length] as number,
      beard: seed % 3 === 0,
      face: (['visor', 'cage', 'open', 'cage', 'visor'] as const)[seed % 5] as 'cage',
    });
    for (const s of sim.skaters) {
      const p = setup.players[s.index] ?? { number: s.index + 1, hand: 1 as const };
      // The same man always turns up in the same gear.
      let roll = p.number * 7919 + s.index * 104729 + 17;
      const dice = (): number => (roll = (roll * 16807) % 2147483647) / 2147483647;
      const figure = new Figure({ kind: 'skater', kit: mismatched(kits[s.team], setup.oddGear, dice), hand: p.hand, ...person(p.number + s.index) }, String(p.number), options);
      figure.root.scale.setScalar(SCALE);
      this.scene.add(figure.root);
      this.actors.push({ figure, yaw: s.facing, lean: 0, passed: 9, hit: false, wasX: s.x, wasZ: s.y, spray: 0 });
    }
    sim.goalies.forEach((g) => {
      const team = g.end === 'top' ? 1 : 0;
      const p = setup.players[10 + team] ?? { number: 30 + team, hand: 1 as const };
      // His left is +x in his own space. He catches with the left, whichever way he faces.
      const figure = new Figure({ kind: 'goalie', kit: kits[team], hand: 1, ...person(p.number), face: 'cage' }, String(p.number), options);
      figure.root.scale.setScalar(SCALE);
      this.scene.add(figure.root);
      this.goalies.push({ figure, k: 0, side: 1, yaw: g.end === 'top' ? Math.PI / 2 : -Math.PI / 2 });
    });
    this.referee = new Figure({ kind: 'referee', kit: kits[0], hand: 1, skin: SKINS[0] as number, hair: HAIR[4] as number, beard: true, face: 'visor' }, '', options);
    this.referee.root.scale.setScalar(SCALE);
    this.scene.add(this.referee.root);

    const add = (g: THREE.BufferGeometry, m: THREE.Material, order: number): THREE.Mesh => {
      const mesh = new THREE.Mesh(g, m);
      mesh.renderOrder = order;
      this.junk.push(g, m);
      this.scene.add(mesh);
      return mesh;
    };
    this.puck = add(new THREE.CylinderGeometry(2.1, 2.1, 1.5, 14), new THREE.MeshBasicMaterial({ color: 0x090b12 }), 5);
    this.puckDot = add(new THREE.CircleGeometry(2.4, 14).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x16305e, transparent: true, opacity: 0.4, depthWrite: false }), 3);
    const line = new THREE.BufferGeometry();
    line.setAttribute('position', new THREE.BufferAttribute(new Float32Array(16 * 3), 3));
    this.trail = new THREE.Line(line, new THREE.LineBasicMaterial({ color: 0x1b3468, transparent: true, opacity: 0.45 }));
    this.trail.frustumCulled = false;
    this.trail.renderOrder = 4;
    this.scene.add(this.trail);
    this.junk.push(line, this.trail.material);
    const hoop = (inner: number, outer: number, colour: number, opacity: number): THREE.Mesh => add(new THREE.RingGeometry(inner, outer, 36).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity, depthWrite: false, side: THREE.DoubleSide }), 2);
    this.you = hoop(10, 13, 0xffc21f, 0.95);
    this.mate = hoop(9.6, 11, 0xffffff, 0.95);
    // Soft round shadows where there are no cast ones.
    const blob = new THREE.CircleGeometry(8, 18).rotateX(-Math.PI / 2);
    const ink = new THREE.MeshBasicMaterial({ color: 0x16305e, transparent: true, opacity: full ? 0.12 : 0.26, depthWrite: false });
    this.blobs = new THREE.InstancedMesh(blob, ink, 13);
    this.blobs.frustumCulled = false;
    this.blobs.renderOrder = 2;
    this.scene.add(this.blobs);
    this.junk.push(blob, ink, this.blobs);

    this.view = cameraAim(sim.rink, sim.puck, 0);
  }

  /** Match the drawing buffer to the size it is shown at. */
  resize(width: number, height: number): void {
    const size = this.gl.getSize(new THREE.Vector2());
    if (size.x === width && size.y === height) return;
    this.gl.setPixelRatio(1);
    this.gl.setSize(width, height, false);
    this.lens.aspect = width / height;
    this.effects.setSize(Math.max(2, height / 190));
  }

  /** Something happened in the simulation: snow, noise in the stands, the lamp. */
  events(list: readonly SimEvent[]): void {
    const { rink, puck, skaters } = this.sim;
    const X = (x: number): number => x - rink.centerX;
    const Z = (y: number): number => y - rink.centerY;
    for (const e of list) {
      if (e.type === 'goal') {
        this.arena.goal(e.end);
        this.kick = 5;
      } else if (e.type === 'hit') {
        const s = skaters[e.target];
        const a = this.actors[e.target];
        if (a) a.hit = true;
        if (s) this.effects.spray(X(s.x), Z(s.y), s.vx * 0.5, s.vy * 0.5, 34, 70);
        this.arena.stir(0.9);
        this.kick = Math.max(this.kick, 3);
      } else if (e.type === 'fall') {
        const s = skaters[e.skater];
        const a = this.actors[e.skater];
        if (a) a.hit = false;
        if (s) this.effects.spray(X(s.x), Z(s.y), s.vx * 0.6, s.vy * 0.6, 22, 52);
      } else if (e.type === 'shot' && e.power > 0.5) {
        this.effects.spray(X(puck.x), Z(puck.y), puck.vx * 0.08, puck.vy * 0.08, 12, 40);
      } else if (e.type === 'boards' && e.speed > 130) {
        this.effects.spray(X(puck.x), Z(puck.y), 0, 0, 8, 50);
      } else if (e.type === 'post' || e.type === 'crossbar') {
        this.effects.spray(X(puck.x), Z(puck.y), 0, 0, 16, 90, 0xffd34a);
        this.arena.stir(0.7);
      } else if (e.type === 'save') {
        this.arena.stir(0.5);
        const g = this.goalies[this.sim.goalies.findIndex((k) => k.end === e.end)];
        const goalie = this.sim.goalies.find((k) => k.end === e.end);
        // Which way he had to go, in his own space.
        if (g && goalie) g.side = (puck.x - goalie.x) * (e.end === 'top' ? 1 : -1) >= 0 ? 1 : -1;
      } else if (e.type === 'pass') {
        const from = skaters.find((s) => s.team === e.team && s.pickupCooldown > 0.3);
        const a = from ? this.actors[from.index] : undefined;
        if (a) a.passed = 0;
      }
    }
  }

  private skater(s: Skater, a: Actor, f: Frame3D, blob: (x: number, z: number, k: number) => void): void {
    const { rink } = this.sim;
    const root = a.figure.root;
    const m = this.sim.match;
    a.passed += f.dt;
    if (s.out) {
      // In the box he is in the box: sitting there, thinking about it. In overtime the spare men sit on the bench.
      const boxed = m?.penalties.filter((p) => p.team === s.team).findIndex((p) => p.skater === s.index) ?? -1;
      const seat = boxed >= 0 ? this.arena.penaltySeat(s.team, boxed) : m?.phase === 'final' ? null : this.arena.bench(s.team, s.index % 5);
      root.visible = seat !== null;
      if (!seat) return;
      root.position.set(seat.x, 0, seat.z);
      root.rotation.y = seat.turn;
      a.figure.pose(skaterKeys({ time: this.time + s.index, speed: 0, stride: 0, pushing: false, braking: false, lean: 0, hasPuck: false, charge: 0, sinceShot: 9, sincePass: 9, down: 0, fell: 0, hit: false, wobble: 0, bursting: false, checking: false, celebrating: false, seated: true, hand: 1, feet: 30 }), { kind: 'skater' });
      return;
    }
    root.visible = m?.phase !== 'intermission';
    if (!root.visible) return;
    const was = f.prev[s.index] ?? s;
    const jumped = Math.hypot(s.x - was.x, s.y - was.y) > 40;
    const x = (jumped ? s.x : lerp(was.x, s.x, f.alpha)) - rink.centerX;
    const z = (jumped ? s.y : lerp(was.y, s.y, f.alpha)) - rink.centerY;
    const speed = Math.hypot(s.vx, s.vy);
    const top = this.sim.tuning.maxSpeed;
    const along = speed > 1 ? (Math.cos(s.facing) * s.vx + Math.sin(s.facing) * s.vy) / speed : 1;
    const across = speed > 1 ? (Math.cos(s.facing) * s.vy - Math.sin(s.facing) * s.vx) / speed : 0;
    const braking = s.pushing && along < -0.2 && speed > 45 && s.down === 0;
    a.yaw = rotateToward(a.yaw, s.facing, (s.down > 0 ? 3 : 18) * f.dt);
    a.lean += (Math.max(-1, Math.min(1, across * (speed / top) * 1.5)) - a.lean) * Math.min(1, f.dt * 10);
    // Snow off the edges in a hard stop or turn.
    a.spray -= f.dt;
    if (a.spray <= 0 && s.down === 0 && speed > 70 && s.pushing && (braking || Math.abs(across) > 0.55)) {
      a.spray = 0.03;
      this.effects.spray(x, z, s.vx * 0.55, s.vy * 0.55, braking ? 5 : 2, braking ? 44 : 26);
    }
    const moved = Math.hypot(x - a.wasX, z - a.wasZ);
    if (moved > 7) {
      if (moved < 30 && s.down === 0) {
        const [nx, nz] = [(-(z - a.wasZ) / moved) * 2.4, ((x - a.wasX) / moved) * 2.4];
        const side = Math.floor(s.stride / 14) % 2 ? 1 : -1;
        this.effects.mark(a.wasX + nx * side, a.wasZ + nz * side, x + nx * side, z + nz * side);
      }
      [a.wasX, a.wasZ] = [x, z];
    }
    root.position.set(x, 0, z);
    // Sim angle 0 points along +x and grows toward +z; a figure faces +z at no rotation.
    root.rotation.y = Math.PI / 2 - a.yaw;
    a.figure.pose(
      skaterKeys({
        time: this.time + s.index * 0.7,
        speed: speed / top,
        stride: s.stride,
        pushing: s.pushing,
        braking,
        lean: -a.lean,
        hasPuck: s.hasPuck,
        charge: s.hasPuck ? s.charge / 0.6 : s.windup / 0.6,
        sinceShot: (this.sim.tick - s.shotTick) * SIM_DT,
        sincePass: a.passed,
        down: s.down,
        fell: s.fell || 1.3,
        hit: a.hit,
        wobble: s.wobble,
        bursting: s.burst > 0,
        checking: s.checkTime > 0.15 && !s.hasPuck,
        celebrating: f.celebrating === s.team,
        seated: false,
        hand: this.setup.players[s.index]?.hand ?? 1,
        feet: s.skill.feet,
      }),
      { kind: 'skater' },
    );
    blob(x, z, s.down > 0 ? 1.4 : 1);
  }

  frame(f: Frame3D): void {
    const { sim } = this;
    const { rink, puck } = sim;
    this.time += f.dt;
    let used = 0;
    const m4 = new THREE.Matrix4();
    const blob = (x: number, z: number, k: number): void => {
      this.blobs.setMatrixAt(used++, m4.makeScale(k, 1, k * 0.8).setPosition(x, 0.08, z));
    };
    for (const s of sim.skaters) {
      const a = this.actors[s.index];
      if (a) this.skater(s, a, f, blob);
    }
    sim.goalies.forEach((g, i) => {
      const me = this.goalies[i];
      if (!me) return;
      const [x, z] = [g.x - rink.centerX, g.y - rink.centerY];
      const state = f.poses[i];
      const saving = g.holding > 0 || (state !== undefined && state.time > 0);
      const pose = g.holding > 0 ? 'cover' : state && state.time > 0 ? state.pose : Math.abs(g.vx) > 8 ? 'shuffle' : 'ready';
      me.k = saving ? Math.min(1, me.k + f.dt * 9) : 0;
      // He squares up to the puck, within reason.
      const home = g.end === 'top' ? Math.PI / 2 : -Math.PI / 2;
      let turn = Math.atan2(puck.y - g.y, puck.x - g.x) - home;
      turn = Math.atan2(Math.sin(turn), Math.cos(turn));
      me.yaw = rotateToward(me.yaw, home + Math.max(-0.75, Math.min(0.75, turn * 0.6)), 4 * f.dt);
      me.figure.root.visible = sim.match?.phase !== 'intermission';
      if (!me.figure.root.visible) return;
      me.figure.root.position.set(x, 0, z);
      me.figure.root.rotation.y = Math.PI / 2 - me.yaw;
      me.figure.pose(goalieKeys({ time: this.time + i, pose, k: me.k, slide: g.vx, glove: 1, side: me.side }), { kind: 'goalie' });
      blob(x, z, 1.25);
    });
    for (let i = sim.goalies.length; i < this.goalies.length; i++) (this.goalies[i] as { figure: Figure }).figure.root.visible = false;

    const ref = sim.referee;
    this.referee.root.visible = ref !== null && sim.match?.phase !== 'intermission';
    if (ref && this.referee.root.visible) {
      const [x, z] = [ref.x - rink.centerX, ref.y - rink.centerY];
      const speed = Math.hypot(ref.vx, ref.vy);
      const face = speed > 40 ? Math.atan2(ref.vy, ref.vx) : Math.atan2(puck.y - ref.y, puck.x - ref.x);
      this.refYaw = rotateToward(this.refYaw, face, 7 * f.dt);
      this.referee.root.position.set(x, 0, z);
      this.referee.root.rotation.y = Math.PI / 2 - this.refYaw;
      const m = sim.match;
      const spot = m && m.phase === 'faceoff' ? dropSpot(rink, m.dot) : null;
      this.referee.pose(refereeKeys({ time: this.time, speed: speed / 170, stride: ref.stride, signal: ref.signalTime > 0 ? ref.signal : null, dropping: spot !== null && Math.hypot(spot.x - ref.x, spot.y - ref.y) < 5 }), { kind: 'referee' });
      blob(x, z, 0.9);
    }
    this.blobs.count = used;
    this.blobs.instanceMatrix.needsUpdate = true;

    // The puck.
    const jumped = Math.hypot(puck.x - f.prevPuck.x, puck.y - f.prevPuck.y) > 40;
    let px = (jumped ? puck.x : lerp(f.prevPuck.x, puck.x, f.alpha)) - rink.centerX;
    let pz = (jumped ? puck.y : lerp(f.prevPuck.y, puck.y, f.alpha)) - rink.centerY;
    let py = 0.8 + puck.z;
    const c = sim.carrier();
    if (c && puck.state === 'carried') {
      // On a moving blade it moves with the blade.
      const a = this.actors[c.index];
      const sway = Math.sin((this.time + c.index * 0.7) * 8) * 1.1 * Math.min(1, Math.hypot(c.vx, c.vy) / sim.tuning.maxSpeed + 0.4);
      if (a) [px, pz] = [px + Math.sin(a.yaw) * sway, pz - Math.cos(a.yaw) * sway];
    }
    if (puck.state === 'held') {
      const m = sim.match;
      if (m && m.phase === 'faceoff' && ref) {
        // In the referee's hand, over the dot.
        py = 9;
      } else if (!sim.goalies.some((g) => g.holding > 0)) py = 0.8;
    }
    // Between periods the ice belongs to the machine.
    const break_ = sim.match?.phase === 'intermission';
    if (break_ !== this.wasBreak) {
      this.wasBreak = break_;
      this.machine.park();
      this.done = false;
      this.effects.clean();
    }
    this.arena.setGate(break_ && !this.done);
    if (break_ && !this.done && this.arena.gateIsOpen()) this.done = this.machine.step(this.time, f.dt);
    this.puck.visible = !break_;
    this.puckDot.visible = !break_;
    this.puck.position.set(px, py, pz);
    this.puckDot.position.set(px, 0.1, pz);
    const fast = puck.state === 'free' && Math.hypot(puck.vx, puck.vy) > 190;
    if (fast) this.trailAt.unshift({ x: px, y: py, z: pz });
    else if (this.trailAt.length) this.trailAt.pop();
    if (this.trailAt.length > 9) this.trailAt.length = 9;
    this.trail.visible = this.trailAt.length > 1;
    if (this.trail.visible) {
      const at = this.trail.geometry.getAttribute('position') as THREE.BufferAttribute;
      this.trailAt.forEach((t, i) => at.setXYZ(i, t.x, t.y, t.z));
      this.trail.geometry.setDrawRange(0, this.trailAt.length);
      at.needsUpdate = true;
    }

    const spin = (mesh: THREE.Mesh, index: number): void => {
      const s = sim.skaters[index];
      const a = this.actors[index];
      mesh.visible = !!s && !s.out && sim.teams && !break_;
      if (a && mesh.visible) mesh.position.set(a.figure.root.position.x, 0.16, a.figure.root.position.z);
    };
    spin(this.you, sim.controlled);
    spin(this.mate, f.mate);
    const beat = 1 + Math.sin(this.time * 7) * 0.05;
    this.you.scale.set(beat, 1, beat);

    // The camera.
    this.view = followCamera(this.view, cameraAim(rink, break_ ? { x: this.machine.truck.x + rink.centerX, y: this.machine.truck.z + rink.centerY + 14, vy: 0 } : sim.teams ? puck : { x: sim.skater.x, y: sim.skater.y, vy: sim.skater.vy }, f.lead), f.dt);
    this.kick = Math.max(0, this.kick - f.dt * 14);
    const shake = Math.sin(this.time * 70) * this.kick;
    const pitch = (CAMERA3D.pitch * Math.PI) / 180;
    const away = cameraDistance(this.lens.aspect, this.view.zoom * (this.setup.light ? CAMERA3D.phone : 1));
    const [cx, cz] = [this.view.x - rink.centerX, this.view.y - rink.centerY];
    this.lens.position.set(cx + shake * 0.6, Math.sin(pitch) * away + shake, cz + Math.cos(pitch) * away);
    this.lens.lookAt(cx, 4, cz);
    this.lens.updateProjectionMatrix();
    this.lens.updateMatrixWorld();
    this.sun.position.set(cx - 90, 420, cz - 130);
    this.sun.target.position.set(cx, 0, cz);

    this.arena.update(this.time, f.dt);
    this.effects.update(f.dt);
    this.gl.render(this.scene, this.lens);
  }

  /** Where a spot on the ice (rink coordinates, and height) is in the picture, as shares of its width and height. */
  toScreen(x: number, y: number, height = 0): { x: number; y: number } {
    const v = new THREE.Vector3(x - this.sim.rink.centerX, height, y - this.sim.rink.centerY).project(this.lens);
    return { x: (v.x + 1) / 2, y: (1 - v.y) / 2 };
  }

  /** The end a team attacks: here so the scene does not have to know which way is up. */
  attacking(team: 0 | 1): 'top' | 'bottom' {
    return attackEnd(team);
  }

  dispose(): void {
    for (const a of [...this.actors, ...this.goalies]) a.figure.dispose();
    this.referee.dispose();
    this.arena.dispose();
    this.effects.dispose();
    for (const j of this.junk) j.dispose();
  }
}
