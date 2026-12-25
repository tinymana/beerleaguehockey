/** Whoever has come to watch: three sculpted poses, drawn in bulk, everybody in a coat of their own. A goal gets them up. */
import * as THREE from 'three';
import type { Rng } from '../../core/rng';
import { geometryOf } from './figure';
import type { Models } from './model';

/** Where somebody is. `up` is a place to stand, at the glass, not a seat. */
export interface Seat { x: number; y: number; z: number; turn: number; up?: boolean }

const COATS = [0x1d2530, 0x2b2f36, 0x3b2a22, 0x4a1d20, 0x22384a, 0x5a5247, 0x2d3d2c, 0x6a6f75, 0x14161b, 0x7a6a4c, 0x3a4552, 0x55302a];
const HATS = [0x17191d, 0x5a1c20, 0x20345c, 0x6e6a60, 0x39424c, 0x2a231d, 0x8a8478];
const SKINS = [0xd0a07c, 0xbe8a66, 0xdcb394, 0x8a5a3e, 0x6a4430];

const VERTEX = /* glsl */ `
attribute vec4 aTint; attribute float aMat; attribute vec2 aUv;
attribute vec3 iCoat; attribute vec3 iHat; attribute vec3 iSkin; attribute vec2 iSelf;
uniform float uTime; uniform float uCheer; uniform float uStanding;
varying vec4 vTint; varying vec3 vCoat; varying vec3 vHat; varying vec3 vSkin; flat varying int vMat; varying vec2 vPut;
`;

export class Crowd {
  readonly root = new THREE.Group();
  private readonly uniforms = { uTime: { value: 0 }, uCheer: { value: 0 } };
  private standing: THREE.Object3D | null = null;
  private readonly alwaysUp: boolean;
  private readonly junk: { dispose(): void }[] = [];

  constructor(files: Models, seats: readonly Seat[], colours: readonly [number, number], rng: Rng, dim: number) {
    const groups: { file: 'fan_sit' | 'fan_lean' | 'fan_stand'; standing: 0 | 1; who: number[] }[] = [
      { file: 'fan_sit', standing: 0, who: [] },
      { file: 'fan_lean', standing: 0, who: [] },
      { file: 'fan_stand', standing: 1, who: [] },
    ];
    const self = seats.map(() => ({ pose: rng.next() < 0.62 ? 0 : 1, keen: rng.next(), phase: rng.next(), size: rng.range(0.93, 1.07), turn: rng.range(-0.3, 0.3), coat: rng.next() < 0.22 ? (colours[rng.int(2)] as number) : (COATS[rng.int(COATS.length)] as number), hat: rng.next() < 0.3 ? (colours[rng.int(2)] as number) : (HATS[rng.int(HATS.length)] as number), skin: SKINS[rng.int(SKINS.length)] as number }));
    this.alwaysUp = seats.some((s) => s.up);
    self.forEach((s, i) => {
      if (seats[i]?.up) {
        // Under zero: on his feet whatever happens.
        s.keen = -1;
        (groups[2] as { who: number[] }).who.push(i);
        return;
      }
      (groups[s.pose] as { who: number[] }).who.push(i);
      // Everyone who might get up has a standing self waiting.
      if (s.keen > 0.25) (groups[2] as { who: number[] }).who.push(i);
    });
    const m4 = new THREE.Matrix4();
    const q = new THREE.Quaternion();
    const up = new THREE.Vector3(0, 1, 0);
    for (const g of groups) {
      if (!g.who.length) continue;
      const shape = geometryOf(g.file, files[g.file], ['body']).clone();
      const n = g.who.length;
      const [coat, hat, skin, own] = [new Float32Array(n * 3), new Float32Array(n * 3), new Float32Array(n * 3), new Float32Array(n * 2)];
      const material = new THREE.MeshStandardMaterial({ roughness: 0.85, envMapIntensity: dim });
      const mesh = new THREE.InstancedMesh(shape, material, n);
      const c = new THREE.Color();
      g.who.forEach((at, i) => {
        const [s, seat] = [self[at], seats[at]];
        if (!s || !seat) return;
        mesh.setMatrixAt(i, m4.compose(new THREE.Vector3(seat.x, seat.y - (g.standing ? 0 : 0), seat.z), q.setFromAxisAngle(up, seat.turn + s.turn), new THREE.Vector3(s.size, s.size, s.size)));
        c.setHex(s.coat).multiplyScalar(dim).toArray(coat, i * 3);
        c.setHex(s.hat).multiplyScalar(dim).toArray(hat, i * 3);
        c.setHex(s.skin).multiplyScalar(dim).toArray(skin, i * 3);
        own.set([s.keen, s.phase], i * 2);
      });
      shape.setAttribute('iCoat', new THREE.InstancedBufferAttribute(coat, 3));
      shape.setAttribute('iHat', new THREE.InstancedBufferAttribute(hat, 3));
      shape.setAttribute('iSkin', new THREE.InstancedBufferAttribute(skin, 3));
      shape.setAttribute('iSelf', new THREE.InstancedBufferAttribute(own, 2));
      const standing = { value: g.standing };
      material.onBeforeCompile = (shader) => {
        Object.assign(shader.uniforms, this.uniforms, { uStanding: standing, uDim: { value: dim } });
        shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${VERTEX}`).replace(
          '#include <begin_vertex>',
          /* glsl */ `#include <begin_vertex>
          vTint = aTint; vCoat = iCoat; vHat = iHat; vSkin = iSkin; vMat = int( aMat + 0.5 ); vPut = aUv;
          // Up on their feet when it is loud enough for them; otherwise shifting in their seats.
          float upNow = iSelf.x < 0.0 ? 1.0 : iSelf.x > 0.25 ? smoothstep( 1.12 - iSelf.x, 1.22 - iSelf.x, uCheer ) : 0.0;
          float here = uStanding > 0.5 ? upNow : 1.0 - upNow;
          transformed *= step( 0.5, here );
          float beat = uTime * ( 7.0 + 3.0 * iSelf.y ) + iSelf.y * 40.0;
          if ( uStanding > 0.5 ) transformed.y += abs( sin( beat ) ) * 1.3 * smoothstep( 0.1, 0.4, uCheer );
          else transformed.x += sin( uTime * ( 0.5 + iSelf.y ) + iSelf.y * 60.0 ) * 0.10 * position.y * 0.1;`,
        );
        shader.fragmentShader = shader.fragmentShader
          .replace('#include <common>', '#include <common>\n varying vec4 vTint; varying vec3 vCoat; varying vec3 vHat; varying vec3 vSkin; flat varying int vMat; varying vec2 vPut; uniform float uDim;')
          .replace('#include <color_fragment>', 'vec3 cloth = vMat == 0 ? vCoat : vMat == 1 ? mix( vec3( 0.018, 0.028, 0.055 ), vec3( 0.03 ), step( 0.5, fract( vCoat.r * 97.0 ) ) ) * uDim * 1.6 : vMat == 2 ? vSkin : vMat == 3 ? vHat : vMat == 5 ? vec3( 0.7 ) * uDim : vec3( 0.02 ) * uDim; diffuseColor.rgb = cloth * vTint.rgb;')
          .replace('#include <aomap_fragment>', 'float ambientOcclusion = vTint.a * vTint.a; reflectedLight.indirectDiffuse *= ambientOcclusion; reflectedLight.indirectSpecular *= ambientOcclusion; reflectedLight.directDiffuse *= ambientOcclusion;');
      };
      material.customProgramCacheKey = () => 'crowd';
      mesh.frustumCulled = false;
      this.root.add(mesh);
      if (g.standing) this.standing = mesh;
      this.junk.push(shape, material, mesh);
    }
  }

  update(time: number, cheer: number): void {
    // Nobody's standing self is worth drawing while everyone is sat down.
    if (this.standing) this.standing.visible = this.alwaysUp || cheer > 0.1;
    this.uniforms.uTime.value = time;
    this.uniforms.uCheer.value = cheer;
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const j of this.junk) j.dispose();
  }
}
