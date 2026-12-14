/** Outlines used to build the streamed city walls, in the original 1080 × 1619 atlas. */
type Point = { x: number; z: number };
const metre = 1398 / 246;
const outline = (points: number[][]): Point[] =>
  points.map(([u, v]) => ({ x: (u - 535) * metre, z: (v - 850) * metre }));
export const precincts = [
  {
    name: "洛阳宫",
    wall: outline([
      [448, 608],
      [561, 610],
      [560, 856],
      [448, 854],
    ]),
  },
  {
    name: "金墉城",
    wall: outline([
      [320, 480],
      [355, 480],
      [355, 510],
      [349, 510],
      [349, 581],
      [311, 581],
      [316, 540],
    ]),
  },
];
function inside(x: number, z: number, polygon: Point[]) {
  let result = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const a = polygon[i],
      b = polygon[j];
    if (
      a.z > z !== b.z > z &&
      x < a.x + ((z - a.z) * (b.x - a.x)) / (b.z - a.z)
    )
      result = !result;
  }
  return result;
}
// Clip each wall segment against the complete courtyard (including the gate eaves).
export function residentialPlot(plot: Point) {
  const wallHalfWidth = 3.25;
  const minX = plot.x - 7.22 - wallHalfWidth,
    maxX = plot.x + 7.22 + wallHalfWidth;
  const minZ = plot.z - 3.45 - wallHalfWidth,
    maxZ = plot.z + 15.13 + wallHalfWidth;
  for (const { wall } of precincts) {
    if (inside(plot.x, plot.z, wall)) return false;
    for (let i = 0; i < wall.length; i++) {
      const a = wall[i],
        b = wall[(i + 1) % wall.length];
      let enter = 0,
        exit = 1;
      for (const [v, delta, lo, hi] of [
        [a.x, b.x - a.x, minX, maxX],
        [a.z, b.z - a.z, minZ, maxZ],
      ]) {
        if (delta === 0) {
          if (v < lo || v > hi) {
            exit = -1;
            break;
          }
          continue;
        }
        const t0 = (lo - v) / delta,
          t1 = (hi - v) / delta;
        enter = Math.max(enter, Math.min(t0, t1));
        exit = Math.min(exit, Math.max(t0, t1));
      }
      if (enter <= exit) return false;
    }
  }
  return true;
}
/** A clustered map pin must still point to one of the actual homes. */
export function listingPin<T extends Point>(homes: T[]): T {
  const x = homes.reduce((n, h) => n + h.x, 0) / homes.length,
    z = homes.reduce((n, h) => n + h.z, 0) / homes.length;
  const distance = (p: T) => (p.x - x) ** 2 + (p.z - z) ** 2;
  return homes.reduce((a, b) => (distance(a) <= distance(b) ? a : b));
}
