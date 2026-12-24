/** Snow, chips and skate cuts for the 2.5D view. Decoration only: nothing here is read by the game. */
import * as THREE from 'three';

const CUTS = 7000;

/** A bag of grains thrown about: small bright chips, or big soft puffs. */
class Grains {
  readonly points: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly at: Float32Array;
  private readonly speed: Float32Array;
  private readonly tint: Float32Array;
  /** Seconds left, seconds it had, and how big it is. */
  private readonly life: Float32Array;
  private next = 0;

  constructor(private readonly most: number, private readonly weight: number, private readonly drag: number, grow: number, alpha: number) {
    this.at = new Float32Array(most * 3).fill(-999);
    this.speed = new Float32Array(most * 3);
    this.tint = new Float32Array(most * 3);
    this.life = new Float32Array(most * 3);
    const g = new THREE.BufferGeometry();
    g.setAttribute('position', new THREE.BufferAttribute(this.at, 3));
    g.setAttribute('tint', new THREE.BufferAttribute(this.tint, 3));
    g.setAttribute('life', new THREE.BufferAttribute(this.life, 3));
    this.points = new THREE.Points(g, new THREE.ShaderMaterial({
      transparent: true, depthWrite: false, uniforms: { uSize: { value: 4 } },
      vertexShader: `attribute vec3 tint; attribute vec3 life; varying vec3 vTint; varying float vLeft; uniform float uSize;
        void main() { vTint = tint; vLeft = clamp( life.x / max( life.y, 0.001 ), 0.0, 1.0 );
          gl_Position = projectionMatrix * modelViewMatrix * vec4( position, 1.0 );
          gl_PointSize = uSize * life.z * ( 1.0 + ${grow.toFixed(2)} * ( 1.0 - vLeft ) ); }`,
      // Lit from above: a grain is bright on top and blue-grey underneath, or it would be white on white and not there at all.
      fragmentShader: `varying vec3 vTint; varying float vLeft;
        void main() { vec2 q = gl_PointCoord * 2.0 - 1.0; float r = dot( q, q ); if ( r > 1.0 ) discard;
          vec3 c = mix( vTint * vec3( 0.43, 0.54, 0.69 ), vTint, smoothstep( 0.55, -0.55, q.y + r * 0.35 ) );
          gl_FragColor = vec4( c, ( 1.0 - r ) * ( 1.0 - r * 0.4 ) * smoothstep( 0.0, 0.45, vLeft ) * ${alpha.toFixed(2)} ); }`,
    }));
    this.points.frustumCulled = false;
  }

  add(x: number, y: number, z: number, vx: number, vy: number, vz: number, colour: THREE.Color, seconds: number, size: number): void {
    const k = this.next;
    this.next = (this.next + 1) % this.most;
    this.at.set([x, y, z], k * 3);
    this.speed.set([vx, vy, vz], k * 3);
    this.tint.set([colour.r, colour.g, colour.b], k * 3);
    this.life.set([seconds, seconds, size], k * 3);
  }

  update(dt: number): void {
    const keep = Math.exp(-this.drag * dt);
    for (let k = 0; k < this.most; k++) {
      const left = this.life[k * 3] as number;
      if (left <= 0) continue;
      this.life[k * 3] = left - dt;
      if (left - dt <= 0) {
        this.at[k * 3 + 1] = -999;
        continue;
      }
      this.speed[k * 3 + 1] = (this.speed[k * 3 + 1] as number) - this.weight * dt;
      for (let a = 0; a < 3; a++) {
        this.speed[k * 3 + a] = (this.speed[k * 3 + a] as number) * keep;
        this.at[k * 3 + a] = (this.at[k * 3 + a] as number) + (this.speed[k * 3 + a] as number) * dt;
      }
      // It lands and lies there.
      if ((this.at[k * 3 + 1] as number) < 0.3) {
        this.at[k * 3 + 1] = 0.3;
        this.speed[k * 3] = (this.speed[k * 3] as number) * 0.6;
        this.speed[k * 3 + 1] = 0;
        this.speed[k * 3 + 2] = (this.speed[k * 3 + 2] as number) * 0.6;
      }
    }
    for (const name of ['position', 'tint', 'life']) (this.points.geometry.getAttribute(name) as THREE.BufferAttribute).needsUpdate = true;
  }
}

export class Effects {
  readonly root = new THREE.Group();
  private readonly chips = new Grains(4200, 190, 0.6, 0, 0.95);
  private readonly mist = new Grains(1500, 70, 2.8, 1.5, 0.62);
  private readonly cuts: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  private readonly cutAt = new Float32Array(CUTS * 6);
  private cut = 0;
  private cutTotal = 0;
  /** Everything needs its own dice so the look never touches the simulation's. */
  private seed = 1;

  constructor(size: number) {
    this.chips.points.renderOrder = 8;
    this.mist.points.renderOrder = 7;
    const c = new THREE.BufferGeometry();
    c.setAttribute('position', new THREE.BufferAttribute(this.cutAt, 3));
    c.setDrawRange(0, 0);
    this.cuts = new THREE.LineSegments(c, new THREE.LineBasicMaterial({ color: 0xf6fafc, transparent: true, opacity: 0.5, depthWrite: false }));
    this.cuts.frustumCulled = false;
    this.cuts.renderOrder = 2;
    this.root.add(this.cuts, this.mist.points, this.chips.points);
    this.setSize(size);
  }

  private dice(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  /** How big a grain is in the picture, in pixels. */
  setSize(size: number): void {
    (this.chips.points.material.uniforms.uSize as { value: number }).value = size;
    (this.mist.points.material.uniforms.uSize as { value: number }).value = size;
  }

  spray(x: number, z: number, vx: number, vz: number, count: number, up = 46, colour = 0xffffff): void {
    const c = new THREE.Color(colour);
    const d = (w: number): number => (this.dice() - 0.5) * w;
    for (let i = 0; i < count * 3; i++) this.chips.add(x + d(4), 0.6, z + d(4), vx * (0.3 + this.dice() * 0.7) + d(44), up * (0.35 + this.dice()), vz * (0.3 + this.dice() * 0.7) + d(44), c, 0.35 + this.dice() * 0.35, 0.7 + this.dice() * 0.7);
  }

  /** The sheet of snow off a skate dragged sideways: thrown low and ahead of him, spreading as it goes. `k` 0 to 1 is how hard. */
  sheet(x: number, z: number, vx: number, vz: number, k: number): void {
    const c = new THREE.Color(0xffffff);
    const d = (w: number): number => (this.dice() - 0.5) * w;
    for (let i = 0; i < 3 + 9 * k; i++) {
      const go = 0.5 + this.dice() * 1.1;
      this.chips.add(x + d(5), 0.5, z + d(5), vx * go + d(38), (18 + 66 * k) * (0.25 + this.dice()), vz * go + d(38), c, 0.45 + this.dice() * 0.4, 0.8 + this.dice() * 1.1);
    }
    for (let i = 0; i < 1 + 4 * k; i++) {
      const go = 0.55 + this.dice() * 0.7;
      this.mist.add(x + d(4), 1, z + d(4), vx * go + d(24), (16 + 40 * k) * (0.35 + this.dice()), vz * go + d(24), c, 0.5 + this.dice() * 0.4, 3.4 + this.dice() * 3.2 * (0.6 + k));
    }
  }

  /** A skate has cut from one place to another. */
  mark(x0: number, z0: number, x1: number, z1: number): void {
    this.cutAt.set([x0, 0.12, z0, x1, 0.12, z1], this.cut * 6);
    this.cut = (this.cut + 1) % CUTS;
    this.cutTotal = Math.min(CUTS, this.cutTotal + 1);
    this.cuts.geometry.setDrawRange(0, this.cutTotal * 2);
    (this.cuts.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
  }

  /** Fresh ice: every cut gone. */
  clean(): void {
    this.cut = this.cutTotal = 0;
    this.cuts.geometry.setDrawRange(0, 0);
  }

  update(dt: number): void {
    this.chips.update(dt);
    this.mist.update(dt);
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const o of [this.chips.points, this.mist.points, this.cuts]) {
      o.geometry.dispose();
      o.material.dispose();
    }
  }
}
