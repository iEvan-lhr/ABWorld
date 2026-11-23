import atlas from "./data/minimap.json";
export function communityAt(x: number, z: number) {
  let nearest = "洛阳",
    best = Infinity;
  for (const r of atlas.roads) {
    for (let i = 1; i < r.p.length; i++) {
      const [a, b] = r.p[i - 1],
        [c, d] = r.p[i],
        dx = c - a,
        dz = d - b,
        t = Math.max(
          0,
          Math.min(1, ((x - a) * dx + (z - b) * dz) / (dx * dx + dz * dz || 1)),
        ),
        dist = (x - a - t * dx) ** 2 + (z - b - t * dz) ** 2;
      if (dist < best) {
        best = dist;
        nearest = r.name;
      }
    }
  }
  return nearest + "里";
}
