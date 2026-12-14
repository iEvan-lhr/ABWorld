import test from "node:test";
import assert from "node:assert/strict";
import { luoyangSun } from "../frontend/src/world-clock.ts";
import {
  vacantStructure,
  noticeAt,
} from "../frontend/src/civic/vacant-plan.ts";
import { homeSolids } from "../frontend/src/civic/placement-home.ts";
import type { HousePiece } from "../frontend/src/civic/courtyard-plan.ts";
import type { StreetHome } from "../frontend/src/civic/street-types.ts";
import { design } from "../frontend/src/civic/rules.ts";
test("all clients see sunrise in the east, a higher summer noon and the same sun across the date boundary", () => {
  const at = (date: string) => luoyangSun(Date.parse(date + "+08:00"));
  assert.ok(at("2026-06-21T07:00:00").east > 0.7);
  assert.ok(at("2026-06-21T18:00:00").east < -0.8);
  assert.ok(
    at("2026-06-21T12:30:00").altitude - at("2026-12-21T12:30:00").altitude >
      40,
  );
  assert.ok(at("2026-12-09T21:00:00").altitude < -10);
  assert.ok(
    Math.abs(at("2026-12-31T23:59:59").up - at("2027-01-01T00:00:00").up) <
      0.001,
  );
});
test("re-roofing closes the missing roof bays, the job sign is solid and jitter-free across clients", () => {
  const h: StreetHome = {
    id: 2,
    street: "old",
    gate: true,
    hall: false,
    resident: 0,
    canRepair: true,
    roof: null,
    yard: null,
  };
  const roof = design({
    wood: "warm",
    posts: 3,
    jars: 2,
    bench: "left",
    depth: 1.2,
    lattice: 4,
  });
  const pieces = (h: StreetHome) => {
    const result: Parameters<HousePiece>[] = [];
    vacantStructure(h, (...p) => result.push(p));
    return result;
  };
  const original = pieces(h),
    renewed = pieces({ ...h, street: "underway", roof });
  assert.deepEqual(pieces(h), original);
  assert.equal(original.filter((p) => p[6] === "#77634d").length, 2);
  assert.equal(renewed.filter((p) => p[6] === "#77634d").length, 0);
  const plot = { x: 10, z: 40, w: 8.4, d: 5, eave: 2.85, yaw: 0 };
  assert.ok(
    homeSolids(h, plot).some(
      (s) =>
        Math.abs(s.x - plot.x - noticeAt.x) < 0.01 &&
        Math.abs(s.z - plot.z - noticeAt.z) < 0.01 &&
        s.high > 1.8,
    ),
  );
});
