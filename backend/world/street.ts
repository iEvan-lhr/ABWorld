import type { DatabaseSync } from "node:sqlite";
import { residentialPlot } from "../../frontend/src/civic/residential.ts";
import { design, type Home } from "../../frontend/src/civic/rules.ts";
import { gateStyle } from "../../frontend/src/civic/gate-style.ts";
import type { StreetHome } from "../../frontend/src/civic/street-types.ts";

export function occupiedHome(row: Record<string, unknown>): Home {
  return {
    id: Number(row.no) - 1,
    gate: !!row.gate,
    hall: !!row.hall,
    resident: Number(row.resident),
    roof: row.roof ? design(JSON.parse(String(row.roof))) : null,
    yard: row.yard ? design(JSON.parse(String(row.yard))) : null,
    gateStyle: row.gate_style
      ? gateStyle(JSON.parse(String(row.gate_style)))
      : undefined,
  };
}

export function streetReader(
  db: DatabaseSync,
  plots: readonly { x: number; z: number }[],
  preview = false,
) {
  const residentialIds = plots.flatMap((p, id) =>
    id > 0 && residentialPlot(p) ? [id] : [],
  );
  return (uid: number): StreetHome[] => {
    const occupied = db
      .prepare(
        "SELECT no,roof,yard,gate,hall,resident,gate_style FROM citizens",
      )
      .all()
      .map(occupiedHome);
    const used = new Set(occupied.map((h) => h.id));
    const projects = db
      .prepare(
        `SELECT p.plot,p.roof,p.yard,p.sponsor,p.occupant,u.name FROM housing_projects p LEFT JOIN users u ON u.id=p.sponsor WHERE p.withdrawn=0`,
      )
      .all();
    const byPlot = new Map(projects.map((p) => [Number(p.plot), p]));
    const mine = projects.find(
      (p) => p.sponsor === uid && !p.yard && !p.occupant,
    );
    const result: StreetHome[] = occupied.map((h) => ({
      ...h,
      street: "occupied",
      canRepair: false,
    }));
    for (const id of residentialIds) {
      if (used.has(id)) continue;
      const project = byPlot.get(id);
      // A preview fixture in a migrated production save has no public listing or task.
      if (project && (project.occupant || (!preview && project.sponsor === 0)))
        continue;
      const roof = project?.roof
        ? design(JSON.parse(String(project.roof)))
        : null;
      const yard = project?.yard
        ? design(JSON.parse(String(project.yard)))
        : null;
      const own = !!project && project.sponsor === uid;
      result.push({
        id,
        roof,
        yard,
        gate: true,
        hall: false,
        resident: 0,
        street: yard ? "ready" : project ? "underway" : "old",
        sponsor: project?.name
          ? String(project.name)
          : project?.sponsor === 0
            ? "本地测试工匠"
            : undefined,
        canRepair: !yard && (!mine || mine.plot === id) && (!project || own),
      });
    }
    return result;
  };
}
