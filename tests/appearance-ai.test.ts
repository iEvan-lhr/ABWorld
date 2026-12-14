import test from "node:test";
import assert from "node:assert/strict";
import {
  baseFace,
  looks,
  readGeneratedFace,
} from "../frontend/src/player/face-schema.ts";
test("partial AI face changes preserve existing sliders and reject invalid presets", () => {
  const current = { ...baseFace, nose: 0.72, skin: 4 };
  const next = readGeneratedFace(
    { gender: 1, eyeSize: 0.5, hair: 2, outfit: 1 },
    current,
  );
  assert.equal(next.skin, 4);
  assert.equal(next.nose, 0.72);
  assert.equal(next.hair, 2);
  assert.equal(current.hair, 0);
  for (const patch of [
    { hair: looks.hair.length },
    { outfit: looks.outfit.length },
    { mouth: 2 },
    { gender: 0.5 },
    { hair: "双髻" },
    {},
  ])
    assert.throws(() => readGeneratedFace(patch, current));
});
