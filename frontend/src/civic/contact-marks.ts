import * as T from "three";
import type { Volume } from "./regions.ts";

/** Four low corner marks leave the silhouette and the material of the work readable. */
export function contactMarks(v: Volume) {
  const vertices: number[] = [],
    pad = 0.025,
    y = v.minY + 0.014;
  const arm = Math.min(
    0.22,
    (v.maxX - v.minX + 2 * pad) * 0.24,
    (v.maxZ - v.minZ + 2 * pad) * 0.24,
  );
  for (const ix of [-1, 1])
    for (const iz of [-1, 1]) {
      const x = ix < 0 ? v.minX - pad : v.maxX + pad,
        z = iz < 0 ? v.minZ - pad : v.maxZ + pad;
      vertices.push(x - ix * arm, y, z, x, y, z, x, y, z, x, y, z - iz * arm);
    }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute("position", new T.Float32BufferAttribute(vertices, 3));
  const material = new T.LineBasicMaterial({
    color: 0xc5e4c5,
    depthWrite: false,
    toneMapped: false,
  });
  return new T.LineSegments(geometry, material);
}
