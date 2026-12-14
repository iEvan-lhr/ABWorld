import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { housingMarket } from "../backend/world/housing.ts";
import {
  listingPin,
  residentialPlot,
} from "../frontend/src/civic/residential.ts";

const catalogue = JSON.parse(
  readFileSync(
    new URL("../frontend/src/data/civic-homes.json", import.meta.url),
    "utf8",
  ),
) as { x: number; z: number }[];
test("a whole courtyard must clear the actual slanted palace wall; district pins sit on a real listing", () => {
  const west = ((448 - 535) * 1398) / 246;
  assert.equal(residentialPlot({ x: west - 9, z: -380 }), false);
  assert.equal(residentialPlot({ x: west - 16, z: -380 }), true);
  assert.equal(residentialPlot({ x: -275, z: -300 }), false);
  const two = [
    { x: west - 30, z: -300 },
    { x: 240, z: -300 },
  ];
  assert.ok(two.includes(listingPin(two)));
  assert.ok(residentialPlot(listingPin(two)));
});
test("legacy palace listings and jobs are withdrawn without renumbering residents, losing designs or blocking sponsors", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT); INSERT INTO users VALUES(1,'旧居民'),(2,'工匠'),(3,'新居民');
      CREATE TABLE citizens(no INTEGER PRIMARY KEY,uid INTEGER UNIQUE,paid INTEGER,roof TEXT,yard TEXT);
      CREATE TABLE housing_projects(plot INTEGER PRIMARY KEY,sponsor INTEGER NOT NULL,roof TEXT,yard TEXT,occupant INTEGER UNIQUE,claimed_at TEXT);
      CREATE UNIQUE INDEX one_unfinished_per_sponsor ON housing_projects(sponsor) WHERE yard IS NULL;`);
    const [legacy, oldListing, unfinished] = catalogue.flatMap((p, id) =>
      residentialPlot(p) ? [] : [id],
    );
    db.prepare("INSERT INTO citizens(no,uid) VALUES(?,1)").run(legacy + 1);
    db.prepare(
      "INSERT INTO housing_projects(plot,sponsor,roof,yard) VALUES(?,1,'roof','yard'),(?,2,'plan',NULL)",
    ).run(oldListing, unfinished);
    const market = housingMarket(db, catalogue, true);
    market.stockPreviewHomes();
    assert.equal(market.listings(1).home, legacy);
    const guest = market.listings(3);
    assert.equal(guest.homes.length, 8);
    assert.equal(guest.vacantCount, 8);
    assert.ok(guest.homes.every((h) => residentialPlot(catalogue[h.id])));
    const candidates = market.candidates(2);
    assert.ok(
      candidates.length &&
        candidates.every((h) => residentialPlot(catalogue[h.id])),
    );
    assert.throws(() => market.claim(3, oldListing), /宫城/);
    assert.throws(() => market.prepare(2, unfinished), /宫城/);
    market.prepare(2, candidates[0].id);
    assert.equal(
      db
        .prepare("SELECT roof FROM housing_projects WHERE plot=?")
        .get(unfinished)!.roof,
      "plan",
    );
    const h = guest.homes[0];
    market.claim(3, h.id);
    assert.equal(market.listings(3).home, h.id);
  } finally {
    db.close();
  }
});
