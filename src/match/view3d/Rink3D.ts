/**
 * The 2.5D view of a game (Decisions 108, 111): a lit rink and sculpted people seen from a broadcast position behind and
 * above the play, drawn from the same flat simulation as the overhead view. It reads the simulation and never writes to
 * it. The scene that owns it keeps the clock, the input and every word on the screen.
 */
import * as THREE from 'three';
import { lerp } from '../../core/math';
import { MATCH, clockText, periodText } from '../sim/match';
import { dropSpot } from '../sim/referee';
import { collideWithBoards, collideWithBox, goalLineY, netBox } from '../sim/rink';
import { SIM_DT } from '../sim/skatingSim';
import type { SimEvent, SkatingSim, Skater } from '../sim/skatingSim';
import { FEEL } from '../sim/tuning';
import { Arena3D, GATE } from './arena3d';
import { CAMERA3D, cameraAim, cameraDistance, followCamera } from './camera3d';
import type { CameraState } from './camera3d';
import { Effects } from './effects';
import { Figure } from './figure';
import type { FigureLook } from './figure';
import { Ice } from './ice';
import { kitsFor, mismatched } from './kits';
import { surroundings } from './light';
import type { Models } from './model';
import { blend, goalieKeys, refereeKeys, skaterKeys, smooth } from './pose';
import type { GoalieLook, Keys, V3 } from './pose';
import { Lens } from './post';
import { Resurfacer } from './resurfacer';

/** A little larger than life beside the net, so a man reads at this distance. */
const SCALE = 1.1;
/** From this many pixels tall a man is drawn as finely as he was sculpted; under it nobody could tell. */
const FINE_FROM = 190;

export interface Player3D {
  number: number;
  hand: 1 | -1;
  /** What it says over his number. */
  name: string;
  build?: { width: number; tall: number; belly: number };
  form?: { stiff: number; hunch: number; wide: number; knock: number };
  taped?: boolean;
}

export type Detail = 'full' | 'phone' | 'plain';

export interface Setup3D {
  sim: SkatingSim;
  models: Models;
  colours: readonly [number, number];
  /** What the two sides are called: on the sweaters and the scoreboard. */
  names: readonly [string, string];
  /** Roster places: ten skaters, then the two goalies. */
  players: readonly Player3D[];
  crest: CanvasImageSource | null;
  /** Chance that each piece of a skater's gear is not his team's: high in bronze, none in gold. */
  oddGear: number;
  /**
   * How much of the picture this machine gets. `full` is everything. `phone` has the same people, shadows and shine at
   * phone sizes. `plain` is the fallback for anything too slow: simpler figures, no reflections, no cast shadows.
   */
  detail: Detail;
  /** How many have come to watch (arena3d's TURNOUT and up is a playoff crowd). */
  people: number;
  /** A small screen: the camera comes in a little. */
  near?: boolean;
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
  /** A skater the camera goes in on (the man who scored), or -1. */
  focus: number;
}

interface Actor {
  figure: Figure;
  yaw: number;
  lean: number;
  /** How far through his strides, how hard he is striding, how fast he was going, how quickly he is gaining, how much he is skating backwards. */
  cycle: number;
  drive: number;
  was: number;
  gain: number;
  backing: number;
  /** How far into a hockey stop, and which way he is sliding in it (1 toward his left). */
  slide: number;
  /** The pose he was drawn in last, which the next one grows out of. */
  keys: Keys | null;
  /** Where the simulation had him, and how far off that he is still drawn after being moved by hand. */
  at: { x: number; z: number };
  slip: { x: number; z: number };
  /** Seconds since his last pass, and whether this fall was a hit. */
  passed: number;
  hit: boolean;
  wasX: number;
  wasZ: number;
  spray: number;
  /** Where the scrape a stop leaves has got to. */
  scrape: { x: number; z: number };
  self: number;
  gaze: number;
  /** Where a puck against the middle of his blade is, and how much the blade is down on the ice for it to be there (1 on it, 0 up behind him). */
  tip: { x: number; z: number; down: number };
  /** Out of breath, 0 to 1; how hard he has been at it lately; and how far folded over he is getting it back. The picture only. */
  puff: number;
  effort: number;
  winded: number;
}

/** Skin that goes with each of the sculpted heads. */
const SKINS: readonly (readonly number[])[] = [[0xd3a07c, 0xdbb092], [0xd0987a, 0xc98f72], [0x64412f, 0x7a5038], [0xcf9f78, 0xc48d68], [0xdca98c, 0xd3a07c], [0x9a6a4a, 0x8f5f42]];
const HAIR = [0x241811, 0x4a2f1a, 0x120f0d, 0x7a5a34, 0x6f6b66, 0x5a2c1a];

let shared: THREE.WebGLRenderer | null = null;

/** One renderer for the life of the page: browsers only allow a few. Null where 3D is not available. */
function renderer(canvas: HTMLCanvasElement): THREE.WebGLRenderer | null {
  if (shared && shared.domElement === canvas) return shared;
  try {
    shared = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
    shared.shadowMap.enabled = true;
    shared.shadowMap.type = THREE.PCFSoftShadowMap;
    // Shadows are drawn once a frame, by whichever pass comes first.
    shared.shadowMap.autoUpdate = false;
    return shared;
  } catch {
    return null;
  }
}

const wrap = (a: number): number => Math.atan2(Math.sin(a), Math.cos(a));

/** A point in a figure's own space (pose.ts), out on the rink. */
function inWorld(root: THREE.Object3D, p: V3): V3 {
  const [cos, sin] = [Math.cos(root.rotation.y), Math.sin(root.rotation.y)];
  const [x, z] = [p[0] * root.scale.x, p[2] * root.scale.z];
  return [root.position.x + x * cos + z * sin, root.position.y + p[1] * root.scale.y, root.position.z - x * sin + z * cos];
}

/** Whoever or whatever has the puck, as far as drawing it goes. */
type Holder = 'stick' | 'glove' | 'hand' | 'loose';

export class Rink3D {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.PerspectiveCamera(CAMERA3D.fov, 1.5, 30, 2400);
  private readonly key = new THREE.DirectionalLight(0xfff7ea, 2.7);
  private readonly fill = new THREE.DirectionalLight(0xd4e4ff, 1.15);
  private readonly around: THREE.WebGLRenderTarget;
  private readonly arena: Arena3D;
  private readonly ice: Ice;
  private readonly effects: Effects;
  private readonly lens: Lens;
  private readonly actors: Actor[] = [];
  private readonly goalies: { figure: Figure; k: number; side: 1 | -1; yaw: number; x: number; keys: Keys | null }[] = [];
  private readonly referee: Figure;
  /** Two a side who are sitting this one out, and the next one, each with a can. */
  private readonly spares: { figure: Figure; can: THREE.Mesh; hand: 1 | -1; self: number }[] = [];
  private refYaw = 0;
  private refKeys: Keys | null = null;
  private readonly puck: THREE.Mesh;
  private readonly puckDot: THREE.Mesh;
  private readonly ghost: THREE.Mesh[] = [];
  /** How far the puck is drawn from where it is: a carrier's blade is farther out than the simulation's. */
  private readonly shift = { x: 0, z: 0 };
  /** The puck as it was last drawn, who had it, how firmly it has settled there (0 to 1), and how far off its true height it still is. */
  private readonly seen = { x: 0, y: 0.45, z: 0 };
  private holder: Holder = 'loose';
  private owner = -1;
  private grip = 1;
  private rise = 0;
  /** How much further it goes before it is drawn exactly where the simulation has it. */
  private runOut = 0;
  /** After a whistle it is flipped to the referee: seconds in, how long it takes, and where from. */
  private toss: { t: number; time: number; from: V3 } | null = null;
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
  /** How far the camera has gone in on somebody, 0 to 1. */
  private close = 0;
  private wasBreak = false;
  /** The machine is back in its garage. */
  private done = false;
  private readonly size = { w: 0, h: 0, share: 1 };
  private readonly light: boolean;
  private readonly sim: SkatingSim;

  static create(canvas: HTMLCanvasElement, setup: Setup3D): Rink3D | null {
    const r = renderer(canvas);
    return r ? new Rink3D(r, setup) : null;
  }

  private constructor(private readonly gl: THREE.WebGLRenderer, private readonly setup: Setup3D) {
    const { sim, detail, models } = setup;
    const light = detail === 'plain';
    this.light = light;
    this.sim = sim;
    this.scene.background = new THREE.Color(0x05070a);
    this.scene.fog = new THREE.Fog(0x0b0f15, 620, 1500);
    this.around = surroundings(gl);
    this.scene.environment = this.around.texture;
    this.scene.environmentIntensity = 0.46;
    this.key.castShadow = !light;
    const shadow = detail === 'full' ? 2048 : 1024;
    this.key.shadow.mapSize.set(shadow, shadow);
    Object.assign(this.key.shadow.camera, { left: -230, right: 230, top: 230, bottom: -230, near: 100, far: 900 });
    this.key.shadow.bias = -0.0006;
    this.key.shadow.normalBias = 0.35;
    this.key.shadow.radius = detail === 'full' ? 5 : 3;
    this.scene.add(this.key, this.key.target, this.fill, this.fill.target);

    this.arena = new Arena3D(sim.rink, models, setup.colours, { light, people: setup.people });
    this.ice = new Ice(sim.rink, setup.crest, gl, detail);
    this.effects = new Effects(3);
    this.lens = new Lens(gl, light);
    const half = (sim.rink.right - sim.rink.left) / 2;
    this.machine = new Resurfacer(half, (sim.rink.bottom - sim.rink.top) / 2, GATE, setup.colours[0], models.machine);
    this.scene.add(this.arena.root, this.ice.mesh, this.effects.root, this.machine.root);

    const kits = kitsFor(setup.colours[0], setup.colours[1]);
    const person = (seed: number): Pick<FigureLook, 'skin' | 'hair' | 'beard' | 'face' | 'width' | 'head' | 'flow' | 'tall' | 'belly'> => {
      const head = (seed * 7 + 1) % SKINS.length;
      return {
      head,
      skin: (SKINS[head] as readonly number[])[seed % 2] as number,
      hair: head === 2 || head === 3 ? 0x120f0d : head === 1 ? 0x6f6b66 : (HAIR[(seed * 5 + 2) % HAIR.length] as number),
      beard: [0.25, 0.9, 0.45, 0.1, 0.8][seed % 5] as number,
      flow: seed % 3 === 1,
      // Beer league: most of them have a bit of one, and a few have earned it.
      belly: [0.15, 0.5, 0.05, 0.9, 0.3, 0.1, 0.65][(seed * 3) % 7] as number,
      tall: 0.955 + ((seed * 53) % 100) / 1100,
      face: (['visor', 'cage', 'open', 'cage', 'visor', 'visor', 'open'] as const)[seed % 7] as FigureLook['face'],
      width: 0.96 + ((seed * 37) % 100) / 700,
      };
    };
    const files = { skater: { fine: models.skater, plain: models.skater_lo }, goalie: { fine: models.goalie, plain: models.goalie_lo }, referee: { fine: models.referee, plain: models.referee_lo } };
    const build = (look: FigureLook): Figure => {
      const f = new Figure(files[look.kind], look, { light });
      f.root.scale.multiplyScalar(SCALE);
      this.scene.add(f.root);
      return f;
    };
    for (const s of sim.skaters) {
      const p = setup.players[s.index] ?? { number: s.index + 1, hand: 1 as const, name: '' };
      // The same man always turns up in the same gear.
      let roll = p.number * 7919 + s.index * 104729 + 17;
      const dice = (): number => (roll = (roll * 16807) % 2147483647) / 2147483647;
      dice();
      const figure = build({ kind: 'skater', kit: mismatched(kits[s.team], setup.oddGear, dice), ...person(p.number + s.index), ...p.build, name: p.name, number: String(p.number), crest: setup.names[s.team], taped: p.taped ?? false });
      this.actors.push({ figure, yaw: s.facing, lean: 0, cycle: dice(), drive: 0, was: 0, gain: 0, backing: 0, slide: 0, keys: null, at: { x: s.x - sim.rink.centerX, z: s.y - sim.rink.centerY }, slip: { x: 0, z: 0 }, passed: 9, hit: false, wasX: s.x, wasZ: s.y, spray: 0, scrape: { x: 0, z: 0 }, self: dice(), gaze: 0, tip: { x: s.x - sim.rink.centerX, z: s.y - sim.rink.centerY, down: 1 }, puff: 0.1, effort: 0, winded: 0 });
    }
    sim.goalies.forEach((g) => {
      const team = g.end === 'top' ? 1 : 0;
      const p = setup.players[10 + team] ?? { number: 30 + team, hand: 1 as const, name: '' };
      const figure = build({ kind: 'goalie', kit: kits[team], ...person(p.number), ...p.build, face: 'open', name: p.name, number: String(p.number), crest: setup.names[team] });
      this.goalies.push({ figure, k: 0, side: 1, yaw: g.end === 'top' ? Math.PI / 2 : -Math.PI / 2, x: g.x - sim.rink.centerX, keys: null });
    });
    this.referee = build({ kind: 'referee', kit: kits[0], ...person(4), face: 'visor', beard: 0.5, name: '', number: '', crest: '', width: 1.02 });

    const tin = new THREE.CylinderGeometry(0.62, 0.62, 2.1, 10);
    const gold = new THREE.MeshStandardMaterial({ color: 0xd8a01e, roughness: 0.28, metalness: 0.75, envMapIntensity: 1.3 });
    this.junk.push(tin, gold);
    for (const team of [0, 1] as const) {
      for (const [i, z] of [-44, -25].entries()) {
        let roll = (team * 2 + i + 3) * 48271;
        const dice = (): number => (roll = (roll * 16807) % 2147483647) / 2147483647;
        dice();
        const seat = this.arena.bench(team, 0);
        // Always the plain copy, and no shadow: nobody is looking that closely, least of all them.
        const figure = new Figure({ fine: models.skater_lo, plain: models.skater_lo }, { kind: 'skater', kit: mismatched(kits[team], Math.max(0.5, setup.oddGear), dice), ...person(team * 5 + i * 3 + 2), face: 'open', width: 1.1 + 0.1 * i, belly: 1, name: '', number: String(44 + i * 25), crest: setup.names[team] }, { light: true });
        figure.root.scale.multiplyScalar(SCALE);
        figure.root.position.set(seat.x, 0.8, z);
        figure.root.rotation.y = seat.turn;
        const can = new THREE.Mesh(tin, gold);
        this.scene.add(figure.root, can);
        this.spares.push({ figure, can, hand: i ? 1 : -1, self: dice() });
      }
    }

    const add = (g: THREE.BufferGeometry, m: THREE.Material, order: number): THREE.Mesh => {
      const mesh = new THREE.Mesh(g, m);
      mesh.renderOrder = order;
      this.junk.push(g, m);
      this.scene.add(mesh);
      return mesh;
    };
    this.puck = add(new THREE.CylinderGeometry(1.25, 1.25, 0.85, 24), new THREE.MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.55 }), 0);
    this.puck.castShadow = !light;
    // Where somebody is in the way of it, the puck shows through him: a dark disc with a pale edge. In the open neither is drawn.
    const through = (g: THREE.BufferGeometry, color: number, opacity: number, order: number): THREE.Mesh => {
      const m = add(g.rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color, transparent: true, opacity, depthWrite: false, depthFunc: THREE.GreaterDepth, toneMapped: false }), order);
      m.raycast = () => undefined;
      return m;
    };
    this.ghost.push(through(new THREE.CircleGeometry(1.7, 24), 0x08090b, 0.8, 8), through(new THREE.RingGeometry(1.7, 2.35, 28), 0xf4f7fa, 0.85, 9));
    this.puckDot = add(new THREE.CircleGeometry(1.9, 20).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x0c1520, transparent: true, opacity: 0.35, depthWrite: false }), 3);
    const line = new THREE.BufferGeometry();
    line.setAttribute('position', new THREE.BufferAttribute(new Float32Array(16 * 3), 3));
    this.trail = new THREE.Line(line, new THREE.LineBasicMaterial({ color: 0x1a222c, transparent: true, opacity: 0.32 }));
    this.trail.frustumCulled = false;
    this.trail.renderOrder = 4;
    this.scene.add(this.trail);
    this.junk.push(line, this.trail.material);
    this.you = add(new THREE.PlaneGeometry(26, 26).rotateX(-Math.PI / 2), this.halo(0xffb81c, 0.95), 2);
    this.mate = add(new THREE.PlaneGeometry(24, 24).rotateX(-Math.PI / 2), this.halo(0xffffff, 0.8), 2);
    // Where a man stands, the light of the room does not get to the ice.
    const blob = new THREE.PlaneGeometry(26, 26).rotateX(-Math.PI / 2);
    const ink = new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uDark: { value: light ? 0.5 : 0.36 } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * instanceMatrix * vec4( position, 1.0 ); }',
      fragmentShader: 'varying vec2 vUv; uniform float uDark; void main() { float d = length( vUv - 0.5 ) * 2.0; gl_FragColor = vec4( 0.05, 0.08, 0.13, uDark * pow( max( 0.0, 1.0 - d ), 1.7 ) ); }',
    });
    this.blobs = new THREE.InstancedMesh(blob, ink, 14);
    this.blobs.frustumCulled = false;
    this.blobs.renderOrder = 1;
    this.scene.add(this.blobs);
    this.junk.push(blob, ink, this.blobs);

    this.view = cameraAim(sim.rink, sim.puck, 0);
  }

  /** A ring of light on the ice round somebody's skates. */
  private halo(colour: number, strength: number): THREE.ShaderMaterial {
    return new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uColour: { value: new THREE.Color(colour) }, uStrength: { value: strength } },
      vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 ); }',
      fragmentShader: `varying vec2 vUv; uniform vec3 uColour; uniform float uStrength;
        void main() { float d = length( vUv - 0.5 ) * 2.0; float w = fwidth( d );
          float ring = smoothstep( 0.80 - w, 0.80 + w, d ) * ( 1.0 - smoothstep( 0.90 - w, 0.90 + w, d ) );
          float glow = smoothstep( 0.35, 0.82, d ) * ( 1.0 - smoothstep( 0.86, 1.0, d ) ) * 0.30;
          gl_FragColor = vec4( uColour * 1.15, max( ring, glow ) * uStrength ); }`,
    });
  }

  /**
   * Match the drawing buffer to the size it is shown at. On a phone held upright the play is framed in the top `share`
   * of the picture and the ice simply runs on down behind the thumbs.
   */
  resize(width: number, height: number, share = 1): void {
    if (this.size.w === width && this.size.h === height && this.size.share === share) return;
    Object.assign(this.size, { w: width, h: height, share });
    this.gl.setPixelRatio(1);
    this.gl.setSize(width, height, false);
    this.lens.resize(width, height);
    this.ice.resize(width, height);
    this.camera.aspect = width / (height * share);
    if (share < 1) this.camera.setViewOffset(width, height * share, 0, 0, width, height);
    else this.camera.clearViewOffset();
    this.effects.setSize(Math.max(2, (height * share) / 210));
  }

  /** Something happened in the simulation: snow, noise in the stands, the lamp. */
  events(list: readonly SimEvent[]): void {
    const { rink, puck, skaters } = this.sim;
    const X = (x: number): number => x - rink.centerX;
    const Z = (y: number): number => y - rink.centerY;
    for (const e of list) {
      if (e.type === 'goal') {
        this.arena.goal(e.end);
        this.kick = 4;
      } else if (e.type === 'hit') {
        const s = skaters[e.target];
        const a = this.actors[e.target];
        if (a) a.hit = true;
        if (s) this.effects.spray(X(s.x), Z(s.y), s.vx * 0.5, s.vy * 0.5, 34, 60);
        this.arena.stir(0.9);
        this.kick = Math.max(this.kick, 2.5);
      } else if (e.type === 'fall') {
        const s = skaters[e.skater];
        const a = this.actors[e.skater];
        if (a) a.hit = false;
        if (s) this.effects.spray(X(s.x), Z(s.y), s.vx * 0.6, s.vy * 0.6, 24, 46);
      } else if (e.type === 'shot' && e.power > 0.5) {
        this.effects.spray(X(puck.x), Z(puck.y), puck.vx * 0.08, puck.vy * 0.08, 12, 36);
      } else if (e.type === 'boards' && e.speed > 130) {
        this.effects.spray(X(puck.x), Z(puck.y), 0, 0, 5, 40);
      } else if (e.type === 'post' || e.type === 'crossbar') {
        this.arena.stir(0.8);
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
    const { rink, puck } = this.sim;
    const root = a.figure.root;
    const m = this.sim.match;
    a.passed += f.dt;
    const hand = this.setup.players[s.index]?.hand ?? 1;
    const rest = { time: this.time + s.index * 0.7, speed: 0, cycle: a.cycle, drive: 0, backing: 0, slide: 0, lean: 0, hasPuck: false, charge: 0, sinceShot: 9, sincePass: 9, down: 0, fell: 0, hit: false, wobble: 0, bursting: false, checking: false, celebrating: false, hand, feet: s.skill.feet, gaze: 0, self: a.self, ...(this.setup.players[s.index]?.form ? { form: this.setup.players[s.index]?.form as NonNullable<Player3D['form']> } : {}) };
    if (s.out) {
      // In the box he is in the box: sitting there, thinking about it. In overtime the spare men sit on the bench.
      const boxed = m?.penalties.filter((p) => p.team === s.team).findIndex((p) => p.skater === s.index) ?? -1;
      const seat = boxed >= 0 ? this.arena.penaltySeat(s.team, boxed) : m?.phase === 'final' ? null : this.arena.bench(s.team, s.index % 5);
      root.visible = seat !== null;
      if (!seat) return;
      root.position.set(seat.x, 0.8, seat.z);
      root.rotation.y = seat.turn;
      a.figure.pose(skaterKeys({ ...rest, seated: true }), this.time, 0);
      a.keys = null;
      return;
    }
    root.visible = m?.phase !== 'intermission';
    if (!root.visible) return;
    const was = f.prev[s.index] ?? s;
    const jumped = Math.hypot(s.x - was.x, s.y - was.y) > 40;
    const simX = (jumped ? s.x : lerp(was.x, s.x, f.alpha)) - rink.centerX;
    const simZ = (jumped ? s.y : lerp(was.y, s.y, f.alpha)) - rink.centerY;
    const speed = Math.hypot(s.vx, s.vy);
    // Moved by hand (put on his spot, pushed off somebody): he slides there rather than being there.
    const hop = Math.hypot(simX - a.at.x, simZ - a.at.z);
    if (hop >= 90) {
      a.slip.x = a.slip.z = 0;
      a.keys = null;
    } else if (hop > speed * f.dt * 1.8 + 1.2) {
      a.slip.x += a.at.x - simX + s.vx * f.dt;
      a.slip.z += a.at.z - simZ + s.vy * f.dt;
    }
    [a.at.x, a.at.z] = [simX, simZ];
    const calm = Math.exp(-6 * f.dt);
    a.slip.x *= calm;
    a.slip.z *= calm;
    const [x, z] = [simX + a.slip.x, simZ + a.slip.z];
    const top = this.sim.tuning.maxSpeed;
    const along = speed > 1 ? (Math.cos(s.facing) * s.vx + Math.sin(s.facing) * s.vy) / speed : 1;
    const braking = s.slide !== 0 && s.down === 0;
    const toward = (rate: number): number => 1 - Math.exp(-rate * f.dt);
    a.yaw += wrap(s.facing - a.yaw) * toward(s.down > 0 ? 3 : braking ? 30 : 16);
    a.slide += ((braking ? s.slide : 0) - a.slide) * toward(braking ? 17 : 9);
    // Into the turn, as hard as he is turning.
    const pull = (-s.turn * speed) / this.sim.tuning.edgeGrip;
    a.lean += (Math.max(-1, Math.min(1, pull * 1.15)) - a.lean) * toward(7);
    // Strides: hard when he is gaining speed, easy once he has it, none when he glides. A learner's are quick and short.
    if (f.dt > 0) a.gain += ((speed - a.was) / f.dt / this.sim.tuning.acceleration - a.gain) * toward(8);
    a.was = speed;
    const go = speed / top;
    a.drive += ((s.pushing && s.down === 0 && !braking ? Math.max(0, Math.min(1, 0.1 + 1.1 * Math.max(0, a.gain) + 0.62 * go)) : 0) - a.drive) * toward(5);
    a.backing += ((along < -0.35 && !braking && speed > 14 ? 1 : 0) - a.backing) * toward(6);
    a.cycle += f.dt * (0.5 + 0.72 * Math.min(1.25, go)) * (1.3 - 0.3 * Math.min(1, s.skill.feet / 50)) * (s.burst > 0 ? 1.25 : 1) * (0.3 + 0.7 * Math.min(1, a.drive * 2));
    // Every second flat out is one he will want back. The bigger he is and the later it gets, the longer it takes him.
    const belly = this.setup.players[s.index]?.build?.belly ?? 0.3;
    a.effort += (a.drive * Math.min(1, go) - a.effort) * (1 - Math.exp(-f.dt / 9));
    const spent = Math.min(1, 0.08 + 0.3 * this.late() + 0.22 * belly + 0.75 * a.effort);
    a.puff += (spent - a.puff) * (1 - Math.exp(-f.dt / (spent > a.puff ? 6 : 14)));
    a.figure.sweat(Math.min(1, this.late() * (0.75 + 0.5 * belly)));
    // Whistled down, or with the play a long way off, he folds up. Not the two men over the dot.
    const idle = speed < 16 && s.down === 0 && (m?.phase === 'whistle' ? m.stopped > 0.7 : m?.phase === 'faceoff' ? !m.taker.includes(s.index) && m.timer > 0.35 : m?.phase === 'play' && a.puff > 0.62 && Math.hypot(puck.x - s.x, puck.y - s.y) > 150);
    a.winded += ((idle && f.celebrating !== s.team ? Math.min(1, Math.max(0, (a.puff - 0.24) / 0.3)) : 0) - a.winded) * toward(idle ? 4 : 9);
    // Snow off the edges in a hard stop or turn.
    a.spray -= f.dt;
    if (braking && speed > 24) {
      // A sheet of snow off both skates, thrown ahead of him the way he is sliding, and the ice scraped white behind.
      const hard = Math.min(1, speed / 130);
      if (a.spray <= 0) {
        a.spray = 0.016;
        const [dx, dz] = [s.vx / speed, s.vy / speed];
        const [fx, fz] = [Math.cos(a.yaw), Math.sin(a.yaw)];
        for (const [out, along] of [[4.4, 1.6], [0.4, -1]] as const) {
          this.effects.sheet(x + dx * out + fx * along, z + dz * out + fz * along, s.vx * 0.8 + dx * 60 * hard, s.vy * 0.8 + dz * 60 * hard, hard);
        }
      }
      const gone = Math.hypot(x - a.scrape.x, z - a.scrape.z);
      if (gone > 1.2 && gone < 12) {
        for (const w of [-3.4, -2.2, -1, 0.3, 1.6, 2.9]) this.effects.mark(a.scrape.x + Math.cos(a.yaw) * w, a.scrape.z + Math.sin(a.yaw) * w, x + Math.cos(a.yaw) * w, z + Math.sin(a.yaw) * w);
      }
      if (gone > 1.2) a.scrape = { x, z };
    } else {
      a.scrape = { x, z };
      if (a.spray <= 0 && s.down === 0 && speed > 70 && s.pushing && Math.abs(a.lean) > 0.8) {
        a.spray = 0.03;
        this.effects.spray(x, z, s.vx * 0.55, s.vy * 0.55, 2, 20);
      }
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
    const eyes = -wrap(Math.atan2(puck.y - s.y, puck.x - s.x) - a.yaw);
    a.gaze += ((Math.abs(eyes) > 2.4 ? 0 : eyes) - a.gaze) * Math.min(1, f.dt * 7);
    const look = {
      ...rest,
      speed: speed / top,
      cycle: a.cycle,
      drive: a.drive,
      backing: a.backing,
      slide: a.slide,
      lean: a.lean,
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
      gaze: a.gaze,
      puff: a.puff,
      winded: a.winded,
    };
    // Each pose grows out of the last one, so nothing he does starts or stops dead. A shot or a fall is quicker about it.
    const want = skaterKeys(look);
    const snap = look.sinceShot < 0.4 || look.sincePass < 0.4 || s.down > 0 ? 34 : look.charge > 0 ? 22 : 15;
    const keys: Keys = a.keys ? blend(a.keys, want, toward(snap)) : want;
    a.keys = keys;
    a.figure.pose(keys, this.time + s.index, 0.02 + 0.13 * Math.min(1, speed / top));
    // The middle of the blade, and the puck against its forehand side.
    const long = Math.hypot(keys.blade[0], keys.blade[2]) || 1;
    const [nx, nz] = [keys.blade[0] / long, keys.blade[2] / long];
    [a.tip.x, , a.tip.z] = inWorld(root, [keys.heel[0] + nx * 2.1 - hand * nz * 1.25, 0, keys.heel[2] + nz * 2.1 + hand * nx * 1.25]);
    a.tip.down = 1 - smooth((keys.heel[1] + Math.max(0, keys.blade[1]) * 2 - 0.8) / 1.4);
    blob(x, z, s.down > 0 ? 1.35 : 1);
  }

  /** A man on the bench: he sits, he watches, he has a drink about it. */
  private sip(s: Rink3D['spares'][number]): void {
    const root = s.figure.root;
    // Only when there is somebody to see him do it.
    const spot = this.toScreen(root.position.x + this.sim.rink.centerX, root.position.z + this.sim.rink.centerY, 10);
    root.visible = s.can.visible = spot.x > -0.1 && spot.x < 1.1 && spot.y > -0.1 && spot.y < 1.15 / this.size.share;
    if (!root.visible) return;
    const toPuck = Math.atan2(this.seen.x - root.position.x, this.seen.z - root.position.z);
    const keys = skaterKeys({ time: this.time + s.self * 9, speed: 0, cycle: 0, drive: 0, backing: 0, slide: 0, lean: 0, hasPuck: false, charge: 0, sinceShot: 9, sincePass: 9, down: 0, fell: 0, hit: false, wobble: 0, bursting: false, checking: false, celebrating: false, seated: true, hand: s.hand, feet: 30, gaze: wrap(toPuck - root.rotation.y) * 0.8, self: s.self });
    // Up, hold, down, and a long look at the game.
    const t = (this.time * 0.16 + s.self * 3) % 1;
    const up = smooth(t / 0.09) * (1 - smooth((t - 0.24) / 0.09));
    const i = s.hand === 1 ? 1 : 0;
    const side = i === 0 ? 1 : -1;
    const rest: V3 = [side * 4.2, 10.2, 5.4];
    const mouth: V3 = [side * 1.1, 17.2, 6.2];
    const at: V3 = [lerp(rest[0], mouth[0], up), lerp(rest[1], mouth[1], up), lerp(rest[2], mouth[2], up)];
    keys.hands[i] = at;
    keys.thumbs[i] = [0, 1, 0.1 - 0.5 * up];
    keys.look = [keys.look[0] * (1 - up), keys.look[1] + 0.45 * up, keys.look[2]];
    s.figure.pose(keys, this.time, 0);
    s.can.position.set(...inWorld(root, [at[0], at[1] + 1.1, at[2] + 0.7]));
    s.can.rotation.set(0, root.rotation.y, 0);
    s.can.rotateX(-0.9 * up);
  }

  /** How far through the night it is: 0 at the first faceoff, 1 by the end of the third. */
  private late(): number {
    const m = this.sim.match;
    return m ? Math.min(1, (Math.min(MATCH.periods, m.period) - m.clock / Math.max(1, m.period > MATCH.periods ? MATCH.overtimeSeconds : MATCH.periodSeconds)) / MATCH.periods) : 0;
  }

  /** How out of breath a skater is, 0 to 1. */
  puffOf(index: number): number {
    return this.actors[index]?.puff ?? 0;
  }

  /** Over somebody's head, in the picture: a skater, a goalie (10 the near one, 11 the far one) or the referee (12). Null when he is not on the ice. */
  headOf(who: number): { x: number; y: number } | null {
    const figure = who < 10 ? this.actors[who]?.figure : who === 12 ? this.referee : this.goalies[this.sim.goalies.findIndex((g) => (g.end === 'bottom' ? 10 : 11) === who)]?.figure;
    if (!figure?.root.visible || (who < 10 && this.sim.skaters[who]?.out)) return null;
    const p = figure.root.position;
    return this.toScreen(p.x + this.sim.rink.centerX, p.z + this.sim.rink.centerY, 31);
  }

  frame(f: Frame3D): void {
    const { sim } = this;
    const { rink, puck } = sim;
    this.time += f.dt;
    let used = 0;
    const m4 = new THREE.Matrix4();
    const blob = (x: number, z: number, k: number): void => {
      this.blobs.setMatrixAt(used++, m4.makeScale(k, 1, k).setPosition(x, 0.05, z));
    };
    for (const s of sim.skaters) {
      const a = this.actors[s.index];
      if (a) this.skater(s, a, f, blob);
    }
    sim.goalies.forEach((g, i) => {
      const me = this.goalies[i];
      if (!me) return;
      me.figure.root.visible = sim.match?.phase !== 'intermission';
      if (!me.figure.root.visible) return;
      const [x, z] = [g.x - rink.centerX, g.y - rink.centerY];
      const state = f.poses[i];
      const holding = sim.caughtBy === i && !this.toss;
      const saving = holding || (state !== undefined && state.time > 0);
      const pose = holding ? (sim.caughtHow === 'glove' ? 'glove' : 'cover') : state && state.time > 0 ? state.pose : Math.abs(g.vx) > 8 ? 'shuffle' : Math.abs(puck.y - g.y) > rink.blueLineOffset + 190 || sim.match?.phase === 'whistle' ? 'idle' : 'ready';
      me.k = saving ? Math.min(1, me.k + f.dt * 9) : 0;
      // He squares up to the puck, within reason.
      const home = g.end === 'top' ? Math.PI / 2 : -Math.PI / 2;
      const turn = wrap(Math.atan2(puck.y - g.y, puck.x - g.x) - home);
      me.yaw += wrap(home + Math.max(-0.75, Math.min(0.75, turn * 0.6)) - me.yaw) * (1 - Math.exp(-7 * f.dt));
      // He starts and stops with his weight: drawn a hair behind where he is, never enough to matter to a shot.
      me.x += (x - me.x) * (1 - Math.exp(-22 * f.dt));
      me.figure.root.position.set(me.x, 0, z);
      me.figure.root.rotation.y = Math.PI / 2 - me.yaw;
      const want = goalieKeys({ time: this.time + i, pose, k: me.k, slide: g.vx, side: me.side, gaze: -wrap(home + turn - me.yaw) });
      me.keys = me.keys ? blend(me.keys, want, 1 - Math.exp(-(saving ? 40 : pose === 'idle' ? 3 : 11) * f.dt)) : want;
      me.figure.pose(me.keys, this.time + i, 0.02);
      blob(me.x, z, 1.25);
    });
    for (let i = sim.goalies.length; i < this.goalies.length; i++) (this.goalies[i] as { figure: Figure }).figure.root.visible = false;

    const ref = sim.referee;
    this.referee.root.visible = ref !== null && sim.match?.phase !== 'intermission';
    if (ref && this.referee.root.visible) {
      const [x, z] = [ref.x - rink.centerX, ref.y - rink.centerY];
      const speed = Math.hypot(ref.vx, ref.vy);
      const toPuck = Math.atan2(puck.y - ref.y, puck.x - ref.x);
      this.refYaw += wrap((speed > 40 ? Math.atan2(ref.vy, ref.vx) : toPuck) - this.refYaw) * (1 - Math.exp(-6 * f.dt));
      this.referee.root.position.set(x, 0, z);
      this.referee.root.rotation.y = Math.PI / 2 - this.refYaw;
      const m = sim.match;
      const spot = m && m.phase === 'faceoff' ? dropSpot(rink, m.dot) : null;
      const want = refereeKeys({ time: this.time, speed: speed / 170, stride: ref.stride, signal: ref.signalTime > 0 ? ref.signal : null, dropping: spot !== null && Math.hypot(spot.x - ref.x, spot.y - ref.y) < 5, gaze: -wrap(toPuck - this.refYaw) });
      this.refKeys = this.refKeys ? blend(this.refKeys, want, 1 - Math.exp(-13 * f.dt)) : want;
      this.referee.pose(this.refKeys, this.time, 0.02 + speed / 2600);
      blob(x, z, 0.9);
    }
    for (const s of this.spares) this.sip(s);
    this.blobs.count = used;
    this.blobs.instanceMatrix.needsUpdate = true;

    const [px, py, pz] = this.placePuck(f);

    // Between periods the ice belongs to the machine.
    const between = sim.match?.phase === 'intermission';
    if (between !== this.wasBreak) {
      this.wasBreak = between;
      this.machine.park();
      this.done = false;
      this.effects.clean();
      this.ice.gloss.value = 1;
    }
    if (!between) this.ice.gloss.value = Math.max(0.25, this.ice.gloss.value - f.dt / 260);
    this.arena.setGate(between && !this.done);
    if (between && !this.done && this.arena.gateIsOpen()) this.done = this.machine.step(this.time, f.dt);
    this.machine.root.visible = between || this.view.y < rink.centerY;
    this.puck.visible = !between;
    this.puckDot.visible = !between;
    this.puck.position.set(px, py, pz);
    this.puck.rotation.y += f.dt * Math.hypot(puck.vx, puck.vy) * 0.03;
    // In the air it flutters; in a hand it is held by its edge.
    this.puck.rotation.x = this.holder === 'hand' ? 1.1 : Math.sin(this.time * 24) * Math.min(0.4, Math.max(0, py - 0.6) * 0.07);
    this.puckDot.position.set(px, 0.07, pz);
    for (const g of this.ghost) {
      g.visible = !between && this.holder !== 'hand' && this.holder !== 'glove' && puck.state !== 'inNet';
      g.position.set(px, py, pz);
    }
    const fast = this.holder === 'loose' && puck.state === 'free' && Math.hypot(puck.vx, puck.vy) > 230;
    if (fast) this.trailAt.unshift({ x: px, y: py, z: pz });
    else if (this.trailAt.length) this.trailAt.pop();
    if (this.trailAt.length > 6) this.trailAt.length = 6;
    this.trail.visible = this.trailAt.length > 1;
    if (this.trail.visible) {
      const at = this.trail.geometry.getAttribute('position') as THREE.BufferAttribute;
      this.trailAt.forEach((t, i) => at.setXYZ(i, t.x, t.y, t.z));
      this.trail.geometry.setDrawRange(0, this.trailAt.length);
      at.needsUpdate = true;
    }
    const mark = (mesh: THREE.Mesh, index: number): void => {
      const s = sim.skaters[index];
      const a = this.actors[index];
      mesh.visible = !!s && !s.out && sim.teams && !between;
      if (a && mesh.visible) mesh.position.set(a.figure.root.position.x, 0.1, a.figure.root.position.z);
    };
    mark(this.you, sim.controlled);
    mark(this.mate, f.mate);
    this.you.scale.setScalar(1 + Math.sin(this.time * 6) * 0.03);

    if (sim.match) this.arena.showBoard({ names: this.setup.names, score: sim.score, clock: clockText(sim.match.clock), period: periodText(sim.match.period) });

    this.look(f, between);
    this.arena.update(this.time, f.dt);
    this.effects.update(f.dt);
    this.draw();
  }

  /**
   * Where the puck is drawn. The figures reach further than the simulation's sticks do, so on a stick it is drawn against
   * the blade you can see; in a goalie's glove or the referee's hand it is drawn there. Off any of them it leaves from
   * where it was seen, on a straight line, and is back exactly where the simulation has it well before it gets anywhere.
   */
  private placePuck(f: Frame3D): V3 {
    const { sim, seen } = this;
    const { rink, puck } = sim;
    const m = sim.match;
    const jumped = Math.hypot(puck.x - f.prevPuck.x, puck.y - f.prevPuck.y) > 40;
    const simX = (jumped ? puck.x : lerp(f.prevPuck.x, puck.x, f.alpha)) - rink.centerX;
    const simZ = (jumped ? puck.y : lerp(f.prevPuck.y, puck.y, f.alpha)) - rink.centerY;
    const c = puck.state === 'carried' ? sim.carrier() : null;
    const a = c ? this.actors[c.index] : undefined;
    const goalie = this.goalies[sim.caughtBy];
    const ref = sim.referee && this.refKeys ? this.refKeys : null;

    // Dead, and everybody is off to the next faceoff: somebody flips it to the referee.
    if (!m || (m.phase !== 'whistle' && m.phase !== 'faceoff')) this.toss = null;
    else if (!this.toss && ref && m.phase === 'whistle' && puck.state === 'held' && m.stopped > 1.2 && Math.hypot(puck.vx, puck.vy) < 60) {
      const far = Math.hypot(this.referee.root.position.x - seen.x, this.referee.root.position.z - seen.z);
      this.toss = { t: 0, time: 0.4 + far / 260, from: [seen.x, seen.y, seen.z] };
    }

    const palm = (): V3 => {
      const [x, y, z] = (ref as Keys).hands[1];
      return inWorld(this.referee.root, [x + 0.3, y - 1.3, z + 0.9]);
    };
    let to: V3;
    let holder: Holder = 'loose';
    if (a && c) {
      holder = 'stick';
      // On the blade while the blade is down; when he winds up, the stick goes back and the puck stays in front of him.
      const root = a.figure.root.position;
      const [hx, hz] = [root.x + Math.cos(a.yaw) * FEEL.stickReach * 1.35, root.z + Math.sin(a.yaw) * FEEL.stickReach * 1.35];
      const at = { x: lerp(hx, a.tip.x, a.tip.down) + puck.x - sim.bladeX(c) + rink.centerX, y: lerp(hz, a.tip.z, a.tip.down) + puck.y - sim.bladeY(c) + rink.centerY, vx: 0, vy: 0 };
      // The blade he is drawn with reaches further than the simulation's: not through the boards or the net.
      collideWithBoards(at, FEEL.puckRadius, 0, rink);
      for (const end of ['top', 'bottom'] as const) collideWithBox(at, puck.x, puck.y, FEEL.puckRadius, 0, netBox(rink, end));
      to = [at.x - rink.centerX, 0.45, at.y - rink.centerY];
    } else if (this.toss && ref) {
      this.toss.t += f.dt;
      const k = Math.min(1, this.toss.t / this.toss.time);
      const [hx, hy, hz] = palm();
      const { from } = this.toss;
      holder = k < 1 ? 'loose' : 'hand';
      to = [lerp(from[0], hx, k), lerp(from[1], hy, k) + 4 * (3 + this.toss.time * 9) * k * (1 - k), lerp(from[2], hz, k)];
    } else if (puck.state === 'held' && m?.phase === 'faceoff' && ref) {
      holder = 'hand';
      to = palm();
    } else if (puck.state === 'held' && goalie?.keys) {
      holder = 'glove';
      const [x, y, z] = goalie.keys.hands[0];
      to = sim.caughtHow === 'glove' ? inWorld(goalie.figure.root, [x + 0.9, y + 0.7, z + 1.2]) : inWorld(goalie.figure.root, [x, 0, z + 0.6]);
      to[1] = Math.max(0.45, to[1]);
    } else {
      to = [simX, 0.45 + puck.z, simZ];
    }

    if (jumped || Math.hypot(to[0] - seen.x, to[2] - seen.z) > 70) {
      // Put somewhere else altogether: there is no way from there to here.
      this.shift.x = this.shift.z = this.rise = 0;
      this.grip = 1;
      this.trailAt.length = 0;
    } else if (holder !== this.holder || (c && c.index !== this.owner)) {
      this.rise = seen.y - to[1];
      this.grip = 0;
      if (holder === 'loose' && !this.toss) {
        // From where it was seen, going the way it is going.
        this.shift.x = seen.x + puck.vx * f.dt - simX;
        this.shift.z = seen.z + puck.vy * f.dt - simZ;
        const line = goalLineY(rink, puck.vy < 0 ? 'top' : 'bottom');
        this.runOut = Math.max(30, Math.min(90, Math.abs(line - puck.y) * 0.6));
      }
    }
    this.holder = holder;
    this.owner = c ? c.index : -1;
    this.rise *= Math.exp(-15 * f.dt);
    if (this.toss) this.shift.x = this.shift.z = this.rise = 0;
    else if (holder === 'loose') {
      const gone = Math.hypot(puck.vx, puck.vy) * f.dt;
      const keep = this.runOut > gone ? (1 - gone / this.runOut) * Math.exp(-2.5 * f.dt) : 0;
      this.runOut = Math.max(0, this.runOut - gone);
      if (gone > 0.02 || this.runOut === 0) {
        this.shift.x *= keep;
        this.shift.z *= keep;
      }
      to[0] += this.shift.x;
      to[2] += this.shift.z;
    } else if (this.grip < 1) {
      // Taken: it comes in to him over a moment, going along with him, and from then on it does what his hands do.
      this.grip = Math.min(1, this.grip + f.dt / 0.2);
      const [vx, vz] = c ? [c.vx, c.vy] : [0, 0];
      const pull = Math.max(1 - Math.exp(-16 * f.dt), this.grip ** 3);
      to[0] = lerp(seen.x + vx * f.dt, to[0], pull);
      to[2] = lerp(seen.z + vz * f.dt, to[2], pull);
    }
    to[1] = Math.max(0.45, to[1] + this.rise);
    [seen.x, seen.y, seen.z] = to;
    return to;
  }

  private look(f: Frame3D, between: boolean): void {
    const { sim } = this;
    const { rink, puck } = sim;
    const at = between ? { x: this.machine.truck.x + rink.centerX, y: this.machine.truck.z + rink.centerY + 14, vy: 0 } : sim.teams ? puck : { x: sim.skater.x, y: sim.skater.y, vy: sim.skater.vy };
    // Whistled down, everybody heads for the next faceoff, the camera too.
    const m = sim.match;
    const stopped = m !== null && (m.phase === 'whistle' || m.phase === 'faceoff');
    const next = m !== null && m.phase === 'whistle' && m.stopped > (m.reason === 'goal' ? (m.period > MATCH.periods ? Infinity : MATCH.celebrate + 0.2) : 0.6) ? { ...m.dot, vy: 0 } : null;
    const star = f.focus >= 0 ? sim.skaters[f.focus] : undefined;
    this.close += ((star && !star.out ? 1 : 0) - this.close) * (1 - Math.exp(-(star ? 2.6 : 5) * f.dt));
    const aim = cameraAim(rink, next ?? at, f.lead, this.camera.aspect);
    if (star && !star.out) Object.assign(aim, { x: star.x, y: star.y + 6 });
    this.view = followCamera(this.view, aim, f.dt, stopped && !star ? CAMERA3D.stroll : CAMERA3D.follow);
    this.arena.showNearRail(this.close < 0.12);
    const near = this.close * this.close * (3 - 2 * this.close);
    this.kick = Math.max(0, this.kick - f.dt * 12);
    const shake = Math.sin(this.time * 61) * this.kick;
    // Nobody holds a camera perfectly still.
    const breath = Math.sin(this.time * 0.7) * 0.5;
    const pitch = ((CAMERA3D.pitch + (CAMERA3D.closePitch - CAMERA3D.pitch) * near) * Math.PI) / 180;
    const away = cameraDistance(this.camera.aspect, this.view.zoom * (this.setup.near ? CAMERA3D.phone : 1) * (1 + (CAMERA3D.closeUp - 1) * near));
    const [cx, cz] = [this.view.x - rink.centerX, this.view.y - rink.centerY];
    this.camera.position.set(cx + shake * 0.5 + breath, Math.sin(pitch) * away + shake * 0.7, cz + Math.cos(pitch) * away);
    this.camera.lookAt(cx + breath * 0.6, 5 + 9 * near, cz);
    this.arena.seenFrom(this.camera.position.y);
    this.camera.updateProjectionMatrix();
    this.camera.updateMatrixWorld();
    this.target.set(cx + breath * 0.6, 5 + 9 * near, cz);
    this.key.position.set(cx - 190, 380, cz + 90);
    this.key.target.position.set(cx, 0, cz);
    this.fill.position.set(cx + 150, 260, cz - 260);
    this.fill.target.position.set(cx, 0, cz);
  }
  private readonly target = new THREE.Vector3();

  private draw(): void {
    const people = [...this.actors.map((a) => a.figure), ...this.goalies.map((g) => g.figure), this.referee];
    this.gl.shadowMap.needsUpdate = !this.light;
    if (!this.light) {
      // First from under the ice, with the marks and the soft shadows put away.
      const away = [this.you, this.mate, this.blobs, this.puckDot, ...this.ghost, this.trail, this.effects.root, this.arena.house];
      const seen = away.map((o) => o.visible);
      for (const o of away) o.visible = false;
      for (const p of people) p.mirror(true);
      this.ice.reflect(this.scene, this.camera, this.target);
      for (const p of people) p.mirror(false);
      away.forEach((o, i) => (o.visible = seen[i] as boolean));
      // Then leave out anyone who is not in the picture, and draw the rest as finely as their size in it deserves.
      const tall = (this.size.h * this.size.share * 25 * SCALE) / (2 * Math.tan((CAMERA3D.fov * Math.PI) / 360));
      for (const p of people) {
        const at = this.toScreen(p.root.position.x + this.sim.rink.centerX, p.root.position.z + this.sim.rink.centerY, 12);
        p.show(at.x > -0.12 && at.x < 1.12 && at.y > -0.16 && at.y < 1.18 / this.size.share, tall / this.camera.position.distanceTo(p.root.position) > FINE_FROM);
      }
    }
    this.lens.draw(this.scene, this.camera, this.time);
  }

  /** A head-and-shoulders picture of a man on the roster (0 to 9 the skaters, 10 and 11 the goalies), as an image address. */
  portrait(index: number): string {
    const figure = index < 10 ? this.actors[index]?.figure : this.goalies[this.sim.goalies.findIndex((g) => (g.end === 'bottom' ? 10 : 11) === index)]?.figure;
    if (!figure) return '';
    const [w, h] = [300, 340];
    const studio = new THREE.Scene();
    const team = index < 10 ? (index < 5 ? 0 : 1) : index - 10;
    studio.background = new THREE.Color(this.setup.colours[team as 0 | 1]).lerp(new THREE.Color(0x3a4048), 0.55).multiplyScalar(0.55);
    studio.environment = this.around.texture;
    studio.environmentIntensity = 0.75;
    const lamp = new THREE.DirectionalLight(0xfff2e2, 2.6);
    lamp.position.set(-30, 50, 60);
    const back = new THREE.DirectionalLight(0xbfd4ff, 1.8);
    back.position.set(40, 40, -50);
    studio.add(lamp, back);
    const root = figure.root;
    const was = { parent: root.parent, at: root.position.clone(), turn: root.rotation.y, seen: root.visible };
    root.position.set(0, 0, 0);
    root.rotation.y = 0.28;
    root.visible = true;
    figure.pose({ ...refereeKeys({ time: 2, speed: 0, stride: 0, signal: null, dropping: false, gaze: -0.12 }), look: [-0.12, 0.02, 1] }, 0, 0);
    figure.show(true, true);
    studio.add(root);
    const eye = new THREE.PerspectiveCamera(15, w / h, 1, 400);
    eye.position.set(0, 25.5, 48);
    eye.lookAt(0, 23.2, 0);
    eye.updateMatrixWorld();
    const lens = new Lens(this.gl, true);
    lens.resize(w, h);
    const out = new THREE.WebGLRenderTarget(w, h);
    lens.draw(studio, eye, 0, out);
    const pixels = new Uint8Array(w * h * 4);
    this.gl.readRenderTargetPixels(out, 0, 0, w, h, pixels);
    this.gl.setRenderTarget(null);
    was.parent?.add(root);
    root.position.copy(was.at);
    root.rotation.y = was.turn;
    root.visible = was.seen;
    lens.dispose();
    out.dispose();
    const c = document.createElement('canvas');
    [c.width, c.height] = [w, h];
    const g = c.getContext('2d');
    if (!g) return '';
    const image = g.createImageData(w, h);
    // The page has its first row at the top.
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const [a, b] = [((h - 1 - y) * w + x) * 4, (y * w + x) * 4];
        for (let k = 0; k < 3; k++) image.data[b + k] = pixels[a + k] as number;
        image.data[b + 3] = 255;
      }
    }
    g.putImageData(image, 0, 0);
    return c.toDataURL('image/png');
  }

  /** Where a spot on the ice (rink coordinates, and height) is in the picture, as shares of its width and height. */
  toScreen(x: number, y: number, height = 0): { x: number; y: number } {
    const v = new THREE.Vector3(x - this.sim.rink.centerX, height, y - this.sim.rink.centerY).project(this.camera);
    return { x: (v.x + 1) / 2, y: (1 - v.y) / 2 / this.size.share };
  }

  dispose(): void {
    for (const a of [...this.actors, ...this.goalies]) a.figure.dispose();
    this.referee.dispose();
    for (const s of this.spares) s.figure.dispose();
    this.machine.dispose();
    this.arena.dispose();
    this.ice.dispose();
    this.effects.dispose();
    this.lens.dispose();
    this.around.dispose();
    for (const j of this.junk) j.dispose();
  }
}
