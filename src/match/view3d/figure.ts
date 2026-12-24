/**
 * The 3D people: low-polygon figures built and coloured in code, one mesh each with a flat set of bones placed straight
 * from a pose (pose.ts). Temporary, code-made art (Decision 108). Every figure is drawn up to three times: itself,
 * a slightly larger dark copy behind it for a 16-bit style outline, and a copy upside down under the ice, its reflection.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { BODY, joints } from './pose';
import type { Keys, V3 } from './pose';
import type { Kit } from './kits';

const BONES = ['pelvis', 'torso', 'head', 'upperL', 'upperR', 'foreL', 'foreR', 'thighL', 'thighR', 'shinL', 'shinR', 'footL', 'footR', 'stick'] as const;
type Bone = (typeof BONES)[number];

type Paint = number | ((x: number, y: number, z: number) => number);

/** Colour a shape face by face, tie it to one bone, and hand it back ready to merge. */
function part(geometry: THREE.BufferGeometry, bone: Bone, paint: Paint, place?: THREE.Matrix4): THREE.BufferGeometry {
  const g = geometry.index ? geometry.toNonIndexed() : geometry;
  if (place) g.applyMatrix4(place);
  const p = g.getAttribute('position');
  const n = p.count;
  const colours = new Float32Array(n * 3);
  const index = new Uint16Array(n * 4);
  const weight = new Float32Array(n * 4);
  const c = new THREE.Color();
  for (let i = 0; i < n; i += 3) {
    const mid = (get: (k: number) => number): number => (get(i) + get(i + 1) + get(i + 2)) / 3;
    c.setHex(typeof paint === 'number' ? paint : paint(mid((k) => p.getX(k)), mid((k) => p.getY(k)), mid((k) => p.getZ(k))));
    for (let k = i; k < i + 3; k++) {
      c.toArray(colours, k * 3);
      index[k * 4] = BONES.indexOf(bone);
      weight[k * 4] = 1;
    }
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', p);
  out.setAttribute('normal', g.getAttribute('normal'));
  out.setAttribute('color', new THREE.BufferAttribute(colours, 3));
  out.setAttribute('skinIndex', new THREE.BufferAttribute(index, 4));
  out.setAttribute('skinWeight', new THREE.BufferAttribute(weight, 4));
  return out;
}

const at = (x: number, y: number, z: number, sx = 1, sy = 1, sz = 1, rx = 0, ry = 0, rz = 0): THREE.Matrix4 =>
  new THREE.Matrix4().compose(new THREE.Vector3(x, y, z), new THREE.Quaternion().setFromEuler(new THREE.Euler(rx, ry, rz)), new THREE.Vector3(sx, sy, sz));

/** A tapered limb along +y from its joint. */
const limb = (long: number, r0: number, r1: number, rows = 6): THREE.BufferGeometry => new THREE.CylinderGeometry(r1, r0, long, 10, rows).translate(0, long / 2, 0);
const ball = (r: number): THREE.BufferGeometry => new THREE.SphereGeometry(r, 12, 9);

export interface FigureLook {
  kind: 'skater' | 'goalie' | 'referee';
  kit: Kit;
  skin: number;
  hair: number;
  /** 1 shoots left; for a goalie, the side his catching glove is on. */
  hand: 1 | -1;
  /** Rec league: some wear cages, some a visor, some nothing at all. */
  face: 'cage' | 'visor' | 'open';
  beard: boolean;
}

function build(look: FigureLook): THREE.BufferGeometry {
  const { kit, kind } = look;
  const goalie = kind === 'goalie';
  const ref = kind === 'referee';
  const wide = goalie ? 1.18 : 1;
  const list: THREE.BufferGeometry[] = [];
  const stripes = (x: number): number => (Math.abs(Math.round(x / 1.15)) % 2 === 0 ? 0x15171d : 0xf4f6fa);

  // Torso: a rounded barrel with a yoke, a waist stripe and a hem.
  const torso = new THREE.SphereGeometry(1, 16, 14);
  list.push(part(torso, 'torso', ref ? (x) => stripes(x) : (_x, y) => (y < 0.5 ? kit.jersey : y < 1.5 ? kit.accent : y < 2.7 ? kit.trim : y < 3.3 ? kit.accent : y > 8.3 ? kit.trim : kit.jersey), at(0, 4.7, 0, 5 * wide, 5.7, 3.7 * wide)));
  // The skirt of the jersey hangs over the pants.
  list.push(part(new THREE.CylinderGeometry(4.1 * wide, 4.6 * wide, 3.4, 14, 2), 'pelvis', ref ? (x) => stripes(x) : (_x, y) => (y < 0.4 ? kit.trim : kit.jersey), at(0, 0.9, 0, 1, 1, 0.8)));
  list.push(part(ball(1), 'pelvis', ref ? 0x15171d : kit.pants, at(0, -1.1, 0, 4 * wide, 2.7, 3.3)));

  // Head: a face, a helmet over it, and whatever he wears in front.
  list.push(part(new THREE.CylinderGeometry(1.5, 1.8, 2.2, 8), 'head', look.skin, at(0, -2.4, -0.2)));
  list.push(part(ball(1), 'head', (_x, y, z) => (look.beard && y < -0.4 && z > 0.2 ? look.hair : look.skin), at(0, 0, 0.3, 2.35, 2.7, 2.45)));
  const helmet = ref ? 0x15171d : kit.helmet;
  list.push(part(new THREE.SphereGeometry(1, 14, 9, 0, Math.PI * 2, 0, Math.PI * 0.56), 'head', (x, y) => (!ref && Math.abs(x) < 0.45 && y > 1.4 ? kit.accent : helmet), at(0, 0.55, -0.15, 2.95, 2.95, 3.15, -0.12)));
  list.push(part(new THREE.BoxGeometry(5.5, 0.55, 1), 'head', helmet, at(0, 1.15, 2.35)));
  for (const s of [1, -1]) {
    list.push(part(ball(0.95), 'head', helmet, at(s * 2.45, -0.5, -0.1, 0.55, 1.2, 1)));
    // Eyes, so he looks somewhere.
    if (!goalie) list.push(part(ball(0.34), 'head', 0x10131c, at(s * 0.85, 0.35, 2.55)));
  }
  if (goalie) {
    // A full mask in the team's colours.
    list.push(part(new THREE.SphereGeometry(1, 12, 9), 'head', (x, y, z) => (z > 1.4 && Math.abs(x) < 1.7 && y > -0.7 && y < 1.2 ? 0x1c2233 : Math.abs(x) > 1.5 ? kit.accent : kit.helmet), at(0, -0.1, 0.45, 2.75, 3.2, 2.95)));
    for (const y of [-0.5, 0.2, 0.9]) list.push(part(new THREE.BoxGeometry(3.5, 0.2, 0.3), 'head', 0xc4ccda, at(0, y, 3.35)));
    for (const x of [-0.9, 0, 0.9]) list.push(part(new THREE.BoxGeometry(0.2, 2, 0.3), 'head', 0xc4ccda, at(x, 0.2, 3.38)));
  } else if (look.face === 'cage') {
    for (const y of [-1.7, -0.9, -0.1, 0.7]) list.push(part(new THREE.BoxGeometry(4 - Math.abs(y) * 0.4, 0.18, 0.25), 'head', 0xaeb8c8, at(0, y, 3)));
    for (const x of [-1.5, -0.5, 0.5, 1.5]) list.push(part(new THREE.BoxGeometry(0.18, 2.9, 0.25), 'head', 0xaeb8c8, at(x, -0.5, 2.98)));
  } else if (look.face === 'visor' || ref) {
    list.push(part(new THREE.BoxGeometry(4.5, 1.3, 0.3), 'head', 0x8fd0f2, at(0, 0.35, 2.95, 1, 1, 1, 0.12)));
  }

  for (const s of [1, -1] as const) {
    const side = s === 1 ? 'L' : 'R';
    const sleeve: Paint = ref ? (x) => stripes(x + 0.6) : (_x, y) => (y > 3.4 ? kit.trim : kit.jersey);
    // Shoulder pads, sleeves with a band round them, and big gloves.
    list.push(part(ball(1), `upper${side}` as Bone, ref ? stripes : kit.trim === kit.jersey ? kit.accent : kit.jersey, at(0, 0.2, 0, 2.35 * wide, 2.2, 2.3 * wide)));
    list.push(part(limb(BODY.upperArm, 1.95 * wide, 1.7 * wide), `upper${side}` as Bone, sleeve));
    list.push(part(ball(1.75 * wide), `fore${side}` as Bone, ref ? 0x15171d : kit.jersey));
    list.push(part(limb(BODY.foreArm - 1.3, 1.65 * wide, 1.45 * wide), `fore${side}` as Bone, ref ? (x) => stripes(x + 0.6) : (_x, y) => (y > 1 && y < 2 ? kit.trim : y >= 2 && y < 2.8 ? kit.accent : kit.jersey)));
    const palm = BODY.foreArm - 0.4;
    if (goalie && s === look.hand) {
      // Catching glove: a wide webbed mitt.
      list.push(part(ball(1), `fore${side}` as Bone, (x) => (Math.abs(x) > 2.1 ? kit.trim : kit.gloves), at(0, palm + 1.3, 0.6, 3.1, 3.3, 1.7)));
      list.push(part(new THREE.CylinderGeometry(2.2, 2.4, 1.6, 10), `fore${side}` as Bone, kit.trim, at(0, palm - 1.6, 0)));
    } else if (goalie) {
      list.push(part(new THREE.BoxGeometry(5.2, 7.4, 1.5), `fore${side}` as Bone, (_x, y) => (y > palm + 0.6 ? kit.accent : kit.trim), at(0, palm - 0.4, 1.6)));
      list.push(part(ball(1.7), `fore${side}` as Bone, kit.gloves, at(0, palm + 0.4, 0.2)));
    } else if (ref) {
      list.push(part(ball(1.35), `fore${side}` as Bone, look.skin, at(0, palm, 0)));
    } else {
      list.push(part(new THREE.CylinderGeometry(1.95, 1.7, 2.1, 9), `fore${side}` as Bone, kit.trim, at(0, palm - 1.5, 0)));
      list.push(part(ball(1), `fore${side}` as Bone, kit.gloves, at(0, palm + 0.3, 0.1, 1.95, 1.8, 1.9)));
    }
    // Pants, knee, sock with bands, and a skate on a steel blade.
    const pants = ref ? 0x15171d : kit.pants;
    list.push(part(limb(BODY.thigh - 0.4, 2.75 * wide, 2.35 * wide), `thigh${side}` as Bone, (x) => (!ref && -s * x > 2.2 * wide ? kit.trim : pants)));
    list.push(part(ball(2.05 * wide), `shin${side}` as Bone, ref ? pants : kit.socks));
    list.push(part(limb(BODY.shin - 0.6, 1.95 * wide, 1.5), `shin${side}` as Bone, ref ? pants : (_x, y) => (y > 1.8 && y < 2.8 ? kit.trim : y >= 2.8 && y < 3.7 ? kit.accent : kit.socks)));
    if (goalie) {
      list.push(part(new THREE.BoxGeometry(6, 13.4, 2.6, 1, 8, 1), `shin${side}` as Bone, (_x, y) => (y > 1.2 && y < 2.8 ? kit.jersey === 0xf1f5fb ? kit.trim : kit.jersey : y > 4.4 && y < 5.4 ? kit.accent : 0xeef2f8), at(0, 2, 2)));
    }
    const boot = `foot${side}` as Bone;
    list.push(part(new THREE.BoxGeometry(2.3, 2, 4.8), boot, 0x15181f, at(0, 0, 0.7)));
    list.push(part(new THREE.CylinderGeometry(1.35, 1.35, 2, 8), boot, 0x15181f, at(0, 1.2, -0.8)));
    list.push(part(ball(1.15), boot, 0x2b313d, at(0, -0.1, 3)));
    list.push(part(new THREE.BoxGeometry(0.55, 0.9, 5.6), boot, 0xe6ecf4, at(0, -1.35, 0.7)));
  }

  if (!ref) {
    // The stick bone's +y runs from the butt down to the heel; the blade lies ahead of it (+z) and across.
    const long = BODY.stick;
    // Its own +x is the figure's right, because it hangs downward.
    const inward = goalie ? -look.hand : look.hand;
    list.push(part(new THREE.BoxGeometry(0.75, long, 0.75, 1, 8, 1), 'stick', (_x, y) => (y < 1.4 ? 0xf4f6fa : y > long * 0.62 && y < long * 0.72 ? kit.accent : 0xc9964e), at(0, long / 2, 0)));
    if (goalie) list.push(part(new THREE.BoxGeometry(2, 6.6, 0.6), 'stick', 0xd9ad68, at(0, long - 3.4, 0)));
    list.push(part(new THREE.BoxGeometry(goalie ? 6.2 : 4.6, goalie ? 1.6 : 1.35, 0.5), 'stick', (x) => (inward * x > 0.6 ? 0x1c1f27 : 0xc9964e), at(inward * (goalie ? 2.7 : 2), long - 0.2, 0.25, 1, 1, 1, 0, 0, 0)));
  }
  const merged = mergeGeometries(list);
  for (const g of list) g.dispose();
  if (!merged) throw new Error('the figure could not be built');
  return merged;
}

/** Three flat tones: the shading of a 16-bit sprite. */
let ramp: THREE.DataTexture | null = null;
export function toneRamp(): THREE.DataTexture {
  if (!ramp) {
    ramp = new THREE.DataTexture(new Uint8Array([120, 176, 226, 255]), 4, 1, THREE.RedFormat);
    ramp.minFilter = ramp.magFilter = THREE.NearestFilter;
    ramp.needsUpdate = true;
  }
  return ramp;
}

/** Redraw a mesh upside down below the ice, dimmed: its reflection. */
export function reflected(material: THREE.Material): THREE.Material {
  const m = material.clone();
  // Upside down, front faces turn into back faces.
  m.side = THREE.BackSide;
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace(
      '#include <project_vertex>',
      `vec4 flipped = modelMatrix * vec4( transformed, 1.0 );
       flipped.y = -flipped.y;
       vec4 mvPosition = viewMatrix * flipped;
       gl_Position = projectionMatrix * mvPosition;`,
    );
  };
  m.customProgramCacheKey = () => 'reflected';
  return m;
}

const BODY_MATERIAL = (): THREE.MeshToonMaterial => new THREE.MeshToonMaterial({ vertexColors: true, gradientMap: toneRamp() });

function outlineMaterial(): THREE.Material {
  const m = new THREE.MeshBasicMaterial({ color: 0x0a0e1c, side: THREE.BackSide });
  m.onBeforeCompile = (shader) => {
    shader.vertexShader = shader.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n transformed += normalize( normal ) * 0.42;');
  };
  m.customProgramCacheKey = () => 'outline';
  return m;
}

const X = new THREE.Vector3();
const Y = new THREE.Vector3();
const Z = new THREE.Vector3();
const M = new THREE.Matrix4();

/** Number on the back: drawn once a player, on his jersey colour. */
function numberTexture(text: string, colour: number, edge: number): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  [c.width, c.height] = [64, 64];
  const g = c.getContext('2d');
  if (g) {
    g.font = '900 52px "Arial Black", Impact, sans-serif';
    g.textAlign = 'center';
    g.textBaseline = 'middle';
    g.lineJoin = 'round';
    g.lineWidth = 9;
    g.strokeStyle = `#${edge.toString(16).padStart(6, '0')}`;
    g.strokeText(text, 32, 35, 60);
    g.fillStyle = `#${colour.toString(16).padStart(6, '0')}`;
    g.fillText(text, 32, 35, 60);
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  return t;
}

export class Figure {
  readonly root = new THREE.Group();
  private readonly bones: THREE.Bone[];
  private readonly meshes: THREE.SkinnedMesh[] = [];
  private readonly junk: { dispose(): void }[] = [];

  constructor(look: FigureLook, number: string, options: { reflect: boolean; shadow: boolean }) {
    const geometry = build(look);
    this.bones = BONES.map(() => new THREE.Bone());
    // The bones are placed outright each frame, so the figure is modelled with every one at rest at the origin.
    const skeleton = new THREE.Skeleton(this.bones, this.bones.map(() => new THREE.Matrix4()));
    for (const b of this.bones) {
      b.matrixAutoUpdate = false;
      this.root.add(b);
    }
    const add = (material: THREE.Material, order: number): THREE.SkinnedMesh => {
      const mesh = new THREE.SkinnedMesh(geometry, material);
      mesh.bind(skeleton, new THREE.Matrix4());
      mesh.frustumCulled = false;
      mesh.renderOrder = order;
      this.root.add(mesh);
      this.meshes.push(mesh);
      this.junk.push(material);
      return mesh;
    };
    const body = add(BODY_MATERIAL(), 4);
    body.castShadow = options.shadow;
    add(outlineMaterial(), 3);
    if (options.reflect) add(reflected(BODY_MATERIAL()), 0);
    this.junk.push(geometry, skeleton);
    if (number) {
      const map = numberTexture(number, look.kit.number, look.kit.accent);
      const material = new THREE.MeshToonMaterial({ map, transparent: true, gradientMap: toneRamp(), alphaTest: 0.4 });
      // Bent round the back like cloth.
      const plate = new THREE.CylinderGeometry(4.9, 4.9, 6.4, 8, 1, true, Math.PI - 0.72, 1.44);
      const back = new THREE.Mesh(plate, material);
      back.scale.set(look.kind === 'goalie' ? 1.2 : 1.02, 1, look.kind === 'goalie' ? 0.96 : 0.8);
      back.position.set(0, 5.1, 0);
      back.renderOrder = 5;
      (this.bones[1] as THREE.Bone).add(back);
      this.junk.push(map, material, plate);
    }
  }

  private place(bone: Bone, from: V3, to: V3, front: V3): void {
    // The bone's +y runs from `from` to `to`; its +z stays as near `front` as it can.
    Y.set(to[0] - from[0], to[1] - from[1], to[2] - from[2]).normalize();
    X.crossVectors(Y, Z.set(...front));
    if (X.lengthSq() < 1e-6) X.set(1, 0, 0);
    X.normalize();
    Z.crossVectors(X, Y);
    M.makeBasis(X, Y, Z).setPosition(from[0], from[1], from[2]);
    (this.bones[BONES.indexOf(bone)] as THREE.Bone).matrix.copy(M);
  }

  pose(keys: Keys, look: { kind: FigureLook['kind'] }): void {
    const j = joints(keys);
    const F: V3 = [0, 0, 1];
    const chest: V3 = [j.neck[0] - j.pelvis[0], j.neck[1] - j.pelvis[1], j.neck[2] - j.pelvis[2]];
    // Lying down, his front is where his chest faces, not where he was going.
    const front: V3 = [0, -chest[2], Math.max(0.01, chest[1])];
    this.place('torso', j.pelvis, j.neck, front);
    this.place('pelvis', j.pelvis, [j.pelvis[0] + chest[0] * 0.5, j.pelvis[1] + chest[1], j.pelvis[2] + chest[2] * 0.5], front);
    const l = Math.hypot(...chest) || 1;
    const head: V3 = [j.neck[0] + (chest[0] / l) * 2.9, j.neck[1] + (chest[1] / l) * 1.6 + 1.6, j.neck[2] + (chest[2] / l) * 2.2 + 0.4];
    const gaze: V3 = [j.look[0] - head[0], j.look[1] - head[1], j.look[2] - head[2]];
    // The head: +z along the gaze.
    Z.set(...gaze).normalize();
    X.crossVectors(Y.set(0, 1, 0), Z).normalize();
    Y.crossVectors(Z, X);
    M.makeBasis(X, Y, Z).setPosition(head[0], head[1], head[2]);
    (this.bones[2] as THREE.Bone).matrix.copy(M);
    for (const i of [0, 1] as const) {
      const s = i === 0 ? 'L' : 'R';
      this.place(`upper${s}` as Bone, j.shoulders[i], j.elbows[i], F);
      this.place(`fore${s}` as Bone, j.elbows[i], j.hands[i], look.kind === 'goalie' ? [0, 0.3, 1] : F);
      this.place(`thigh${s}` as Bone, j.hips[i], j.knees[i], F);
      this.place(`shin${s}` as Bone, j.knees[i], j.feet[i], F);
      // Boots stay level while he is on them and follow the shin when he is not.
      const shin: V3 = [j.feet[i][0] - j.knees[i][0], j.feet[i][1] - j.knees[i][1], j.feet[i][2] - j.knees[i][2]];
      const standing = -shin[1] / (Math.hypot(...shin) || 1);
      const upright: V3 = standing > 0.45 ? [0, 1, 0] : [-shin[0], -shin[1], -shin[2]];
      const toe: V3 = standing > 0.45 ? [i === 0 ? 0.22 : -0.22, 0, 1] : [0, 1, 0.4];
      this.place(`foot${s}` as Bone, j.feet[i], [j.feet[i][0] + upright[0], j.feet[i][1] + upright[1], j.feet[i][2] + upright[2]], toe);
    }
    // The stick hangs from the top hand toward the heel.
    this.place('stick', j.butt, j.heel, F);
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const j of this.junk) j.dispose();
  }
}
