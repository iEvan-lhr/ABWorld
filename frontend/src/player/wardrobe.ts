import wardrobe from "../../../backend/character/wardrobe-v1.json" with { type: "json" };

// Saved accounts store indices. Append new entries after the existing styles.
export const hairStyles = wardrobe.hairStyles;
export const ensembles = wardrobe.ensembles;
export const fabricDyes = wardrobe.fabricDyes;
export const outfits = wardrobe.outfits as readonly Outfit[];

type Cut = "straight" | "pleated" | "split" | "wrap";
type Layer =
  | "plain"
  | "stole"
  | "cape"
  | "apron"
  | "vest"
  | "scarf"
  | "mantle"
  | "panel";
export interface Outfit {
  name: string;
  cut: Cut;
  layer: Layer;
  waist: number;
  hem: number;
  spread: number;
  sleeve: number;
  pleats: number;
  braid: string;
  edging: string;
}
