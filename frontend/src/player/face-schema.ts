import { hairStyles, outfits, fabricDyes } from "./wardrobe.ts";
import catalog from "../../../backend/character/portrait-v1.json" with { type: "json" };
export type Region = keyof typeof catalog.regions;
type KeysOfUnion<T> = T extends unknown ? keyof T : never;
export type Trait = KeysOfUnion<(typeof catalog.regions)[Region]>;
interface Channel {
  label: string;
  reach: number;
  neutral: number;
  material?: boolean;
  target?: { stem: string; negative: string; positive: string; gain: number };
}
export const channels = Object.assign(
  {},
  ...Object.values(catalog.regions),
) as Record<Trait, Channel>;
export const traitKeys = Object.keys(channels) as Trait[];
export const faceTraits = Object.fromEntries(
  traitKeys.map((key) => [key, channels[key].label]),
) as Record<Trait, string>;
export const sculptRegions = Object.fromEntries(
  Object.entries(catalog.regions).map(([region, group]) => [
    region,
    Object.keys(group),
  ]),
) as Record<Region, Trait[]>;
export const morphVersion = catalog.morphVersion;
export const materialTraits = new Set<Trait>(
  traitKeys.filter((key) => channels[key].material),
);
export const shapeChoices = catalog.shapeChoices;
export type ShapeChoice = keyof typeof shapeChoices;
export const looks = {
  gender: ["男", "女"],
  hair: hairStyles.map((style) => style.name),
  outfit: outfits.map((style) => style.name),
  eyeShape: shapeChoices.eyeShape.map((s) => s.name),
  noseShape: shapeChoices.noseShape.map((s) => s.name),
  mouthShape: shapeChoices.mouthShape.map((s) => s.name),
} as const;
export type Choice = keyof typeof looks;
export type FaceStyle = { version: 1; skin: number; robe: number } & Record<
  Trait | Choice,
  number
>;
const shapeKeys = Object.keys(shapeChoices) as ShapeChoice[];
/** Combined offsets for a preset, shared by the mesh and natural generation budget. */
export function shapeWeights(face: FaceStyle): Partial<Record<Trait, number>> {
  const weights: Partial<Record<Trait, number>> = {};
  for (const group of shapeKeys) {
    for (const [key, offset] of Object.entries(
      shapeChoices[group][face[group]].weights,
    ) as [Trait, number][]) {
      weights[key] = (weights[key] ?? 0) + offset;
    }
  }
  return weights;
}
export const baseFace: FaceStyle = {
  ...(Object.fromEntries(traitKeys.map((key) => [key, 0])) as Record<
    Trait,
    number
  >),
  version: 1,
  gender: 0,
  hair: 0,
  outfit: 0,
  eyeShape: 0,
  noseShape: 0,
  mouthShape: 0,
  skin: 2,
  robe: 0,
};
export function readGeneratedFace(raw: unknown, current: FaceStyle) {
  if (!raw || typeof raw !== "object" || Array.isArray(raw))
    throw Error("模型没有返回角色参数");
  const input = raw as Record<string, unknown>,
    out = { ...current };
  let count = 0;
  for (const k of Object.keys(baseFace) as (keyof FaceStyle)[]) {
    if (k === "version" || !(k in input)) continue;
    const n = input[k];
    if (typeof n !== "number" || !Number.isFinite(n))
      throw Error("模型返回了无效的外观数值");
    if (k in faceTraits) {
      if (n < -1 || n > 1) throw Error("模型的五官参数超出范围");
    } else {
      const max =
        k === "skin"
          ? catalog.choiceMax.skin
          : k === "robe"
            ? fabricDyes.length - 1
            : looks[k as Choice].length - 1;
      if (!Number.isInteger(n) || n < 0 || n > max)
        throw Error("模型返回了无效的外观选项");
    }
    out[k] = n;
    count++;
  }
  if (!count) throw Error("模型没有返回可用的外观参数");
  return out;
}

export const sculptPresets = {
  清瘦长脸: {
    width: -0.4,
    faceLength: 0.85,
    cheekVolume: -0.58,
    cheek: 0.35,
    jaw: -0.45,
    chin: 0.42,
    chinWidth: -0.48,
    eyeShape: 2,
    eyeTilt: 0.24,
    nose: 0.48,
    tipDepth: 0.32,
    lip: -0.25,
  },
  柔和圆脸: {
    width: 0.5,
    faceLength: -0.6,
    cheekVolume: 0.75,
    jawAngle: 0.4,
    chin: -0.44,
    eyeShape: 1,
    eyeSize: 0.36,
    browDepth: -0.25,
    noseWidth: 0.35,
    tipRotation: 0.4,
    lip: 0.35,
    corner: 0.22,
  },
  方颌深目: {
    width: 0.28,
    jaw: 0.88,
    jawAngle: -0.55,
    jawDepth: 0.42,
    chinWidth: 0.72,
    socket: 0.7,
    browDepth: 0.7,
    browArch: -0.36,
    nose: 0.55,
    bridgeWidth: 0.26,
    mouth: 0.48,
  },
  高颧窄颏: {
    cheek: 0.85,
    cheekHeight: 0.62,
    cheekVolume: -0.35,
    jaw: -0.42,
    chinWidth: -0.72,
    chinDepth: 0.48,
    eyeTilt: 0.55,
    browArch: 0.58,
    noseLength: 0.34,
    tipRotation: -0.38,
    cupid: 0.54,
  },
} as const satisfies Record<string, Partial<FaceStyle>>;
