import * as T from "three";
import { primitiveGeometry } from "../workshop/geometry.ts";
import { colors, layout } from "../workshop/blueprint.ts";
import { primitivePieces } from "../workshop/pieces.ts";
import type { HousePiece } from "./courtyard-plan.ts";
import { furnishings, type HousePlot } from "./furnishings.ts";
import { vacantStructure, noticeAt } from "./vacant-plan.ts";
import { streetLabel, type StreetHome } from "./street-types.ts";

const material = new T.MeshLambertMaterial({ color: 0xffffff });
const plaqueFace = new T.PlaneGeometry(1.13, 0.44);
function signFace(home: StreetHome) {
  const canvas = document.createElement("canvas");
  canvas.width = 384;
  canvas.height = 150;
  const pen = canvas.getContext("2d")!;
  pen.fillStyle = "#503e2d";
  pen.fillRect(0, 0, 384, 150);
  pen.strokeStyle = "#b79867";
  pen.lineWidth = 3;
  pen.strokeRect(6, 6, 372, 138);
  pen.textAlign = "center";
  pen.fillStyle = "#fae7ba";
  pen.font = "bold 48px SimSun,serif";
  pen.fillText(`${home.id + 1} 號院`, 192, 69);
  pen.font = "30px SimSun,serif";
  pen.fillText(streetLabel(home), 192, 120, 352);
  const tex = new T.CanvasTexture(canvas);
  tex.colorSpace = T.SRGBColorSpace;
  const mat = new T.MeshLambertMaterial({ map: tex });
  const mesh = new T.Mesh(plaqueFace, mat);
  mesh.position.set(noticeAt.x, noticeAt.y, noticeAt.z + 0.091);
  return {
    mesh,
    dispose() {
      tex.dispose();
      mat.dispose();
    },
  };
}
/** Static vacant houses share geometry and use instance colours for plaster, timber and tiles. */
export function vacantModel(h: StreetHome, p: HousePlot) {
  const group = new T.Group();
  group.position.set(p.x, 0.09, p.z);
  group.name = `street:${h.id}`;
  group.userData.street = h.street;
  const batches = [[], []] as { matrix: T.Matrix4; color: T.Color }[][];
  const collision: number[][] = [];
  const piece: HousePiece = (
    x,
    y,
    z,
    w,
    height,
    d,
    color,
    solid = false,
    pitch = 0,
    jar = false,
  ) => {
    const quaternion = new T.Quaternion().setFromAxisAngle(
      new T.Vector3(1, 0, 0),
      pitch,
    );
    batches[Number(jar)].push({
      matrix: new T.Matrix4().compose(
        new T.Vector3(x, y + (jar ? 0 : height / 2), z),
        quaternion,
        new T.Vector3(w, height, d),
      ),
      color: new T.Color(color),
    });
    if (solid) collision.push([x, y, z, w / 2, height, d / 2]);
  };
  vacantStructure(h, piece);
  const decor = furnishings(h, p);
  for (const part of layout(decor.blueprint))
    primitivePieces(part, (dx, dy, dz, w, height, d, linen, jar) =>
      piece(
        part.at[0] + dx + decor.x - p.x,
        part.at[1] + dy,
        part.at[2] + dz + decor.z - p.z,
        w,
        height,
        d,
        colors[
          linen
            ? "linen"
            : (part.material ?? (jar ? "red_clay" : "weathered_wood"))
        ],
        true,
        0,
        jar,
      ),
    );
  const meshes = batches.flatMap((batch, i) => {
    if (!batch.length) return [];
    const mesh = new T.InstancedMesh(
      i ? primitiveGeometry.jar : primitiveGeometry.box,
      material,
      batch.length,
    );
    batch.forEach((v, n) => {
      mesh.setMatrixAt(n, v.matrix);
      mesh.setColorAt(n, v.color);
    });
    group.add(mesh);
    return [mesh];
  });
  const sign = signFace(h);
  group.add(sign.mesh);
  return {
    group,
    blocks(x: number, z: number, y: number) {
      x -= p.x;
      z -= p.z;
      if (Math.abs(x) > 8 || z < -4 || z > 15.5) return false;
      return collision.some(
        ([cx, low, cz, halfX, height, halfZ]) =>
          y + 0.08 < 0.09 + low + height &&
          y + 1.7 > 0.09 + low &&
          Math.hypot(
            Math.max(0, Math.abs(x - cx) - halfX),
            Math.max(0, Math.abs(z - cz) - halfZ),
          ) < 0.31,
      );
    },
    dispose() {
      sign.dispose();
      meshes.forEach((m) => m.dispose());
      group.removeFromParent();
    },
  };
}
