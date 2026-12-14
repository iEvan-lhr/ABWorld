import { layout, type Placement } from "../workshop/blueprint.ts";
import { primitivePieces } from "../workshop/pieces.ts";
import { terrainHeight } from "../workshop/site.ts";
import { modelVolume, type Volume } from "./regions.ts";

export type Footprint = Pick<Volume, "minX" | "maxX" | "minZ" | "maxZ">;
export interface Solid {
  x: number;
  z: number;
  low: number;
  high: number;
  halfX: number;
  halfZ: number;
  c: number;
  s: number;
  surface: boolean;
  label: string;
  round?: boolean;
  water?: boolean;
  reserve?: boolean;
}
export type CellReader = (
  x: number,
  z: number,
) => [Float32Array, number[]] | null;
export function box(
  x: number,
  low: number,
  z: number,
  w: number,
  h: number,
  d: number,
  label: string,
  surface = false,
): Solid {
  return {
    x,
    z,
    low,
    high: low + h,
    halfX: w / 2,
    halfZ: d / 2,
    c: 1,
    s: 0,
    label,
    surface,
  };
}
export function modelSolids(p: Placement, label = p.blueprint.name): Solid[] {
  const result: Solid[] = [],
    c = Math.cos(p.yaw),
    s = Math.sin(p.yaw);
  for (const part of layout(p.blueprint)) {
    primitivePieces(part, (dx, dy, dz, w, h, d, linen, round) => {
      const x = part.at[0] + dx,
        z = part.at[2] + dz;
      const solid = box(
        p.x + c * x + s * z,
        p.y + part.at[1] + dy,
        p.z - s * x + c * z,
        w,
        h,
        d,
        label,
        !round && !linen && part.type !== "mesh",
      );
      result.push({ ...solid, c, s, round });
    });
  }
  return result;
}
function reach(b: Solid, ax: number, az: number) {
  const u = (b.c * ax - b.s * az) * b.halfX,
    v = (b.s * ax + b.c * az) * b.halfZ;
  return b.round ? Math.hypot(u, v) : Math.abs(u) + Math.abs(v);
}
export function inFootprint(b: Solid, f: Footprint) {
  const w = reach(b, 1, 0),
    d = reach(b, 0, 1);
  return (
    b.x + w >= f.minX &&
    b.x - w <= f.maxX &&
    b.z + d >= f.minZ &&
    b.z - d <= f.maxZ
  );
}
export function citySolids(f: Footprint, read: CellReader) {
  const solids: Solid[] = [],
    seen = new Map<Float32Array, Set<number>>();
  let complete = true;
  for (let x = Math.floor(f.minX / 16); x <= Math.floor(f.maxX / 16); x++)
    for (let z = Math.floor(f.minZ / 16); z <= Math.floor(f.maxZ / 16); z++) {
      const cell = read(x * 16 + 8, z * 16 + 8);
      if (!cell) {
        complete = false;
        continue;
      }
      const [a, ids] = cell;
      let used = seen.get(a);
      if (!used) seen.set(a, (used = new Set()));
      for (const i of ids) {
        if (used.has(i)) continue;
        used.add(i);
        const kind = a[i];
        if (kind !== 0 && kind !== 1 && kind !== 2 && kind !== 4) continue;
        const b: Solid = {
          x: a[i + 1],
          z: a[i + 2],
          c: a[i + 3],
          s: a[i + 4],
          halfX: a[i + 5],
          halfZ: a[i + 6],
          low: a[i + 7],
          high: a[i + 8],
          round: kind === 4,
          surface: kind === 1,
          water: kind === 2,
          label: kind === 2 ? "水面" : "街区建筑",
        };
        if (inFootprint(b, f)) solids.push(b);
      }
    }
  return { complete, solids };
}
// The two local axes of each oriented rectangle are separating axes. Include the
// direction between centres for round pieces. Touching faces are allowed.
export function intersects(a: Solid, b: Solid) {
  const eps = 0.0001;
  if (a.high <= b.low + eps || b.high <= a.low + eps) return false;
  const dx = b.x - a.x,
    dz = b.z - a.z;
  const separated = (x: number, z: number) =>
    Math.abs(dx * x + dz * z) >= reach(a, x, z) + reach(b, x, z) - eps;
  if (
    separated(a.c, -a.s) ||
    separated(a.s, a.c) ||
    separated(b.c, -b.s) ||
    separated(b.s, b.c)
  )
    return false;
  if (a.round || b.round) {
    const dist = Math.hypot(dx, dz);
    if (dist > eps && separated(dx / dist, dz / dist)) return false;
    // Closest box corner gives the missing separating direction at an ellipse corner.
    if (!!a.round !== !!b.round) {
      const ellipse = a.round ? a : b,
        rect = a.round ? b : a;
      const ex = ellipse.x - rect.x,
        ez = ellipse.z - rect.z;
      const u = Math.max(
        -rect.halfX,
        Math.min(rect.halfX, ex * rect.c - ez * rect.s),
      );
      const v = Math.max(
        -rect.halfZ,
        Math.min(rect.halfZ, ex * rect.s + ez * rect.c),
      );
      const nx = ex - rect.c * u - rect.s * v,
        nz = ez + rect.s * u - rect.c * v,
        n = Math.hypot(nx, nz);
      if (n > eps && separated(nx / n, nz / n)) return false;
    }
  }
  return true;
}
function covers(b: Solid, x: number, z: number) {
  const dx = x - b.x,
    dz = z - b.z,
    u = (dx * b.c - dz * b.s) / (b.halfX + 1e-6),
    v = (dx * b.s + dz * b.c) / (b.halfZ + 1e-6);
  return b.round ? u * u + v * v <= 1 : Math.abs(u) <= 1 && Math.abs(v) <= 1;
}
export interface Neighborhood {
  complete: boolean;
  solids: Solid[];
}
export type SceneQuery = (area: Footprint) => Neighborhood;
export function checkPlacement(p: Placement, query: SceneQuery) {
  const area = modelVolume(p),
    { complete, solids } = query(area);
  if (!complete) throw Error("街区尚未载入，请稍候");
  const parts = modelSolids(p);
  for (const part of parts) {
    const obstacle =
      solids.find((b) => b.reserve && intersects(part, b)) ??
      solids.find((b) => !b.water && intersects(part, b));
    if (obstacle)
      throw Error(
        obstacle.reserve ? "请留出开门空间" : `碰到${obstacle.label}`,
      );
  }
  // Only the lowest contact patches bear weight. A bench has four feet, not a
  // solid rectangular base. Near-corner and interior samples catch ledges/gaps.
  for (const foot of parts.filter((b) => b.low <= area.minY + 0.0001)) {
    const nx = Math.max(2, Math.ceil((2 * foot.halfX) / 0.36)),
      nz = Math.max(2, Math.ceil((2 * foot.halfZ) / 0.36));
    for (let i = 0; i <= nx; i++)
      for (let j = 0; j <= nz; j++) {
        const u = ((2 * i) / nx - 1) * (foot.round ? 0.96 : 0.995),
          v = ((2 * j) / nz - 1) * (foot.round ? 0.96 : 0.995);
        // The contact ring of the turned jar is smaller than its belly.
        if (foot.round && u * u + v * v > 1) continue;
        const ax = u * foot.halfX * (foot.round ? 0.44 : 1),
          az = v * foot.halfZ * (foot.round ? 0.44 : 1);
        const x = foot.x + foot.c * ax + foot.s * az,
          z = foot.z - foot.s * ax + foot.c * az;
        const ground = terrainHeight(x, z),
          wet = solids.some((b) => b.water && covers(b, x, z));
        if (ground > foot.low + 0.005) throw Error("模型陷入地面");
        if (!wet && Math.abs(ground - foot.low) <= 0.015) continue;
        if (
          !solids.some(
            (b) =>
              b.surface &&
              Math.abs(b.high - foot.low) <= 0.015 &&
              covers(b, x, z),
          )
        )
          throw Error(
            wet ? "水面不能承重" : "底部缺少支撑，请移到平整的地面或台面",
          );
      }
  }
}
