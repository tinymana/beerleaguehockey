/**
 * The sculpted figures, as files. scripts/art/sculpt makes them (Blender cloth, signed-distance sculpting, the CC0
 * MakeHuman head) and writes one small binary each: points with everything the material needs, and the stance they were
 * sculpted in. This reads them. No drawing here.
 */
import type { V3 } from './pose';

export interface Group {
  name: string;
  position: Float32Array;
  normal: Int8Array;
  uv: Float32Array;
  /** Paint (rgb) and shade (a), 0 to 255. */
  tint: Uint8Array;
  material: Uint8Array;
  bones: Uint8Array;
  weights: Uint8Array;
  index: Uint16Array | Uint32Array;
}

export interface Model {
  mats: string[];
  bones: string[];
  groups: Group[];
  joints: Record<string, V3 | V3[]>;
}

const ROW = 28;

/** The binary travels as text inside a small JSON file, because some hosts will not serve a file type they do not know. */
export function unpack(file: { data: string }): ArrayBuffer {
  const text = atob(file.data);
  const out = new Uint8Array(text.length);
  for (let i = 0; i < text.length; i++) out[i] = text.charCodeAt(i);
  return out.buffer;
}

export function readModel(buffer: ArrayBuffer): Model {
  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== 0x31484c42) throw new Error('not a rink figure');
  const size = view.getUint32(4, true);
  const head = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 8, size))) as {
    /** Points are whole numbers of 1/unit. */
    unit: number;
    mats: string[];
    bones: string[];
    joints: Model['joints'];
    groups: { name: string; verts: number; at: number; tris: number; wide: boolean }[];
  };
  const base = 8 + size;
  const groups = head.groups.map((g): Group => {
    const n = g.verts;
    const at = base + g.at;
    const out: Group = {
      name: g.name,
      position: new Float32Array(n * 3),
      normal: new Int8Array(n * 4),
      uv: new Float32Array(n * 2),
      tint: new Uint8Array(n * 4),
      material: new Uint8Array(n),
      bones: new Uint8Array(n * 4),
      weights: new Uint8Array(n * 4),
      index: g.wide ? new Uint32Array(buffer.slice(at + n * ROW, at + n * ROW + g.tris * 12)) : new Uint16Array(buffer.slice(at + n * ROW, at + n * ROW + g.tris * 6)),
    };
    for (let i = 0; i < n; i++) {
      const o = at + i * ROW;
      for (let k = 0; k < 3; k++) out.position[i * 3 + k] = view.getInt16(o + k * 2, true) / head.unit;
      out.material[i] = view.getInt16(o + 6, true);
      out.uv[i * 2] = view.getInt16(o + 12, true) / 1024;
      out.uv[i * 2 + 1] = view.getInt16(o + 14, true) / 1024;
      for (let k = 0; k < 4; k++) {
        out.normal[i * 4 + k] = view.getInt8(o + 8 + k);
        out.tint[i * 4 + k] = view.getUint8(o + 16 + k);
        out.bones[i * 4 + k] = view.getUint8(o + 20 + k);
        out.weights[i * 4 + k] = view.getUint8(o + 24 + k);
      }
    }
    return out;
  });
  return { mats: head.mats, bones: head.bones, joints: head.joints, groups };
}

/** Several groups of one model as a single one, so a man and his helmet are one thing to draw. */
export function joinGroups(model: Model, names: readonly string[]): Group {
  const parts = names.map((n) => model.groups.find((g) => g.name === n)).filter((g): g is Group => g !== undefined);
  const verts = parts.reduce((n, g) => n + g.material.length, 0);
  const tris = parts.reduce((n, g) => n + g.index.length, 0);
  const out: Group = {
    name: names.join('+'),
    position: new Float32Array(verts * 3), normal: new Int8Array(verts * 4), uv: new Float32Array(verts * 2), tint: new Uint8Array(verts * 4),
    material: new Uint8Array(verts), bones: new Uint8Array(verts * 4), weights: new Uint8Array(verts * 4),
    index: verts > 65535 ? new Uint32Array(tris) : new Uint16Array(tris),
  };
  let v = 0;
  let t = 0;
  for (const g of parts) {
    out.position.set(g.position, v * 3);
    out.normal.set(g.normal, v * 4);
    out.uv.set(g.uv, v * 2);
    out.tint.set(g.tint, v * 4);
    out.material.set(g.material, v);
    out.bones.set(g.bones, v * 4);
    out.weights.set(g.weights, v * 4);
    for (let i = 0; i < g.index.length; i++) out.index[t + i] = (g.index[i] as number) + v;
    v += g.material.length;
    t += g.index.length;
  }
  return out;
}

export const MODEL_FILES = ['skater', 'skater_lo', 'goalie', 'goalie_lo', 'referee', 'referee_lo', 'fan_sit', 'fan_lean', 'fan_stand', 'machine'] as const;
export type ModelName = (typeof MODEL_FILES)[number];
export type Models = Record<ModelName, Model>;

let loaded: Models | null = null;
let loading: Promise<Models | null> | null = null;

/** Fetch every figure once. Resolves to null when they cannot be had: the game then falls back to the overhead rink. */
export function loadModels(folder: string): Promise<Models | null> {
  loading ??= Promise.all(
    MODEL_FILES.map(async (name): Promise<[ModelName, Model]> => {
      const r = await fetch(`${folder}/${name}.json`);
      if (!r.ok) throw new Error(`${name}: ${r.status}`);
      return [name, readModel(unpack(await r.json()))];
    }),
  )
    .then((all) => (loaded = Object.fromEntries(all) as Models))
    .catch(() => null);
  return loading;
}

export const models = (): Models | null => loaded;
