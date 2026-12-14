import type { StreetHome } from "./street-types.ts";
import { vacantStructure } from "./vacant-plan.ts";
import type { HousePiece } from "./courtyard-plan.ts";
import { courtyardPieces, doorZ } from "./courtyard-plan.ts";
import { furnishings, type HousePlot } from "./furnishings.ts";
import type { Home } from "./rules.ts";
import { box, modelSolids, type Solid } from "./placement-space.ts";

export function homeSolids(
  home: Pick<Home, "id" | "roof" | "yard"> &
    Partial<Pick<StreetHome, "gate" | "hall" | "street">>,
  p: HousePlot,
): Solid[] {
  const solids = modelSolids(furnishings(home, p), "住宅陈设");
  const collect: HousePiece = (x, y, z, w, h, d, color, _solid, pitch = 0) => {
    if (pitch && w < 0.1) return; // Tile ribs lie directly on the roof panels.
    const wx = p.x + x,
      wz = p.z + z,
      base = 0.09 + y;
    if (pitch) {
      // Short cross sections keep the headroom under either sloping eave.
      const slices = Math.ceil(d / 0.27),
        span = d / slices,
        sn = Math.sin(pitch),
        cs = Math.cos(pitch);
      for (let i = 0; i < slices; i++) {
        const offset = (i + 0.5) * span - d / 2,
          height = Math.abs(span * sn) + h * cs;
        solids.push(
          box(
            wx,
            base + h / 2 - offset * sn - height / 2,
            wz + offset * cs,
            w,
            height,
            span * cs + h * Math.abs(sn),
            "屋檐",
          ),
        );
      }
    } else {
      const surface = y < 0.15 && (w >= 0.6 || d >= 0.6) && h < 0.4;
      solids.push(
        box(
          wx,
          base,
          wz,
          w,
          h,
          d,
          color === "#b4a384" ? "院墙" : "宅院构件",
          surface,
        ),
      );
    }
  };
  if (home.street && home.street !== "occupied") {
    vacantStructure(home as StreetHome, collect);
    return solids;
  }
  courtyardPieces(collect);
  for (const [name, z] of Object.entries(doorZ)) {
    const w = name === "gate" ? 1.18 : 0.91;
    const b = box(
      p.x,
      0.09,
      p.z + z - w / 2,
      2 * w + 0.12,
      name === "gate" ? 2.06 : 2.2,
      w + 0.34,
      "门扇活动范围",
    );
    b.reserve = true;
    solids.push(b);
    for (const side of [-1, 1]) {
      const yaw = home[name as keyof typeof doorZ] ? -side * 1.53 : 0,
        c = Math.cos(yaw),
        s = Math.sin(yaw);
      const leaf = box(
        p.x + side * w - (side * c * w) / 2,
        0.09,
        p.z + z + (side * s * w) / 2,
        w,
        b.high - b.low,
        0.12,
        "门扇",
      );
      solids.push({ ...leaf, c, s });
    }
  }
  return solids;
}
