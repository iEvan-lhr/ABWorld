import { MeshoptSimplifier } from "three/addons/libs/meshopt_simplifier.module.js";

// Offline only. Keep the eyes and lip seam anchored while simplifying each UV island.
const chunks = [];
for await (const part of process.stdin) chunks.push(part);
const { positions, uv, layers, triangles } = JSON.parse(Buffer.concat(chunks));
const locked = Uint8Array.from(layers, ([layer], i) => {
  const [x, y, z] = positions[i];
  return Number(
    layer === 1 ||
      (layer === 2 &&
        z > 12 &&
        ((Math.abs(Math.abs(x) - 3.2) < 1.7 && Math.abs(y - 166.71) < 0.42) ||
          (Math.abs(x) < 2.7 && Math.abs(y - 159.85) < 0.23))),
  );
});
await MeshoptSimplifier.ready;
const [indices] = MeshoptSimplifier.simplifyWithAttributes(
  Uint32Array.from(triangles),
  Float32Array.from(positions.flat()),
  3,
  Float32Array.from(uv.flat()),
  2,
  [0.12, 0.12],
  locked,
  3 * Math.floor((triangles.length * 0.32) / 3),
  0.025,
  ["LockBorder"],
);
process.stdout.write(JSON.stringify(Array.from(indices)));
