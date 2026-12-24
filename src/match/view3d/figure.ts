/**
 * A person on the ice: one of the sculpted figures (model.ts) on a set of bones placed straight from a pose (pose.ts).
 *
 * The material is physically based. Everything a player wears is one mesh; each point says what it is made of, and the
 * shader looks up how that takes the light and, for cloth, prints it: stripes, yoke, crest, name and number are drawn
 * on the garment from where each point sat on it before it was draped, so they fold with the cloth.
 */
import * as THREE from 'three';
import { BODY, joints } from './pose';
import type { Joints, Keys, V3 } from './pose';
import type { Kit } from './kits';
import { joinGroups } from './model';
import type { Group, Model } from './model';

export interface FigureLook {
  kind: 'skater' | 'goalie' | 'referee';
  kit: Kit;
  /** Skin and hair, and how much of a beard he has, 0 to 1. */
  skin: number;
  hair: number;
  beard: number;
  /** Rec league: some wear cages, some a visor, some nothing at all. */
  face: 'cage' | 'visor' | 'open';
  name: string;
  number: string;
  /** Across the front of the sweater. */
  crest: string;
  /** How broad he is, about 1. */
  width: number;
}

// ---- printing

const css = (c: number): string => `#${c.toString(16).padStart(6, '0')}`;
export const LETTERS = '"Barlow Condensed", "Arial Narrow", Impact, sans-serif';

/** The back (name and number) in the top half and the front (crest) in the bottom one, on nothing. */
function printing(look: FigureLook): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  [c.width, c.height] = [512, 1024];
  const g = c.getContext('2d');
  if (g) {
    g.textAlign = 'center';
    g.textBaseline = 'alphabetic';
    g.lineJoin = 'round';
    const put = (text: string, x: number, y: number, size: number, wide: number, edge: number, squeeze = 1): void => {
      g.save();
      g.font = `800 ${size}px ${LETTERS}`;
      const fit = Math.min(squeeze, wide / Math.max(1, g.measureText(text).width));
      g.translate(x, y);
      g.scale(fit, 1);
      if (edge > 0) {
        g.strokeStyle = css(look.kit.accent);
        g.lineWidth = edge;
        g.strokeText(text, 0, 0);
      }
      g.fillStyle = css(look.kit.number);
      g.fillText(text, 0, 0);
      g.restore();
    };
    if (look.kind !== 'referee') {
      put(look.name.toUpperCase(), 256, 92, 88, 400, 0);
      put(look.number, 256, 452, 420, 400, 22, 1.12);
      // The crest: a word across the chest, tilted up like old rec-league lettering.
      g.save();
      g.translate(256, 790);
      g.transform(1, -0.14, 0, 1, 0, 0);
      put(look.crest.toUpperCase(), 0, 0, 200, 372, 16, 1.2);
      g.fillStyle = css(look.kit.number);
      g.fillRect(-150, 26, 300, 12);
      g.restore();
    }
  }
  const t = new THREE.CanvasTexture(c);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 4;
  return t;
}

// ---- material

/** Roughness and metalness of each thing a figure is made of. */
const FINISH: Record<string, [number, number]> = {
  jerseyF: [0.86, 0], jerseyB: [0.86, 0], sleeve: [0.86, 0], pants: [0.58, 0], sock: [0.95, 0], shell: [0.24, 0], skin: [0.52, 0], eye: [0.12, 0],
  glove: [0.62, 0], boot: [0.38, 0], lace: [0.9, 0], plastic: [0.36, 0], steel: [0.24, 1], carbon: [0.22, 0], stickband: [0.25, 0], tape: [0.92, 0],
  blacktape: [0.95, 0], black: [0.6, 0], pad: [0.44, 0], pad2: [0.44, 0], mask: [0.16, 0], paint: [0.3, 0], trousers: [0.8, 0], hair: [0.7, 0], visor: [0.05, 0],
};

function colours(look: FigureLook): Record<string, number> {
  const k = look.kit;
  const ref = look.kind === 'referee';
  return {
    jerseyF: k.jersey, jerseyB: k.jersey, sleeve: k.jersey, pants: k.pants, sock: k.socks, shell: ref ? 0x101114 : k.helmet, skin: look.skin, eye: 0xffffff,
    glove: k.gloves, boot: 0x121315, lace: 0xd9d6cc, plastic: 0xe4e6e6, steel: 0xc8ccd2, carbon: 0x141518, stickband: k.trim, tape: 0xded9cc,
    blacktape: 0x0c0c0d, black: 0x0c0c0d, pad: 0xe6e7e6, pad2: 0xe6e7e6, mask: k.helmet, paint: 0xe2e2de, trousers: 0x101114, hair: look.hair, visor: 0xffffff,
  };
}

const VERTEX_HEAD = /* glsl */ `
attribute vec2 aUv;
attribute vec4 aTint;
attribute float aMat;
varying vec2 vPut;
varying vec4 vTint;
flat varying int vMat;
uniform float uTime;
uniform float uFlap;
`;

/** Loose cloth stirs: the hem most, the sleeves a little. */
const VERTEX_FLAP = /* glsl */ `
int part = int( aMat + 0.5 );
if ( part <= 2 ) {
  float loose = part == 2 ? 0.25 : smoothstep( 3.4, -2.6, aUv.y );
  float wave = sin( uTime * 13.0 + position.x * 1.7 + position.y * 1.1 ) + 0.6 * sin( uTime * 21.0 - position.z * 2.3 + position.x );
  transformed += normal * wave * loose * uFlap;
}
`;

const FRAGMENT_HEAD = /* glsl */ `
varying vec2 vPut;
varying vec4 vTint;
flat varying int vMat;
uniform vec3 uColour[ 25 ];
uniform vec2 uFinish[ 25 ];
uniform vec3 uTrim;
uniform vec3 uAccent;
uniform float uBeard;
uniform float uStripes;
uniform float uPlain;
uniform sampler2D uPrint;
float edge( float at, float x ) { float w = fwidth( x ) * 0.75 + 0.0005; return smoothstep( at - w, at + w, x ); }
float band( float a, float b, float x ) { return edge( a, x ) * ( 1.0 - edge( b, x ) ); }
float hash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
vec3 dress() {
  vec3 c = uColour[ vMat ];
  if ( uPlain > 0.5 ) return c * vTint.rgb;
  vec2 p = vPut;
  if ( vMat <= 1 ) {
    if ( uStripes > 0.5 ) {
      // An official's stripes run down him.
      c = mix( vec3( 0.86 ), vec3( 0.012 ), step( 0.5, fract( p.x / 1.24 + 0.25 ) ) );
    } else {
      c = mix( c, uTrim, band( -1.75, -0.55, p.y ) );
      c = mix( c, uAccent, band( -1.45, -0.85, p.y ) );
      // The yoke: a second colour over the shoulders, dipping at the middle.
      c = mix( c, uAccent, edge( 5.95 + 0.42 * smoothstep( 0.4, 1.6, abs( p.x ) ), p.y ) * step( p.y, 8.5 ) * ( 1.0 - edge( 2.55, abs( p.x ) ) ) );
      // Ribbing at the collar.
      c = mix( c, uTrim, step( 8.5, p.y ) );
      vec4 ink = vec4( 0.0 );
      if ( vMat == 1 ) {
        vec2 q = vec2( 0.5 - p.x / 5.6, ( p.y - 0.75 ) / 5.55 );
        if ( q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0 ) ink = texture2D( uPrint, vec2( q.x, 0.5 + q.y * 0.5 ) );
      } else {
        vec2 q = vec2( 0.5 + p.x / 5.8, ( p.y - 1.5 ) / 5.8 );
        if ( q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0 ) ink = texture2D( uPrint, vec2( q.x, q.y * 0.5 ) );
      }
      c = mix( c, ink.rgb / max( ink.a, 0.001 ), ink.a );
    }
  } else if ( vMat == 2 ) {
    if ( uStripes > 0.5 ) {
      c = mix( vec3( 0.86 ), vec3( 0.012 ), step( 0.5, fract( p.x / 1.24 ) ) );
    } else {
      c = mix( c, uTrim, band( 0.98, 1.42, p.y ) );
      c = mix( c, uAccent, band( 1.10, 1.30, p.y ) );
    }
  } else if ( vMat == 3 ) {
    c = mix( c, uTrim, band( 1.22, 1.62, p.x ) * 0.92 );
  } else if ( vMat == 4 ) {
    c = mix( c, uTrim, band( 1.55, 2.95, p.y ) );
    c = mix( c, uAccent, band( 1.92, 2.58, p.y ) );
    // Clear tape round the shin pads.
  } else if ( vMat == 6 ) {
    c = mix( c, uColour[ 24 ] * 0.8 + c * 0.18, clamp( p.x, 0.0, 1.0 ) * uBeard );
  } else if ( vMat == 18 ) {
    c = mix( c, uColour[ 0 ], band( 2.55, 5.6, p.y ) );
    c = mix( c, uAccent, band( 2.45, 2.75, p.y ) + band( -5.4, -4.7, p.y ) );
    c = mix( c, uColour[ 0 ], band( -4.35, -0.85, p.y ) * edge( 0.2, p.x + 0.35 * p.y + 1.2 ) );
  } else if ( vMat == 19 ) {
    c = mix( c, uColour[ 0 ], band( 0.15, 9.0, p.y * 0.8 + 0.25 * p.x ) );
  } else if ( vMat == 20 ) {
    c = mix( c, uTrim, band( 0.0, 0.5, abs( p.x ) - 0.55 + 0.5 * p.y ) );
    c = mix( c, uAccent, 1.0 - edge( -0.95, p.y ) );
  }
  return c * vTint.rgb;
}
`;

export interface Uniforms {
  uColour: { value: THREE.Color[] };
  uFinish: { value: THREE.Vector2[] };
  uTrim: { value: THREE.Color };
  uAccent: { value: THREE.Color };
  uBeard: { value: number };
  uStripes: { value: number };
  /** 1 for things with no print on them: the ice machine. */
  uPlain: { value: number };
  uPrint: { value: THREE.Texture };
  uTime: { value: number };
  uFlap: { value: number };
}

export function dressed(uniforms: Uniforms, side: THREE.Side = THREE.DoubleSide): THREE.MeshStandardMaterial {
  const m = new THREE.MeshStandardMaterial({ side });
  m.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = VERTEX_HEAD + shader.vertexShader.replace('#include <begin_vertex>', `#include <begin_vertex>\n vPut = aUv; vTint = aTint; vMat = int( aMat + 0.5 );\n${VERTEX_FLAP}`);
    shader.fragmentShader =
      FRAGMENT_HEAD +
      shader.fragmentShader
        .replace('#include <color_fragment>', 'diffuseColor.rgb = dress();')
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = uFinish[ vMat ].x;')
        .replace('#include <metalnessmap_fragment>', 'float metalnessFactor = uFinish[ vMat ].y;')
        .replace(
          '#include <aomap_fragment>',
          /* glsl */ `
          // Folds and hollows: the baked shade takes the bounced light, and some of the lamps' too.
          float open = vTint.a;
          float ambientOcclusion = open * open;
          reflectedLight.indirectDiffuse *= ambientOcclusion;
          reflectedLight.indirectSpecular *= ambientOcclusion;
          reflectedLight.directDiffuse *= mix( 0.35, 1.0, smoothstep( 0.25, 0.85, open ) );
          reflectedLight.directSpecular *= smoothstep( 0.15, 0.7, open );
          if ( vMat <= 2 || vMat == 4 || vMat == 22 ) {
            // Knit catches light at its edges.
            float rim = pow( 1.0 - clamp( dot( normal, normalize( vViewPosition ) ), 0.0, 1.0 ), 3.0 );
            reflectedLight.indirectDiffuse += diffuseColor.rgb * rim * 0.35 * open;
          } else if ( vMat == 6 ) {
            reflectedLight.indirectDiffuse *= vec3( 1.12, 0.98, 0.94 );
          }`,
        );
  };
  m.customProgramCacheKey = () => 'dressed';
  return m;
}

// ---- geometry

const cache = new Map<string, THREE.BufferGeometry>();

/** Geometry shared by everyone who wears the same things. Kept for the life of the page. */
export function geometryOf(key: string, model: Model, groups: readonly string[]): THREE.BufferGeometry {
  const have = cache.get(key);
  if (have) return have;
  const g: Group = joinGroups(model, groups);
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(g.position, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(g.normal, 4, true));
  out.setAttribute('aUv', new THREE.BufferAttribute(g.uv, 2));
  out.setAttribute('aTint', new THREE.BufferAttribute(g.tint, 4, true));
  out.setAttribute('aMat', new THREE.BufferAttribute(g.material, 1));
  out.setAttribute('skinIndex', new THREE.BufferAttribute(g.bones, 4));
  out.setAttribute('skinWeight', new THREE.BufferAttribute(g.weights, 4, true));
  out.setIndex(new THREE.BufferAttribute(g.index, 1));
  out.computeBoundingSphere();
  cache.set(key, out);
  return out;
}

// ---- bones

const X = new THREE.Vector3();
const Y = new THREE.Vector3();
const Z = new THREE.Vector3();

/** A frame at `at` whose y runs along `y`, and whose z is as near `z` as it can be. The sculpting builds the same ones. */
function set(m: THREE.Matrix4, at: V3, y: V3, z: V3): void {
  Y.set(...y).normalize();
  X.crossVectors(Y, Z.set(...z));
  if (X.lengthSq() < 1e-8) X.set(1, 0, 0);
  X.normalize();
  Z.crossVectors(X, Y);
  m.makeBasis(X, Y, Z).setPosition(at[0], at[1], at[2]);
}

const minus = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const F: V3 = [0, 0, 1];

type Stance = Pick<Joints, 'pelvis' | 'up' | 'hips' | 'shoulders' | 'elbows' | 'hands' | 'knees' | 'feet' | 'head'>;

/** Every bone's frame, in the order the files list them. */
function place(out: THREE.Matrix4[], j: Stance, k: Keys | null): void {
  const twist = k?.twist ?? 0;
  const up = j.up;
  // Lying down, his front is where his chest faces, not where he was going.
  const front: V3 = [0, -up[2], Math.max(0.02, up[1])];
  const chest: V3 = [front[0] + Math.sin(twist), front[1], front[2] * Math.cos(twist)];
  set(out[0] as THREE.Matrix4, j.pelvis, up, front);
  set(out[1] as THREE.Matrix4, j.pelvis, up, chest);
  const look = k?.look ?? F;
  // The head: z along the gaze, y as near up as that allows.
  Z.set(...look).normalize();
  X.crossVectors(Y.set(up[0] * 0.5, 0.6 + Math.abs(up[1]) * 0.5, up[2] * 0.2), Z).normalize();
  Y.crossVectors(Z, X);
  (out[2] as THREE.Matrix4).makeBasis(X, Y, Z).setPosition(...j.head);
  for (const i of [0, 1] as const) {
    const s = i === 0 ? 1 : -1;
    set(out[3 + i] as THREE.Matrix4, j.shoulders[i], minus(j.elbows[i], j.shoulders[i]), F);
    const fore = minus(j.hands[i], j.elbows[i]);
    set(out[5 + i] as THREE.Matrix4, j.elbows[i], fore, F);
    const thumb: V3 = k ? k.thumbs[i] : [0, 1, 0];
    // The hand: y up the shaft exactly, z on from the forearm as near as it can.
    if (k) set(out[7 + i] as THREE.Matrix4, j.hands[i], thumb, fore);
    else {
      const l = Math.hypot(...fore);
      const d: V3 = [fore[0] / l, fore[1] / l, fore[2] / l];
      set(out[7 + i] as THREE.Matrix4, j.hands[i], [-d[0] * d[1], 1 - d[1] * d[1], -d[2] * d[1]], d);
    }
    const knee: V3 = k ? k.poles[i] : F;
    set(out[9 + i] as THREE.Matrix4, j.hips[i], minus(j.knees[i], j.hips[i]), k ? knee : F);
    const shin = minus(j.feet[i], j.knees[i]);
    set(out[11 + i] as THREE.Matrix4, j.knees[i], shin, k ? knee : F);
    const l = Math.hypot(...shin) || 1;
    const toe: V3 = k ? k.toes[i] : [s * 0.12, 0, 1];
    // A skate he is standing on tips with the leg, but only so far as an edge does; one off the ice follows the shin.
    const stand = Math.max(0, -shin[1] / l);
    const tip = k ? (stand > 0.5 ? 0.45 : 1) : 0;
    set(out[13 + i] as THREE.Matrix4, j.feet[i], [(-shin[0] / l) * tip, (-shin[1] / l) * tip + (1 - tip), (-shin[2] / l) * tip * (stand > 0.5 ? 0.25 : 1)], toe);
  }
  if (k) {
    const u = k.shaft;
    const l = Math.hypot(...u) || 1;
    const d: V3 = [-u[0] / l, -u[1] / l, -u[2] / l];
    set(out[15] as THREE.Matrix4, [k.heel[0] - d[0] * BODY.stick, k.heel[1] - d[1] * BODY.stick, k.heel[2] - d[2] * BODY.stick], d, k.blade);
    // The blade: its length the way the pose says, standing up from the ice.
    const b = k.blade;
    const bl = Math.hypot(...b) || 1;
    const n: V3 = [b[0] / bl, b[1] / bl, b[2] / bl];
    const flat = Math.max(0, 1 - Math.max(0, k.heel[1] - 0.5) * 0.8);
    const lift: V3 = [-d[0] * (1 - flat) , flat - d[1] * (1 - flat), -d[2] * (1 - flat)];
    const along = lift[0] * n[0] + lift[1] * n[1] + lift[2] * n[2];
    set(out[16] as THREE.Matrix4, k.heel, [lift[0] - n[0] * along, lift[1] - n[1] * along, lift[2] - n[2] * along], n);
  }
}

const binds = new Map<Model, THREE.Matrix4[]>();

function bindOf(model: Model): THREE.Matrix4[] {
  let b = binds.get(model);
  if (!b) {
    b = model.bones.map(() => new THREE.Matrix4());
    place(b, model.joints as unknown as Stance, null);
    for (const m of b) m.invert();
    binds.set(model, b);
  }
  return b;
}

export interface FigureModels { fine: Model; plain: Model }

export class Figure {
  readonly root = new THREE.Group();
  private readonly frames: THREE.Matrix4[];
  private readonly bones: THREE.Bone[];
  private readonly fine: THREE.SkinnedMesh;
  /** The same man in fewer triangles: his shadow and his reflection. */
  private readonly plain: THREE.SkinnedMesh;
  private readonly visor: THREE.Mesh | null = null;
  private readonly uniforms: Uniforms;
  private readonly junk: { dispose(): void }[] = [];
  private readonly seen: THREE.Material;
  private readonly unseen: THREE.Material;

  constructor(files: FigureModels, look: FigureLook, options: { light: boolean }) {
    const main = options.light ? files.plain : files.fine;
    const palette = colours(look);
    const print = printing(look);
    this.uniforms = {
      uColour: { value: main.mats.map((m) => new THREE.Color(palette[m] ?? 0xff00ff)) },
      uFinish: { value: main.mats.map((m) => new THREE.Vector2(...(FINISH[m] ?? [0.5, 0]))) },
      uTrim: { value: new THREE.Color(look.kit.trim) },
      uAccent: { value: new THREE.Color(look.kit.accent) },
      uBeard: { value: look.beard },
      uStripes: { value: look.kind === 'referee' ? 1 : 0 },
      uPlain: { value: 0 },
      uPrint: { value: print },
      uTime: { value: 0 },
      uFlap: { value: 0 },
    };
    // Hair is asked for by number in the shader: keep it last.
    this.frames = main.bones.map(() => new THREE.Matrix4());
    this.bones = main.bones.map(() => new THREE.Bone());
    const skeleton = new THREE.Skeleton(this.bones, bindOf(main));
    for (const b of this.bones) {
      b.matrixAutoUpdate = false;
      this.root.add(b);
    }
    const face = look.kind === 'goalie' ? [] : look.face === 'cage' ? ['cage'] : [];
    const wear = ['body', 'helmet', ...face];
    const mesh = (model: Model, tag: string, material: THREE.Material): THREE.SkinnedMesh => {
      const m = new THREE.SkinnedMesh(geometryOf(`${look.kind}/${tag}/${wear.join('+')}`, model, wear), material);
      m.bind(skeleton, new THREE.Matrix4());
      m.frustumCulled = false;
      this.root.add(m);
      return m;
    };
    this.seen = dressed(this.uniforms);
    this.unseen = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    this.fine = mesh(main, options.light ? 'plain' : 'fine', this.seen);
    this.plain = mesh(files.plain, 'plain', this.unseen);
    this.plain.castShadow = true;
    this.plain.visible = !options.light;
    this.fine.receiveShadow = !options.light;
    if (look.kind !== 'goalie' && look.face === 'visor') {
      const glass = new THREE.MeshStandardMaterial({ color: 0xbfd2dc, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.16, envMapIntensity: 1.6, side: THREE.DoubleSide, depthWrite: false });
      this.visor = new THREE.SkinnedMesh(geometryOf(`${look.kind}/visor`, main, ['visor']), glass);
      (this.visor as THREE.SkinnedMesh).bind(skeleton, new THREE.Matrix4());
      this.visor.frustumCulled = false;
      this.visor.renderOrder = 3;
      this.root.add(this.visor);
      this.junk.push(glass);
    }
    this.root.scale.set(look.width, 1, look.width);
    this.junk.push(print, this.seen, this.unseen, skeleton);
  }

  pose(keys: Keys, time: number, flap: number): void {
    const j = joints(keys);
    place(this.frames, j, { ...keys, feet: j.feet, hands: j.hands });
    this.bones.forEach((b, i) => b.matrix.copy(this.frames[i] as THREE.Matrix4));
    this.uniforms.uTime.value = time;
    this.uniforms.uFlap.value = flap;
  }

  /** For the mirror pass the plain copy is what is drawn; for the picture, the fine one. */
  mirror(on: boolean): void {
    this.fine.visible = !on;
    this.plain.material = on ? this.seen : this.unseen;
    if (this.visor) this.visor.visible = !on;
  }

  /** Skip the fine copy when he is nowhere in the picture. */
  show(fine: boolean): void {
    this.fine.visible = fine;
    if (this.visor) this.visor.visible = fine;
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const j of this.junk) j.dispose();
  }
}
