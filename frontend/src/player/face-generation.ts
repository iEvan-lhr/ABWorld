import { fabricDyes } from "./wardrobe.ts";
import {
  baseFace,
  channels,
  shapeWeights,
  traitKeys,
  looks,
  readGeneratedFace,
  sculptPresets,
  type Choice,
  type FaceStyle,
  type Trait,
} from "./face-schema.ts";

const traits = traitKeys;
export const relaxedFace: FaceStyle = {
  ...baseFace,
  ...Object.fromEntries(traits.map((k) => [k, channels[k].neutral])),
};
const reach = Object.fromEntries(
  traits.map((k) => [k, channels[k].reach]),
) as Record<Trait, number>;

// Each set of sliders displaces overlapping vertices. Limit their combined effect
// without preventing a single feature, e.g. a strong jaw, from being distinctive.
const coupled: readonly (readonly Trait[])[] = [
  ["width", "jaw", "cheek", "cheekVolume", "chinWidth"],
  ["chin", "faceLength", "jawAngle", "chinDepth", "jawDepth"],
  ["eyeSize", "eyeOpening", "socket", "eyeTilt", "browArch", "browDepth"],
  ["nose", "bridgeWidth", "noseWidth", "noseLength", "tipDepth", "tipRotation"],
  [
    "lip",
    "upperLip",
    "lowerLip",
    "cupid",
    "corner",
    "mouthDepth",
    "mouthHeight",
  ],
];
function naturalCenters(face: FaceStyle) {
  const offsets = shapeWeights(face);
  return Object.fromEntries(
    traits.map((key) => [key, relaxedFace[key] - 0.5 * (offsets[key] ?? 0)]),
  ) as Record<Trait, number>;
}

export function harmonizeFace(
  face: FaceStyle,
  adjustable: readonly Trait[] = traits,
): FaceStyle {
  const result = { ...face };
  const centers = naturalCenters(face);
  const touched = new Set(adjustable);
  for (const key of touched) {
    const mid = centers[key];
    result[key] = Math.max(
      mid - reach[key],
      Math.min(mid + reach[key], face[key]),
    );
  }
  for (const group of coupled) {
    let fixed = 0,
      changing = 0;
    for (const key of group) {
      const displacement = ((result[key] - centers[key]) / reach[key]) ** 2;
      if (touched.has(key)) changing += displacement;
      else fixed += displacement;
    }
    // A previously hand-sculpted extreme should still allow a modest local edit.
    const remaining = Math.max(0.5 ** 2, 1.55 ** 2 - fixed);
    if (changing <= remaining) continue;
    const scale = Math.sqrt(remaining / changing);
    for (const key of group) {
      if (!touched.has(key)) continue;
      const mid = centers[key];
      result[key] = mid + (result[key] - mid) * scale;
    }
  }
  return result;
}

export function naturalSuggestion(raw: unknown, current: FaceStyle) {
  const proposal = readGeneratedFace(raw, current);
  if ((raw as Record<string, unknown>).scope === "portrait")
    return harmonizeFace(proposal);
  const affected = new Set(
    traits.filter((key) => proposal[key] !== current[key]),
  );
  const before = shapeWeights(current),
    after = shapeWeights(proposal);
  for (const key of traits) if (before[key] !== after[key]) affected.add(key);
  return harmonizeFace(proposal, [...affected]);
}

export function presetAppearance(
  preset: Partial<FaceStyle>,
  current: FaceStyle,
) {
  return harmonizeFace({
    ...relaxedFace,
    ...preset,
    skin: current.skin,
    robe: current.robe,
    gender: current.gender,
    hair: current.hair,
    outfit: current.outfit,
  });
}

export function randomAppearance(
  random: () => number = Math.random,
): FaceStyle {
  const templates = Object.values(sculptPresets) as Partial<FaceStyle>[];
  const index = Math.floor(random() * templates.length);
  const primary = templates[index];
  const other =
    templates[
      (index + 1 + Math.floor(random() * (templates.length - 1))) %
        templates.length
    ];
  const mix = 0.06 + random() * 0.28,
    strength = 0.5 + random() * 0.38;
  const draft = { ...relaxedFace };
  for (const key of Object.keys(looks) as Choice[]) {
    draft[key] = Math.floor(random() * looks[key].length);
  }
  draft.skin = Math.floor(random() * 5);
  draft.robe = Math.floor(random() * fabricDyes.length);
  const centers = naturalCenters(draft);
  for (const key of traits) {
    const anatomy = (1 - mix) * (primary[key] ?? 0) + mix * (other[key] ?? 0);
    const variation = (random() - random()) * reach[key] * 0.56;
    draft[key] = centers[key] + anatomy * strength + variation;
  }
  return harmonizeFace(draft);
}
