import { streetReader } from "./street.ts";
import type { DatabaseSync } from "node:sqlite";
import { cityCells } from "./city-floor.ts";
import { homeSolids } from "../../frontend/src/civic/placement-home.ts";
import {
  citySolids,
  inFootprint,
  modelSolids,
  type SceneQuery,
} from "../../frontend/src/civic/placement-space.ts";
import { anchors, type Anchor } from "../../frontend/src/civic/creations.ts";
import type { HousePlot } from "../../frontend/src/civic/furnishings.ts";

export function placementWorld(
  db: DatabaseSync,
  root: string,
  plots: readonly (Pick<HousePlot, "x" | "z"> & Partial<HousePlot>)[],
  streets = streetReader(db, plots),
): SceneQuery {
  const cells = cityCells(root);
  return (area) => {
    const nearby = citySolids(area, cells);
    for (const home of streets(-1)) {
      const p = plots[home.id];
      if (
        !p ||
        p.x + 8 < area.minX ||
        p.x - 8 > area.maxX ||
        p.z + 16 < area.minZ ||
        p.z - 4 > area.maxZ
      )
        continue;
      const solids = homeSolids(home, {
        w: 8.4,
        d: 5,
        eave: 2.85,
        yaw: 0,
        ...p,
      });
      nearby.solids.push(...solids.filter((b) => inFootprint(b, area)));
    }
    for (const row of db
      .prepare(
        "SELECT home,anchor,blueprint,position FROM creations WHERE state='已摆放'",
      )
      .all()) {
      const a = anchors[row.anchor as Anchor],
        h = plots[Number(row.home)];
      const pos = row.position
        ? JSON.parse(String(row.position))
        : a && h
          ? { x: h.x + a.x, z: h.z + a.z, y: 0.14, yaw: 0 }
          : null;
      // Each design is confined to ±6 m on both local horizontal axes.
      if (
        !pos ||
        pos.x + 9 < area.minX ||
        pos.x - 9 > area.maxX ||
        pos.z + 9 < area.minZ ||
        pos.z - 9 > area.maxZ
      )
        continue;
      nearby.solids.push(
        ...modelSolids({
          ...pos,
          blueprint: JSON.parse(String(row.blueprint)),
        }).filter((b) => inFootprint(b, area)),
      );
    }
    return nearby;
  };
}
