/**
 * The building for the 2.5D view: boards, glass, nets, benches, bleachers, scoreboard and the crowd, made in code from the
 * same geometry the simulation plays on (sim/rink.ts), so what you see is what the puck hits. Physically based
 * materials, a lit sheet in a dim barn. Temporary, code-made art (Decision 111).
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Rng } from '../../core/rng';
import { boxDoor } from '../sim/match';
import { goalLineY } from '../sim/rink';
import type { RinkEnd, RinkGeometry } from '../sim/rink';
import { Crowd } from './crowd';
import type { Seat } from './crowd';
import { LETTERS } from './figure';
import type { Models } from './model';

const BOARDS = 14;
const SIDE_GLASS = 17;
const END_GLASS = 24;
/** The gate for the ice machine: where along the boards (3D z) and half its width. */
export const GATE = { z: -212, half: 27 } as const;
/** How dark it is away from the ice. */
const DIM = 0.34;

const matt = (color: number, roughness = 0.8, extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial => new THREE.MeshStandardMaterial({ color, roughness, ...extra });
/** Something out of the light: the building beyond the glass. */
const dim = (color: number, roughness = 0.9, extra: THREE.MeshStandardMaterialParameters = {}): THREE.MeshStandardMaterial => {
  const m = matt(color, roughness, { envMapIntensity: DIM, ...extra });
  m.color.multiplyScalar(DIM);
  return m;
};

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  [c.width, c.height] = [w, h];
  const g = c.getContext('2d');
  if (!g) throw new Error('no canvas');
  return [c, g];
}

function texture(c: HTMLCanvasElement): THREE.CanvasTexture {
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 12;
  return t;
}

type Path = { x: number; z: number; run: number }[];

/** The outline of the sheet in 3D (x across, z down the rink), grown by `out`, clockwise from the top left. */
export function outline(r: RinkGeometry, out: number, step = 8): Path {
  const R = r.cornerRadius + out;
  const [l, t, rt, b] = [r.left - out, r.top - out, r.right + out, r.bottom + out];
  const raw: [number, number][] = [];
  const line = (x0: number, y0: number, x1: number, y1: number): void => {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / step));
    for (let i = 0; i < n; i++) raw.push([x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);
  };
  // The same number of steps whatever the radius, so two outlines always match point for point.
  const arcs = Math.ceil((r.cornerRadius * Math.PI) / 2 / step);
  const arc = (cx: number, cy: number, from: number): void => {
    for (let i = 0; i < arcs; i++) raw.push([cx + Math.cos(from + (i / arcs) * (Math.PI / 2)) * R, cy + Math.sin(from + (i / arcs) * (Math.PI / 2)) * R]);
  };
  line(l + R, t, rt - R, t);
  arc(rt - R, t + R, -Math.PI / 2);
  line(rt, t + R, rt, b - R);
  arc(rt - R, b - R, 0);
  line(rt - R, b, l + R, b);
  arc(l + R, b - R, Math.PI / 2);
  line(l, b - R, l, t + R);
  arc(l + R, t + R, Math.PI);
  raw.push(raw[0] as [number, number]);
  let run = 0;
  return raw.map(([x, y], i) => {
    const was = raw[i - 1];
    if (was) run += Math.hypot(x - was[0], y - was[1]);
    return { x: x - r.centerX, z: y - r.centerY, run };
  });
}

type Skip = (p: { x: number; z: number }) => boolean;

/** A strip between two outlines at two heights, facing the ice, with its picture running along it. */
function strip(a: Path, ya: number, b: Path, yb: number, repeat: number, skip?: Skip): THREE.BufferGeometry {
  const total = a[a.length - 1]?.run ?? 1;
  const pos: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  a.forEach((p, i) => {
    const q = b[i] ?? p;
    pos.push(p.x, ya, p.z, q.x, yb, q.z);
    const u = (p.run / total) * repeat;
    uv.push(u, 0, u, 1);
    const before = a[i - 1];
    if (before && !(skip && skip(p) && skip(before))) index.push(i * 2 - 2, i * 2, i * 2 - 1, i * 2, i * 2 + 1, i * 2 - 1);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** A box with its edges taken off. */
function block(w: number, h: number, d: number, x: number, y: number, z: number, soft = 0.25): THREE.BufferGeometry {
  const s = Math.min(soft, w / 2.2, h / 2.2, d / 2.2);
  const shape = new THREE.Shape();
  const [a, b] = [w / 2 - s, h / 2 - s];
  shape.moveTo(-a, -b);
  shape.lineTo(a, -b);
  shape.lineTo(a, b);
  shape.lineTo(-a, b);
  shape.closePath();
  return new THREE.ExtrudeGeometry(shape, { depth: d - 2 * s, bevelEnabled: true, bevelThickness: s, bevelSize: s, bevelSegments: 2, curveSegments: 1 }).translate(x, y, z - d / 2 + s);
}

const merge = (list: THREE.BufferGeometry[]): THREE.BufferGeometry => {
  const flat = list.map((g) => (g.index ? g.toNonIndexed() : g));
  const out = mergeGeometries(flat) as THREE.BufferGeometry;
  for (const g of list) g.dispose();
  return out;
};

/** A quarter of the way round: white plastic, a yellow kick plate, a season's puck marks, and made-up local advertisers. */
function boardsPicture(seed: number): HTMLCanvasElement {
  const [W, H] = [4096, 256];
  const [c, g] = canvas(W, H);
  const rng = new Rng(seed).fork('boards');
  g.fillStyle = '#e9ecee';
  g.fillRect(0, 0, W, H);
  // Placeholder advertisers for the town. All invented.
  const ads: { back: string; draw: (x: number, w: number) => void }[] = [
    { back: '#10306f', draw: (x, w) => say('PUCK FALLS', x, w, '#f4f6f8', 104, `800 104px ${LETTERS}`) },
    { back: '#f1f2f2', draw: (x, w) => { say("Dottie's Diner", x, w, '#b3202e', 100, '400 104px Lobster, Georgia, serif'); say('BREAKFAST ALL DAY', x, w * 0.62, '#2a2a2a', 26, `600 30px ${LETTERS}`, 62); } },
    { back: '#15171b', draw: (x, w) => { g.fillStyle = '#d6a532'; g.fillRect(x - w * 0.46, 44, 10, 120); say('LAST CALL TAP ROOM', x + 12, w * 0.92, '#e8dcc0', 84, `600 88px ${LETTERS}`); } },
    { back: '#b51f2d', draw: (x, w) => say('BEER LEAGUE HOCKEY', x, w, '#f6f6f6', 92, `800 96px ${LETTERS}`) },
    { back: '#f1f2f2', draw: (x, w) => { say('SHARP EDGE', x, w, '#14181f', 84, `800 96px ${LETTERS}`, -14); say('SKATES & SHARPENING', x, w * 0.8, '#1d63a8', 36, `600 38px ${LETTERS}`, 50); } },
    { back: '#d9781c', draw: (x, w) => say('BENDER AUTO BODY', x, w, '#15171b', 92, `800 96px ${LETTERS}`) },
  ];
  function say(text: string, x: number, w: number, ink: string, size: number, font: string, dy = 0): void {
    g.font = font;
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.fillStyle = ink;
    const k = Math.min(1.25, (w * 0.88) / Math.max(1, g.measureText(text).width));
    g.save();
    g.translate(x, 104 + dy + size * 0.03);
    g.scale(k, 1);
    g.fillText(text, 0, 0);
    g.restore();
  }
  const each = W / ads.length;
  ads.forEach((ad, i) => {
    const [x, w] = [i * each + 34, each - 68];
    g.fillStyle = ad.back;
    g.fillRect(x, 26, w, 158);
    ad.draw(x + w / 2, w);
  });
  // Panel seams, then a season of pucks and sticks.
  for (let x = 0; x < W; x += W / 16) {
    g.fillStyle = 'rgba(30,38,50,0.34)';
    g.fillRect(x, 0, 2.5, H);
    g.fillStyle = 'rgba(255,255,255,0.5)';
    g.fillRect(x + 2.5, 0, 2, H);
  }
  g.lineCap = 'round';
  for (let i = 0; i < 620; i++) {
    const [x, y] = [rng.next() * W, 40 + Math.pow(rng.next(), 0.6) * 205];
    g.strokeStyle = `rgba(18,18,22,${0.05 + rng.next() * 0.26})`;
    g.lineWidth = 1.5 + rng.next() * 5;
    const len = 4 + rng.next() * rng.next() * 70;
    const a = (rng.next() - 0.5) * 0.5;
    g.beginPath();
    g.moveTo(x, y);
    g.lineTo(x + Math.cos(a) * len, y + Math.sin(a) * len);
    g.stroke();
  }
  g.fillStyle = '#d8ae24';
  g.fillRect(0, 210, W, 46);
  g.fillStyle = 'rgba(0,0,0,0.28)';
  g.fillRect(0, 208, W, 3);
  for (let i = 0; i < 260; i++) {
    g.fillStyle = `rgba(20,20,20,${0.05 + rng.next() * 0.2})`;
    g.fillRect(rng.next() * W, 212 + rng.next() * 40, 3 + rng.next() * 40, 1 + rng.next() * 3);
  }
  // It darkens toward the ice.
  const shade = g.createLinearGradient(0, 0, 0, H);
  shade.addColorStop(0, 'rgba(0,0,0,0)');
  shade.addColorStop(0.75, 'rgba(20,30,50,0.05)');
  shade.addColorStop(1, 'rgba(20,30,50,0.32)');
  g.fillStyle = shade;
  g.fillRect(0, 0, W, H);
  return c;
}

function netPicture(): HTMLCanvasElement {
  const [c, g] = canvas(128, 128);
  g.strokeStyle = 'rgba(246,247,248,1)';
  g.lineWidth = 6;
  for (let i = -128; i <= 256; i += 32) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i + 128, 128);
    g.moveTo(i + 128, 0);
    g.lineTo(i, 128);
    g.stroke();
  }
  return c;
}

/** Poured concrete, or painted block when `courses` is set. */
function rough(seed: number, base: string, courses = 0): HTMLCanvasElement {
  const [c, g] = canvas(512, 512);
  const rng = new Rng(seed).fork('rough');
  g.fillStyle = base;
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 1400; i++) {
    g.fillStyle = rng.next() < 0.5 ? 'rgba(255,255,255,0.035)' : 'rgba(0,0,0,0.05)';
    const s = 2 + rng.next() * rng.next() * 60;
    g.beginPath();
    g.ellipse(rng.next() * 512, rng.next() * 512, s, s * (0.3 + rng.next() * 0.7), rng.next() * 3, 0, 7);
    g.fill();
  }
  if (courses) {
    g.strokeStyle = 'rgba(0,0,0,0.35)';
    g.lineWidth = 3;
    for (let y = 0; y < 512; y += 512 / courses) {
      g.beginPath();
      g.moveTo(0, y);
      g.lineTo(512, y);
      const shift = (y / (512 / courses)) % 2 ? 32 : 0;
      for (let x = shift; x < 512; x += 64) {
        g.moveTo(x, y);
        g.lineTo(x, y + 512 / courses);
      }
      g.stroke();
    }
  }
  return c;
}

export interface ArenaOptions { light: boolean }

/** What the scoreboard on the end wall says. */
export interface Board { names: readonly [string, string]; score: readonly [number, number]; clock: string; period: string }

export class Arena3D {
  readonly root = new THREE.Group();
  /** Everything beyond the glass: not worth a place in the reflections. */
  readonly house = new THREE.Group();
  private place: THREE.Group = this.root;
  private nearRail: THREE.Mesh[] = [];
  private readonly nets: Record<RinkEnd, THREE.Group>;
  private readonly lamps: Record<RinkEnd, { light: THREE.PointLight; glow: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>; time: number }>;
  private ripple: Record<RinkEnd, number> = { top: 0, bottom: 0 };
  private crowd: Crowd | null = null;
  private cheer = 0;
  private readonly junk: { dispose(): void }[] = [];
  private readonly doors: THREE.Group[] = [];
  /** 0 shut, 1 open. */
  private open = 0;
  private wantOpen = false;
  private readonly led: { map: THREE.CanvasTexture; g: CanvasRenderingContext2D; shown: string };

  constructor(private readonly rink: RinkGeometry, files: Models, private readonly colours: readonly [number, number], private readonly options: ArenaOptions) {
    this.walls();
    this.nets = { top: this.net('top'), bottom: this.net('bottom') };
    this.lamps = { top: this.lamp('top'), bottom: this.lamp('bottom') };
    this.benches();
    this.root.add(this.house);
    this.place = this.house;
    this.stands(files);
    this.garage();
    this.led = this.scoreboard();
  }

  private keep<T extends { dispose(): void }>(x: T): T {
    this.junk.push(x);
    return x;
  }

  private mesh(g: THREE.BufferGeometry, m: THREE.Material, shade = false): THREE.Mesh {
    const mesh = new THREE.Mesh(this.keep(g), this.keep(m));
    mesh.receiveShadow = shade && !this.options.light;
    this.place.add(mesh);
    return mesh;
  }

  /** Is this spot on the boards inside the machine's gate? */
  private readonly inGate: Skip = (p) => p.x > 100 && Math.abs(p.z - GATE.z) < GATE.half + 1;
  /** The near end: the camera is behind it, so its glass is left out, as if it were shooting through. */
  private readonly nearEnd: Skip = (p) => p.z > (this.rink.bottom - this.rink.top) / 2 - this.rink.cornerRadius - 4;
  private readonly farEnd: Skip = (p) => p.z < -(this.rink.bottom - this.rink.top) / 2 + this.rink.cornerRadius + 4;

  private walls(): void {
    const r = this.rink;
    const face = outline(r, 0);
    const map = this.keep(texture(boardsPicture(3)));
    map.wrapS = THREE.RepeatWrapping;
    // Seen from the ice side only: the near boards never hide the play in front of them.
    this.mesh(strip(face, 0, face, BOARDS - 0.9, 4, this.inGate), matt(0xffffff, 0.36, { map, envMapIntensity: 0.9 }), true);
    // The cap rail: a lip over the ice, and a flat top wide enough for a bottle.
    const rail = matt(0x1c3f86, 0.38);
    const [lip, back] = [outline(r, -0.45), outline(r, 3)];
    const flat = outline(r, -0.1);
    const cap = (skip: Skip): THREE.Mesh[] => [this.mesh(strip(lip, BOARDS - 1, lip, BOARDS - 0.1, 1, skip), rail), this.mesh(strip(lip, BOARDS - 0.1, flat, BOARDS + 0.12, 1, skip), rail), this.mesh(strip(flat, BOARDS + 0.12, back, BOARDS + 0.12, 1, skip), rail, true)];
    cap((p) => this.inGate(p) || this.nearEnd(p));
    // The near end's rail on its own: it is taken away when the camera comes down behind it.
    this.nearRail = cap((p) => !this.nearEnd(p));

    const at = outline(r, 1.5);
    const glass = new THREE.MeshStandardMaterial({ color: 0xb9ced8, roughness: 0.06, transparent: true, opacity: 0.1, envMapIntensity: 1.3, depthWrite: false });
    const sides = this.mesh(strip(at, BOARDS, at, BOARDS + SIDE_GLASS, 1, (p) => this.inGate(p) || this.nearEnd(p) || this.farEnd(p)), glass);
    const far = this.mesh(strip(at, BOARDS, at, BOARDS + END_GLASS, 1, (p) => !this.farEnd(p)), glass);
    for (const g of [sides, far]) g.renderOrder = 8;
    // The top edge of every pane catches the light.
    const shine = matt(0xe8f3f7, 0.12, { transparent: true, opacity: 0.28 });
    const upper = outline(r, 1.9);
    this.mesh(strip(at, BOARDS + SIDE_GLASS, upper, BOARDS + SIDE_GLASS + 0.05, 1, (p) => this.inGate(p) || this.nearEnd(p) || this.farEnd(p)), shine).renderOrder = 9;
    this.mesh(strip(at, BOARDS + END_GLASS, upper, BOARDS + END_GLASS + 0.05, 1, (p) => !this.farEnd(p)), shine).renderOrder = 9;
    const posts: THREE.BufferGeometry[] = [];
    let last = -99;
    for (const p of outline(r, 1.9, 4)) {
      if (p.run - last < 15.8 || this.nearEnd(p) || this.inGate(p)) continue;
      last = p.run;
      const h = this.farEnd(p) ? END_GLASS : SIDE_GLASS;
      posts.push(new THREE.CylinderGeometry(0.34, 0.34, h, 7).translate(p.x, BOARDS + h / 2, p.z));
    }
    this.mesh(merge(posts), matt(0xaab2b8, 0.35, { metalness: 0.9 }));
  }

  private net(end: RinkEnd): THREE.Group {
    const r = this.rink;
    const back = end === 'top' ? -1 : 1;
    const h = r.netFrontHeight;
    const w = r.mouthHalfWidth + 0.8;
    const d = r.netDepth;
    const group = new THREE.Group();
    group.position.set(0, 0, goalLineY(r, end) - r.centerY);
    const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z * back);
    const bar = (points: THREE.Vector3[], rad: number, bend = 0.15): THREE.BufferGeometry => {
      const curve = new THREE.CurvePath<THREE.Vector3>();
      points.forEach((p, i) => {
        const q = points[i + 1];
        if (q) curve.add(new THREE.LineCurve3(p, q));
      });
      void bend;
      const joints = points.slice(1, -1).map((p) => new THREE.SphereGeometry(rad, 10, 8).translate(p.x, p.y, p.z));
      const tubes = points.slice(0, -1).map((p, i) => {
        const q = points[i + 1] as THREE.Vector3;
        const g = new THREE.CylinderGeometry(rad, rad, p.distanceTo(q), 12);
        return g.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), q.clone().sub(p).normalize())).translate((p.x + q.x) / 2, (p.y + q.y) / 2, (p.z + q.z) / 2);
      });
      return merge([...tubes, ...joints]);
    };
    // The real thing: red posts and bar, a white frame that goes back over the top and round the ice in a double curve.
    const post = new THREE.Mesh(this.keep(bar([v(-w, 0, 0), v(-w, h, 0), v(w, h, 0), v(w, 0, 0)], 0.62)), this.keep(matt(0xb5152a, 0.3)));
    const curve: THREE.Vector3[] = [];
    const top: THREE.Vector3[] = [];
    for (let i = 0; i <= 14; i++) {
      const t = (i / 14) * Math.PI;
      curve.push(v(-Math.cos(t) * (w + 1.2 * Math.sin(t)), 0.45, Math.pow(Math.sin(t), 0.55) * d));
      top.push(v(-Math.cos(t) * w, h - 0.4 - 1.2 * Math.sin(t), Math.pow(Math.sin(t), 0.6) * d * 0.42));
    }
    const white = this.keep(matt(0xe9ecef, 0.35));
    const frame = new THREE.Mesh(this.keep(merge([bar([v(-w, 0.45, 0), ...curve.slice(1, -1), v(w, 0.45, 0)], 0.6), bar([v(-w, h - 0.2, 0), ...top.slice(1, -1), v(w, h - 0.2, 0)], 0.42), bar([v(0, h - 1.6, d * 0.42), v(0, 0.45, d)], 0.4)])), white);
    post.castShadow = frame.castShadow = !this.options.light;
    // The mesh: over the top, then down the back between the two curves, sagging a little.
    const map = this.keep(texture(netPicture()));
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    const pos: number[] = [];
    const uv: number[] = [];
    const index: number[] = [];
    const rows = 6;
    curve.forEach((c, i) => {
      const t = top[i] as THREE.Vector3;
      for (let k = 0; k <= rows; k++) {
        const f = k / rows;
        const sag = Math.sin(f * Math.PI) * 0.9 * Math.sin((i / 14) * Math.PI);
        pos.push(t.x + (c.x - t.x) * f, t.y + (c.y - t.y) * f, t.z + (c.z - t.z) * f + sag * back);
        uv.push((i / 14) * 11, f * 4);
        if (i && k) {
          const a = i * (rows + 1) + k;
          index.push(a, a - 1, a - rows - 1, a - 1, a - rows - 2, a - rows - 1);
        }
      }
    });
    const base = pos.length / 3;
    top.forEach((t, i) => {
      pos.push(-Math.cos((i / 14) * Math.PI) * w, h - 0.3, 0, t.x, t.y, t.z);
      uv.push((i / 14) * 11, 0, (i / 14) * 11, 1.6);
      if (i) index.push(base + i * 2 - 2, base + i * 2 - 1, base + i * 2, base + i * 2, base + i * 2 - 1, base + i * 2 + 1);
    });
    const twine = new THREE.BufferGeometry();
    twine.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    twine.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
    twine.setIndex(index);
    twine.computeVertexNormals();
    const net = new THREE.Mesh(this.keep(twine), this.keep(new THREE.MeshStandardMaterial({ map, transparent: true, side: THREE.DoubleSide, depthWrite: false, opacity: 0.8, roughness: 0.9 })));
    net.renderOrder = 6;
    net.name = 'twine';
    // The white skirt round the foot of it.
    group.add(post, frame, net);
    this.root.add(group);
    return group;
  }

  private lamp(end: RinkEnd): Arena3D['lamps']['top'] {
    const r = this.rink;
    const z = (end === 'top' ? r.top - 4 : r.bottom + 4) - r.centerY;
    const glow = new THREE.Mesh(this.keep(new THREE.CylinderGeometry(1.5, 1.7, 3.4, 16).translate(0, 1.7, 0)), this.keep(matt(0x5a0a10, 0.2, { emissive: 0xff1a22, emissiveIntensity: 0 })));
    glow.position.set(0, BOARDS + END_GLASS + 1, z);
    // The near lamp would hang in front of the picture.
    glow.visible = end === 'top';
    const light = new THREE.PointLight(0xff2430, 0, 300, 1.3);
    light.position.set(0, 44, z + (end === 'top' ? 26 : -26));
    this.root.add(glow, light);
    return { light, glow, time: 0 };
  }

  /** Where a team sits, in 3D coordinates: home on the left, away on the right. */
  bench(team: 0 | 1, seat: number): { x: number; z: number; turn: number } {
    const side = team === 0 ? -1 : 1;
    return { x: side * ((this.rink.right - this.rink.left) / 2 + 12.5), z: -30 + seat * 14, turn: -side * (Math.PI / 2) };
  }

  penaltySeat(team: 0 | 1, seat: number): { x: number; z: number; turn: number } {
    const door = boxDoor(this.rink, team);
    const side = team === 0 ? -1 : 1;
    return { x: side * ((this.rink.right - this.rink.left) / 2 + 12.5), z: door.y - this.rink.centerY - 7 + seat * 14, turn: -side * (Math.PI / 2) };
  }

  private benches(): void {
    const wood: THREE.BufferGeometry[] = [];
    const floor: THREE.BufferGeometry[] = [];
    const plastic: THREE.BufferGeometry[] = [];
    const caps: THREE.BufferGeometry[][] = [[], []];
    const bottles: THREE.BufferGeometry[] = [];
    const rng = new Rng(8).fork('bench');
    for (const team of [0, 1] as const) {
      const side = team === 0 ? -1 : 1;
      const x = side * ((this.rink.right - this.rink.left) / 2 + 12.5);
      const box = this.penaltySeat(team, 0);
      for (const [z, long] of [[0, 104], [box.z + 7, 38]] as const) {
        for (const k of [-1.6, 0, 1.6]) wood.push(block(1.4, 0.7, long - 6, x + side * 0.6 + k, 5.9, z, 0.15));
        floor.push(block(19, 1.2, long, x, 0.2, z, 0.1));
        plastic.push(block(1.2, BOARDS + 2, long, x + side * 9.6, BOARDS / 2 + 1, z, 0.2), block(19, BOARDS, 1.2, x, BOARDS / 2, z - long / 2, 0.2), block(19, BOARDS, 1.2, x, BOARDS / 2, z + long / 2, 0.2));
        (caps[team] as THREE.BufferGeometry[]).push(block(1.8, 0.7, long, x + side * 9.6, BOARDS + 2.3, z, 0.2), block(19, 0.7, 1.8, x, BOARDS + 0.3, z - long / 2, 0.2), block(19, 0.7, 1.8, x, BOARDS + 0.3, z + long / 2, 0.2));
        for (let i = 0; i < long / 13; i++) bottles.push(new THREE.CylinderGeometry(0.42, 0.48, 2.2, 9).translate(side * ((this.rink.right - this.rink.left) / 2 + 2.2), BOARDS + 1.2, z - long / 2 + 7 + i * 12 + rng.range(-3, 3)));
      }
    }
    this.mesh(merge(wood), matt(0x9c6a3a, 0.5, { envMapIntensity: 0.6 }), true);
    this.mesh(merge(floor), matt(0x14161a, 0.95));
    this.mesh(merge(plastic), matt(0xd9dde0, 0.45, { envMapIntensity: 0.6 }), true);
    caps.forEach((p, i) => this.mesh(merge(p), matt(this.colours[i as 0 | 1], 0.42)));
    this.mesh(merge(bottles), matt(0xe6e9ea, 0.3));
  }

  /** A small-town barn: rubber floor, aluminium bleachers on concrete up both sides and the far end, a block wall behind. */
  private stands(files: Models): void {
    const r = this.rink;
    const rng = new Rng(77).fork('stands');
    const half = (r.right - r.left) / 2;
    const deep = (r.bottom - r.top) / 2;
    const cement = this.keep(texture(rough(5, '#8b8c8b')));
    cement.wrapS = cement.wrapT = THREE.RepeatWrapping;
    // The floor round the sheet, with a hole for the ice.
    const floor = new THREE.Shape([new THREE.Vector2(-900, -900), new THREE.Vector2(900, -900), new THREE.Vector2(900, 900), new THREE.Vector2(-900, 900)]);
    floor.holes.push(new THREE.Path(outline(r, 2.6).map((p) => new THREE.Vector2(p.x, -p.z))));
    const ground = new THREE.ShapeGeometry(floor).rotateX(-Math.PI / 2).translate(0, -0.3, 0);
    const uvs = ground.getAttribute('uv');
    for (let i = 0; i < uvs.count; i++) uvs.setXY(i, uvs.getX(i) / 90, uvs.getY(i) / 90);
    this.mesh(ground, dim(0x6c727a, 0.75, { map: cement }));

    const step = 14;
    const rows = 8;
    const planks: THREE.BufferGeometry[] = [];
    const steps: THREE.BufferGeometry[] = [];
    const feet: THREE.BufferGeometry[] = [];
    const nose: THREE.BufferGeometry[] = [];
    const seats: Seat[] = [];
    const aisle = (along: number): boolean => Math.abs(((along + 1000) % 150) - 75) > 67;
    for (const side of [-1, 1]) {
      const runs: [number, number][] = side === 1 ? [[-deep + 75, GATE.z - GATE.half - 9], [GATE.z + GATE.half + 9, deep - 60]] : [[-deep + 75, deep - 60]];
      for (let i = 0; i < rows; i++) {
        const x = side * (half + 38 + i * step);
        const y = i * 6;
        for (const [from, to] of runs) {
          steps.push(new THREE.BoxGeometry(step, y + 6, to - from).translate(x + side * 2, (y + 6) / 2 - 6.2, (from + to) / 2));
          planks.push(block(3.6, 0.7, to - from - 2, x + side * 2.4, y + 5.6, (from + to) / 2, 0.2));
          for (let z = from + 6; z < to; z += 24) feet.push(new THREE.BoxGeometry(2.6, 5.4, 0.7).translate(x + side * 2.4, y + 2.6, z));
          for (let z = Math.ceil((from + 1000) / 150) * 150 - 1000; z < to; z += 150) nose.push(new THREE.BoxGeometry(0.9, 0.2, 15).translate(x - side * 4.6, y + 0.1, z));
        }
        for (let z = -deep + 80; z < deep - 64; z += 6.6) {
          if (side === 1 && Math.abs(z - GATE.z) < GATE.half + 14) continue;
          if (aisle(z)) continue;
          seats.push({ x: x + side * 2.1, y, z: z + rng.range(-0.8, 0.8), turn: -side * (Math.PI / 2) });
        }
      }
    }
    for (let i = 0; i < rows; i++) {
      const z = -deep - 36 - i * step;
      const y = i * 6;
      steps.push(new THREE.BoxGeometry(560, y + 6, step).translate(0, (y + 6) / 2 - 6.2, z - 2));
      planks.push(block(556, 0.7, 3.6, 0, y + 5.6, z - 2.4, 0.2));
      for (let x = -270; x < 272; x += 24) feet.push(new THREE.BoxGeometry(0.7, 5.4, 2.6).translate(x, y + 2.6, z - 2.4));
      for (const x of [-90, 90]) nose.push(new THREE.BoxGeometry(15, 0.2, 0.9).translate(x, y + 0.1, z + 4.6));
      for (let x = -262; x <= 262; x += 6.6) if (Math.abs(Math.abs(x) - 90) > 9) seats.push({ x: x + rng.range(-0.8, 0.8), y, z: z - 2.1, turn: 0 });
    }
    this.mesh(merge(steps), dim(0x9a9da0, 0.92));
    this.mesh(merge(planks), dim(0xb4babf, 0.42, { metalness: 0.75 }));
    this.mesh(merge(feet), dim(0x4c5157, 0.6));
    this.mesh(merge(nose), dim(0xd8b02a, 0.8));

    // A rail along the front of the bleachers.
    const rail: THREE.BufferGeometry[] = [];
    const pipe = (x0: number, z0: number, x1: number, z1: number, y: number): THREE.BufferGeometry => {
      const g = new THREE.CylinderGeometry(0.45, 0.45, Math.hypot(x1 - x0, z1 - z0), 8);
      return (x0 === x1 ? g.rotateX(Math.PI / 2) : g.rotateZ(Math.PI / 2)).translate((x0 + x1) / 2, y, (z0 + z1) / 2);
    };
    for (const y of [6.5, 13]) {
      rail.push(pipe(-half - 28, -deep + 75, -half - 28, deep - 60, y), pipe(half + 28, GATE.z + GATE.half + 9, half + 28, deep - 60, y), pipe(half + 28, -deep + 75, half + 28, GATE.z - GATE.half - 9, y), pipe(-280, -deep - 28, 280, -deep - 28, y));
    }
    for (let z = -deep + 75; z < deep - 60; z += 32) {
      rail.push(new THREE.CylinderGeometry(0.45, 0.45, 13, 8).translate(-half - 28, 6.5, z));
      if (Math.abs(z - GATE.z) > GATE.half + 9) rail.push(new THREE.CylinderGeometry(0.45, 0.45, 13, 8).translate(half + 28, 6.5, z));
    }
    for (let x = -280; x <= 280; x += 32) rail.push(new THREE.CylinderGeometry(0.45, 0.45, 13, 8).translate(x, 6.5, -deep - 28));
    this.mesh(merge(rail), dim(0x9aa1a8, 0.4, { metalness: 0.8 }));

    const bricks = this.keep(texture(rough(9, '#8f949b', 16)));
    bricks.wrapS = bricks.wrapT = THREE.RepeatWrapping;
    bricks.repeat.set(12, 2);
    this.mesh(new THREE.PlaneGeometry(1400, 220).translate(0, 100, -deep - 160), dim(0x77828f, 0.9, { map: bricks }));

    // A beer league crowd: friends, partners, and whoever is waiting for the next ice time. They sit where the seats are good.
    const full = this.options.light ? 0.16 : 0.3;
    const taken = seats.filter((s) => rng.next() < full * (s.y < 20 ? 1.35 : 0.75));
    this.crowd = new Crowd(files, taken, this.colours, rng, DIM * 1.25);
    this.house.add(this.crowd.root);
  }

  /** The machine's garage: a concrete tunnel through the bleachers, a rolled-up door over it, and two swinging gates in the boards. */
  private garage(): void {
    const x = (this.rink.right - this.rink.left) / 2;
    const { z, half } = GATE;
    const long = 130;
    const middle = x + 7 + long / 2;
    this.mesh(merge([block(long, 40, 3, middle + 12, 20, z - half - 5), block(long, 40, 3, middle + 12, 20, z + half + 5), block(3, 40, half * 2 + 14, x + long + 10, 20, z)]), dim(0x9a9fa4, 0.9));
    this.mesh(block(long, 0.6, half * 2 + 6, middle, 0, z, 0.05), matt(0x2c3036, 0.35, { envMapIntensity: 0.35 }));
    this.mesh(block(8, 0.8, half * 2, x + 8, 0.2, z, 0.2), matt(0x101215, 0.95));
    const [c, g] = canvas(256, 32);
    g.fillStyle = '#d3a81f';
    g.fillRect(0, 0, 256, 32);
    g.fillStyle = '#121316';
    for (let i = -32; i < 256; i += 32) {
      g.beginPath();
      g.moveTo(i, 32);
      g.lineTo(i + 32, 0);
      g.lineTo(i + 48, 0);
      g.lineTo(i + 16, 32);
      g.fill();
    }
    const stripes = this.keep(texture(c));
    this.mesh(new THREE.BoxGeometry(2, 5, half * 2 + 10).translate(x + 30, 39, z), dim(0xffffff, 0.7, { map: stripes }));
    for (const s of [1, -1] as const) {
      const hinge = new THREE.Group();
      hinge.position.set(x + 0.6, 0, z + s * half);
      const middleOf = (-s * half) / 2;
      const leaf = new THREE.Mesh(this.keep(block(1.4, BOARDS - 0.8, half - 0.6, 0, BOARDS / 2, middleOf)), this.keep(matt(0xe6e9eb, 0.4)));
      const kick = new THREE.Mesh(this.keep(block(1.6, 2.6, half - 0.7, 0, 1.4, middleOf, 0.1)), this.keep(matt(0xd3a81f, 0.5)));
      const cap = new THREE.Mesh(this.keep(block(2.6, 1.2, half, 0.6, BOARDS + 0.1, middleOf)), this.keep(matt(0x8f1822, 0.4)));
      const mark = new THREE.Mesh(this.keep(new THREE.BoxGeometry(1.55, 3, half - 6).translate(0, 8.2, middleOf)), this.keep(matt(0xffffff, 0.6, { map: stripes })));
      const pane = new THREE.Mesh(this.keep(new THREE.BoxGeometry(0.4, SIDE_GLASS - 1, half - 1).translate(0.8, BOARDS + SIDE_GLASS / 2, middleOf)), this.keep(new THREE.MeshStandardMaterial({ color: 0xb9ced8, roughness: 0.06, transparent: true, opacity: 0.12, depthWrite: false })));
      pane.renderOrder = 8;
      hinge.add(leaf, kick, cap, mark, pane);
      this.doors.push(hinge);
      this.root.add(hinge);
    }
  }

  /** A lamp-board on a stand above the far bleachers. */
  private scoreboard(): Arena3D['led'] {
    const deep = (this.rink.bottom - this.rink.top) / 2;
    const [c, g] = canvas(1024, 256);
    const map = this.keep(texture(c));
    const z = -deep - 74;
    this.mesh(block(118, 33, 5, 0, 52, z, 0.8), dim(0x2a2e35, 0.6));
    const face = new THREE.Mesh(this.keep(new THREE.PlaneGeometry(112, 28)), this.keep(new THREE.MeshBasicMaterial({ map, color: new THREE.Color(1.35, 1.35, 1.35) })));
    face.position.set(0, 52, z + 2.7);
    this.house.add(face);
    this.mesh(merge([block(3, 40, 3, -44, 18, z - 1), block(3, 40, 3, 44, 18, z - 1)]), dim(0x3a3f47, 0.6));
    return { map, g, shown: '' };
  }

  showBoard(b: Board): void {
    const key = `${b.names.join()}|${b.score.join()}|${b.clock}|${b.period}`;
    if (key === this.led.shown) return;
    this.led.shown = key;
    const { g, map } = this.led;
    g.fillStyle = '#07080a';
    g.fillRect(0, 0, 1024, 256);
    const say = (text: string, x: number, y: number, size: number, colour: string, wide: number, weight = 600): void => {
      g.font = `${weight} ${size}px ${LETTERS}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = colour;
      g.fillText(text, x, y, wide);
    };
    say(b.names[0].toUpperCase(), 170, 52, 58, '#e9e4d2', 300);
    say(b.names[1].toUpperCase(), 854, 52, 58, '#e9e4d2', 300);
    say(String(b.score[0]), 170, 164, 158, '#ff3b22', 300, 800);
    say(String(b.score[1]), 854, 164, 158, '#ff3b22', 300, 800);
    say(b.clock, 512, 112, 150, '#ffb21c', 340, 800);
    say(b.period.toUpperCase(), 512, 214, 52, '#59d66a', 300);
    // Lamps, not print.
    g.fillStyle = 'rgba(7,8,10,0.55)';
    for (let x = 0; x < 1024; x += 5) g.fillRect(x, 0, 1.4, 256);
    for (let y = 0; y < 256; y += 5) g.fillRect(0, y, 1024, 1.4);
    map.needsUpdate = true;
  }

  /** The rail along the near end, in front of the picture when the camera is low. */
  showNearRail(on: boolean): void {
    for (const m of this.nearRail) m.visible = on;
  }

  /** Swing the machine's gates. */
  setGate(open: boolean): void {
    this.wantOpen = open;
  }

  gateIsOpen(): boolean {
    return this.open > 0.8;
  }

  goal(end: RinkEnd): void {
    this.lamps[end].time = 3;
    this.ripple[end] = 0.7;
    this.cheer = 4.2;
  }

  /** The building stirs for a big hit or a save, but does not stand up. */
  stir(amount: number): void {
    this.cheer = Math.max(this.cheer, amount);
  }

  update(time: number, dt: number): void {
    this.open += Math.max(-dt * 1.4, Math.min(dt * 1.4, (this.wantOpen ? 1 : 0) - this.open));
    // Outward, back against the garage.
    this.doors.forEach((d, i) => (d.rotation.y = (i === 0 ? -1 : 1) * this.open * 1.5));
    this.cheer = Math.max(0, this.cheer - dt);
    this.crowd?.update(time, Math.min(1, this.cheer * 0.45));
    for (const end of ['top', 'bottom'] as const) {
      const lamp = this.lamps[end];
      lamp.time = Math.max(0, lamp.time - dt);
      const on = lamp.time > 0 && Math.sin(time * 16) > -0.3;
      lamp.light.intensity = on ? 420 : 0;
      lamp.glow.material.emissiveIntensity = on ? 9 : 0;
      this.ripple[end] = Math.max(0, this.ripple[end] - dt);
      const twine = this.nets[end].getObjectByName('twine');
      if (twine) twine.scale.z = 1 + Math.sin(time * 40) * 0.12 * this.ripple[end];
    }
  }

  dispose(): void {
    this.crowd?.dispose();
    this.root.removeFromParent();
    for (const j of this.junk) j.dispose();
  }
}
