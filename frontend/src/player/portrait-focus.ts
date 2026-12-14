import * as T from "three";
import type { sculptRegions } from "./face-schema.ts";

type Region = keyof typeof sculptRegions;
// Anchor the camera to actual mesh vertices, so an extreme sculpt still stays in frame.
const views = {
  骨相: [0, 164.0, 15, 46],
  下颌: [0, 155.3, 13.5, 32],
  眉眼: [3.21, 166.71, 14.54, 24],
  鼻部: [0, 163.36, 17.28, 25],
  口唇: [0, 159.9, 16.15, 23],
  耳部: [8.8, 164.2, 2.1, 25],
  发际: [0, 171.8, 15.2, 34],
} satisfies Record<Region, number[]>;

export function portraitAnchors(rest: T.BufferAttribute) {
  const indices = new Map<Region, number[]>();
  for (const name of Object.keys(views) as Region[]) {
    const [x, y, z] = views[name];
    const sides = [-1, 1].map((side) => {
      let nearest = 0,
        distance = Infinity;
      for (let i = 0; i < rest.count; i++) {
        const d =
          (rest.getX(i) - x * side) ** 2 +
          (rest.getY(i) - y) ** 2 +
          (rest.getZ(i) - z) ** 2;
        if (d < distance) {
          distance = d;
          nearest = i;
        }
      }
      return nearest;
    });
    indices.set(name, sides);
  }
  const sidePoint = new T.Vector3();
  return (
    region: Region,
    yaw: number,
    pos: T.BufferAttribute,
    target: T.Vector3,
  ) => {
    const [left, right] = indices.get(region)!;
    const facing = Math.sin(yaw);
    if (region === "眉眼") {
      // Frame both eyes head-on. Ease toward the visible eye while turning.
      target
        .fromBufferAttribute(pos, right)
        .lerp(
          sidePoint.fromBufferAttribute(pos, left),
          T.MathUtils.smoothstep(facing, -0.52, 0.52),
        );
    } else {
      target.fromBufferAttribute(pos, facing > 0.001 ? left : right);
    }
    return views[region][3];
  };
}
