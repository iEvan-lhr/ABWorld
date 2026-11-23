import * as T from "three";
export interface FaceStyle {
  version: 1;
  width: number;
  jaw: number;
  eyes: number;
  nose: number;
  chin: number;
  skin: number;
  robe: number;
}
export const baseFace: FaceStyle = {
  version: 1,
  width: 0,
  jaw: 0,
  eyes: 0,
  nose: 0,
  chin: 0,
  skin: 2,
  robe: 0,
};
export const skins = ["#efd1b7", "#dfb99c", "#cba382", "#b38a69", "#987151"];
export const robes = [
  "#687e79",
  "#57728c",
  "#975950",
  "#887346",
  "#6f6383",
  "#505452",
];
export let myFace = { ...baseFace };
export function rememberFace(v: FaceStyle) {
  myFace = { ...v };
}
export function shapeFace(
  g: T.BufferGeometry,
  source: T.BufferAttribute,
  f: FaceStyle,
) {
  const pos = g.getAttribute("position") as T.BufferAttribute;
  const joints = g.getAttribute("skinIndex"),
    weights = g.getAttribute("skinWeight");
  const bell = (v: number, c: number, s: number) =>
    Math.exp(-(((v - c) / s) ** 2));
  for (let i = 0; i < pos.count; i++) {
    const x = source.getX(i),
      y = source.getY(i),
      z = source.getZ(i);
    if (y < 151 || y > 181) continue;
    const t = joints ? (joints.getX(i) === 1 ? weights.getX(i) : 0) : 1;
    if (!t) continue;
    const front = T.MathUtils.smoothstep(z, 0, 9);
    const jaw = bell(y, 158, 5),
      eye = bell(y, 165.7, 2.4) * bell(Math.abs(x), 3.6, 2.4) * front;
    const nose = bell(y, 162.4, 3.5) * bell(x, 0, 2.2) * front;
    pos.setXYZ(
      i,
      x +
        t *
          (x * f.width * 0.15 +
            x * jaw * f.jaw * 0.23 +
            Math.sign(x) * eye * f.eyes * 1.45),
      y - t * f.chin * bell(y, 155.7, 2.8) * front * 1.8,
      z + t * nose * f.nose * 2.5,
    );
  }
  pos.needsUpdate = true;
  g.computeVertexNormals();
  g.computeBoundingSphere();
}
