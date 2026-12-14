import { gateLeaf } from "./gate-mesh.ts";
import { originalGate, type GateStyle } from "./gate-style.ts";
import * as T from "three";
import { courtyardPieces, doorZ, type Door } from "./courtyard-plan.ts";
export { doorZ, type Door } from "./courtyard-plan.ts";
type Collider = [number, number, number, number, number, number];
const box = new T.BoxGeometry(1, 1, 1),
  cylinder = new T.CylinderGeometry(1, 1, 1, 10);
const cache = new Map<string, T.MeshLambertMaterial>();
const mat = (c: string) => {
  let m = cache.get(c);
  if (!m) {
    m = new T.MeshLambertMaterial({ color: c });
    cache.set(c, m);
  }
  return m;
};
export function courtyard(
  p: { x: number; z: number },
  id: number,
  opened: { gate: boolean; hall: boolean },
  style: GateStyle = originalGate,
) {
  const group = new T.Group();
  group.position.set(p.x, 0.09, p.z);
  group.userData = { asset: `home:${id}`, display: "庭院住宅" };
  const batches = new Map<string, T.Matrix4[]>(),
    collisions: Collider[] = [];
  const wood = "#6f4a31";
  function piece(
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    color: string,
    solid = false,
    pitch = 0,
    round = false,
  ) {
    const key = color + (round ? "r" : "b");
    const list = batches.get(key) ?? [];
    if (!batches.has(key)) batches.set(key, list);
    const m = new T.Matrix4().compose(
      new T.Vector3(x, y + h / 2, z),
      new T.Quaternion().setFromEuler(new T.Euler(pitch, 0, 0)),
      new T.Vector3(w, h, d),
    );
    list.push(m);
    if (solid) collisions.push([x, z, w / 2, d / 2, y, y + h]);
  }
  courtyardPieces(piece);
  for (const [k, matrices] of batches) {
    const mesh = new T.InstancedMesh(
      k.endsWith("r") ? cylinder : box,
      mat(k.slice(0, -1)),
      matrices.length,
    );
    matrices.forEach((m, i) => mesh.setMatrixAt(i, m));
    group.add(mesh);
  }
  function makeDoor(key: Door) {
    const z = doorZ[key],
      width = key === "gate" ? 1.18 : 0.91,
      height = key === "gate" ? 2.06 : 2.2;
    const leaves = [-1, 1].map((side) => {
      const hinge = new T.Group();
      hinge.position.set(side * width, 0, z);
      const slat = (
        x: number,
        y: number,
        dz: number,
        w: number,
        h: number,
        d: number,
        c: string,
      ) => {
        const o = new T.Mesh(box, mat(c));
        o.position.set(-side * x, y, dz);
        o.scale.set(w, h, d);
        hinge.add(o);
      };
      if (key === "gate") {
        hinge.userData = { asset: `home:${id}:gate`, display: "院落大门" };
        hinge.add(gateLeaf(side, style ?? originalGate));
        group.add(hinge);
        return { hinge, side };
      }
      for (let i = 0; i < 5; i++)
        slat(
          ((i + 0.5) * width) / 5,
          height / 2,
          0,
          width / 5 - 0.012,
          height,
          0.09,
          i % 2 ? "#785239" : "#825a3b",
        );
      for (const y of [0.24, height * 0.76])
        slat(width / 2, y, 0.065, width * 0.95, 0.12, 0.06, wood);
      slat(width * 0.79, height * 0.49, 0.09, 0.07, 0.14, 0.07, "#343b34");
      group.add(hinge);
      return { hinge, side };
    });
    let amount = opened[key] ? 1 : 0;
    function pose() {
      leaves.forEach(
        ({ hinge, side }) => (hinge.rotation.y = -side * amount * 1.53),
      );
    }
    pose();
    return {
      update(dt: number) {
        const target = Number(opened[key]);
        amount +=
          Math.sign(target - amount) *
          Math.min(Math.abs(target - amount), dt * 3.1);
        pose();
      },
      blocks(x: number, zp: number) {
        return leaves.some(({ side, hinge }) => {
          const dx = x - side * width,
            dz = zp - z,
            c = Math.cos(hinge.rotation.y),
            s = Math.sin(hinge.rotation.y),
            along = (dx * c - dz * s) * -side,
            across = dx * s + dz * c;
          return (
            along >= -0.28 && along <= width + 0.28 && Math.abs(across) < 0.34
          );
        });
      },
    };
  }
  const gates = [makeDoor("gate"), makeDoor("hall")];
  return {
    group,
    opened,
    update: (dt: number) => gates.forEach((g) => g.update(dt)),
    blocks(x: number, z: number, y: number) {
      x -= p.x;
      z -= p.z;
      if (Math.abs(x) > 8 || z < -4 || z > 15.5) return false;
      return (
        collisions.some(
          ([a, b, w, d, low, top]) =>
            y + 0.08 < top + 0.09 &&
            y + 1.7 > low + 0.09 &&
            Math.hypot(
              Math.max(0, Math.abs(x - a) - w),
              Math.max(0, Math.abs(z - b) - d),
            ) < 0.31,
        ) || gates.some((g) => g.blocks(x, z))
      );
    },
    dispose() {
      group.removeFromParent();
      group.traverse((o) => {
        if (o instanceof T.InstancedMesh) o.dispose();
      });
    },
  };
}
