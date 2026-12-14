import test from "node:test";
import assert from "node:assert/strict";
import { aimSurface, restAt } from "../frontend/src/civic/placement-aim.ts";
import {
  box,
  checkPlacement,
  modelSolids,
  type Solid,
} from "../frontend/src/civic/placement-space.ts";
import { homeSolids } from "../frontend/src/civic/placement-home.ts";
import {
  parseBlueprint,
  type Vec,
} from "../frontend/src/workshop/blueprint.ts";
import { civicService } from "../backend/world/civic.ts";
import { creationStore } from "../backend/world/creations.ts";
import { DatabaseSync } from "node:sqlite";
import { createServer } from "node:http";
import { once } from "node:events";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
const item = (size: Vec = [1, 0.5, 0.5], type = "plank") =>
  parseBlueprint({
    version: 1,
    catalogVersion: 1,
    name: "案几",
    seed: 4,
    parts: [{ id: "base", size, type, position: [0, 0, 0] }],
  });
const scene = (solids: Solid[]) => () => ({ complete: true, solids });
const pose = { x: 0, y: 0.09, z: 0, yaw: 0, blueprint: item() };
test("cursor hits the nearest surface; walls occlude valid floors and water is not a shelf", () => {
  const wall = box(0, 0, 2, 8, 3, 0.18, "墙"),
    table = box(0, 0.09, 4, 2, 0.8, 1, "木案", true);
  const origin = { x: 0, y: 1.6, z: 0 },
    dir = { x: 0, y: -0.185, z: Math.sqrt(1 - 0.185 ** 2) };
  assert.equal(aimSurface(origin, dir, scene([table, wall]))?.support, false);
  const onTable = aimSurface(origin, dir, scene([table]));
  assert.equal(onTable?.y, table.high);
  assert.equal(onTable?.support, true);
  assert.equal(aimSurface(origin, { x: 0, y: 1, z: 0 }, scene([])), null);
  assert.throws(
    () =>
      checkPlacement(
        pose,
        scene([{ ...box(0, -0.4, 0, 6, 0.46, 6, "池水"), water: true }]),
      ),
    /水/,
  );
});
test("oriented parts may touch, support all feet on a tabletop, and preserve open space under a bench", () => {
  const bench = {
    ...pose,
    blueprint: item([2, 1, 1], "bench"),
    yaw: Math.PI / 4,
  };
  const near = scene(modelSolids(bench));
  checkPlacement({ ...pose, blueprint: item([0.2, 0.2, 0.2]) }, near);
  checkPlacement({ ...pose, y: 1.09, yaw: Math.PI / 4 }, near);
  assert.throws(() => checkPlacement({ ...pose, y: 1.3 }, near), /支撑/);
  assert.throws(
    () => checkPlacement({ ...pose, y: 1.09, x: 1.1 }, near),
    /支撑/,
  );
  assert.throws(
    () => checkPlacement({ ...pose, x: 0.36, z: -0.97 }, near),
    /碰/,
  );
  const obstacle = box(0, 0, 1.1, 0.2, 2, 0.3, "柱");
  checkPlacement(
    { ...pose, blueprint: item([3, 0.5, 0.2]) },
    scene([obstacle]),
  );
  assert.throws(
    () =>
      checkPlacement(
        { ...pose, yaw: Math.PI / 2, blueprint: item([3, 0.5, 0.2]) },
        scene([obstacle]),
      ),
    /柱/,
  );
  assert.throws(
    () => checkPlacement(pose, () => ({ complete: false, solids: [] })),
    /街区/,
  );
});
test("authoritative scene includes yard doors, eaves and real walking surfaces", () => {
  const solids = homeSolids(
    { id: 0, roof: null, yard: null, gate: true },
    { x: 0, z: 0, w: 8.4, d: 5, eave: 2.85, yaw: 0 },
  );
  const near = scene(solids);
  assert.throws(
    () => checkPlacement({ ...pose, x: 0.38, z: 13.7 }, near),
    /开门/,
  );
  assert.throws(() => checkPlacement({ ...pose, x: 4.19 }, near), /院墙|宅院/);
  checkPlacement({ ...pose, y: 0.133, z: -1 }, near);
  assert.throws(
    () =>
      checkPlacement(
        { ...pose, blueprint: item([1, 5, 1]), z: -1, y: 0.133 },
        near,
      ),
    /屋檐/,
  );
});
test("two authorized citizens compete for one physical location; only the winning pose survives reopening the world", async () => {
  const dir = mkdtempSync(path.join(tmpdir(), "abworld-place-")),
    db = new DatabaseSync(path.join(dir, "accounts.sqlite"));
  db.exec(
    "CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT);INSERT INTO users VALUES(1,'Evan'),(2,'乙')",
  );
  let svc = civicService(dir, process.cwd());
  db.exec("INSERT INTO citizens(no,uid,paid) VALUES(2,2,30000)");
  const plots = JSON.parse(
    readFileSync("frontend/src/data/civic-homes.json", "utf8"),
  );
  const store = creationStore(db, () => {}, plots),
    bp = item([0.6, 0.6, 0.55]);
  const a = store.add(1, 0, null, "batch", bp),
    b = store.add(2, 1, null, "batch", bp);
  const srv = createServer(
    (req, res) =>
      void svc.handle(
        Number(req.headers["x-user"]),
        req.url!.slice(1),
        req,
        res,
      ),
  );
  srv.listen(0, "127.0.0.1");
  await once(srv, "listening");
  const url = `http://127.0.0.1:${(srv.address() as { port: number }).port}/creations/`;
  const api = (uid: number, route: string, data?: unknown) =>
    fetch(url + route, {
      method: data ? "POST" : "GET",
      headers: { "x-user": String(uid), "Content-Type": "application/json" },
      body: data ? JSON.stringify(data) : undefined,
    });
  try {
    const p = plots[0],
      position = { x: p.x - 3, y: 0.09, z: p.z + 8, yaw: 0.52 };
    assert.equal((await api(2, "place", { id: b, position })).status, 409);
    const grant = await api(1, "grant-region", {
      uid: 2,
      name: "西院",
      volume: {
        minX: p.x - 5,
        maxX: p.x - 1,
        minY: 0.09,
        maxY: 2,
        minZ: p.z + 6,
        maxZ: p.z + 11,
      },
    });
    assert.equal(grant.status, 200, await grant.text());
    for (const other of [
      { ...position, z: p.z + 2.5 },
      { ...position, y: 1.5 },
      { ...position, x: p.x - 6.99 },
    ])
      assert.equal(
        (await api(1, "place", { id: a, position: other })).status,
        409,
      );
    const replies = await Promise.all([
      api(1, "place", { id: a, position }),
      api(2, "place", { id: b, position }),
    ]);
    const out = await Promise.all(replies.map((r) => r.text()));
    assert.deepEqual(
      replies.map((r) => r.status).sort(),
      [200, 409],
      out.join(" "),
    );
    svc.close();
    svc = civicService(dir, process.cwd());
    for (const uid of [1, 2]) {
      const rows = await (await api(uid, "world")).json();
      assert.equal(rows.length, 1);
      assert.deepEqual(JSON.parse(rows[0].position), position);
    }
  } finally {
    srv.closeAllConnections();
    await new Promise<void>((r) => srv.close(() => r()));
    svc.close();
    db.close();
    rmSync(dir, { recursive: true, force: true });
  }
});

test("an off-origin assembly rotates about the point under the cursor", () => {
  const bottom = { minX: 1, maxX: 3, minZ: -2, maxZ: 0, minY: 0.45, maxY: 1.4 },
    hit = { x: 100, y: 0.09, z: 240 };
  const pose = restAt(hit, bottom, Math.PI / 2);
  assert.equal(pose.x, 101);
  assert.equal(pose.z, 242);
  assert.ok(Math.abs(pose.y + 0.36) < 1e-9);
});
