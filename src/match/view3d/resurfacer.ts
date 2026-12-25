/**
 * The ice machine. Between periods it comes out of its garage, does its laps and goes home. The driving is a pure
 * function of time spent (tested); the machine itself is code-made and carries no maker's name.
 */
import * as THREE from 'three';
import { dressed, geometryOf } from './figure';
import type { Uniforms } from './figure';
import type { Model } from './model';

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

  constructor(halfWidth: number, halfLength: number, gate: { z: number }, colour: number, file: Model) {
    this.path = route(halfWidth, halfLength, halfWidth, gate.z);
    this.start = parked(halfWidth, gate.z);
    this.truck = this.start;
    const colours: Record<string, number> = { paint: colour, white: 0xe6e8ea, rubber: 0x101113, steel: 0xb4bac0, black: 0x131417, glass: 0x9fb4c0, coat: 0x4a3a26, skin: 0xc99a76, hat: 0x7a1a20, lamp: 0xffa21a };
    const finish: Record<string, [number, number]> = { paint: [0.3, 0], white: [0.32, 0], rubber: [0.92, 0], steel: [0.32, 1], black: [0.55, 0], lamp: [0.2, 0] };
    const nothing = new THREE.Texture();
    const uniforms: Uniforms = {
      uColour: { value: Array.from({ length: 25 }, (_, i) => new THREE.Color(colours[file.mats[i] ?? ''] ?? 0x808080)) },
      uFinish: { value: Array.from({ length: 25 }, (_, i) => new THREE.Vector2(...(finish[file.mats[i] ?? ''] ?? [0.8, 0]))) },
      uTrim: { value: new THREE.Color() }, uAccent: { value: new THREE.Color() }, uBeard: { value: 0 }, uSock2: { value: new THREE.Color() }, uSweat: { value: 0 }, uStripes: { value: 0 }, uPlain: { value: 1 }, uPrint: { value: nothing }, uTime: { value: 0 }, uFlap: { value: 0 }, uBelly: { value: 0 }, uWeave: { value: nothing }, uArm: { value: new THREE.Vector2() },
    };
    const shell = new THREE.Mesh(geometryOf('machine', file, ['body']), dressed(uniforms));
    shell.castShadow = shell.receiveShadow = true;
    this.body.add(shell);
    this.junk.push(shell.material, nothing);
    const bg = new THREE.SphereGeometry(1.0, 10, 8);
    this.beacon = new THREE.Mesh(bg, new THREE.MeshBasicMaterial({ color: 0xffb020 }));
    this.beacon.position.set(7.6, 27.4, 2.6);
    this.body.add(this.beacon);
    this.junk.push(bg, this.beacon.material);
    // The stripe of wet ice it leaves.
    const wg = new THREE.BufferGeometry();
    wg.setAttribute('position', new THREE.BufferAttribute(this.wetAt, 3));
    const index: number[] = [];
    for (let i = 1; i < WET; i++) index.push(i * 2 - 2, i * 2 - 1, i * 2, i * 2, i * 2 - 1, i * 2 + 1);
    wg.setIndex(index);
    wg.setDrawRange(0, 0);
    this.wet = new THREE.Mesh(wg, new THREE.MeshBasicMaterial({ color: 0x8fb0c8, transparent: true, opacity: 0.3, depthWrite: false, side: THREE.DoubleSide }));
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
    this.beacon.material.color.setHex(Math.sin(time * 9) > 0 ? 0xffc04a : 0x7a4a08).multiplyScalar(Math.sin(time * 9) > 0 ? 4 : 0.6);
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
