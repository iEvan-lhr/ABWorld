import * as T from "three";
import { baseFace, type FaceStyle } from "./face-schema.ts";
export { baseFace, type FaceStyle };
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
  myFace = { ...baseFace, ...v };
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
    if (y < 151) {
      const frame =
        f.gender === 1
          ? -0.095 * bell(y, 139, 19) + 0.095 * bell(y, 91, 17)
          : 0;
      const cloth =
        f.outfit === 1
          ? 0.19 * bell(y, 85, 24) +
            0.12 * bell(Math.abs(x), 38, 17) * bell(y, 132, 20)
          : f.outfit === 2
            ? -0.12 * bell(y, 98, 19)
            : 0;
      pos.setXYZ(i, x * (1 + frame + cloth), y, z * (1 + 0.65 * cloth));
      continue;
    }
    if (y > 181) continue;
    const t = joints ? (joints.getX(i) === 1 ? weights.getX(i) : 0) : 1;
    if (!t) continue;
    const front = T.MathUtils.smoothstep(z, 0, 9);
    const jaw = bell(y, 158, 5),
      eye = bell(y, 165.7, 2.4) * bell(Math.abs(x), 3.6, 2.4) * front;
    const nose = bell(y, 162.4, 3.5) * bell(x, 0, 2.2) * front;
    const soft = f.gender === 1 ? 1 : 0;
    const eyeRegion = bell(y, 165.5, 2.6) * bell(Math.abs(x), 4, 3.2) * front;
    const eWide = f.eyeShape === 2 ? 0.22 : f.eyeShape === 1 ? 0.06 : 0,
      eOpen = f.eyeShape === 1 ? 0.32 : f.eyeShape === 2 ? -0.29 : 0;
    const noseZone = bell(y, 161.8, 2.4) * bell(x, 0, 3.0) * front,
      lipZone = bell(y, 158.1, 1.8) * bell(x, 0, 4.2) * front;
    const lipFull = f.lip + (f.mouthShape === 2 ? 0.65 : 0);
    const dx =
      x * (f.width * 0.15 - soft * 0.035) +
      x * jaw * (f.jaw * 0.23 - soft * 0.06) +
      Math.sign(x) * eye * f.eyes * 1.45 +
      (x - Math.sign(x) * 3.8) * eyeRegion * (f.eyeSize * 0.38 + eWide) +
      x * noseZone * (f.noseWidth * 0.5 + (f.noseShape === 2 ? 0.28 : 0)) +
      x * lipZone * f.mouth * 0.42 +
      Math.sign(x) *
        bell(y, 162.8, 3) *
        bell(Math.abs(x), 6, 2.5) *
        f.cheek *
        1.4;
    const dy =
      -f.chin * bell(y, 155.7, 2.8) * front * 1.8 +
      eyeRegion *
        ((y - 165.5) * (f.eyeSize * 0.65 + eOpen) +
          (Math.abs(x) - 3.8) * f.eyeTilt * 0.33) +
      bell(y, 168.1, 1.25) * front * bell(Math.abs(x), 4, 3.2) * f.brow * 1.1 +
      lipZone *
        ((y - 158.1) * lipFull * 0.7 +
          (f.mouthShape === 1 ? 0.5 * Math.cos(x * 1.6) : 0));
    pos.setXYZ(
      i,
      x + t * dx,
      y + t * dy,
      z +
        t *
          (nose * f.nose * 2.5 +
            noseZone * (f.noseShape === 2 ? 0.9 : 0) +
            (f.noseShape === 1
              ? 1.1 * bell(x, 0, 1.4) * bell(y, 164, 3) * front
              : 0) +
            lipZone * lipFull * 0.75),
    );
  }
  pos.needsUpdate = true;
  g.computeVertexNormals();
  g.computeBoundingSphere();
}
