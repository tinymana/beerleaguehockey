/** Snow, chips and skate cuts for the 2.5D view. Decoration only: nothing here is read by the game. */
import * as THREE from 'three';

const MAX = 1400;
const CUTS = 7000;

export class Effects {
  readonly root = new THREE.Group();
  private readonly at = new Float32Array(MAX * 3);
  private readonly speed = new Float32Array(MAX * 3);
  private readonly life = new Float32Array(MAX);
  private readonly tint = new Float32Array(MAX * 3);
  private readonly grain: THREE.Texture;
  private next = 0;
  private readonly points: THREE.Points<THREE.BufferGeometry, THREE.PointsMaterial>;
  private readonly cuts: THREE.LineSegments<THREE.BufferGeometry, THREE.LineBasicMaterial>;
  private readonly cutAt = new Float32Array(CUTS * 6);
  private cut = 0;
  private cutTotal = 0;
  /** Everything needs its own dice so the look never touches the simulation's. */
  private seed = 1;

  constructor(size: number) {
    const g = new THREE.BufferGeometry();
    this.at.fill(-999);
    g.setAttribute('position', new THREE.BufferAttribute(this.at, 3));
    g.setAttribute('color', new THREE.BufferAttribute(this.tint, 3));
    // Soft grains, not squares.
    const c0 = document.createElement('canvas');
    c0.width = c0.height = 32;
    const d = c0.getContext('2d');
    if (d) {
      const soft = d.createRadialGradient(16, 16, 0, 16, 16, 16);
      soft.addColorStop(0, 'rgba(255,255,255,1)');
      soft.addColorStop(0.4, 'rgba(255,255,255,0.55)');
      soft.addColorStop(1, 'rgba(255,255,255,0)');
      d.fillStyle = soft;
      d.fillRect(0, 0, 32, 32);
    }
    this.grain = new THREE.CanvasTexture(c0);
    this.points = new THREE.Points(g, new THREE.PointsMaterial({ size, map: this.grain, vertexColors: true, sizeAttenuation: false, transparent: true, opacity: 0.8, depthWrite: false }));
    this.points.frustumCulled = false;
    this.points.renderOrder = 7;
    const c = new THREE.BufferGeometry();
    c.setAttribute('position', new THREE.BufferAttribute(this.cutAt, 3));
    c.setDrawRange(0, 0);
    this.cuts = new THREE.LineSegments(c, new THREE.LineBasicMaterial({ color: 0xf6fafc, transparent: true, opacity: 0.5, depthWrite: false }));
    this.cuts.frustumCulled = false;
    this.cuts.renderOrder = 2;
    this.root.add(this.cuts, this.points);
  }

  private dice(): number {
    this.seed = (this.seed * 16807) % 2147483647;
    return this.seed / 2147483647;
  }

  setSize(size: number): void {
    this.points.material.size = size;
  }

  spray(x: number, z: number, vx: number, vz: number, count: number, up = 46, colour = 0xffffff): void {
    const c = new THREE.Color(colour);
    for (let i = 0; i < count * 3; i++) {
      const k = this.next;
      this.next = (this.next + 1) % MAX;
      this.at.set([x + (this.dice() - 0.5) * 4, 0.6, z + (this.dice() - 0.5) * 4], k * 3);
      this.speed.set([vx * (0.3 + this.dice() * 0.7) + (this.dice() - 0.5) * 44, up * (0.35 + this.dice()), vz * (0.3 + this.dice() * 0.7) + (this.dice() - 0.5) * 44], k * 3);
      this.tint.set([c.r, c.g, c.b], k * 3);
      this.life[k] = 0.35 + this.dice() * 0.35;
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
    for (let k = 0; k < MAX; k++) {
      if ((this.life[k] as number) <= 0) continue;
      this.life[k] = (this.life[k] as number) - dt;
      if ((this.life[k] as number) <= 0) {
        this.at[k * 3 + 1] = -999;
        continue;
      }
      this.speed[k * 3 + 1] = (this.speed[k * 3 + 1] as number) - 190 * dt;
      for (let a = 0; a < 3; a++) this.at[k * 3 + a] = (this.at[k * 3 + a] as number) + (this.speed[k * 3 + a] as number) * dt;
      if ((this.at[k * 3 + 1] as number) < 0.3) this.at[k * 3 + 1] = 0.3;
    }
    (this.points.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    (this.points.geometry.getAttribute('color') as THREE.BufferAttribute).needsUpdate = true;
  }

  dispose(): void {
    this.root.removeFromParent();
    this.grain.dispose();
    for (const o of [this.points, this.cuts]) {
      o.geometry.dispose();
      o.material.dispose();
    }
  }
}
