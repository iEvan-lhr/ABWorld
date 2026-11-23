export const faceTraits = {
  width: "脸宽",
  jaw: "下颌宽度",
  chin: "下巴长度",
  eyes: "眼距",
  eyeSize: "眼睛大小",
  eyeTilt: "眼尾倾角",
  brow: "眉骨高度",
  nose: "鼻梁高度",
  noseWidth: "鼻翼宽度",
  mouth: "嘴唇宽度",
  lip: "唇形厚度",
  cheek: "颧骨宽度",
} as const;
export const looks = {
  gender: ["男", "女"],
  hair: ["短束发", "高髻", "双髻", "垂髻"],
  outfit: ["交领常服", "宽袖长袍", "束腰短褶"],
  eyeShape: ["自然眼", "杏眼", "细长眼"],
  noseShape: ["自然鼻", "直鼻", "圆鼻"],
  mouthShape: ["自然唇", "弓形唇", "丰唇"],
} as const;
export type Trait = keyof typeof faceTraits;
export type Choice = keyof typeof looks;
export type FaceStyle = { version: 1; skin: number; robe: number } & Record<
  Trait | Choice,
  number
>;
export const baseFace: FaceStyle = {
  version: 1,
  width: 0,
  jaw: 0,
  eyes: 0,
  nose: 0,
  chin: 0,
  eyeSize: 0,
  eyeTilt: 0,
  brow: 0,
  noseWidth: 0,
  mouth: 0,
  lip: 0,
  cheek: 0,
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
        k === "skin" ? 4 : k === "robe" ? 5 : looks[k as Choice].length - 1;
      if (!Number.isInteger(n) || n < 0 || n > max)
        throw Error("模型返回了无效的外观选项");
    }
    out[k] = n;
    count++;
  }
  if (!count) throw Error("模型没有返回可用的外观参数");
  return out;
}
