import { residentialPlot } from "../../frontend/src/civic/residential.ts";
import { design } from "../../frontend/src/civic/rules.ts";
import type { DatabaseSync } from "node:sqlite";
export function housingMarket(
  db: DatabaseSync,
  plots: readonly { x: number; z: number }[],
  previewHousing = false,
) {
  db.exec(
    `CREATE TABLE IF NOT EXISTS housing_projects(plot INTEGER PRIMARY KEY,sponsor INTEGER NOT NULL,roof TEXT,yard TEXT,occupant INTEGER UNIQUE,claimed_at TEXT)`,
  );
  const eligible = new Set(
    plots.flatMap((p, id) => (residentialPlot(p) ? [id] : [])),
  );
  // IDs are persistent. Keep historic designs/occupants, and release a sponsor
  // whose unfinished project was mistakenly issued on protected land.
  db.exec("SAVEPOINT residential_zoning");
  try {
    if (
      !db
        .prepare("PRAGMA table_info(housing_projects)")
        .all()
        .some((c) => c.name === "withdrawn")
    )
      db.exec(
        "ALTER TABLE housing_projects ADD COLUMN withdrawn INTEGER NOT NULL DEFAULT 0",
      );
    db.exec("DROP INDEX IF EXISTS one_unfinished_per_sponsor");
    const mark = db.prepare(
      "UPDATE housing_projects SET withdrawn=? WHERE plot=?",
    );
    for (const row of db
      .prepare("SELECT plot,withdrawn FROM housing_projects")
      .all()) {
      const withdrawn = Number(!eligible.has(Number(row.plot)));
      if (withdrawn !== row.withdrawn) mark.run(withdrawn, row.plot);
    }
    db.exec(
      "CREATE UNIQUE INDEX IF NOT EXISTS residential_unfinished_sponsor ON housing_projects(sponsor) WHERE yard IS NULL AND withdrawn=0; RELEASE residential_zoning",
    );
  } catch (e) {
    db.exec("ROLLBACK TO residential_zoning; RELEASE residential_zoning");
    throw e;
  }
  // Sponsor 0 is the local preview fixture; real account IDs start at 1.
  const available = `p.plot IN (${[...eligible].join(",") || "NULL"}) AND p.withdrawn=0 AND p.roof IS NOT NULL AND p.yard IS NOT NULL AND p.occupant IS NULL
    AND NOT EXISTS (SELECT 1 FROM citizens c WHERE c.no=p.plot+1)
    AND (p.sponsor>0 OR (?=1 AND p.sponsor=0))`;
  function stockPreviewHomes() {
    if (!previewHousing) return;
    const count = Number(
      db
        .prepare(
          `SELECT COUNT(*) n FROM housing_projects p WHERE ${available} AND p.sponsor=0`,
        )
        .get(1)!.n,
    );
    if (count >= 8) return;
    const taken = new Set(
      db
        .prepare(
          "SELECT plot FROM housing_projects UNION SELECT no-1 AS plot FROM citizens",
        )
        .all()
        .map((row) => Number(row.plot)),
    );
    const seats = plots
      .map((_, id) => id)
      .filter((id) => id > 0 && eligible.has(id) && !taken.has(id));
    const references = [plots[0]];
    const distance = (id: number) =>
      Math.min(
        ...references.map((p) =>
          Math.hypot(plots[id].x - p.x, plots[id].z - p.z),
        ),
      );
    const insert = db.prepare(
      "INSERT INTO housing_projects(plot,sponsor,roof,yard) VALUES(?,0,?,?)",
    );
    for (let i = count; i < 8 && seats.length; i++) {
      const best = seats.reduce((a, b) => (distance(a) >= distance(b) ? a : b));
      const roof = design({
        wood: i % 2 ? "dark" : "warm",
        posts: 2 + (i % 3),
        depth: 1.1 + (i % 4) * 0.1,
        lattice: 3 + (i % 5),
        jars: 1 + (i % 3),
        bench: i % 2 ? "left" : "right",
      });
      const yard = { ...roof, jars: 1 + ((i + 1) % 3) };
      insert.run(best, JSON.stringify(roof), JSON.stringify(yard));
      references.push(plots[best]);
      seats.splice(seats.indexOf(best), 1);
    }
  }
  function candidates(uid: number) {
    const projects = db
      .prepare(
        "SELECT plot,sponsor,roof IS NOT NULL AS roof,yard IS NOT NULL AS yard FROM housing_projects WHERE withdrawn=0",
      )
      .all();
    const occupied = new Set(
      db
        .prepare("SELECT no-1 AS plot FROM citizens")
        .all()
        .map((r) => Number(r.plot)),
    );
    const reserved = new Map(projects.map((p) => [Number(p.plot), p]));
    const mine = projects.find((p) => p.sponsor === uid && !p.yard);
    return plots.flatMap((p, id) => {
      const project = reserved.get(id);
      if (
        id === 0 ||
        !eligible.has(id) ||
        occupied.has(id) ||
        (mine && mine.plot !== id) ||
        (project && (project.sponsor !== uid || project.yard))
      )
        return [];
      return [
        {
          id,
          x: p.x,
          z: p.z,
          district: p.x < 0 ? "城西" : "城东",
          quarter: p.z < 0 ? "北坊" : "南坊",
          mine: !!project,
          stage: project?.roof ? "yard" : "roof",
        },
      ];
    });
  }
  // Called under the same BEGIN IMMEDIATE as task reservation.
  function prepare(uid: number, plot: number) {
    if (!Number.isSafeInteger(plot) || plot <= 0 || plot >= plots.length)
      throw Error("请选择有效的待修缮住宅");
    if (!eligible.has(plot)) throw Error("宫城保护范围内不能修缮民宅");
    if (db.prepare("SELECT no FROM citizens WHERE no=?").get(plot + 1))
      throw Error("这套住宅已有人入住，请重新选房");
    const selected = db
      .prepare("SELECT * FROM housing_projects WHERE plot=?")
      .get(plot);
    if (selected) {
      if (selected.yard) throw Error("这套住宅已修缮完毕，请重新选房");
      if (selected.sponsor !== uid)
        throw Error("这套住宅已被其他公民接取，请重新选房");
      return selected;
    }
    const current = db
      .prepare(
        "SELECT plot FROM housing_projects WHERE sponsor=? AND yard IS NULL AND withdrawn=0",
      )
      .get(uid);
    if (current) throw Error(`请先完成 ${Number(current.plot) + 1} 号院的修缮`);
    db.prepare("INSERT INTO housing_projects(plot,sponsor) VALUES(?,?)").run(
      plot,
      uid,
    );
    return db.prepare("SELECT * FROM housing_projects WHERE plot=?").get(plot)!;
  }
  function listings(uid: number) {
    const member = db.prepare("SELECT no FROM citizens WHERE uid=?").get(uid);
    const homes = db
      .prepare(
        `SELECT p.plot, CASE WHEN p.sponsor=0 THEN '本地测试工匠' ELSE u.name END AS sponsor
         FROM housing_projects p LEFT JOIN users u ON u.id=p.sponsor
         WHERE ${available} AND p.sponsor<>? ORDER BY p.plot`,
      )
      .all(Number(previewHousing), uid)
      .map((r) => {
        const p = plots[Number(r.plot)];
        const district = p.x < 0 ? "城西" : "城东",
          quarter = p.z < 0 ? "北坊" : "南坊";
        return {
          id: Number(r.plot),
          district,
          quarter,
          sponsor: r.sponsor,
          x: p.x,
          z: p.z,
        };
      });
    const project = db
      .prepare(
        "SELECT plot,roof IS NOT NULL AS roof FROM housing_projects WHERE sponsor=? AND yard IS NULL AND withdrawn=0",
      )
      .get(uid);
    return {
      vacantCount: Number(
        db
          .prepare(
            `SELECT COUNT(*) n FROM housing_projects p WHERE ${available}`,
          )
          .get(Number(previewHousing))!.n,
      ),
      member: !!member,
      home: member ? Number(member.no) - 1 : null,
      homes,
      project,
    };
  }
  function claim(uid: number, plot: number) {
    if (!Number.isSafeInteger(plot) || plot < 0 || plot >= plots.length)
      throw Error("住宅无效");
    const existing = db.prepare("SELECT no FROM citizens WHERE uid=?").get(uid);
    if (existing) {
      if (Number(existing.no) === plot + 1) return;
      throw Error("你已经有住所");
    }
    if (!eligible.has(plot)) throw Error("宫城保护范围内不能办理入住");
    const h = db
      .prepare(
        `SELECT * FROM housing_projects p WHERE ${available} AND p.plot=? AND p.sponsor<>?`,
      )
      .get(Number(previewHousing), plot, uid);
    if (!h) throw Error("该住宅尚未修缮完毕，或已有人入住");
    db.prepare(
      "UPDATE housing_projects SET occupant=?,claimed_at=CURRENT_TIMESTAMP WHERE plot=? AND occupant IS NULL",
    ).run(uid, plot);
    db.prepare(
      "INSERT INTO citizens(no,uid,paid,roof,yard) VALUES(?,?,?,?,?)",
    ).run(
      plot + 1,
      uid,
      Math.floor((Date.now() + 8 * 3600000) / 86400000) - 1,
      h.roof,
      h.yard,
    );
  }
  return { prepare, listings, claim, candidates, stockPreviewHomes };
}
