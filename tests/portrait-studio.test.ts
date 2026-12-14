import test from "node:test";
import assert from "node:assert/strict";
import {
  baseFace,
  channels,
  traitKeys,
  readGeneratedFace,
  sculptRegions,
} from "../frontend/src/player/face-schema.ts";
import { FaceHistory } from "../frontend/src/player/face-history.ts";
import { facialHandle } from "../frontend/src/player/face-handles.ts";
import {
  shapeFace,
  decodePortrait,
} from "../frontend/src/player/portrait-morph.ts";
import { geoFrom } from "../frontend/src/packed-geometry.ts";
import type { RigPacket } from "../frontend/src/types.ts";
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { bindPortraitSurface } from "../frontend/src/player/portrait-surface.ts";
import * as T from "three";

test("undo, redo and a new branch retain independent portrait drafts", () => {
  const source = { ...baseFace };
  const history = new FaceHistory(source);
  source.irisSize = 0.65;
  history.record(source, "");
  history.record(source, "");
  assert.equal(history.step(-1)?.face.irisSize, 0);
  assert.equal(history.canUndo, false);
  const restored = history.step(1)!;
  restored.face.irisSize = 0.4;
  history.step(-1);
  assert.equal(history.step(1)?.face.irisSize, 0.65);
  history.step(-1);
  source.hairPeak = -0.4;
  history.record(source, "");
  assert.equal(history.canRedo, false);
  for (let i = 0; i < 75; i++)
    history.record({ ...source, hairline: i / 100 }, "");
  let undos = 0;
  while (history.step(-1)) undos++;
  assert.equal(undos, 50);
});

test("new portrait traits are available to the AI and the region controls", () => {
  const patch = {
    hairline: -0.85,
    hairPeak: 0.55,
    irisSize: 0.52,
    browWeight: -0.07,
    upperLip: 0.3,
    lidFold: -0.62,
    philtrum: 0.71,
    lowerLip: 0.65,
  };
  const generated = readGeneratedFace(patch, baseFace);
  for (const key of Object.keys(patch) as (keyof typeof patch)[]) {
    assert.ok(Object.values(sculptRegions).flat().includes(key));
    assert.equal(generated[key], patch[key]);
    assert.throws(() => readGeneratedFace({ [key]: 1.1 }, baseFace));
  }
  assert.equal(facialHandle(0, 173, 14, false)?.region, "发际");
});

function playerPacket(tier: string): RigPacket {
  const script = readFileSync(
    new URL(`../public/洛阳漫游资源/${tier}/player.js`, import.meta.url),
    "utf8",
  );
  const match = /^LuoyangChunk\('[^']+','([A-Za-z0-9+/=]+)'\);\s*$/.exec(
    script,
  );
  assert.ok(match);
  return JSON.parse(
    gunzipSync(Buffer.from(match[1], "base64")).toString("utf8"),
  );
}
for (const tier of ["people", "people-low"]) {
  test(`${tier} has real bidirectional targets, independent lip sculpts and an immutable base`, () => {
    const packet = playerPacket(tier),
      geometry = geoFrom(packet.body);
    const position = geometry.getAttribute("position") as T.BufferAttribute,
      rest = position.clone();
    const original = rest.array.slice(),
      bank = decodePortrait(packet.portrait, geometry);
    bindPortraitSurface(geometry, rest);
    const bound = geometry.getAttribute("portraitRest"),
      layers = new Set<number>();
    for (let i = 0; i < rest.count; i++) layers.add(bound.getW(i));
    assert.deepEqual(layers, new Set([0, 1, 2]));
    for (const key of traitKeys.filter((k) => channels[k].target)) {
      assert.ok(
        bank.deltas.get(key + "+")!.id.length > 0 &&
          bank.deltas.get(key + "-")!.id.length > 0,
      );
    }
    const vertices = (patch: Partial<typeof baseFace>) => {
      shapeFace(geometry, rest, { ...baseFace, ...patch }, bank);
      return Float32Array.from(position.array);
    };
    const baseline = vertices({}),
      upper = vertices({ upperLip: 1 }),
      lower = vertices({ lowerLip: 1 });
    const combined = vertices({ upperLip: 0.5, lowerLip: 0.25 });
    assert.notDeepEqual(upper, lower);
    let upperDelta = 0,
      lowerDelta = 0;
    for (let i = 0; i < combined.length; i++) {
      const u = upper[i] - baseline[i],
        l = lower[i] - baseline[i];
      upperDelta = Math.max(upperDelta, Math.abs(u));
      lowerDelta = Math.max(lowerDelta, Math.abs(l));
      assert.ok(
        Math.abs(combined[i] - (baseline[i] + 0.5 * u + 0.25 * l)) < 0.00005,
      );
    }
    assert.ok(upperDelta > 0.1 && lowerDelta > 0.3);
    assert.notDeepEqual(vertices({ lidFold: 0.95 }), baseline);
    assert.notDeepEqual(vertices({ philtrum: -0.85 }), baseline);
    assert.deepEqual(vertices({}), baseline);
    assert.deepEqual(rest.array, original);
    const corrupt = { ...packet.portrait!, vertexCount: rest.count + 1 };
    assert.throws(() => decodePortrait(corrupt, geometry));
    assert.throws(() =>
      decodePortrait(
        {
          ...packet.portrait!,
          targets: { ...packet.portrait!.targets, "philtrum+": "AAAA" },
        },
        geometry,
      ),
    );
    geometry.dispose();
  });
}
