import * as T from "three";
import { from64 } from "../packed-geometry.ts";
import type { PackedPortrait } from "../types.ts";
import {
  channels,
  morphVersion,
  traitKeys,
  shapeWeights,
  type FaceStyle,
} from "./face-schema.ts";

const meshControls = traitKeys.filter((key) => channels[key].target);
const expected = [
  "male",
  "female",
  ...meshControls.flatMap((k) => [k + "-", k + "+"]),
];
export const playerRigId = "player";

// Data-driven relative shape keys, following the rest + sum(weight * target) model
// in makehuman-js Targets.applyTargets. Deltas are sparse, in 0.001 rig centimetres.
interface Delta {
  id: Uint16Array;
  xyz: Int16Array;
}
export type PortraitBank = {
  readonly count: number;
  readonly seams: number[][];
  readonly deltas: ReadonlyMap<string, Delta>;
};
export function decodePortrait(
  pack: PackedPortrait | undefined,
  geometry: T.BufferGeometry,
): PortraitBank {
  const rest = geometry.getAttribute("position"),
    layer = geometry.getAttribute("portraitLayer"),
    count = rest.count;
  if (!layer || layer.count !== count) throw Error("头模缺少表面分层");
  if (!pack || pack.version !== morphVersion || pack.vertexCount !== count)
    throw Error("头模与变形包版本不匹配");
  const entries = new Map<string, Delta>();
  for (const name of expected) {
    if (!Object.hasOwn(pack.targets, name)) throw Error(`头模缺少变形 ${name}`);
    const bytes = from64(pack.targets[name]);
    if (!bytes.length || bytes.length % 8)
      throw Error(`无效的顶点数据 ${name}`);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const length = bytes.length / 8,
      id = new Uint16Array(length),
      xyz = new Int16Array(length * 3);
    for (let i = 0; i < length; i++) {
      const k = i * 8;
      id[i] = view.getUint16(k, true);
      if (id[i] >= count || (i > 0 && id[i] <= id[i - 1]))
        throw Error(`变形顶点索引无效 ${name}`);
      for (let j = 0; j < 3; j++)
        xyz[3 * i + j] = view.getInt16(k + 2 + 2 * j, true);
    }
    entries.set(name, { id, xyz });
  }
  // Duplicated UV vertices share a surface normal along the jaw, neck and ears.
  const coincident = new Map<string, number[]>();
  for (let i = 0; i < count; i++) {
    if (layer.getX(i) !== 2) continue;
    const key = `${rest.getX(i)},${rest.getY(i)},${rest.getZ(i)}`;
    const group = coincident.get(key);
    if (group) group.push(i);
    else coincident.set(key, [i]);
  }
  const seams = [...coincident.values()].filter((group) => group.length > 1);
  return { count, deltas: entries, seams };
}
export function shapeFace(
  geometry: T.BufferGeometry,
  rest: T.BufferAttribute,
  face: FaceStyle,
  bank: PortraitBank,
) {
  const pos = geometry.getAttribute("position") as T.BufferAttribute;
  if (
    pos.count !== bank.count ||
    rest.count !== pos.count ||
    pos.array === rest.array ||
    pos.itemSize !== 3
  )
    throw Error("头模顶点不匹配");
  pos.array.set(rest.array);
  function blend(id: string, weight: number) {
    if (weight === 0) return;
    const target = bank.deltas.get(id)!;
    const factor = weight * 0.001;
    for (let i = 0; i < target.id.length; i++) {
      const dst = target.id[i] * 3,
        src = i * 3;
      pos.array[dst] += factor * target.xyz[src];
      pos.array[dst + 1] += factor * target.xyz[src + 1];
      pos.array[dst + 2] += factor * target.xyz[src + 2];
    }
  }
  blend(face.gender === 1 ? "female" : "male", 1);
  const offsets = shapeWeights(face);
  for (const key of meshControls) {
    const amount = T.MathUtils.clamp(face[key] + (offsets[key] ?? 0), -1, 1);
    blend(key + (amount < 0 ? "-" : "+"), Math.abs(amount));
  }
  pos.needsUpdate = true;
  geometry.computeVertexNormals();
  const normal = geometry.getAttribute("normal") as T.BufferAttribute;
  for (const group of bank.seams) {
    let x = 0,
      y = 0,
      z = 0;
    for (const i of group) {
      x += normal.getX(i);
      y += normal.getY(i);
      z += normal.getZ(i);
    }
    const len = Math.hypot(x, y, z) || 1;
    for (const i of group) normal.setXYZ(i, x / len, y / len, z / len);
  }
  geometry.computeBoundingSphere();
}
