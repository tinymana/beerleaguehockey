/**
 * The rink building for the 2.5D view: ice, lines, boards, glass, nets, benches, bleachers and the crowd, all made in
 * code from the same geometry the simulation plays on (sim/rink.ts), so what you see is what the puck hits.
 * Temporary, code-made art (Decision 108). The only supplied picture used is the official crest at centre ice.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { Rng } from '../../core/rng';
import { boxDoor, faceoffDots } from '../sim/match';
import { goalLineY } from '../sim/rink';
import type { RinkEnd, RinkGeometry } from '../sim/rink';
import { reflected, toneRamp } from './figure';

const BOARDS = 13;
const GLASS = 13;
/** The gate for the ice machine: where along the boards (3D z) and half its width. */
export const GATE = { z: -212, half: 27 } as const;
/** Pixels of ice texture for each px of rink. */
const DETAIL = 3;

const toon = (color: number, extra: Partial<THREE.MeshToonMaterialParameters> = {}): THREE.MeshToonMaterial => new THREE.MeshToonMaterial({ color, gradientMap: toneRamp(), ...extra });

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
  t.anisotropy = 8;
  return t;
}

/** The outline of the sheet in 3D (x across, z down the rink), grown by `out`, clockwise from the top left. */
export function outline(r: RinkGeometry, out: number, step = 8): { x: number; z: number; run: number }[] {
  const R = r.cornerRadius + out;
  const [l, t, rt, b] = [r.left - out, r.top - out, r.right + out, r.bottom + out];
  const raw: [number, number][] = [];
  const line = (x0: number, y0: number, x1: number, y1: number): void => {
    const n = Math.max(1, Math.ceil(Math.hypot(x1 - x0, y1 - y0) / step));
    for (let i = 0; i < n; i++) raw.push([x0 + ((x1 - x0) * i) / n, y0 + ((y1 - y0) * i) / n]);
  };
  const arc = (cx: number, cy: number, from: number): void => {
    const n = Math.ceil((R * Math.PI) / 2 / step);
    for (let i = 0; i < n; i++) raw.push([cx + Math.cos(from + (i / n) * (Math.PI / 2)) * R, cy + Math.sin(from + (i / n) * (Math.PI / 2)) * R]);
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

/** A wall standing on the outline, facing the ice, with its picture running along it. */
function wall(path: ReturnType<typeof outline>, y0: number, y1: number, repeat: number, gap?: (p: { x: number; z: number }) => boolean): THREE.BufferGeometry {
  const total = path[path.length - 1]?.run ?? 1;
  const pos: number[] = [];
  const uv: number[] = [];
  const index: number[] = [];
  path.forEach((p, i) => {
    pos.push(p.x, y0, p.z, p.x, y1, p.z);
    const u = (p.run / total) * repeat;
    uv.push(u, 0, u, 1);
    const before = path[i - 1];
    if (before && !(gap && gap(p) && gap(before))) index.push(i * 2 - 2, i * 2, i * 2 - 1, i * 2, i * 2 + 1, i * 2 - 1);
  });
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** A flat ring between two outlines, for the top of the boards. */
function ring(a: ReturnType<typeof outline>, b: ReturnType<typeof outline>, y: number, gap: (p: { x: number; z: number }) => boolean): THREE.BufferGeometry {
  const pos: number[] = [];
  const index: number[] = [];
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) {
    const p = a[i];
    // The nearest point on the other outline: the corners have different numbers of steps.
    if (!p) continue;
    let q = b[0] as { x: number; z: number };
    let best = Infinity;
    for (const k of b) {
      const d = (k.x - p.x) ** 2 + (k.z - p.z) ** 2;
      if (d < best) [q, best] = [k, d];
    }
    pos.push(p.x, y, p.z, q.x, y, q.z);
    const m = pos.length / 3;
    const before = a[i - 1];
    if (m > 2 && !(before && gap(p) && gap(before))) index.push(m - 4, m - 2, m - 3, m - 3, m - 2, m - 1);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

function icePicture(r: RinkGeometry, crest: CanvasImageSource | null): HTMLCanvasElement {
  const [c, g] = canvas((r.right - r.left) * DETAIL, (r.bottom - r.top) * DETAIL);
  const rng = new Rng(20).fork('ice');
  g.scale(DETAIL, DETAIL);
  g.translate(-r.left, -r.top);
  const W = r.right - r.left;
  const H = r.bottom - r.top;
  g.beginPath();
  g.roundRect(r.left, r.top, W, H, r.cornerRadius);
  g.clip();
  g.fillStyle = '#dcebf8';
  g.fillRect(r.left, r.top, W, H);
  // The Zamboni's passes, and pools of light from the rafters.
  for (let i = 0; i < 12; i++) {
    g.fillStyle = i % 2 ? 'rgba(255,255,255,0.28)' : 'rgba(150,185,222,0.10)';
    g.fillRect(r.left + (W * i) / 12, r.top, W / 12, H);
  }
  for (let y = 0; y < 6; y++) {
    for (const x of [-0.27, 0.27]) {
      const [cx, cy] = [r.centerX + W * x, r.top + (H * (y + 0.5)) / 6];
      const light = g.createRadialGradient(cx, cy, 0, cx, cy, 78);
      light.addColorStop(0, 'rgba(255,255,255,0.7)');
      light.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = light;
      g.fillRect(cx - 80, cy - 80, 160, 160);
    }
  }
  // Old skate cuts under the paint.
  g.lineWidth = 0.35;
  for (let i = 0; i < 900; i++) {
    const [x, y, a, len] = [r.left + rng.next() * W, r.top + rng.next() * H, rng.next() * Math.PI * 2, 6 + rng.next() * 26];
    g.strokeStyle = rng.next() < 0.6 ? 'rgba(255,255,255,0.55)' : 'rgba(120,155,195,0.22)';
    g.beginPath();
    g.arc(x, y, len * 2, a, a + 0.5);
    g.stroke();
  }
  const [red, blue] = ['#d5283c', '#1f58c9'];
  const across = (y: number, h: number, colour: string): void => {
    g.fillStyle = colour;
    g.fillRect(r.left, y - h / 2, W, h);
  };
  for (const end of ['top', 'bottom'] as const) {
    const y = goalLineY(r, end);
    const d = end === 'top' ? 1 : -1;
    // Crease: blue with a red edge.
    g.beginPath();
    g.moveTo(r.centerX - 23, y);
    g.lineTo(r.centerX - 23, y + d * 12);
    g.quadraticCurveTo(r.centerX, y + d * 30, r.centerX + 23, y + d * 12);
    g.lineTo(r.centerX + 23, y);
    g.closePath();
    g.fillStyle = 'rgba(82,166,240,0.75)';
    g.fill();
    g.strokeStyle = red;
    g.lineWidth = 1.1;
    g.stroke();
    across(y, 1.6, red);
    // The trapezoid behind the net.
    g.lineWidth = 1.1;
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(r.centerX + s * 32, y);
      g.lineTo(r.centerX + s * 48, end === 'top' ? r.top : r.bottom);
      g.stroke();
    }
    across(r.centerY - d * r.blueLineOffset, 5, blue);
  }
  across(r.centerY, 5, red);
  g.fillStyle = '#ffffff';
  for (let x = r.left + 6; x < r.right; x += 12) g.fillRect(x, r.centerY - 1.2, 5, 2.4);
  const dots = faceoffDots(r);
  const dot = (x: number, y: number, rad: number, colour: string): void => {
    g.beginPath();
    g.arc(x, y, rad, 0, Math.PI * 2);
    g.fillStyle = colour;
    g.fill();
  };
  const circle = (x: number, y: number, colour: string, marks: boolean): void => {
    g.strokeStyle = colour;
    g.lineWidth = 1.4;
    g.beginPath();
    g.arc(x, y, 50, 0, Math.PI * 2);
    g.stroke();
    if (!marks) return;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        g.beginPath();
        g.moveTo(x + sx * 5, y + sy * 15);
        g.lineTo(x + sx * 5, y + sy * 6);
        g.lineTo(x + sx * 14, y + sy * 6);
        g.stroke();
        g.beginPath();
        g.moveTo(x + sx * 49.6, y + sy * 5);
        g.lineTo(x + sx * 57, y + sy * 5);
        g.stroke();
      }
    }
  };
  circle(dots.centre.x, dots.centre.y, blue, false);
  if (crest) {
    g.imageSmoothingEnabled = false;
    g.drawImage(crest, r.centerX - 40, r.centerY - 40, 80, 80);
  }
  dot(dots.centre.x, dots.centre.y, 1.8, blue);
  for (const p of dots.endZone) {
    circle(p.x, p.y, red, true);
    dot(p.x, p.y, 3.4, red);
  }
  for (const p of dots.neutral) dot(p.x, p.y, 3.4, red);
  // The edge of the sheet is in the shadow of the boards.
  g.strokeStyle = 'rgba(52,86,130,0.30)';
  g.lineWidth = 7;
  g.beginPath();
  g.roundRect(r.left, r.top, W, H, r.cornerRadius);
  g.stroke();
  return c;
}

/** Boards: white, a yellow kick plate, a blue rail, seams, and made-up local advertisers. */
function boardsPicture(): HTMLCanvasElement {
  const [c, g] = canvas(2048, 64);
  g.fillStyle = '#f3f6fb';
  g.fillRect(0, 0, 2048, 64);
  // Placeholder advertisers for the town. All invented.
  const ads: [string, string, string][] = [
    ['PUCK FALLS', '#123a8c', '#ffffff'],
    ['BEER LEAGUE HOCKEY', '#c62232', '#ffffff'],
    ["DOTTIE'S DINER", '#ffc83a', '#1b2238'],
    ['LAST CALL TAP ROOM', '#1f7a4c', '#ffffff'],
    ['SHARP EDGE SKATES', '#1b2238', '#8fd0f2'],
    ['BENDER AUTO BODY', '#f08a24', '#1b2238'],
  ];
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  const each = 2048 / ads.length;
  ads.forEach(([text, back, ink], i) => {
    const x = i * each;
    g.fillStyle = back;
    g.fillRect(x + 26, 9, each - 52, 39);
    g.fillStyle = ink;
    g.font = '900 30px "Arial Black", Impact, sans-serif';
    g.fillText(text, x + each / 2, 29.5, each - 76);
  });
  g.fillStyle = 'rgba(70,95,140,0.35)';
  for (let x = 0; x < 2048; x += each / 2) g.fillRect(x, 0, 2, 64);
  g.fillStyle = '#ffcf3d';
  g.fillRect(0, 52, 2048, 12);
  g.fillStyle = 'rgba(0,0,0,0.12)';
  g.fillRect(0, 52, 2048, 2);
  return c;
}

function netPicture(): HTMLCanvasElement {
  const [c, g] = canvas(64, 64);
  g.strokeStyle = 'rgba(245,249,255,0.95)';
  g.lineWidth = 3;
  for (let i = 0; i <= 64; i += 16) {
    g.beginPath();
    g.moveTo(i, 0);
    g.lineTo(i, 64);
    g.moveTo(0, i);
    g.lineTo(64, i);
    g.stroke();
  }
  return c;
}

interface Fan { x: number; y: number; z: number; turn: number; phase: number; keen: number }

export class Arena3D {
  readonly root = new THREE.Group();
  private readonly nets: Record<RinkEnd, THREE.Group>;
  private readonly lamps: Record<RinkEnd, { light: THREE.PointLight; glow: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; time: number }>;
  private ripple: Record<RinkEnd, number> = { top: 0, bottom: 0 };
  private fans: Fan[] = [];
  private crowd: THREE.InstancedMesh[] = [];
  private cheer = 0;
  private readonly junk: { dispose(): void }[] = [];

  constructor(private readonly rink: RinkGeometry, colours: readonly [number, number], crest: CanvasImageSource | null, options: { reflect: boolean; fans: number }) {
    this.ice(crest, options.reflect);
    this.walls(options.reflect);
    this.nets = { top: this.net('top', options.reflect), bottom: this.net('bottom', options.reflect) };
    this.lamps = { top: this.lamp('top'), bottom: this.lamp('bottom') };
    this.benches(colours);
    this.stands(colours, options.fans);
    this.garage();
  }

  private keep<T extends { dispose(): void }>(x: T): T {
    this.junk.push(x);
    return x;
  }

  private mesh(g: THREE.BufferGeometry, m: THREE.Material, order = 2): THREE.Mesh {
    const mesh = new THREE.Mesh(this.keep(g), this.keep(m));
    mesh.renderOrder = order;
    this.root.add(mesh);
    return mesh;
  }

  private ice(crest: CanvasImageSource | null, reflect: boolean): void {
    const r = this.rink;
    // Under the ice: cold blue-grey concrete, seen only where reflections show through.
    const under = this.mesh(new THREE.PlaneGeometry(420, 880).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: 0x9fc4e4 }), -1);
    under.position.y = -40;
    const map = this.keep(texture(icePicture(r, crest)));
    const sheet = this.mesh(new THREE.PlaneGeometry(r.right - r.left, r.bottom - r.top).rotateX(-Math.PI / 2), new THREE.MeshLambertMaterial({ map, transparent: true, opacity: reflect ? 0.84 : 1, alphaTest: 0.05 }), 1);
    sheet.receiveShadow = true;
  }

  /** The machine's gate is in the right-hand boards, up toward the far end. Is this spot on the boards inside it? */
  private readonly inGate = (p: { x: number; z: number }): boolean => p.x > 100 && Math.abs(p.z - GATE.z) < GATE.half + 1;

  private walls(reflect: boolean): void {
    const r = this.rink;
    const inner = outline(r, 0);
    const map = this.keep(texture(boardsPicture()));
    map.wrapS = THREE.RepeatWrapping;
    // Seen from the ice side only: the near boards never hide the play in front of them.
    const face = toon(0xffffff, { map });
    const boards = this.mesh(wall(inner, 0, BOARDS, 4, this.inGate), face);
    if (reflect) {
      const mirror = this.mesh(boards.geometry.clone(), reflected(toon(0xffffff, { map })), 0);
      mirror.frustumCulled = false;
    }
    this.mesh(ring(inner, outline(r, 3.4), BOARDS, this.inGate), toon(0x1f58c9, { side: THREE.DoubleSide }));
    // Glass, with posts, a little lower down the sides at the benches' end of things. Barely there.
    const glass = this.mesh(wall(outline(r, 1.6), BOARDS, BOARDS + GLASS, 1, this.inGate), new THREE.MeshBasicMaterial({ color: 0xcfeaff, transparent: true, opacity: 0.13, depthWrite: false, side: THREE.FrontSide }), 8);
    glass.frustumCulled = false;
    const posts: THREE.BufferGeometry[] = [];
    const line = outline(r, 1.6, 26);
    for (const p of line) {
      // None along the near end, where they would stand in front of the play.
      if (p.z > r.bottom - r.centerY - r.cornerRadius) continue;
      if (this.inGate(p)) continue;
      posts.push(new THREE.BoxGeometry(0.7, GLASS, 0.7).translate(p.x, BOARDS + GLASS / 2, p.z));
    }
    this.mesh(mergeGeometries(posts) as THREE.BufferGeometry, toon(0xdfe8f4), 7);
    for (const g of posts) g.dispose();
    this.mesh(wall(outline(r, 1.4), BOARDS + GLASS - 0.5, BOARDS + GLASS + 0.4, 1, this.inGate), toon(0xeaf4ff), 9);
  }

  private net(end: RinkEnd, reflect: boolean): THREE.Group {
    const r = this.rink;
    const back = end === 'top' ? -1 : 1;
    const h = r.netFrontHeight;
    const low = r.netBackHeight;
    const w = r.mouthHalfWidth + 0.8;
    const d = r.netDepth;
    const group = new THREE.Group();
    group.position.set(0, 0, goalLineY(r, end) - r.centerY);
    const bar = (a: THREE.Vector3, b: THREE.Vector3, rad: number): THREE.BufferGeometry => {
      const g = new THREE.CylinderGeometry(rad, rad, a.distanceTo(b), 8);
      const q = new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 1, 0), b.clone().sub(a).normalize());
      return g.applyQuaternion(q).translate((a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2);
    };
    const v = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z * back);
    const frame = mergeGeometries([bar(v(-w, 0, 0), v(-w, h, 0), 1), bar(v(w, 0, 0), v(w, h, 0), 1), bar(v(-w - 0.6, h, 0), v(w + 0.6, h, 0), 1)]) as THREE.BufferGeometry;
    const rear = mergeGeometries([
      bar(v(-w, h, 0), v(-w, low, d * 0.7), 0.5), bar(v(w, h, 0), v(w, low, d * 0.7), 0.5), bar(v(-w, low, d * 0.7), v(w, low, d * 0.7), 0.5),
      bar(v(-w, low, d * 0.7), v(-w, 0, d), 0.5), bar(v(w, low, d * 0.7), v(w, 0, d), 0.5), bar(v(-w, 0.4, d), v(w, 0.4, d), 0.8), bar(v(-w, 0.4, 0), v(-w, 0.4, d), 0.7), bar(v(w, 0.4, 0), v(w, 0.4, d), 0.7),
    ]) as THREE.BufferGeometry;
    const redPaint = this.keep(toon(0xe0213a));
    const post = new THREE.Mesh(this.keep(frame), redPaint);
    const behind = new THREE.Mesh(this.keep(rear), this.keep(toon(0xf2f5fa)));
    post.castShadow = behind.castShadow = true;
    // The mesh: top, back and sides.
    const quad = (a: THREE.Vector3, b: THREE.Vector3, c: THREE.Vector3, e: THREE.Vector3): THREE.BufferGeometry => {
      const g = new THREE.BufferGeometry();
      g.setAttribute('position', new THREE.Float32BufferAttribute([a, b, c, e].flatMap((p) => [p.x, p.y, p.z]), 3));
      const [u, t] = [a.distanceTo(b) / 9, b.distanceTo(c) / 9];
      g.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, u, 0, u, t, 0, t], 2));
      g.setIndex([0, 1, 2, 0, 2, 3]);
      g.computeVertexNormals();
      return g;
    };
    const map = this.keep(texture(netPicture()));
    map.wrapS = map.wrapT = THREE.RepeatWrapping;
    const twine = mergeGeometries([
      quad(v(-w, h, 0), v(w, h, 0), v(w, low, d * 0.7), v(-w, low, d * 0.7)),
      quad(v(-w, low, d * 0.7), v(w, low, d * 0.7), v(w, 0, d), v(-w, 0, d)),
      quad(v(-w, 0, 0), v(-w, h, 0), v(-w, low, d * 0.7), v(-w, 0, d)),
      quad(v(w, 0, 0), v(w, h, 0), v(w, low, d * 0.7), v(w, 0, d)),
    ]) as THREE.BufferGeometry;
    const net = new THREE.Mesh(this.keep(twine), this.keep(new THREE.MeshBasicMaterial({ map, transparent: true, side: THREE.DoubleSide, depthWrite: false, opacity: 0.85 })));
    net.renderOrder = 6;
    net.name = 'twine';
    post.renderOrder = behind.renderOrder = 4;
    group.add(post, behind, net);
    if (reflect) {
      const mirror = new THREE.Mesh(frame, this.keep(reflected(toon(0xe0213a))));
      mirror.frustumCulled = false;
      mirror.renderOrder = 0;
      group.add(mirror);
    }
    this.root.add(group);
    return group;
  }

  private lamp(end: RinkEnd): Arena3D['lamps']['top'] {
    const r = this.rink;
    const z = (end === 'top' ? r.top - 5 : r.bottom + 5) - r.centerY;
    const glow = new THREE.Mesh(this.keep(new THREE.SphereGeometry(3.2, 10, 8)), this.keep(new THREE.MeshBasicMaterial({ color: 0x5a1420 })));
    glow.position.set(0, BOARDS + GLASS + 4, z);
    const light = new THREE.PointLight(0xff2a3c, 0, 260, 1.2);
    light.position.set(0, 40, z + (end === 'top' ? 26 : -26));
    this.root.add(glow, light);
    return { light, glow, time: 0 };
  }

  private readonly doors: THREE.Group[] = [];
  /** 0 shut, 1 open. */
  private open = 0;
  private wantOpen = false;

  /** The machine's garage: a concrete tunnel through the bleachers, a rolled-up door over it, and two swinging gates in the boards. */
  private garage(): void {
    const x = (this.rink.right - this.rink.left) / 2;
    const { z, half } = GATE;
    const long = 120;
    const middle = x + 6 + long / 2;
    const block = (w: number, h: number, d: number, px: number, py: number, pz: number): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, d).translate(px, py, pz);
    const walls = [block(long, 44, 4, middle, 22, z - half - 5), block(long, 44, 4, middle, 22, z + half + 5), block(4, 44, half * 2 + 14, x + long, 22, z)];
    this.mesh(mergeGeometries(walls) as THREE.BufferGeometry, toon(0x7d889f));
    for (const g of walls) g.dispose();
    // Wet concrete, a ramp of rubber at the ice, and a hazard line.
    this.mesh(block(long, 0.6, half * 2 + 6, middle, 0, z), toon(0x59637a));
    this.mesh(block(9, 0.7, half * 2, x + 8, 0.1, z), toon(0x20242f));
    const [c, g] = canvas(256, 32);
    g.fillStyle = '#ffcf3d';
    g.fillRect(0, 0, 256, 32);
    g.fillStyle = '#15181f';
    for (let i = -32; i < 256; i += 32) {
      g.beginPath();
      g.moveTo(i, 32);
      g.lineTo(i + 32, 0);
      g.lineTo(i + 48, 0);
      g.lineTo(i + 16, 32);
      g.fill();
    }
    const stripes = this.keep(texture(c));
    // Over the mouth of it: a lintel with the door rolled up behind.
    const lintel = this.mesh(new THREE.BoxGeometry(3, 9, half * 2 + 14), toon(0xffffff, { map: stripes }));
    lintel.position.set(x + 34, 40, z);
    // The gates: board-height, white over yellow like the rest, edged in hazard stripes.
    for (const s of [1, -1] as const) {
      const hinge = new THREE.Group();
      hinge.position.set(x + 0.6, 0, z + s * half);
      const leaf = new THREE.Mesh(this.keep(block(1.6, BOARDS - 0.4, half - 0.6, 0, BOARDS / 2, (-s * half) / 2)), this.keep(toon(0xf3f6fb)));
      const kick = new THREE.Mesh(this.keep(block(1.8, 2.4, half - 0.6, 0, 1.2, (-s * half) / 2)), this.keep(toon(0xffcf3d)));
      const top = new THREE.Mesh(this.keep(block(3, 1.4, half, 0.6, BOARDS + 0.3, (-s * half) / 2)), this.keep(toon(0xc62232)));
      const mark = new THREE.Mesh(this.keep(block(1.9, 4.4, half - 5, 0, 7.4, (-s * half) / 2)), this.keep(toon(0xffffff, { map: stripes })));
      hinge.add(leaf, kick, top, mark);
      hinge.children.forEach((o) => (o.renderOrder = 2));
      this.doors.push(hinge);
      this.root.add(hinge);
    }
  }

  /** Swing the machine's gates. */
  setGate(open: boolean): void {
    this.wantOpen = open;
  }

  gateIsOpen(): boolean {
    return this.open > 0.8;
  }

  /** Where a team sits, in 3D coordinates: home on the left, away on the right. */
  bench(team: 0 | 1, seat: number): { x: number; z: number; turn: number } {
    const side = team === 0 ? -1 : 1;
    return { x: side * ((this.rink.right - this.rink.left) / 2 + 11), z: -26 + seat * 15, turn: -side * (Math.PI / 2) };
  }

  penaltySeat(team: 0 | 1, seat: number): { x: number; z: number; turn: number } {
    const door = boxDoor(this.rink, team);
    const side = team === 0 ? -1 : 1;
    return { x: side * ((this.rink.right - this.rink.left) / 2 + 11), z: door.y - this.rink.centerY - 6 + seat * 14, turn: -side * (Math.PI / 2) };
  }

  private benches(colours: readonly [number, number]): void {
    const wood: THREE.BufferGeometry[] = [];
    const floor: THREE.BufferGeometry[] = [];
    const paint: THREE.BufferGeometry[][] = [[], []];
    for (const team of [0, 1] as const) {
      const side = team === 0 ? -1 : 1;
      const x = side * ((this.rink.right - this.rink.left) / 2 + 11);
      const box = this.penaltySeat(team, 0);
      for (const [z, long] of [[4, 92], [box.z + 7, 40]] as const) {
        wood.push(new THREE.BoxGeometry(5, 1.4, long - 6).translate(x + side * 1.5, 5.4, z));
        floor.push(new THREE.BoxGeometry(17, 1, long).translate(x, 0.2, z));
        (paint[team] as THREE.BufferGeometry[]).push(new THREE.BoxGeometry(1.4, 15, long).translate(x + side * 8.6, 7.5, z), new THREE.BoxGeometry(17, 13, 1.4).translate(x, 6.5, z - long / 2), new THREE.BoxGeometry(17, 13, 1.4).translate(x, 6.5, z + long / 2));
      }
    }
    this.mesh(mergeGeometries(wood) as THREE.BufferGeometry, toon(0xb9824a));
    this.mesh(mergeGeometries(floor) as THREE.BufferGeometry, toon(0x23283a));
    paint.forEach((p, i) => this.mesh(mergeGeometries(p) as THREE.BufferGeometry, toon(colours[i as 0 | 1])));
    for (const g of [...wood, ...floor, ...paint.flat()]) g.dispose();
  }

  /** A small-town barn: rubber floor, wooden bleachers up both sides and the far end, a painted block wall with banners. */
  private stands(colours: readonly [number, number], count: number): void {
    const r = this.rink;
    const rng = new Rng(77).fork('stands');
    const half = (r.right - r.left) / 2;
    const deep = (r.bottom - r.top) / 2;
    this.mesh(new THREE.PlaneGeometry(1500, 1900).rotateX(-Math.PI / 2), toon(0x2a3047), -0.5).position.y = -41;
    // The floor round the sheet, with a hole for the ice.
    const floor = new THREE.Shape([new THREE.Vector2(-700, -900), new THREE.Vector2(700, -900), new THREE.Vector2(700, 900), new THREE.Vector2(-700, 900)]);
    floor.holes.push(new THREE.Path(outline(r, 2.5).map((p) => new THREE.Vector2(p.x, -p.z))));
    this.mesh(new THREE.ShapeGeometry(floor).rotateX(-Math.PI / 2).translate(0, -0.3, 0), toon(0x333a55));

    const step = 13;
    const rows = 7;
    const tread: THREE.BufferGeometry[] = [];
    const riser: THREE.BufferGeometry[] = [];
    const spots: { x: number; y: number; z: number; turn: number }[] = [];
    for (const side of [-1, 1]) {
      for (let i = 0; i < rows; i++) {
        const x = side * (half + 34 + i * step);
        const y = 8 + i * 7;
        // The right side stops for the machine's garage.
        const runs: [number, number][] = side === 1 ? [[-deep + 75, GATE.z - GATE.half - 8], [GATE.z + GATE.half + 8, deep - 75]] : [[-deep + 75, deep - 75]];
        for (const [from, to] of runs) {
          riser.push(new THREE.BoxGeometry(step, y, to - from).translate(x + side * 2, y / 2 - 2, (from + to) / 2));
          tread.push(new THREE.BoxGeometry(step * 0.62, 1.6, to - from).translate(x, y, (from + to) / 2));
        }
        for (let z = -deep + 84; z < deep - 84; z += 11.5) {
          if (side === 1 && Math.abs(z - GATE.z) < GATE.half + 12) continue;
          // Aisles every so often.
          if (Math.abs(((z + 1000) % 150) - 75) > 66) continue;
          spots.push({ x, y: y + 1, z: z + rng.range(-1.5, 1.5), turn: -side * (Math.PI / 2) });
        }
      }
    }
    for (let i = 0; i < rows; i++) {
      const z = -deep - 32 - i * step;
      const y = 8 + i * 7;
      riser.push(new THREE.BoxGeometry(520, y, step).translate(0, y / 2 - 2, z - 2));
      tread.push(new THREE.BoxGeometry(520, 1.6, step * 0.62).translate(0, y, z));
      for (let x = -250; x <= 250; x += 11.5) if (Math.abs(Math.abs(x) - 90) > 9) spots.push({ x: x + rng.range(-1.5, 1.5), y: y + 1, z, turn: 0 });
    }
    this.mesh(mergeGeometries(riser) as THREE.BufferGeometry, toon(0x3d4666)).receiveShadow = false;
    this.mesh(mergeGeometries(tread) as THREE.BufferGeometry, toon(0xa87443));
    for (const g of [...riser, ...tread]) g.dispose();

    // The far wall, with championship banners nobody quite remembers winning.
    const wallMesh = this.mesh(new THREE.PlaneGeometry(1100, 220), toon(0x27407a));
    wallMesh.position.set(0, 90, -deep - 140);
    this.mesh(new THREE.PlaneGeometry(1100, 10), toon(0xffc83a)).position.set(0, 66, -deep - 139);
    for (let i = 0; i < 9; i++) {
      const banner = this.mesh(new THREE.PlaneGeometry(26, 38), toon(i % 2 ? colours[0] : i % 4 ? colours[1] : 0xf1f5fb));
      banner.position.set(-200 + i * 50, 104, -deep - 138);
    }

    // The crowd.
    const chosen = spots.filter(() => rng.next() < count);
    this.fans = chosen.map((p) => ({ ...p, phase: rng.next() * Math.PI * 2, keen: rng.range(0.4, 1) }));
    const n = this.fans.length;
    const body = this.keep(mergeGeometries([new THREE.CylinderGeometry(2.3, 3.1, 7, 7).translate(0, 6, 0), new THREE.BoxGeometry(5, 2.4, 6).translate(0, 2, 3), new THREE.SphereGeometry(1.4, 6, 5).translate(3.4, 6, 1.6), new THREE.SphereGeometry(1.4, 6, 5).translate(-3.4, 6, 1.6)].map((g) => (g.index ? g.toNonIndexed() : g))) as THREE.BufferGeometry);
    const head = this.keep(new THREE.SphereGeometry(2.2, 8, 6).translate(0, 11.8, 0.3));
    const hat = this.keep(new THREE.SphereGeometry(2.5, 8, 5, 0, Math.PI * 2, 0, Math.PI * 0.55).translate(0, 12.1, 0));
    const coats = [colours[0], colours[0], colours[1], 0x5b6785, 0x7d4b3a, 0x2d6b57, 0x8b8f9c, 0xb2452f, 0x3f4a78, 0xc9a24a];
    const skins = [0xf0c8a0, 0xd9a577, 0xa8714a, 0x7a4c32, 0xf5d6b8];
    const hats = [colours[0], colours[1], 0x2a2220, 0x5a3a22, 0xc9a24a, 0x8c8f99, 0x1b1f2c];
    const colour = new THREE.Color();
    for (const [g, palette] of [[body, coats], [head, skins], [hat, hats]] as const) {
      const mesh = new THREE.InstancedMesh(g, this.keep(toon(0xffffff)), Math.max(1, n));
      for (let i = 0; i < n; i++) mesh.setColorAt(i, colour.setHex(palette[rng.int(palette.length)] as number));
      mesh.count = n;
      mesh.frustumCulled = false;
      this.keep(mesh);
      this.crowd.push(mesh);
      this.root.add(mesh);
    }
    this.moveCrowd(0);
  }

  private moveCrowd(time: number): void {
    const m = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    const p = new THREE.Vector3();
    const one = new THREE.Vector3(1, 1, 1);
    this.fans.forEach((f, i) => {
      const jump = this.cheer > 0 ? Math.abs(Math.sin(time * 9 * (0.8 + f.keen * 0.4) + f.phase)) * 5 * f.keen * Math.min(1, this.cheer) + 2 * Math.min(1, this.cheer) : Math.max(0, Math.sin(time * 1.3 + f.phase)) * 0.25;
      m.compose(p.set(f.x, f.y + jump, f.z), q.setFromAxisAngle(up, f.turn), one);
      for (const mesh of this.crowd) mesh.setMatrixAt(i, m);
    });
    for (const mesh of this.crowd) mesh.instanceMatrix.needsUpdate = true;
  }

  goal(end: RinkEnd): void {
    this.lamps[end].time = 3;
    this.ripple[end] = 0.7;
    this.cheer = 3.4;
  }

  /** The building stirs for a big hit or a save, but does not stand up. */
  stir(amount: number): void {
    this.cheer = Math.max(this.cheer, amount);
  }

  private still = 0;
  update(time: number, dt: number): void {
    // Cheering moves everybody every frame; otherwise a few times a second is plenty.
    this.open += Math.max(-dt * 1.4, Math.min(dt * 1.4, (this.wantOpen ? 1 : 0) - this.open));
    // Outward, back against the garage.
    this.doors.forEach((d, i) => (d.rotation.y = (i === 0 ? -1 : 1) * this.open * 1.5));
    const cheering = this.cheer > 0;
    this.cheer = Math.max(0, this.cheer - dt);
    this.still += dt;
    if (cheering || this.still > 0.12) {
      this.still = 0;
      this.moveCrowd(time);
    }
    for (const end of ['top', 'bottom'] as const) {
      const lamp = this.lamps[end];
      lamp.time = Math.max(0, lamp.time - dt);
      const on = lamp.time > 0 && Math.sin(time * 16) > -0.3;
      lamp.light.intensity = on ? 900 : 0;
      lamp.glow.material.color.setHex(on ? 0xff4a5a : 0x5a1420);
      this.ripple[end] = Math.max(0, this.ripple[end] - dt);
      const twine = this.nets[end].getObjectByName('twine');
      if (twine) twine.scale.z = 1 + Math.sin(time * 40) * 0.12 * this.ripple[end];
    }
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const j of this.junk) j.dispose();
  }
}
