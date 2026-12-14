import { fabricDyes } from "./wardrobe.ts";
import { baseFace, type FaceStyle } from "./face-schema.ts";
export { baseFace, type FaceStyle };
export const skins = ["#efd1b7", "#dfb99c", "#cba382", "#b38a69", "#987151"];
export const robes = fabricDyes.map((d) => d.hex);
export let myFace = { ...baseFace };
export function rememberFace(v: FaceStyle) {
  myFace = { ...baseFace, ...v };
}
