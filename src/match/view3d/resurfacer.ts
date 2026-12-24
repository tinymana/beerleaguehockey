/**
 * The ice machine. Between periods it comes out of its garage, does its laps and goes home. The driving is a pure
 * function of time spent (tested); the machine itself is code-made and carries no maker's name.
 */
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { toneRamp } from './figure';

export interface Truck { x: number; z: number; yaw: number; at: number; home: boolean }

export const TRUCK = { speed: 105, turn: 2.1, near: 26 };

/** Where it goes, in 3D coordinates, from the garage at (`gx`, `gz`): out, up one side and down the next in narrowing laps, and back. */
export function route(halfWidth: number, halfLength: number, gx: number, gz: number): [number, number][] {
  const out: [number, number][] = [[gx - 60, gz]];
  for (let lap = 0; lap < 4; lap++) {
    const [w, l] = [halfWidth - 34 - lap * 34, halfLength - 62 - lap * 8];
    out.push([w * 0.55, -l], [-w * 0.55, -l], [-w, -l + 50], [-w, l - 50], [-w * 0.55, l], [w * 0.55, l], [w, l - 50], [w, -l + 90]);
  }
  out.push([gx - 70, gz + 6], [gx + 10, gz], [gx + 52, gz]);
  return out;
}

export const parked = (gx: number, gz: number): Truck => ({ x: gx + 52, z: gz, yaw: -Math.PI / 2, at: 0, home: true });

/** One step of driving. `yaw` 0 faces +z; it turns no faster than it can. */
export function drive(t: Truck, path: readonly [number, number][], dt: number): Truck {
  const goal = path[t.at];
  if (!goal) return { ...t, home: true };
  const [dx, dz] = [goal[0] - t.x, goal[1] - t.z];
  const last = t.at === path.length - 1;
  if (Math.hypot(dx, dz) < (last ? 5 : TRUCK.near)) return { ...t, at: t.at + 1, home: last };
  let turn = Math.atan2(dx, dz) - t.yaw;
  turn = Math.atan2(Math.sin(turn), Math.cos(turn));
  const yaw = t.yaw + Math.max(-TRUCK.turn * dt, Math.min(TRUCK.turn * dt, turn));
  // It slows for a sharp corner, so it never circles a waypoint.
  const pace = TRUCK.speed * Math.max(0.3, Math.cos(Math.min(1.3, Math.abs(turn))));
  return { x: t.x + Math.sin(yaw) * pace * dt, z: t.z + Math.cos(yaw) * pace * dt, yaw, at: t.at, home: false };
}

const WET = 260;

export class Resurfacer {
  readonly root = new THREE.Group();
  private readonly body = new THREE.Group();
  private readonly beacon: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly wet: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>;
  private readonly wetAt = new Float32Array(WET * 6);
  private laid = 0;
  private lastX = 0;
  private lastZ = 0;
  private readonly junk: { dispose(): void }[] = [];
  truck: Truck;
  private readonly path: [number, number][];
  private readonly start: Truck;

  constructor(halfWidth: number, halfLength: number, gate: { z: number }, colour: number) {
    this.path = route(halfWidth, halfLength, halfWidth, gate.z);
    this.start = parked(halfWidth, gate.z);
    this.truck = this.start;
    const solid = (list: THREE.BufferGeometry[], c: number): void => {
      const g = mergeGeometries(list.map((x) => (x.index ? x.toNonIndexed() : x))) as THREE.BufferGeometry;
      const m = new THREE.MeshToonMaterial({ color: c, gradientMap: toneRamp() });
      const mesh = new THREE.Mesh(g, m);
      mesh.castShadow = true;
      mesh.renderOrder = 4;
      this.body.add(mesh);
      this.junk.push(g, m);
      for (const x of list) x.dispose();
    };
    const box = (w: number, h: number, d: number, x: number, y: number, z: number, tilt = 0): THREE.BufferGeometry => new THREE.BoxGeometry(w, h, d).rotateX(tilt).translate(x, y, z);
    // Chassis and snow tank, the big sloping bonnet in front, and the conditioner dragging behind.
    solid([box(21, 9, 40, 0, 9.5, 0), box(19, 13, 21, 0, 19.5, 9, -0.13)], colour);
    solid([box(21.4, 2, 40.4, 0, 13.5, 0), box(19.4, 1.6, 6, 0, 26.6, 15, -0.13), box(23, 5, 8, 0, 3.4, -23)], 0xf1f5fb);
    solid([box(24, 1.6, 9, 0, 6.4, -23.5), box(9, 2, 8, 0, 16.6, -13), box(9, 9, 2, 0, 20.4, -17), box(1.2, 7, 1.2, 0, 18, -5, 0.5), new THREE.TorusGeometry(2.6, 0.6, 6, 12).rotateX(-1).translate(0, 22, -6.6)], 0x23283a);
    solid([-1, 1].flatMap((s) => [-13, 13].map((z) => new THREE.CylinderGeometry(4.6, 4.6, 4.4, 14).rotateZ(Math.PI / 2).translate(s * 10, 4.6, z))), 0x15181f);
    // The driver: cap, coat, no hurry whatsoever.
    solid([new THREE.CylinderGeometry(2.8, 3.4, 8, 9).translate(0, 21, -13), box(2, 2, 7, 3.4, 21.6, -10), box(2, 2, 7, -3.4, 21.6, -10)], 0x3f5a3a);
    solid([new THREE.SphereGeometry(2.5, 10, 8).translate(0, 27.4, -12.6)], 0xf0c8a0);
    solid([new THREE.SphereGeometry(2.7, 10, 6, 0, Math.PI * 2, 0, Math.PI * 0.5).translate(0, 27.9, -12.6), box(3.6, 0.6, 2.6, 0, 28, -9.6)], 0xc62232);
    const bg = new THREE.SphereGeometry(1.7, 10, 8);
    this.beacon = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ color: 0xffb020 }));
    this.beacon.position.set(0, 29, 12);
    this.body.add(this.beacon);
    this.junk.push(bg, this.beacon.material);
    // The stripe of wet ice it leaves.
    const wg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.BufferAttribute(this.wetAt, 3));
    const index: number[] = [];
    for (let i = 1; i < WET; i++) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
    wg.setIndex(index);
    wg.setDrawRange(0, 0);
    this.wet = new THREE.Mesh(wg, new THREE.MeshBasicMaterial({ color: 0x9fc6ee, transparent: true, opacity: 0.55, depthWrite: false, side: THREE.DoubleSide }));
    this.wet.frustumCulled = false;
    this.wet.renderOrder = 2;
    this.junk.push(wg, this.wet.material);
    this.root.add(this.wet, this.body);
    this.place(0);
  }

  /** Back in the garage, with the ice dry. */
  park(): void {
    this.truck = this.start;
    this.laid = 0;
    this.wet.geometry.setDrawRange(0, 0);
    this.place(0);
  }

  private place(time: number): void {
    const t = this.truck;
    this.body.position.set(t.x, 0, t.z);
    this.body.rotation.y = t.yaw;
    this.beacon.material.color.setHex(Math.sin(time * 9) > 0 ? 0xffc04a : 0x7a4a08);
  }

  /** Drive on. Returns true once it is home. */
  step(time: number, dt: number): boolean {
    this.truck = drive(this.truck, this.path, dt);
    const t = this.truck;
    this.place(time);
    if (Math.hypot(t.x - this.lastX, t.z - this.lastZ) > 7 && this.laid < WET && t.x < this.start.x - 60) {
      [this.lastX, this.lastZ] = [t.x, t.z];
      const [bx, bz] = [t.x - Math.sin(t.yaw) * 24, t.z - Math.cos(t.yaw) * 24];
      const [sx, sz] = [Math.cos(t.yaw) * 11.5, -Math.sin(t.yaw) * 11.5];
      this.wetAt.set([bx + sx, 0.14, bz + sz, bx - sx, 0.14, bz - sz], this.laid * 6);
      this.laid++;
      this.wet.geometry.setDrawRange(0, Math.max(0, (this.laid - 1) * 6));
      (this.wet.geometry.getAttribute('position') as THREE.BufferAttribute).needsUpdate = true;
    }
    return t.home;
  }

  dispose(): void {
    this.root.removeFromParent();
    for (const j of this.junk) j.dispose();
  }
}
