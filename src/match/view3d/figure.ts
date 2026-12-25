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
import { luma } from './kits';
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
  /** Which of the sculpted heads is his, and whether his hair comes out of the back of the helmet. */
  head: number;
  flow: boolean;
  name: string;
  number: string;
  /** Across the front of the sweater. */
  crest: string;
  /** How broad he is, about 1, how tall, about 1, and how much beer has gone into it, 0 to 1. */
  width: number;
  tall: number;
  belly: number;
  /** The number on his back is strips of hockey tape, and there is no name. */
  taped?: boolean;
}

/** How many different heads there are. The goalie and the referee have fewer: the nearest one they do have is used. */
export const HEADS = 6;
/** From here up a beard is hair standing off his face, not a shadow on it. */
const WHISKERS = 0.6;

// ---- printing

/** Which strips of tape make each figure: top, the two sides of the upper half, the middle, the lower half, the bottom. */
const STRIPS: Record<string, string> = { 0: 'abcefg', 1: 'cf', 2: 'acdeg', 3: 'acdfg', 4: 'bcdf', 5: 'abdfg', 6: 'abdefg', 7: 'acf', 8: 'abcdefg', 9: 'abcdfg' };

/** A number put on in the parking lot with a roll of tape: black on a white sweater, white on any other. No two strips are straight. */
function tapeNumber(g: CanvasRenderingContext2D, number: string, dark: boolean): void {
  let roll = Number(number) * 7919 + 13;
  const dice = (): number => (roll = (roll * 16807 + 7) % 2147483647) / 2147483647;
  const wide = number.length > 1 ? 150 : 190;
  [...number].forEach((d, i) => {
    const x = 256 + (i - (number.length - 1) / 2) * (wide + 62);
    const [l, r, t, m, b] = [x - wide / 2, x + wide / 2, 110, 278, 446];
    const at: Record<string, [number, number, number, number]> = { a: [l, t, r, t], b: [l, t, l, m], c: [r, t, r, m], d: [l, m, r, m], e: [l, m, l, b], f: [r, m, r, b], g: [l, b, r, b] };
    for (const s of STRIPS[d] ?? '') {
      const [x0, y0, x1, y1] = at[s] as [number, number, number, number];
      const off = (): number => (dice() - 0.5) * 20;
      g.strokeStyle = dice() < 0.5 ? (dark ? '#17181a' : '#efece2') : dark ? '#24262a' : '#e2ddcf';
      g.lineWidth = 42;
      g.lineCap = 'butt';
      g.beginPath();
      g.moveTo(x0 + off(), y0 + off());
      g.lineTo(x1 + off(), y1 + off());
      g.stroke();
      // The edge of the roll, and where it has started to lift.
      g.strokeStyle = 'rgba(60,56,48,0.35)';
      g.lineWidth = 2;
      g.stroke();
    }
  });
}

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
      if (look.taped) tapeNumber(g, look.number, luma(look.kit.jersey) > 0.6);
      else {
        put(look.name.toUpperCase(), 256, 92, 88, 400, 0);
        put(look.number, 256, 452, 420, 400, 22, 1.12);
      }
      // The crest: a word across the chest, tilted up like old rec-league lettering.
      g.save();
      g.translate(256, 790);
      g.transform(1, -0.14, 0, 1, 0, 0);
      // Two words go one over the other, the second one big.
      const words = look.crest.toUpperCase().split(' ');
      if (words.length > 1) put(words.slice(0, -1).join(' '), -30, -136, 104, 300, 10, 1.2);
      put(words[words.length - 1] ?? '', 0, 0, words.length > 1 ? 156 : 200, 372, 16, 1.2);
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
varying vec3 vRest;
varying float vOut;
uniform float uTime;
uniform float uFlap;
uniform float uBelly;
`;

/** Loose cloth stirs: the hem most, the sleeves a little. */
const VERTEX_FLAP = /* glsl */ `
int part = int( aMat + 0.5 );
if ( part <= 2 ) {
  float loose = part == 2 ? 0.25 : smoothstep( 3.4, -2.6, aUv.y );
  float wave = sin( uTime * 13.0 + position.x * 1.7 + position.y * 1.1 ) + 0.6 * sin( uTime * 21.0 - position.z * 2.3 + position.x );
  transformed += normal * wave * loose * uFlap;
  if ( part <= 1 ) transformed += normal * uBelly * ( part == 0 ? 1.0 : 0.35 ) * exp( - pow( ( aUv.y - 0.7 ) / 2.3, 2.0 ) ) * smoothstep( 3.4, 0.4, abs( aUv.x ) );
}
vRest = position;
vOut = normal.x * sign( position.x );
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
uniform vec3 uSock2;
uniform float uSweat;
uniform float uStripes;
uniform float uPlain;
uniform sampler2D uPrint;
uniform sampler2D uWeave;
uniform vec2 uArm;
varying vec3 vRest;
varying float vOut;
float relief;
float worn;
float edge( float at, float x ) { float w = fwidth( x ) * 0.75 + 0.0005; return smoothstep( at - w, at + w, x ); }
float band( float a, float b, float x ) { return edge( a, x ) * ( 1.0 - edge( b, x ) ); }
float hash( vec2 p ) { return fract( sin( dot( p, vec2( 127.1, 311.7 ) ) ) * 43758.5453 ); }
vec3 dress() {
  vec3 c = uColour[ vMat ];
  relief = 0.0;
  worn = 0.0;
  if ( uPlain > 0.5 ) return c * vTint.rgb;
  vec2 p = vPut;
  bool cloth = vMat <= 4 || vMat == 22;
  if ( cloth ) {
    // The folds are in the shape; the small creases and the knit are here.
    vec2 at = vMat == 2 ? vec2( p.x, p.y * 4.0 ) : p;
    vec4 a = texture2D( uWeave, at / vec2( 9.0, 11.0 ) + 0.21 );
    vec4 b = texture2D( uWeave, at / 1.35 );
    float knit = vMat == 3 || vMat == 22 ? 0.35 : 1.0;
    relief = ( a.r - 0.5 ) * ( vMat == 3 ? 0.60 : 0.52 );
    c *= 1.0 - ( 0.5 - min( b.g, 0.5 ) ) * 0.42 * knit;
    c *= 0.94 + 0.10 * a.b;
  } else if ( vMat == 18 || vMat == 19 || vMat == 8 || vMat == 9 || vMat == 20 || vMat == 5 || vMat == 21 ) {
    // Leather and plastic that has been in a bag for ten years.
    vec2 at = p + vRest.z * vec2( 0.6, 0.3 );
    vec4 a = texture2D( uWeave, at / 3.7 + 0.13 );
    vec4 b = texture2D( uWeave, at.yx / 1.1 + 0.57 );
    worn = smoothstep( 0.56, 0.80, a.b ) * 0.8 + smoothstep( 0.62, 0.9, b.b ) * 0.35;
    relief = vMat == 8 ? ( a.r - 0.5 ) * 0.12 : 0.0;
  }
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
      // Third period: a dark bib down the front, a bigger one down the back, and it is all coming from the neck.
      float wet = uSweat * ( 0.75 + 0.5 * texture2D( uWeave, p / 6.0 + 0.4 ).b );
      float reach = mix( 7.6, vMat == 1 ? 0.6 : 2.6, wet );
      float bib = smoothstep( reach - 0.2, reach + 0.7, p.y - abs( p.x ) * ( vMat == 1 ? 0.75 : 1.25 ) );
      bib = max( bib, wet * smoothstep( 1.9, 3.1, abs( p.x ) ) * smoothstep( 3.6, 5.2, p.y ) );
      c *= 1.0 - 0.66 * min( 1.0, uSweat * 1.5 ) * bib;
    }
  } else if ( vMat == 2 ) {
    if ( uStripes > 0.5 ) {
      c = mix( vec3( 0.86 ), vec3( 0.012 ), step( 0.5, fract( p.x / 1.24 ) ) );
    } else {
      c = mix( c, uTrim, band( 0.98, 1.42, p.y ) );
      c = mix( c, uAccent, band( 1.10, 1.30, p.y ) );
      // His number again, on the outside of each arm.
      vec2 q = vec2( 0.5 - ( p.x - mix( uArm.x, uArm.y, p.y ) ) * sign( vRest.x ) / 2.15, ( 0.86 - p.y ) / 0.44 );
      if ( vOut > 0.25 && q.x > 0.0 && q.x < 1.0 && q.y > 0.0 && q.y < 1.0 ) {
        vec4 ink = texture2D( uPrint, vec2( 0.09 + q.x * 0.82, 0.555 + q.y * 0.30 ) );
        c = mix( c, ink.rgb / max( ink.a, 0.001 ), ink.a );
      }
    }
  } else if ( vMat == 3 ) {
    c = mix( c, uTrim, band( 1.22, 1.62, p.x ) * 0.92 );
  } else if ( vMat == 4 ) {
    if ( vRest.x < 0.0 ) c = uSock2;
    c = mix( c, uTrim, band( 1.55, 2.95, p.y ) );
    c = mix( c, uAccent, band( 1.92, 2.58, p.y ) );
    // Clear tape round the shin pads.
  } else if ( vMat == 6 ) {
    c = mix( c, uColour[ 24 ] * 0.8 + c * 0.18, clamp( p.x, 0.0, 1.0 ) * uBeard );
  } else if ( vMat == 8 ) {
    // The rolls in his colour, a stripe round the cuff, and a tan palm.
    c = mix( c, uTrim, band( -1.98, -1.78, p.x ) * 0.9 );
    c = mix( c, vec3( 0.36, 0.235, 0.13 ), ( 1.0 - edge( -0.18, p.y ) ) * edge( -1.3, p.x ) );
  } else if ( vMat == 24 ) {
    // Strands.
    float s = texture2D( uWeave, vec2( p.x * 1.7, p.y * 0.12 ) ).b;
    c *= 0.62 + 0.8 * s;
    relief = s * 0.05;
  } else if ( vMat == 18 ) {
    c = mix( c, uColour[ 0 ], band( 2.55, 5.6, p.y ) );
    c = mix( c, uAccent, band( 2.45, 2.75, p.y ) + band( -5.4, -4.7, p.y ) );
    c = mix( c, uColour[ 0 ], band( -4.35, -0.85, p.y ) * edge( 0.2, p.x + 0.35 * p.y + 1.2 ) );
    // Stitching along the rolls, and the face of the pad scuffed by posts and pucks.
    float seam = 0.0;
    for ( int i = 0; i < 4; i ++ ) seam = max( seam, 1.0 - smoothstep( 0.03, 0.075, abs( p.y - ( i == 0 ? 2.45 : i == 1 ? 1.40 : i == 2 ? 0.35 : - 0.75 ) ) ) );
    seam = max( seam * ( 1.0 - edge( 0.98, p.x ) ), 1.0 - smoothstep( 0.03, 0.075, abs( p.x - 1.02 ) ) );
    c *= 1.0 - 0.55 * seam;
    worn = min( 1.0, worn * 1.4 + 0.25 * smoothstep( -3.0, -6.0, p.y ) );
    c = mix( c, vec3( 0.045 ), worn * 0.26 );
  } else if ( vMat == 19 ) {
    c = mix( c, uColour[ 0 ], band( 0.15, 9.0, p.y * 0.8 + 0.25 * p.x ) );
    // The webbing between thumb and fingers.
    vec2 w = abs( fract( vec2( p.x + p.y, p.x - p.y ) * 1.7 ) - 0.5 );
    c = mix( c, vec3( 0.05 ), smoothstep( 2.2, 2.3, p.y ) * smoothstep( 0.30, 0.40, max( w.x, w.y ) ) * step( vTint.r, 0.9 ) );
    c = mix( c, vec3( 0.045 ), worn * 0.26 );
  } else if ( vMat == 9 ) {
    // Toe caps shine; snow sticks to the rest.
    float snow = smoothstep( 1.35, 0.15, vRest.y + worn * 0.9 ) * 0.55;
    c = mix( c + worn * 0.035, vec3( 0.80, 0.84, 0.88 ), snow * smoothstep( 0.35, 0.65, texture2D( uWeave, vRest.xz / 2.1 ).b ) );
  } else if ( vMat == 20 ) {
    c = mix( c, uTrim, band( 0.0, 0.5, abs( p.x ) - 0.55 + 0.5 * p.y ) );
    c = mix( c, uAccent, 1.0 - edge( -0.95, p.y ) );
    c = mix( c, vec3( 0.03 ), worn * 0.25 );
  } else if ( vMat == 5 ) {
    c = mix( c, vec3( 0.03 ) + c * 0.4, worn * 0.4 );
  } else if ( vMat == 21 ) {
    c = mix( c, vec3( 0.04 ), worn * 0.45 );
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
  uSock2: { value: THREE.Color };
  /** How far the sweat has got, 0 to 1. */
  uSweat: { value: number };
  uStripes: { value: number };
  /** 1 for things with no print on them: the ice machine. */
  uPlain: { value: number };
  uPrint: { value: THREE.Texture };
  uTime: { value: number };
  uFlap: { value: number };
  uBelly: { value: number };
  uWeave: { value: THREE.Texture };
  /** Where the middle of a sleeve is, front to back, at the shoulder and at the elbow. */
  uArm: { value: THREE.Vector2 };
}

let weave: THREE.Texture | null = null;

/** A tile that repeats: r creases, g the knit, b blotches. Worked out once. */
export function weaveTile(): THREE.Texture {
  if (weave) return weave;
  const n = 256;
  const data = new Uint8Array(n * n * 4);
  const rnd = (x: number, y: number, s: number): number => {
    const v = Math.sin(x * 127.1 + y * 311.7 + s * 74.7) * 43758.5453;
    return v - Math.floor(v);
  };
  /** Smooth noise with `a` by `b` cells across the tile, running over its edges. */
  const noise = (u: number, v: number, a: number, b: number, s: number): number => {
    const [x, y] = [u * a, v * b];
    const [i, k] = [Math.floor(x), Math.floor(y)];
    const f = (t: number): number => t * t * (3 - 2 * t);
    const [p, q] = [f(x - i), f(y - k)];
    const at = (o: number, r: number): number => rnd((i + o) % a, (k + r) % b, s);
    return (at(0, 0) * (1 - p) + at(1, 0) * p) * (1 - q) + (at(0, 1) * (1 - p) + at(1, 1) * p) * q;
  };
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const [u, v] = [x / n, y / n];
      // Creases are sharp on top and wide below: noise folded over on itself, pulled out along the cloth and bent.
      const [bu, bv] = [(u + 0.09 * noise(u, v, 3, 3, 9) + 1) % 1, (v + 0.12 * noise(u, v, 4, 3, 5) + 1) % 1];
      const fold = (a: number, b: number, s: number): number => 1 - Math.abs(noise(bu, bv, a, b, s) * 2 - 1);
      const crease = 0.5 * fold(4, 6, 1) ** 2 + 0.3 * fold(7, 12, 2) ** 2 + 0.2 * fold(15, 21, 3);
      const stitch = 0.5 + 0.5 * Math.sin(v * Math.PI * 2 * 26) * Math.cos((u * 26 + (Math.floor(v * 26) % 2) * 0.5) * Math.PI * 2);
      const blot = 0.5 * noise(u, v, 5, 5, 4) + 0.3 * noise(u, v, 13, 13, 6) + 0.2 * noise(u, v, 41, 37, 7);
      data.set([Math.round(crease * 255), Math.round(stitch * 255), Math.round(Math.max(0, Math.min(1, (blot - 0.5) * 1.6 + 0.5)) * 255), 255], (y * n + x) * 4);
    }
  }
  weave = new THREE.DataTexture(data, n, n, THREE.RGBAFormat);
  weave.wrapS = weave.wrapT = THREE.RepeatWrapping;
  weave.magFilter = THREE.LinearFilter;
  weave.minFilter = THREE.LinearMipmapLinearFilter;
  weave.generateMipmaps = true;
  weave.anisotropy = 4;
  weave.needsUpdate = true;
  return weave;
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
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( uFinish[ vMat ].x + worn * 0.25, 0.0, 1.0 );')
        .replace(
          '#include <normal_fragment_maps>',
          /* glsl */ `
          if ( uPlain < 0.5 ) {
            vec3 px = dFdx( - vViewPosition ), py = dFdy( - vViewPosition );
            vec3 r1 = cross( py, normal ), r2 = cross( normal, px );
            float det = dot( px, r1 ) * faceDirection;
            vec3 slope = sign( det ) * ( dFdx( relief ) * r1 + dFdy( relief ) * r2 );
            normal = normalize( abs( det ) * normal - slope );
          }`,
        )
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

/** Front to back, where a sleeve's middle is at the shoulder and the elbow, in the stance the figure was made in. */
function sleeveMiddle(model: Model): THREE.Vector2 {
  const j = model.joints as unknown as Stance;
  const front = new THREE.Vector3(1, 0, 0).cross(new THREE.Vector3(...j.up)).normalize();
  const off = (p: V3): number => front.dot(new THREE.Vector3(...minus(p, j.pelvis)));
  return new THREE.Vector2(off(j.shoulders[0]), off(j.elbows[0]));
}

export interface FigureModels { fine: Model; plain: Model }

export class Figure {
  readonly root = new THREE.Group();
  private readonly frames: THREE.Matrix4[];
  private readonly bones: THREE.Bone[];
  /** Body and head as sculpted: for when the camera is near enough to tell. */
  private readonly fine: THREE.SkinnedMesh[] = [];
  /** The same man in fewer triangles: what is drawn from the stands, and always his shadow and his reflection. */
  private readonly far: THREE.SkinnedMesh[];
  private near: boolean;
  private seenNow = true;
  private readonly visor: THREE.Mesh | null = null;
  private readonly uniforms: Uniforms;
  private readonly junk: { dispose(): void }[] = [];
  private readonly seen: THREE.Material;
  private readonly unseen: THREE.Material;

  constructor(files: FigureModels, look: FigureLook, options: { light: boolean }) {
    const main = files.plain;
    const palette = colours(look);
    const print = printing(look);
    this.uniforms = {
      uColour: { value: main.mats.map((m) => new THREE.Color(palette[m] ?? 0xff00ff)) },
      uFinish: { value: main.mats.map((m) => new THREE.Vector2(...(FINISH[m] ?? [0.5, 0]))) },
      uTrim: { value: new THREE.Color(look.kit.trim) },
      uAccent: { value: new THREE.Color(look.kit.accent) },
      uBeard: { value: look.beard },
      uSock2: { value: new THREE.Color(look.kit.sock2 ?? look.kit.socks) },
      uSweat: { value: 0 },
      uStripes: { value: look.kind === 'referee' ? 1 : 0 },
      uPlain: { value: 0 },
      uPrint: { value: print },
      uTime: { value: 0 },
      uFlap: { value: 0 },
      uBelly: { value: look.belly * 2.1 },
      uWeave: { value: weaveTile() },
      uArm: { value: sleeveMiddle(main) },
    };
    // Hair is asked for by number in the shader: keep it last.
    this.frames = main.bones.map(() => new THREE.Matrix4());
    this.bones = main.bones.map(() => new THREE.Bone());
    const skeleton = new THREE.Skeleton(this.bones, bindOf(main));
    for (const b of this.bones) {
      b.matrixAutoUpdate = false;
      this.root.add(b);
    }
    const has = (g: string): boolean => main.groups.some((x) => x.name === g);
    let who = look.head % HEADS;
    while (!has(`face${who}`)) who = (who + 1) % HEADS;
    const top = [`face${who}`, look.flow ? 'flow' : 'hair', 'helmet'];
    if (look.beard >= WHISKERS) top.push(`beard${who}`);
    if (look.kind !== 'goalie' && look.face === 'cage') top.push('cage');
    const mesh = (model: Model, tag: string, wear: readonly string[], material: THREE.Material): THREE.SkinnedMesh => {
      const m = new THREE.SkinnedMesh(geometryOf(`${look.kind}/${tag}/${wear.join('+')}`, model, wear), material);
      m.bind(skeleton, new THREE.Matrix4());
      m.frustumCulled = false;
      this.root.add(m);
      return m;
    };
    this.seen = dressed(this.uniforms);
    this.unseen = new THREE.MeshBasicMaterial({ colorWrite: false, depthWrite: false });
    const pair = (model: Model, tag: string): THREE.SkinnedMesh[] => [mesh(model, tag, ['body'], this.seen), mesh(model, tag, top, this.seen)];
    this.far = pair(files.plain, 'plain');
    if (!options.light) this.fine = pair(files.fine, 'fine');
    for (const m of [...this.far, ...this.fine]) m.receiveShadow = !options.light;
    for (const m of this.far) m.castShadow = !options.light;
    this.near = !options.light;
    this.dress();
    if (look.kind !== 'goalie' && look.face === 'visor') {
      const glass = new THREE.MeshStandardMaterial({ color: 0xbfd2dc, roughness: 0.04, metalness: 0, transparent: true, opacity: 0.16, envMapIntensity: 1.6, side: THREE.DoubleSide, depthWrite: false });
      this.visor = new THREE.SkinnedMesh(geometryOf(`${look.kind}/visor`, main, ['visor']), glass);
      (this.visor as THREE.SkinnedMesh).bind(skeleton, new THREE.Matrix4());
      this.visor.frustumCulled = false;
      this.visor.renderOrder = 3;
      this.root.add(this.visor);
      this.junk.push(glass);
    }
    this.root.scale.set(look.width, look.tall, look.width);
    this.junk.push(print, this.seen, this.unseen, skeleton);
  }

  pose(keys: Keys, time: number, flap: number): void {
    const j = joints(keys);
    place(this.frames, j, { ...keys, feet: j.feet, hands: j.hands });
    this.bones.forEach((b, i) => b.matrix.copy(this.frames[i] as THREE.Matrix4));
    this.uniforms.uTime.value = time;
    this.uniforms.uFlap.value = flap;
  }

  /** How wet his shirt is by now, 0 to 1. */
  sweat(k: number): void {
    this.uniforms.uSweat.value = k;
  }

  /** Which copy is drawn: the fine one up close, the plain one from the stands. Either way the plain one throws the shadow. */
  private dress(): void {
    const close = this.near && this.fine.length > 0;
    for (const m of this.fine) m.visible = close && this.seenNow;
    for (const m of this.far) m.material = close || !this.seenNow ? this.unseen : this.seen;
    if (this.visor) this.visor.visible = this.seenNow;
  }

  /** For the mirror pass the plain copy is what is drawn. */
  mirror(on: boolean): void {
    if (!on) {
      this.dress();
      return;
    }
    for (const m of this.fine) m.visible = false;
    for (const m of this.far) m.material = this.seen;
    if (this.visor) this.visor.visible = false;
  }

  /** Is he in the picture at all, and is he big enough in it for the fine copy to be worth it? */
  show(seen: boolean, near: boolean): void {
    this.seenNow = seen;
    this.near = near;
    this.dress();
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const j of this.junk) j.dispose();
  }
}
