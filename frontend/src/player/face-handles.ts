import { type Trait, type sculptRegions } from "./face-schema.ts";

// A bound-pose hit stays attached to the same feature after a large edit.
export function facialHandle(
  x: number,
  y: number,
  z: number,
  profile: boolean,
):
  | { region: keyof typeof sculptRegions; horizontal: Trait; upward: Trait }
  | undefined {
  const side = Math.abs(x);
  if (y < 151 || y > 175) return;
  if (side > 7.5 && z < 6 && y > 159 && y < 169)
    return { region: "耳部", horizontal: "earFlare", upward: "earLength" };
  if (z < 3) return;
  if (y > 171.9 && side < 6.4)
    return { region: "发际", horizontal: "hairPeak", upward: "hairline" };
  if (y > 170.4)
    return {
      region: "骨相",
      horizontal: profile ? "foreheadSlope" : "temple",
      upward: "faceLength",
    };
  if (side > 1.5 && y >= 167.9)
    return {
      region: "眉眼",
      horizontal: profile ? "browDepth" : "browArch",
      upward: "brow",
    };
  if (side > 1.65 && y > 165 && side < 6.4)
    return {
      region: "眉眼",
      horizontal: profile ? "socket" : "eyes",
      upward: "eyeHeight",
    };
  if (side < 2.6 && y > 161.35)
    return {
      region: "鼻部",
      horizontal: profile ? "tipDepth" : "noseWidth",
      upward: "tipRotation",
    };
  if (side < 3.7 && y > 158.1 && y <= 161.35)
    return {
      region: "口唇",
      horizontal: profile ? "mouthDepth" : "mouth",
      upward: "mouthHeight",
    };
  if (y <= 158.1 && side < 4.3)
    return {
      region: "下颌",
      horizontal: profile ? "chinDepth" : "chinWidth",
      upward: "chin",
    };
  if (y < 161)
    return {
      region: "下颌",
      horizontal: profile ? "jawDepth" : "jaw",
      upward: "jawAngle",
    };
  return {
    region: "骨相",
    horizontal: profile ? "cheekVolume" : "cheek",
    upward: "cheekHeight",
  };
}
