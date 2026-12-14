import test from "node:test";
import assert from "node:assert/strict";
import { DatabaseSync } from "node:sqlite";
import { housingMarket } from "../backend/world/housing.ts";
import { design } from "../frontend/src/civic/rules.ts";
import {
  faceTraits,
  baseFace,
  type Trait,
} from "../frontend/src/player/face-schema.ts";
import {
  harmonizeFace,
  randomAppearance,
  naturalSuggestion,
} from "../frontend/src/player/face-generation.ts";

test("preview housing skips occupied and unfinished plots and cannot be claimed in production mode", () => {
  const db = new DatabaseSync(":memory:");
  try {
    db.exec(`CREATE TABLE users(id INTEGER PRIMARY KEY,name TEXT); INSERT INTO users VALUES(1,'甲'),(2,'乙');
      CREATE TABLE citizens(no INTEGER PRIMARY KEY,uid INTEGER UNIQUE,paid INTEGER,roof TEXT,yard TEXT);
      INSERT INTO citizens(no,uid) VALUES(1,11),(6,12);`);
    const plots = Array.from({ length: 16 }, (_, i) => ({
      x: 600 + i * 50,
      z: (i % 3) * 100,
    }));
    const live = housingMarket(db, plots);
    const preview = housingMarket(db, plots, true);
    preview.prepare(2, 3);
    preview.stockPreviewHomes();
    preview.stockPreviewHomes();
    const offers = preview.listings(1).homes;
    assert.equal(offers.length, 8);
    assert.ok(offers.every((o) => o.id !== 0 && o.id !== 3 && o.id !== 5));
    const first = offers[0].id;
    assert.equal(live.listings(1).vacantCount, 0);
    assert.throws(() => live.claim(1, first));
    preview.claim(1, first);
    assert.throws(() => preview.claim(2, first));
    const current = db
      .prepare("SELECT roof,yard FROM citizens WHERE uid=1")
      .get()!;
    for (const part of [current.roof, current.yard])
      assert.doesNotThrow(() => design(JSON.parse(String(part))));
    assert.equal(preview.listings(2).homes.length, 7);
    assert.equal(
      db.prepare("SELECT uid FROM citizens WHERE no=1").get()!.uid,
      11,
    );
  } finally {
    db.close();
  }
});

test("generated faces vary in bone structure with controlled feature combinations; hand edits survive local suggestions", () => {
  let seed = 17;
  const random = () =>
    (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
  const samples = Array.from({ length: 360 }, () => randomAppearance(random));
  for (const key of ["jaw", "width", "faceLength"] as const) {
    const values = samples.map((f) => f[key]);
    assert.ok(Math.max(...values) - Math.min(...values) > 0.65);
  }
  for (const f of samples) {
    assert.ok(f.corner <= 0.03 && Math.abs(f.cheekVolume) <= 0.38);
    for (const k of Object.keys(faceTraits) as Trait[])
      assert.ok(Number.isFinite(f[k]) && Math.abs(f[k]) <= 1);
  }
  const extreme = {
    ...baseFace,
    corner: 1,
    lip: 1,
    cupid: 1,
    cheekVolume: 1,
    skin: 4,
    hair: 3,
  };
  assert.equal(
    naturalSuggestion({ scope: "detail", nose: 0.2 }, extreme).corner,
    1,
  );
  const softened = naturalSuggestion({ scope: "portrait", nose: 0.2 }, extreme);
  assert.ok(
    softened.corner < 0.03 &&
      softened.cupid < 0.12 &&
      softened.cheekVolume <= 0.38,
  );
  assert.equal(softened.hair, 3);
  assert.equal(softened.skin, 4);
  const second = harmonizeFace(softened);
  for (const k of Object.keys(faceTraits) as Trait[])
    assert.ok(Math.abs(second[k] - softened[k]) < 1e-9);
  assert.equal(extreme.corner, 1);
});
