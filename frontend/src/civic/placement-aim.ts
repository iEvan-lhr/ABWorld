import type { Volume } from "./regions.ts";
import { terrainHeight } from "../workshop/site.ts";
import type { SceneQuery, Solid } from "./placement-space.ts";
interface Point {
  x: number;
  y: number;
  z: number;
}
export interface Aim extends Point {
  support: boolean;
  reason: string;
}
// Slab test in the collider's local axes, retaining the entry face so walls
// occlude the ground behind them instead of acting as horizontal shelves.
function entry(o: Point, dir: Point, b: Solid, limit: number) {
  const dx = o.x - b.x,
    dz = o.z - b.z;
  let near = 0,
    far = limit,
    top = false;
  const axes = [
    [dx * b.c - dz * b.s, dir.x * b.c - dir.z * b.s, -b.halfX, b.halfX],
    [dx * b.s + dz * b.c, dir.x * b.s + dir.z * b.c, -b.halfZ, b.halfZ],
    [o.y, dir.y, b.low, b.high],
  ];
  for (let i = 0; i < axes.length; i++) {
    const [v, d, lo, hi] = axes[i];
    if (Math.abs(d) < 1e-9) {
      if (v < lo || v > hi) return;
      continue;
    }
    const t1 = (lo - v) / d,
      t2 = (hi - v) / d,
      enter = Math.min(t1, t2);
    if (enter >= near) {
      near = enter;
      top = i === 2 && d < 0;
    }
    far = Math.min(far, Math.max(t1, t2));
    if (near > far) return;
  }
  if (near < 0.04) return;
  return { t: near, top };
}
export function aimSurface(
  o: Point,
  d: Point,
  query: SceneQuery,
  range = 32,
): Aim | null {
  const at = (t: number) => ({
    x: o.x + d.x * t,
    y: o.y + d.y * t,
    z: o.z + d.z * t,
  });
  let distance = range,
    hit: Aim | null = null;
  for (let t = 0.25; t <= range; t += 0.25) {
    const p = at(t);
    if (p.y > terrainHeight(p.x, p.z)) continue;
    let lo = t - 0.25,
      hi = t;
    for (let n = 0; n < 15; n++) {
      const mid = (lo + hi) / 2,
        m = at(mid);
      if (m.y > terrainHeight(m.x, m.z)) lo = mid;
      else hi = mid;
    }
    distance = hi;
    const m = at(hi);
    hit = { ...m, y: terrainHeight(m.x, m.z), support: true, reason: "" };
    break;
  }
  const end = at(distance),
    nearby = query({
      minX: Math.min(o.x, end.x),
      maxX: Math.max(o.x, end.x),
      minZ: Math.min(o.z, end.z),
      maxZ: Math.max(o.z, end.z),
    });
  for (const b of nearby.solids) {
    if (b.reserve) continue;
    const contact = entry(o, d, b, distance);
    if (!contact || contact.t > distance) continue;
    distance = contact.t;
    const m = at(distance);
    hit = {
      ...m,
      y: contact.top ? b.high : m.y,
      support: contact.top && b.surface,
      reason: b.water ? "水面不能承重" : `请移到平整表面，当前位置是${b.label}`,
    };
  }
  return hit;
}

/** Keep the centre of the underside at the mouse hit, even for an off-origin assembly. */
export function restAt(hit: Point, local: Volume, yaw: number) {
  const midX = (local.minX + local.maxX) / 2,
    midZ = (local.minZ + local.maxZ) / 2,
    c = Math.cos(yaw),
    s = Math.sin(yaw);
  return {
    x: hit.x - c * midX - s * midZ,
    y: hit.y - local.minY,
    z: hit.z + s * midX - c * midZ,
    yaw,
  };
}
