import type { Part, Kind, Placement } from "../workshop/blueprint.ts";
import type { Home } from "./rules.ts";
export interface HousePlot {
  x: number;
  z: number;
  w: number;
  d: number;
  eave: number;
  yaw: number;
}
export function furnishings(
  home: Pick<Home, "id" | "roof" | "yard">,
  p: HousePlot,
): Placement {
  const parts: Part[] = [];
  const wood = home.roof?.wood === "dark" ? "dark_wood" : "weathered_wood";
  const add = (
    id: string,
    type: Kind,
    w: number,
    h: number,
    d: number,
    x: number,
    y: number,
    z: number,
    m: Part["material"] = wood,
  ) =>
    parts.push({ id, type, size: [w, h, d], position: [x, y, z], material: m });
  const r = home.roof;
  if (r) {
    const width = Math.min(5.5, p.w * 0.72),
      top = Math.min(p.eave - 0.45, 2.85);
    for (let i = 0; i < r.posts; i++)
      add(
        "post" + i,
        "timber_post",
        0.15,
        top,
        0.15,
        -width / 2 + 0.16 + ((width - 0.32) * i) / (r.posts - 1),
        0,
        r.depth - 0.12,
      );
    add("beam", "plank", width, 0.19, 0.19, 0, top - 0.17, r.depth - 0.12);
    for (let i = 0; i < 8; i++)
      add(
        "slat" + i,
        "plank",
        width + 0.3,
        0.1,
        r.depth / 7.4,
        0,
        top - 0.035 * i,
        ((i + 0.5) * r.depth) / 8,
      );
  }
  const y = home.yard;
  if (y) {
    const sign = y.bench === "left" ? -1 : 1;
    add("bench", "bench", 1.35, 0.46, 0.45, sign * 1.55, 0, 0.53);
    for (let i = 0; i < y.jars; i++)
      add(
        "jar" + i,
        "clay_jar",
        0.38,
        0.45 + i * 0.045,
        0.38,
        -sign * (1.15 + i * 0.49),
        0,
        0.53,
        i % 2 ? "grey_clay" : "red_clay",
      );
    for (const x of [-1.45, 1.45]) {
      for (let i = 0; i < y.lattice; i++)
        add(
          "lat" + parts.length,
          "plank",
          0.052,
          0.94,
          0.08,
          x - 0.54 + (i * 1.08) / (y.lattice - 1),
          1.02,
          0.025,
        );
      for (const h of [1, 1.44, 1.98])
        add("rail" + parts.length, "plank", 1.22, 0.07, 0.08, x, h, 0.025);
    }
  }
  return {
    blueprint: {
      version: 1,
      catalogVersion: 1,
      seed: home.id + 17,
      name: "公民住宅",
      parts,
    },
    x: p.x + Math.sin(p.yaw) * (p.d / 2),
    z: p.z + Math.cos(p.yaw) * (p.d / 2),
    y: 0.09,
    yaw: p.yaw,
  };
}
