import * as T from "three";
import { robes, type FaceStyle } from "./face.ts";
const ball = new T.SphereGeometry(1, 28, 20),
  strand = new T.TorusGeometry(1, 0.055, 8, 36);
const materials = new Map<string, T.MeshLambertMaterial>();
export function adornments(f: FaceStyle, head: T.Object3D, body: T.Object3D) {
  const hair = new T.Group(),
    dress = new T.Group();
  head.add(hair);
  body.add(dress);
  const mat = (c: string) => {
    if (!materials.has(c))
      materials.set(c, new T.MeshLambertMaterial({ color: c }));
    return materials.get(c)!;
  };
  function piece(
    group: T.Group,
    x: number,
    y: number,
    z: number,
    a: number,
    b: number,
    c: number,
    color: string,
    loop = false,
  ) {
    const m = new T.Mesh(loop ? strand : ball, mat(color));
    m.scale.set(a, b, c);
    m.position.set(x, y, z);
    group.add(m);
    return m;
  }
  function bun(x: number, y: number, z: number, r: number) {
    piece(hair, x, y, z, r, r * 0.9, r * 0.85, "#352d27");
    for (let i = 0; i < 4; i++) {
      const m = piece(
        hair,
        x,
        y + (i - 1.5) * r * 0.24,
        z,
        r * (0.92 - Math.abs(i - 1.5) * 0.12),
        r * 0.8,
        r * 0.71,
        "#443930",
        true,
      );
      m.rotation.x = Math.PI * 0.46;
    }
    piece(hair, x, y - r * 0.75, z, r * 0.78, 0.56, r * 0.73, "#907653");
  }
  if (f.hair === 1) bun(0, 181.3, 1, 4.7);
  if (f.hair === 2) {
    bun(-6.1, 175.6, -1.1, 3.9);
    bun(6.1, 175.6, -1.1, 3.9);
  }
  if (f.hair === 3) {
    piece(hair, 0, 166, -4, 7.5, 11, 4.3, "#392e28");
    bun(0, 154.5, -5, 5);
    piece(hair, 0, 149, -6, 3.5, 6, 3, "#40342c");
  }
  if (f.outfit) {
    const belt = piece(
      dress,
      0,
      101,
      1.5,
      16.2,
      f.outfit === 1 ? 2.2 : 3.3,
      10.9,
      f.outfit === 1 ? "#a18861" : "#4c3930",
    );
    belt.rotation.z = 0.025;
    const sash = piece(dress, 5, 93, 10.4, 2, 8.4, 1.3, robes[f.robe]);
    sash.rotation.z = -0.2;
  }
  return () => {
    hair.removeFromParent();
    dress.removeFromParent();
  };
}
