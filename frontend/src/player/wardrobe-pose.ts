import * as T from "three";
import { outfits } from "./wardrobe.ts";

const turn = new T.Quaternion();
const axis = new T.Vector3(0, 0, 1);
// The base clip holds the hands at the hips. Rotate the whole arm chain about the
// shoulder just enough to clear the silhouette of the selected robe.
export function fitArmPose(bones: T.Bone[], outfit: number, amount: number) {
  const cut = outfits[outfit];
  const angle =
    (0.062 + 0.045 * Math.max(0, cut.sleeve) + 0.0026 * (cut.spread - 18)) *
    amount;
  for (const side of [-1, 1]) {
    turn.setFromAxisAngle(axis, side * angle);
    const shoulder = side * 17;
    const start = side > 0 ? 2 : 8;
    for (let i = start; i < start + 3; i++) {
      const bone = bones[i];
      bone.position.x -= shoulder;
      bone.position.y -= 144;
      bone.position.applyQuaternion(turn);
      bone.position.x += shoulder;
      bone.position.y += 144;
      bone.quaternion.premultiply(turn);
    }
  }
}
