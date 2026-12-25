/**
 * The building for the 2.5D view: boards, glass, nets, benches, a town's public skating rink round them and the few
 * people in it, made in code from the same geometry the simulation plays on (sim/rink.ts), so what you see is what the
 * puck hits. Temporary, code-made art (Decisions 111, 115).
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
const DIM = 0.5;
/** How far the walls stand from the boards, and how high the roof is. */
const ROOM = { side: 56, end: 92, roof: 150 } as const;
/** The most people who come to an ordinary game (Decision 115). More than this is a playoff crowd. */
export const TURNOUT = 10;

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
    { back: '#d9781c', draw: (x, w) => { say('BENDER AUTO BODY', x, w, '#15171b', 80, `800 92px ${LETTERS}`, -16); say('WE HAVE SEEN YOU PARK', x, w * 0.8, '#15171b', 34, `600 36px ${LETTERS}`, 50); } },
    { back: '#f1f2f2', draw: (x, w) => { say('PUCK FALLS URGENT CARE', x, w, '#1f6d8c', 78, `800 88px ${LETTERS}`, -16); say('SEE YOU TUESDAY', x, w * 0.66, '#b3202e', 36, `600 38px ${LETTERS}`, 50); } },
    { back: '#1d4a2c', draw: (x, w) => { say("GARY'S KNEE BRACES", x, w, '#f0ead2', 80, `800 92px ${LETTERS}`, -16); say('BUY ONE. YOU WILL NEED THE OTHER.', x, w * 0.94, '#e0b63a', 32, `600 34px ${LETTERS}`, 50); } },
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

/** Painted block, 24 courses high: a dark band to the height of a shoulder, a stripe, and pale above. Repeats across, and the top repeats up. */
function blockWall(seed: number): HTMLCanvasElement {
  const [c, g] = canvas(768, 1152);
  const rng = new Rng(seed).fork('wall');
  g.fillStyle = '#d9dcd8';
  g.fillRect(0, 0, 768, 1152);
  // One tile is 144 units tall and 96 wide: eight pixels to the unit.
  const y = (up: number): number => 1152 - up * 8;
  g.fillStyle = '#2a4a7c';
  g.fillRect(0, y(26), 768, 26 * 8);
  g.fillStyle = '#c8a02e';
  g.fillRect(0, y(28.4), 768, 2.4 * 8);
  const [bw, bh] = [64, 32];
  for (let row = 0; row < 36; row++) {
    for (let i = -1; i < 12; i++) {
      const x = i * bw + (row % 2 ? bw / 2 : 0);
      g.fillStyle = rng.next() < 0.5 ? `rgba(255,255,255,${rng.next() * 0.07})` : `rgba(0,0,0,${rng.next() * 0.07})`;
      g.fillRect(x, row * bh, bw, bh);
      g.strokeStyle = 'rgba(20,26,34,0.30)';
      g.lineWidth = 2.4;
      g.strokeRect(x, row * bh, bw, bh);
      g.strokeStyle = 'rgba(255,255,255,0.22)';
      g.lineWidth = 1.2;
      g.beginPath();
      g.moveTo(x + 2, row * bh + 3);
      g.lineTo(x + bw - 2, row * bh + 3);
      g.stroke();
    }
  }
  // Puck marks and scuffs, low down.
  for (let i = 0; i < 70; i++) {
    g.fillStyle = `rgba(8,8,10,${0.12 + rng.next() * 0.3})`;
    g.beginPath();
    g.ellipse(rng.next() * 768, y(rng.next() * rng.next() * 40), 2 + rng.next() * 7, 2 + rng.next() * 3, rng.next() * 3, 0, 7);
    g.fill();
  }
  return c;
}

/** Rubber flooring: black, with flecks, and paler where everybody walks. */
function flecks(seed: number): HTMLCanvasElement {
  const [c, g] = canvas(512, 512);
  const rng = new Rng(seed).fork('floor');
  g.fillStyle = '#33373c';
  g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 4200; i++) {
    g.fillStyle = ['rgba(190,196,204,0.5)', 'rgba(70,110,170,0.6)', 'rgba(10,10,12,0.6)'][rng.int(3)] as string;
    g.fillRect(rng.next() * 512, rng.next() * 512, 1 + rng.next() * 2.4, 1 + rng.next() * 2.4);
  }
  return c;
}

/** Through the lobby window: the skate counter, a menu board, tables, people's coats. Out of focus on purpose. */
function lobbyPicture(): HTMLCanvasElement {
  const [c, g] = canvas(1024, 256);
  const back = g.createLinearGradient(0, 0, 0, 256);
  back.addColorStop(0, '#f1dcae');
  back.addColorStop(0.65, '#d9a866');
  back.addColorStop(1, '#6e4a2c');
  g.fillStyle = back;
  g.fillRect(0, 0, 1024, 256);
  g.filter = 'blur(1.6px)';
  // Lamps.
  g.fillStyle = '#fffbe9';
  for (let x = 40; x < 1024; x += 170) g.fillRect(x, 14, 96, 11);
  // Racks of rental skates.
  g.fillStyle = '#5a3a22';
  g.fillRect(36, 58, 250, 122);
  const rng = new Rng(12).fork('lobby');
  for (let y = 0; y < 4; y++) for (let x = 0; x < 13; x++) {
    g.fillStyle = rng.next() < 0.75 ? '#1c4f94' : '#3a2417';
    g.fillRect(44 + x * 18.4, 66 + y * 29, 12, 16);
    g.fillStyle = '#d5dade';
    g.fillRect(44 + x * 18.4, 82 + y * 29, 13, 3);
  }
  // The counter, and somebody behind it.
  g.fillStyle = '#17386f';
  g.fillRect(20, 178, 300, 78);
  g.fillStyle = '#e8d8b8';
  g.fillRect(14, 170, 312, 11);
  const person = (x: number, y: number, coat: string, skin: string, k = 1): void => {
    g.fillStyle = coat;
    g.beginPath();
    g.roundRect(x - 23 * k, y, 46 * k, 90 * k, 14 * k);
    g.fill();
    g.fillStyle = skin;
    g.beginPath();
    g.arc(x, y - 15 * k, 14 * k, 0, 7);
    g.fill();
  };
  person(360, 122, '#8a2a30', '#d9a585');
  // The snack bar and its board.
  g.fillStyle = '#20262b';
  g.fillRect(700, 40, 284, 62);
  g.fillStyle = '#f6e27a';
  for (let i = 0; i < 4; i++) g.fillRect(714 + (i % 2) * 138, 52 + Math.floor(i / 2) * 24, 96 - i * 9, 7);
  g.fillStyle = '#a8322a';
  g.fillRect(690, 176, 310, 80);
  g.fillStyle = '#e8d8b8';
  g.fillRect(684, 168, 322, 11);
  g.fillStyle = '#c33';
  g.fillRect(720, 122, 40, 47);
  // Tables in the middle.
  g.fillStyle = '#4b2f1d';
  g.fillRect(430, 196, 92, 9);
  g.fillRect(560, 202, 100, 9);
  person(596, 140, '#2c4a3a', '#8a5a3e', 0.9);
  g.filter = 'none';
  // Fogged at the bottom, and the shine of the glass.
  const fog = g.createLinearGradient(0, 150, 0, 256);
  fog.addColorStop(0, 'rgba(235,240,245,0)');
  fog.addColorStop(1, 'rgba(235,240,245,0.34)');
  g.fillStyle = fog;
  g.fillRect(0, 150, 1024, 106);
  return c;
}

export interface ArenaOptions {
  light: boolean;
  /** How many have come to watch. Up to TURNOUT on an ordinary night; more is a playoff crowd and fills the place. */
  people: number;
}

/** What the scoreboard on the end wall says. */
export interface Board { names: readonly [string, string]; score: readonly [number, number]; clock: string; period: string }

export class Arena3D {
  readonly root = new THREE.Group();
  /** Everything beyond the glass: not worth a place in the reflections. */
  readonly house = new THREE.Group();
  private place: THREE.Group = this.root;
  private nearRail: THREE.Mesh[] = [];
  private readonly rafters: THREE.Mesh[] = [];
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
    this.building(files);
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
    // Where a goalie keeps his water. It is a tallboy, and it has a friend.
    const y = h - 0.7;
    const tall = (x: number, z: number, lean = 0): THREE.BufferGeometry => new THREE.CylinderGeometry(0.95, 0.95, 3.6, 14).translate(0, 1.8, 0).rotateZ(lean).translate(x, y, z * back);
    const rims = [[-2.2, 0], [0.4, 0]].map(([x = 0]) => new THREE.CylinderGeometry(0.8, 0.95, 0.35, 14).translate(x, y + 3.7, d * 0.24 * back));
    const cans = new THREE.Mesh(this.keep(merge([tall(-2.2, d * 0.24), tall(0.4, d * 0.24)])), this.keep(matt(end === 'top' ? 0xd8a01e : 0xb4202a, 0.28, { metalness: 0.7, envMapIntensity: 1.3 })));
    const lids = new THREE.Mesh(this.keep(merge(rims)), this.keep(matt(0xd5dade, 0.25, { metalness: 0.8 })));
    cans.castShadow = !this.options.light;
    group.add(post, frame, net, cans, lids);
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
    this.beers();
  }

  /**
   * What is really on a beer league bench (creative director, Dec 25). A cooler, cans along the ledge, empties on the
   * floor, and a man or two who got tired in the warm-up. The sign says no. No brand is real, or even written down.
   */
  private beers(): void {
    const rng = new Rng(1045).fork('beer');
    const half = (this.rink.right - this.rink.left) / 2;
    const cans: THREE.Matrix4[] = [];
    const tins: number[] = [];
    const q = new THREE.Quaternion();
    const put = (x: number, y: number, z: number, lying = false): void => {
      q.setFromEuler(new THREE.Euler(lying ? Math.PI / 2 : 0, rng.next() * 6, 0, 'YXZ'));
      cans.push(new THREE.Matrix4().compose(new THREE.Vector3(x, y + (lying ? 0.62 : 1.05), z), q.clone(), new THREE.Vector3(1, 1, 1)));
      tins.push([0xd8a01e, 0xc9ced3, 0xb4202a, 0x2a6a3c, 0xd8a01e][rng.int(5)] as number);
    };
    const lids: THREE.BufferGeometry[] = [];
    const tubs: THREE.BufferGeometry[][] = [[], []];
    const ice: THREE.BufferGeometry[] = [];
    for (const team of [0, 1] as const) {
      const side = team === 0 ? -1 : 1;
      const x = side * (half + 12.5);
      // Along the ledge, a can beside every other bottle; and in the box, because it is two whole minutes.
      for (let i = 0; i < 9; i++) if (rng.next() < 0.72) put(side * (half + 2.6), BOARDS + 0.1, -46 + i * 11.5 + rng.range(-2, 2));
      const box = this.penaltySeat(team, 0).z;
      put(side * (half + 2.6), BOARDS + 0.1, box + 3);
      for (let i = 0; i < 7; i++) put(x + rng.range(-6, 6), 0.8, rng.range(-48, 48), rng.next() < 0.6);
      // The cooler, lid off, cans standing in the ice.
      const z = 40;
      const tub = tubs[team] as THREE.BufferGeometry[];
      tub.push(block(9.5, 6.4, 0.9, x, 4.1, z - 7, 0.2), block(9.5, 6.4, 0.9, x, 4.1, z + 7, 0.2), block(0.9, 6.4, 14, x - 4.4, 4.1, z, 0.2), block(0.9, 6.4, 14, x + 4.4, 4.1, z, 0.2));
      ice.push(new THREE.BoxGeometry(8, 0.8, 13).translate(x, 5.6, z));
      lids.push(block(10.2, 1.1, 15, 0, 0, 0, 0.3).rotateZ(side * 1.25).translate(x + side * 7.4, 5.2, z + 1));
      for (let i = 0; i < 9; i++) put(x + rng.range(-3, 3), 5.4, z - 5 + (i % 5) * 2.5 + rng.range(-0.5, 0.5));
    }
    const can = this.keep(new THREE.CylinderGeometry(0.62, 0.62, 2.1, 10));
    const tin = new THREE.InstancedMesh(can, this.keep(matt(0xffffff, 0.28, { metalness: 0.75, envMapIntensity: 1.3 })), cans.length);
    const c = new THREE.Color();
    cans.forEach((m, i) => {
      tin.setMatrixAt(i, m);
      tin.setColorAt(i, c.setHex(tins[i] as number));
    });
    tin.frustumCulled = false;
    this.junk.push(tin);
    this.root.add(tin);
    this.mesh(merge(tubs[0] as THREE.BufferGeometry[]), matt(0xb3202a, 0.45), true);
    this.mesh(merge(tubs[1] as THREE.BufferGeometry[]), matt(0x1c4f9c, 0.45), true);
    this.mesh(merge(lids), matt(0xf0f2f3, 0.4), true);
    this.mesh(merge(ice), matt(0xdbe8f0, 0.25));
  }

  /**
   * The building (Decision 115): a town's public skating rink. Painted block walls close round the boards, a rubber floor,
   * two little sets of aluminium bleachers at the far end with the lobby window between them, and what a public rink has
   * lying about. Every name on the walls is a placeholder.
   */
  private building(files: Models): void {
    const r = this.rink;
    const rng = new Rng(77).fork('rink');
    const half = (r.right - r.left) / 2;
    const deep = (r.bottom - r.top) / 2;
    const [side, back, front, top] = [half + ROOM.side, -deep - ROOM.end, deep + 260, ROOM.roof];
    // The floor round the sheet: black rubber with flecks in it, worn grey by skates, with a hole for the ice.
    const rubber = this.keep(texture(flecks(5)));
    rubber.wrapS = rubber.wrapT = THREE.RepeatWrapping;
    const floor = new THREE.Shape([new THREE.Vector2(-side, -front), new THREE.Vector2(side + 150, -front), new THREE.Vector2(side + 150, -back), new THREE.Vector2(-side, -back)]);
    floor.holes.push(new THREE.Path(outline(r, 2.6).map((p) => new THREE.Vector2(p.x, -p.z))));
    const ground = new THREE.ShapeGeometry(floor).rotateX(-Math.PI / 2).translate(0, -0.3, 0);
    const uvs = ground.getAttribute('uv');
    for (let i = 0; i < uvs.count; i++) uvs.setXY(i, uvs.getX(i) / 64, uvs.getY(i) / 64);
    this.mesh(ground, dim(0xffffff, 0.8, { map: rubber }), true);

    // Walls: painted block, dark below and pale above, the way it hides scuffs.
    const block2 = this.keep(texture(blockWall(9)));
    block2.wrapS = block2.wrapT = THREE.RepeatWrapping;
    const paint = dim(0xffffff, 0.72, { map: block2 });
    const wall = (w: number, h: number, y: number): THREE.PlaneGeometry => {
      const g = new THREE.PlaneGeometry(w, h);
      const uv = g.getAttribute('uv');
      for (let i = 0; i < uv.count; i++) uv.setXY(i, (uv.getX(i) * w) / 96, (y - h / 2 + uv.getY(i) * h) / 144);
      return g.translate(0, y, 0) as THREE.PlaneGeometry;
    };
    const walls = [wall(side * 2, top, top / 2).translate(0, 0, back), wall(front - back, top, top / 2).rotateY(Math.PI / 2).translate(-side, 0, (front + back) / 2)];
    // The right-hand wall has the garage in it.
    const [g0, g1] = [GATE.z - GATE.half - 4, GATE.z + GATE.half + 4];
    walls.push(wall(g0 - back, top, top / 2).rotateY(-Math.PI / 2).translate(side, 0, (g0 + back) / 2), wall(front - g1, top, top / 2).rotateY(-Math.PI / 2).translate(side, 0, (front + g1) / 2), wall(g1 - g0, top - 40, 40 + (top - 40) / 2).rotateY(-Math.PI / 2).translate(side, 0, GATE.z));
    this.mesh(merge(walls), paint, true);
    // A steel roof on trusses, with the lamps hung from it.
    this.mesh(new THREE.PlaneGeometry(side * 2, front - back).rotateX(Math.PI / 2).translate(0, top, (front + back) / 2), dim(0x9aa3ad, 0.8));
    const steel: THREE.BufferGeometry[] = [];
    const lamps: THREE.BufferGeometry[] = [];
    for (let z = back + 60; z < front; z += 90) {
      steel.push(new THREE.BoxGeometry(side * 2, 3, 2.4).translate(0, top - 4, z), new THREE.BoxGeometry(side * 2, 2, 2).translate(0, top - 19, z));
      for (let i = 0, x = -side; x < side - 10; i++, x += 22) {
        const web = new THREE.BoxGeometry(1.2, 26.5, 1.2).rotateZ(i % 2 ? 0.98 : -0.98);
        steel.push(web.scale(1, 0.55, 1).translate(x + 11, top - 11.5, z));
      }
      for (const x of [-half * 0.55, half * 0.55]) lamps.push(new THREE.BoxGeometry(34, 1.6, 9).translate(x, top - 24, z + 45));
    }
    // The broadcast camera is up among them, so they are only there for the shots from the ice.
    this.rafters.push(this.mesh(merge(steel), dim(0xb9c0c6, 0.6)), this.mesh(merge(lamps), new THREE.MeshBasicMaterial({ color: new THREE.Color(5, 4.85, 4.5) })));

    this.lobby(back);
    this.seating(files, rng, back);
    this.clutter(rng, side, back, deep);
  }

  /** The window into the warm part, with the lights on, and the signs on the end wall. */
  private lobby(back: number): void {
    const z = back + 0.6;
    const picture = this.keep(texture(lobbyPicture()));
    const glow = new THREE.MeshBasicMaterial({ map: picture, color: new THREE.Color(0.95, 0.9, 0.82) });
    this.mesh(new THREE.PlaneGeometry(96, 24).translate(0, 20, z), glow);
    const frames: THREE.BufferGeometry[] = [new THREE.BoxGeometry(100, 1.8, 2.4).translate(0, 32.6, z), new THREE.BoxGeometry(100, 1.8, 3.4).translate(0, 7.6, z)];
    for (const x of [-49, -24, 0, 24, 49]) frames.push(new THREE.BoxGeometry(1.6, 25, 2.4).translate(x, 20, z));
    this.mesh(merge(frames), dim(0x5e666e, 0.45, { metalness: 0.6 }));
    const sign = (draw: (g: CanvasRenderingContext2D, w: number, h: number) => void, w: number, h: number, x: number, y: number, at: [number, number] = [z, 0], bright = 1): void => {
      const [c, g] = canvas(Math.round(w * 9), Math.round(h * 9));
      draw(g, c.width, c.height);
      const m = dim(0xffffff, 0.7, { map: this.keep(texture(c)), transparent: true });
      m.color.multiplyScalar(bright);
      this.mesh(new THREE.PlaneGeometry(w, h).rotateY(at[1]).translate(x, y, at[0]), m);
    };
    const words = (text: string, ink: string, size: number, font = LETTERS) => (g: CanvasRenderingContext2D, w: number, h: number): void => {
      g.font = `800 ${Math.round(h * size)}px ${font}`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      g.fillStyle = ink;
      g.fillText(text, w / 2, h * 0.54, w * 0.98);
    };
    const board = (lines: readonly [string, number, string][], paper: string) => (g: CanvasRenderingContext2D, w: number, h: number): void => {
      g.fillStyle = paper;
      g.fillRect(0, 0, w, h);
      g.strokeStyle = 'rgba(0,0,0,0.45)';
      g.lineWidth = 5;
      g.strokeRect(5, 5, w - 10, h - 10);
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      let y = h * 0.06;
      for (const [text, size, ink] of lines) {
        g.font = `800 ${Math.round(h * size)}px ${LETTERS}`;
        g.fillStyle = ink;
        g.fillText(text, w / 2, y + (h * size) / 2, w * 0.92);
        y += h * size * 1.12;
      }
    };
    // The town's name is on the creative director's map; the rest is stand-in.
    sign(words('PUCK FALLS', '#17386f', 0.9), 92, 17, -112, 62, [z, 0], 1.1);
    sign(words('COMMUNITY RINK', '#17386f', 0.9), 100, 17, 114, 62, [z, 0], 1.1);
    sign(board([['PUBLIC SKATE', 0.24, '#b01f2c'], ['FRI 7 TO 9   SAT 1 TO 3', 0.17, '#1a2230'], ['SUN 1 TO 3   $5', 0.17, '#1a2230'], ['NO STICKS. NO PUCKS.', 0.15, '#1a2230']], '#e9e4d4'), 44, 21, -70, 41);
    sign(board([['SKATE RENTAL', 0.36, '#ffffff'], ['$4   ALL SIZES', 0.28, '#ffd34d']], '#17386f'), 38, 13, 70, 41);
    const side = (this.rink.right - this.rink.left) / 2 + ROOM.side - 0.6;
    sign(board([['WELCOME TO', 0.2, '#ffd34d'], ['PUBLIC SKATE', 0.34, '#ffffff'], ['PLEASE SKATE THE SAME WAY ROUND', 0.13, '#ffffff']], '#8f1822'), 70, 26, -side, 44, [-120, Math.PI / 2]);
    sign(board([['NO BEER ON THE BENCH', 0.36, '#b01f2c'], ['WE MEAN IT THIS TIME', 0.24, '#1a2230']], '#ffd34d'), 74, 20, -side, 42, [22, Math.PI / 2]);
    sign(board([['MEN’S LEAGUE  TUE 10:45 PM', 0.3, '#ffffff'], ['LEAGUE FEES ARE DUE.  YES, YOU, GARY.', 0.2, '#ffd34d']], '#17386f'), 84, 19, side, 43, [54, -Math.PI / 2]);
    sign(board([['SNACK BAR', 0.44, '#ffffff'], ['FRIES   COFFEE   HOT CHOCOLATE', 0.2, '#ffd34d']], '#1f5a3a'), 62, 18, side, 44, [-40, -Math.PI / 2]);
    // Banners from years nobody will let go of.
    ['CHAMPIONS 1987', 'FINALISTS 1994', 'CHAMPIONS 2003', 'MOST SPORTSMANLIKE 2011'].forEach((t, i) => {
      sign((g, w, h) => {
        const [paper, ink] = i % 2 ? ['#b01f2c', '#f4efe0'] : ['#17386f', '#ffd34d'];
        g.fillStyle = paper;
        g.beginPath();
        g.moveTo(0, 0);
        g.lineTo(w, 0);
        g.lineTo(w, h * 0.8);
        g.lineTo(w / 2, h);
        g.lineTo(0, h * 0.8);
        g.fill();
        g.fillStyle = ink;
        g.textAlign = 'center';
        g.textBaseline = 'middle';
        const parts = t.split(' ');
        parts.forEach((p, k) => {
          g.font = `800 ${Math.round(h * 0.15)}px ${LETTERS}`;
          g.fillText(p, w / 2, h * (0.2 + k * 0.19), w * 0.84);
        });
      }, 20, 30, [-184, -160, 160, 184][i] as number, 92);
    });
  }

  /** Two sets of bleachers, five planks each, and whoever has turned up: a handful, unless it is the playoffs. */
  private seating(files: Models, rng: Rng, back: number): void {
    const { people, light } = this.options;
    const seats: Seat[] = [];
    const planks: THREE.BufferGeometry[] = [];
    const legs: THREE.BufferGeometry[] = [];
    const [step, rise, long] = [8, 4.6, 78];
    for (const x of [-112, 112]) {
      for (let i = 0; i < 5; i++) {
        const [y, z] = [i * rise, back + 44 - i * step];
        planks.push(block(long, 0.7, 3.6, x, y + 5.6, z - 2.4, 0.2), block(long, 0.6, 3.8, x, y - 0.1, z + 1.6, 0.2));
        for (const dx of [-0.46, -0.15, 0.15, 0.46]) legs.push(new THREE.BoxGeometry(0.8, y + 5.4, 0.8).translate(x + dx * long, (y + 5.4) / 2 - 0.2, z - 2.4));
        for (let sx = -long / 2 + 4; sx < long / 2 - 3; sx += 6.8) seats.push({ x: x + sx + rng.range(-0.7, 0.7), y, z: z - 2.1, turn: 0 });
      }
      // Rails at both ends and the back.
      for (const s of [-1, 1]) {
        legs.push(new THREE.CylinderGeometry(0.4, 0.4, 46, 7).rotateX(Math.PI / 2 - 0.52).translate(x + s * (long / 2 + 0.8), 21, back + 27), new THREE.CylinderGeometry(0.4, 0.4, 46, 7).rotateX(Math.PI / 2 - 0.52).translate(x + s * (long / 2 + 0.8), 15, back + 27));
      }
    }
    this.mesh(merge(planks), dim(0xc3c9ce, 0.4, { metalness: 0.7 }), true);
    this.mesh(merge(legs), dim(0x8d959c, 0.5, { metalness: 0.5 }), true);

    const packed = people > TURNOUT;
    let here: Seat[];
    if (packed) {
      // Everyone the town has: the benches full, and the rest standing two deep along the glass.
      here = seats.filter(() => rng.next() < (light ? 0.7 : 0.94));
      const glass = -(this.rink.bottom - this.rink.top) / 2 - 8;
      for (let x = -this.rink.centerX * 0 - 92; x <= 92; x += 7.2) {
        here.push({ x: x + rng.range(-1.4, 1.4), y: 0, z: glass + rng.range(-1, 1), turn: 0, up: true });
        if (!light && rng.next() < 0.75) here.push({ x: x + 3.4 + rng.range(-1, 1), y: 0, z: glass - 8 + rng.range(-1, 1), turn: 0, up: true });
      }
    } else {
      // Friends, partners, a kid waiting for public skate. They sit in ones and twos, and one of them always stands at the glass.
      const pick: Seat[] = [];
      const pool = [...seats];
      while (pick.length < people - 1 && pool.length) {
        const at = rng.int(pool.length);
        const [one] = pool.splice(at, 1);
        if (!one || one.y > 14) continue;
        pick.push(one);
        const beside = pool.findIndex((s) => s.y === one.y && Math.abs(s.x - one.x) < 8.5);
        if (pick.length < people - 1 && beside >= 0 && rng.next() < 0.6) pick.push(...pool.splice(beside, 1));
      }
      if (people > 0) pick.push({ x: rng.range(-70, 70), y: 0, z: -(this.rink.bottom - this.rink.top) / 2 - 9, turn: 0, up: true });
      here = pick;
    }
    if (!here.length) return;
    this.crowd = new Crowd(files, here, this.colours, rng, DIM * 1.25);
    this.house.add(this.crowd.root);
  }

  /** What every public rink has lying round it. */
  private clutter(rng: Rng, side: number, back: number, deep: number): void {
    const rubberMat: THREE.BufferGeometry[] = [];
    const wood: THREE.BufferGeometry[] = [];
    const helpers: THREE.BufferGeometry[] = [];
    const bins: THREE.BufferGeometry[] = [];
    // Low benches along the walls for lacing up.
    for (const z of [-150, -70, 120]) wood.push(block(5, 0.9, 46, -side + 5, 5.6, z, 0.2), block(3.6, 5.4, 1.4, -side + 5, 2.6, z - 18, 0.1), block(3.6, 5.4, 1.4, -side + 5, 2.6, z + 18, 0.1));
    for (const z of [-90, 40]) wood.push(block(5, 0.9, 46, side - 5, 5.6, z, 0.2), block(3.6, 5.4, 1.4, side - 5, 2.6, z - 18, 0.1), block(3.6, 5.4, 1.4, side - 5, 2.6, z + 18, 0.1));
    // The frames small children push round at public skate, stacked by the wall.
    for (let i = 0; i < 7; i++) {
      const [x, z] = [-side + 9 + (i % 2) * 1.2, back + 74 + i * 5.2];
      helpers.push(new THREE.TorusGeometry(4.6, 0.55, 6, 14, Math.PI).translate(x, 7, z), new THREE.CylinderGeometry(0.55, 0.55, 8, 7).translate(x - 4.6, 3.4, z), new THREE.CylinderGeometry(0.55, 0.55, 8, 7).translate(x + 4.6, 3.4, z));
    }
    for (const [x, z] of [[-side + 6, back + 22], [side - 7, back + 24], [64, back + 6], [-64, back + 6]] as const) bins.push(new THREE.CylinderGeometry(3.6, 3, 10.5, 14).translate(x, 5, z));
    for (let i = 0; i < 9; i++) rubberMat.push(block(5.5, 3.2, 10, -side + 8 + rng.range(-1.5, 1.5), 1.5, -30 + i * 11 + rng.range(-2, 2), 1.2));
    this.mesh(merge(wood), dim(0xa9743f, 0.6), true);
    this.mesh(merge(helpers), dim(0x2f7fc4, 0.4));
    this.mesh(merge(bins), dim(0x3a4048, 0.6));
    // Hockey bags.
    this.mesh(merge(rubberMat), dim(0x1b1d22, 0.75));
    // A drinks machine with its light on, by the snack bar.
    const [c, g] = canvas(128, 256);
    g.fillStyle = '#0d3f8a';
    g.fillRect(0, 0, 128, 256);
    g.fillStyle = '#e8f2ff';
    g.fillRect(10, 14, 82, 150);
    for (let y = 0; y < 5; y++) for (let x = 0; x < 6; x++) {
      g.fillStyle = ['#c22a2a', '#2c8a4a', '#e0a020', '#2a5ac2'][(x + y) % 4] as string;
      g.fillRect(14 + x * 13, 20 + y * 29, 9, 22);
    }
    g.fillStyle = '#ffffff';
    g.font = `800 40px ${LETTERS}`;
    g.fillText('COLD', 14, 222);
    this.mesh(new THREE.PlaneGeometry(13, 25).rotateY(-Math.PI / 2).translate(side - 9.1, 12.5, -2), new THREE.MeshBasicMaterial({ map: this.keep(texture(c)) }));
    this.mesh(block(9, 25, 13.4, side - 4.5, 12.4, -2, 0.4), dim(0x10386e, 0.5));
    void deep;
  }

  /** The machine's garage: a bay behind the side wall, a rolled-up door over it, and two swinging gates in the boards. */
  private garage(): void {
    const x = (this.rink.right - this.rink.left) / 2;
    const { z, half } = GATE;
    const long = 110;
    const mouth = x + ROOM.side;
    const middle = mouth + long / 2;
    this.mesh(merge([block(long, 40, 3, middle, 20, z - half - 5.5), block(long, 40, 3, middle, 20, z + half + 5.5), block(3, 40, half * 2 + 14, mouth + long, 20, z), block(long, 2, half * 2 + 14, middle, 41, z)]), dim(0x70757a, 0.9));
    // Wet concrete from the boards to the door.
    this.mesh(block(ROOM.side - 6 + long, 0.6, half * 2 + 6, x + 6 + (ROOM.side - 6 + long) / 2, 0, z, 0.05), matt(0x3c4147, 0.3, { envMapIntensity: 0.4 }));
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
    this.mesh(new THREE.BoxGeometry(2, 5, half * 2 + 10).translate(mouth - 0.4, 38, z), dim(0xffffff, 0.7, { map: stripes }));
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

  /** The lamp-board, bolted to the end wall over the lobby window. */
  private scoreboard(): Arena3D['led'] {
    const deep = (this.rink.bottom - this.rink.top) / 2;
    const [c, g] = canvas(1024, 256);
    const map = this.keep(texture(c));
    const z = -deep - ROOM.end + 3;
    this.mesh(block(104, 29, 5, 0, 54, z, 0.8), dim(0x2a2e35, 0.6));
    const face = new THREE.Mesh(this.keep(new THREE.PlaneGeometry(100, 25)), this.keep(new THREE.MeshBasicMaterial({ map, color: new THREE.Color(1.35, 1.35, 1.35) })));
    face.position.set(0, 54, z + 2.7);
    this.house.add(face);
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

  /** The roof's steel and lamps, seen only by a camera that is under them. */
  seenFrom(height: number): void {
    for (const m of this.rafters) m.visible = height < ROOM.roof - 28;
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
