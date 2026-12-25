/**
 * The sheet: white paint and lines under an inch of ice, worn by skates, with the building and everyone on it reflected.
 * The reflection is a second picture taken from under the ice, softened the way a cut-up surface softens it.
 */
import * as THREE from 'three';
import { Rng } from '../../core/rng';
import { faceoffDots } from '../sim/match';
import { goalLineY } from '../sim/rink';
import type { RinkGeometry } from '../sim/rink';

function canvas(w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] {
  const c = document.createElement('canvas');
  [c.width, c.height] = [w, h];
  const g = c.getContext('2d');
  if (!g) throw new Error('no canvas');
  return [c, g];
}

/** What is painted under the ice. */
function paint(r: RinkGeometry, crest: CanvasImageSource | null, tall: number): HTMLCanvasElement {
  const [W, H] = [r.right - r.left, r.bottom - r.top];
  const [c, g] = canvas(tall / 2, tall);
  const rng = new Rng(20).fork('ice');
  g.scale(c.width / W, c.height / H);
  g.translate(-r.left, -r.top);
  g.fillStyle = '#d9e4ed';
  g.fillRect(r.left, r.top, W, H);
  // Uneven water: broad pale and grey patches.
  for (let i = 0; i < 260; i++) {
    const [x, y, s] = [r.left + rng.next() * W, r.top + rng.next() * H, 20 + rng.next() * 70];
    const p = g.createRadialGradient(x, y, 0, x, y, s);
    const c0 = rng.next() < 0.5 ? '255,255,255' : '176,196,214';
    p.addColorStop(0, `rgba(${c0},0.13)`);
    p.addColorStop(1, `rgba(${c0},0)`);
    g.fillStyle = p;
    g.fillRect(x - s, y - s, s * 2, s * 2);
  }
  const red = 'rgba(176,24,42,0.90)';
  const blue = 'rgba(22,62,150,0.90)';
  g.save();
  // Paint seen through ice is never quite sharp.
  g.filter = 'blur(0.6px)';
  const across = (y: number, h: number, colour: string): void => {
    g.fillStyle = colour;
    g.fillRect(r.left, y - h / 2, W, h);
  };
  for (const end of ['top', 'bottom'] as const) {
    const y = goalLineY(r, end);
    const d = end === 'top' ? 1 : -1;
    g.beginPath();
    g.moveTo(r.centerX - 23, y);
    g.lineTo(r.centerX - 23, y + d * 15);
    g.quadraticCurveTo(r.centerX, y + d * 31, r.centerX + 23, y + d * 15);
    g.lineTo(r.centerX + 23, y);
    g.closePath();
    g.fillStyle = 'rgba(96,168,222,0.62)';
    g.fill();
    g.strokeStyle = red;
    g.lineWidth = 0.8;
    g.stroke();
    across(y, 0.9, red);
    for (const s of [-1, 1]) {
      g.beginPath();
      g.moveTo(r.centerX + s * 32, y);
      g.lineTo(r.centerX + s * 48, end === 'top' ? r.top : r.bottom);
      g.stroke();
    }
    across(r.centerY - d * r.blueLineOffset, 4, blue);
  }
  across(r.centerY, 4, red);
  g.fillStyle = 'rgba(236,242,247,0.95)';
  for (let x = r.left + 5; x < r.right; x += 9) g.fillRect(x, r.centerY - 0.9, 4, 1.8);
  const dots = faceoffDots(r);
  const dot = (x: number, y: number, rad: number, colour: string): void => {
    g.beginPath();
    g.arc(x, y, rad, 0, Math.PI * 2);
    g.fillStyle = colour;
    g.fill();
  };
  const circle = (x: number, y: number, colour: string, marks: boolean): void => {
    g.strokeStyle = colour;
    g.lineWidth = 0.9;
    g.beginPath();
    g.arc(x, y, 50, 0, Math.PI * 2);
    g.stroke();
    if (!marks) return;
    for (const sx of [-1, 1]) {
      for (const sy of [-1, 1]) {
        g.beginPath();
        g.moveTo(x + sx * 4, y + sy * 14);
        g.lineTo(x + sx * 4, y + sy * 5);
        g.lineTo(x + sx * 13, y + sy * 5);
        g.stroke();
        g.beginPath();
        g.moveTo(x + sx * 49.6, y + sy * 5);
        g.lineTo(x + sx * 57, y + sy * 5);
        g.stroke();
      }
    }
  };
  for (const p of dots.endZone) {
    circle(p.x, p.y, red, true);
    dot(p.x, p.y, 3.6, red);
  }
  for (const p of dots.neutral) dot(p.x, p.y, 3.6, red);
  g.restore();
  if (crest) {
    g.globalAlpha = 0.86;
    g.drawImage(crest, r.centerX - 66, r.centerY - 33.2, 132, 66.4);
    g.globalAlpha = 1;
  }
  circle(dots.centre.x, dots.centre.y, blue, false);
  // Frost over the paint, then the shade and swept snow along the boards.
  g.fillStyle = 'rgba(232,240,246,0.12)';
  g.fillRect(r.left, r.top, W, H);
  g.lineWidth = 9;
  g.strokeStyle = 'rgba(70,92,122,0.16)';
  g.beginPath();
  g.roundRect(r.left, r.top, W, H, r.cornerRadius);
  g.stroke();
  g.lineWidth = 2.6;
  g.strokeStyle = 'rgba(255,255,255,0.6)';
  g.beginPath();
  g.roundRect(r.left + 1, r.top + 1, W - 2, H - 2, r.cornerRadius - 1);
  g.stroke();
  return c;
}

/** A tile of skate cuts: r,g the tilt of the surface, b how rough it is, a how much snow lies in it. */
function wear(size: number): HTMLCanvasElement {
  const [c, g] = canvas(size, size);
  g.fillStyle = 'rgb(128,128,70)';
  g.fillRect(0, 0, size, size);
  const rng = new Rng(4).fork('cuts');
  const k = size / 512;
  g.lineCap = 'round';
  for (let i = 0; i < 620; i++) {
    const [x, y, a, R, sweep] = [rng.next() * size, rng.next() * size, rng.next() * Math.PI * 2, (60 + rng.next() * 420) * k, 0.12 + rng.next() * 0.5];
    const deep = rng.next();
    const n = a + sweep / 2;
    // The two walls of a cut face opposite ways.
    for (const s of [1, -1]) {
      g.strokeStyle = `rgba(${Math.round(128 + s * Math.cos(n) * 100)},${Math.round(128 + s * Math.sin(n) * 100)},${Math.round(150 + 80 * deep)},${0.2 + deep * 0.45})`;
      g.lineWidth = (0.5 + deep * 0.9) * k;
      for (const ox of [-size, 0, size]) {
        for (const oy of [-size, 0, size]) {
          g.beginPath();
          g.arc(x + ox - Math.cos(n) * R + s * Math.cos(n) * 0.6 * k, y + oy - Math.sin(n) * R + s * Math.sin(n) * 0.6 * k, R, a, a + sweep);
          g.stroke();
        }
      }
    }
  }
  return c;
}

export class Ice {
  readonly mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly mirror: THREE.WebGLRenderTarget | null;
  private readonly under = new THREE.PerspectiveCamera();
  private readonly toMirror = new THREE.Matrix4();
  private readonly junk: { dispose(): void }[] = [];
  /** 1 is fresh ice; it dulls as the period goes on. */
  readonly gloss = { value: 1 };

  constructor(r: RinkGeometry, crest: CanvasImageSource | null, private readonly gl: THREE.WebGLRenderer, private readonly detail: 'full' | 'phone' | 'plain') {
    const light = detail === 'plain';
    const tall = light ? 2048 : detail === 'phone' ? 3072 : 4096;
    const map = new THREE.CanvasTexture(paint(r, crest, tall));
    map.colorSpace = THREE.SRGBColorSpace;
    map.anisotropy = light ? 4 : 12;
    const cuts = new THREE.CanvasTexture(wear(light ? 512 : 1024));
    cuts.wrapS = cuts.wrapT = THREE.RepeatWrapping;
    cuts.anisotropy = light ? 4 : 12;
    this.mirror = light ? null : new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter });
    // The sheet's own outline, corners and all.
    const shape = new THREE.Shape();
    const [w, h, R] = [(r.right - r.left) / 2, (r.bottom - r.top) / 2, r.cornerRadius];
    shape.moveTo(-w + R, -h);
    shape.lineTo(w - R, -h);
    shape.absarc(w - R, -h + R, R, -Math.PI / 2, 0, false);
    shape.lineTo(w, h - R);
    shape.absarc(w - R, h - R, R, 0, Math.PI / 2, false);
    shape.lineTo(-w + R, h);
    shape.absarc(-w + R, h - R, R, Math.PI / 2, Math.PI, false);
    shape.lineTo(-w, -h + R);
    shape.absarc(-w + R, -h + R, R, Math.PI, Math.PI * 1.5, false);
    const g = new THREE.ShapeGeometry(shape, 24).rotateX(-Math.PI / 2);
    const p = g.getAttribute('position');
    const uv = new Float32Array(p.count * 2);
    for (let i = 0; i < p.count; i++) uv.set([(p.getX(i) + w) / (2 * w), 1 - (p.getZ(i) + h) / (2 * h)], i * 2);
    g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
    const m = new THREE.MeshStandardMaterial({ map, roughness: 0.34, envMapIntensity: 1.15 });
    const taps = detail === 'full' ? 3 : 1;
    m.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, { uCuts: { value: cuts }, uMirror: { value: this.mirror?.texture ?? null }, uToMirror: { value: this.toMirror }, uGloss: this.gloss });
      shader.vertexShader = shader.vertexShader
        .replace('#include <common>', '#include <common>\n varying vec4 vMirror; varying vec2 vSheet; uniform mat4 uToMirror;')
        .replace('#include <project_vertex>', '#include <project_vertex>\n vSheet = position.xz; vMirror = uToMirror * modelMatrix * vec4( position, 1.0 );');
      shader.fragmentShader = shader.fragmentShader
        .replace('#include <common>', '#include <common>\n varying vec4 vMirror; varying vec2 vSheet; uniform sampler2D uCuts; uniform sampler2D uMirror; uniform float uGloss; vec2 iceTilt; float iceRough;')
        .replace(
          '#include <map_fragment>',
          /* glsl */ `#include <map_fragment>
          // Two scales of the same cuts, turned, so the tile never shows.
          vec4 near = texture2D( uCuts, vSheet / 47.0 );
          vec4 wide = texture2D( uCuts, vec2( vSheet.y, - vSheet.x ) / 118.0 + 0.37 );
          iceTilt = ( near.rg - 0.5 ) + ( wide.rg - 0.5 );
          iceRough = max( near.b, wide.b ) - 0.27;
          float snow = smoothstep( 0.22, 0.6, iceRough ) * mix( 1.0, 0.55, uGloss );
          diffuseColor.rgb = mix( diffuseColor.rgb, vec3( 0.93, 0.96, 0.98 ), snow * 0.42 );`,
        )
        .replace('#include <roughnessmap_fragment>', 'float roughnessFactor = clamp( mix( 0.40, 0.24, uGloss ) + iceRough * 0.35, 0.12, 0.9 );')
        .replace('#include <normal_fragment_maps>', 'normal = normalize( normal + mat3( viewMatrix ) * vec3( iceTilt.x, 0.0, iceTilt.y ) * 0.16 );')
        .replace(
          '#include <opaque_fragment>',
          light
            ? '#include <opaque_fragment>'
            : /* glsl */ `
          vec2 at = vMirror.xy / vMirror.w + iceTilt * vec2( 0.010, 0.022 );
          // Smeared toward the camera: a cut-up surface stretches what it reflects.
          vec4 back = vec4( 0.0 );
          float weight = 0.0;
          for ( int i = - ${taps}; i <= ${taps}; i ++ ) {
            float f = float( i ) / ${taps}.0;
            float k = 1.0 - 0.6 * abs( f );
            back += textureLod( uMirror, at + vec2( 0.0, f * 0.008 ), 1.6 + iceRough * 2.0 ) * k;
            weight += k;
          }
          back /= weight;
          float grazing = pow( 1.0 - clamp( dot( normalize( vViewPosition ), normal ), 0.0, 1.0 ), 4.0 );
          // Only where there is something to reflect: the empty middle keeps the light of the room.
          float keep = clamp( mix( 0.20, 0.36, uGloss ) + grazing * 0.6 - iceRough * 0.15, 0.0, 0.8 ) * clamp( back.a, 0.0, 1.0 );
          outgoingLight = mix( outgoingLight, back.rgb / max( back.a, 0.02 ), keep );
          #include <opaque_fragment>`,
        );
    };
    this.mesh = new THREE.Mesh(g, m);
    this.mesh.receiveShadow = !light;
    this.junk.push(g, m, map, cuts);
    if (this.mirror) this.junk.push(this.mirror);
  }

  resize(width: number, height: number): void {
    const part = this.detail === 'full' ? 2 : 3;
    this.mirror?.setSize(Math.max(8, Math.round(width / part)), Math.max(8, Math.round(height / part)));
  }

  /** Take the picture from under the ice. The caller has already put away whatever should not be in it. */
  reflect(scene: THREE.Scene, eye: THREE.PerspectiveCamera, target: THREE.Vector3): void {
    if (!this.mirror) return;
    const u = this.under;
    u.position.set(eye.position.x, -eye.position.y, eye.position.z);
    u.up.set(0, -1, 0);
    u.lookAt(target.x, -target.y, target.z);
    u.near = eye.near;
    u.far = eye.far;
    u.updateMatrixWorld();
    u.projectionMatrix.copy(eye.projectionMatrix);
    u.projectionMatrixInverse.copy(eye.projectionMatrixInverse);
    this.toMirror.set(0.5, 0, 0, 0.5, 0, 0.5, 0, 0.5, 0, 0, 0.5, 0.5, 0, 0, 0, 1).multiply(u.projectionMatrix).multiply(u.matrixWorldInverse);
    this.mesh.visible = false;
    const behind = scene.background;
    scene.background = null;
    this.gl.setClearColor(0x000000, 0);
    this.gl.setRenderTarget(this.mirror);
    this.gl.clear();
    this.gl.render(scene, u);
    scene.background = behind;
    this.mesh.visible = true;
  }

  dispose(): void {
    for (const j of this.junk) j.dispose();
  }
}
