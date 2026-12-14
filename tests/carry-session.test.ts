import test from "node:test";
import assert from "node:assert/strict";
import * as T from "three";
import { scenePlacement } from "../frontend/src/civic/scene-placement.ts";
import { parseBlueprint } from "../frontend/src/workshop/blueprint.ts";
import type { Volume } from "../frontend/src/civic/regions.ts";

// Permissions now arrive after equipping. An old response must never authorize
// the next work, and releasing the mouse must never commit the preview.
test("a cancelled equip cannot authorize the next held work or write a placement", async () => {
  class Element extends EventTarget {
    hidden = true;
    disabled = false;
    textContent = "";
    onclick: unknown;
    dataset: Record<string, string> = {};
    focus() {}
    hasPointerCapture() {
      return false;
    }
  }
  const elements = new Map<string, Element>();
  const documentStub = Object.assign(new EventTarget(), {
    pointerLockElement: null,
    hidden: false,
    hasFocus: () => true,
    getElementById(id: string) {
      if (!elements.has(id)) elements.set(id, new Element());
      return elements.get(id)!;
    },
    body: { classList: { add() {}, remove() {} } },
  });
  const globals = {
    document: documentStub,
    window: new EventTarget(),
    matchMedia: () => ({ matches: true }),
  };
  const originals = Object.getOwnPropertyDescriptors(globalThis);
  for (const [key, value] of Object.entries(globals))
    Object.defineProperty(globalThis, key, { value, configurable: true });
  try {
    const scene = new T.Scene(),
      camera = new T.PerspectiveCamera(65, 1, 0.075, 200);
    camera.position.set(0, 1.7, 2);
    camera.lookAt(0, 0.09, -2);
    camera.updateMatrixWorld();
    const blueprint = parseBlueprint({
      version: 1,
      catalogVersion: 1,
      seed: 1,
      name: "木凳",
      parts: [
        {
          id: "slab",
          type: "plank",
          size: [0.6, 0.4, 0.5],
          position: [0, 0, 0],
        },
      ],
    });
    const requests: Array<(v: Volume[]) => void> = [],
      saved: number[] = [];
    const view = scenePlacement(
      {
        scene,
        camera,
        canvas: new Element() as unknown as HTMLCanvasElement,
        player: { x: 0, y: 0.09, z: 2 },
        query: () => ({ complete: true, solids: [] }),
        rotate() {},
        clearMovement() {},
        refreshCamera() {},
      },
      async (p) => {
        saved.push(p.id);
      },
      () => new Promise((resolve) => requests.push(resolve)),
    );
    const equip = (id: number) => view.start({ id, blueprint, state: "草案" });
    const area = {
      minX: -10,
      minY: 0.09,
      minZ: -10,
      maxX: 10,
      maxY: 2,
      maxZ: 10,
    };
    equip(1);
    view.command("Escape");
    equip(2);
    requests[0]([area]);
    await Promise.resolve();
    view.command("Enter");
    assert.deepEqual(saved, []);
    assert.equal(view.active(), 2);
    requests[1]([]);
    await Promise.resolve();
    view.command("Enter");
    assert.deepEqual(saved, []);
    view.cancel();
    assert.equal(scene.children.length, 0);
    equip(3);
    requests[2]([area]);
    await Promise.resolve();
    view.command("Enter");
    view.command("Enter");
    await Promise.resolve();
    assert.deepEqual(saved, [3]);
    assert.equal(view.active(), undefined);
    assert.equal(scene.children.length, 0);
  } finally {
    for (const key of Object.keys(globals)) {
      if (originals[key])
        Object.defineProperty(globalThis, key, originals[key]);
      else Reflect.deleteProperty(globalThis, key);
    }
  }
});
