import type { Home } from "./rules.ts";
export interface StreetHome extends Home {
  street: "old" | "underway" | "ready" | "occupied";
  sponsor?: string;
  canRepair: boolean;
}
export const streetLabel = (h: StreetHome) =>
  h.street === "ready"
    ? "已修缮 · 待入住"
    : h.street === "occupied"
      ? "有人居住"
      : h.roof
        ? "檐廊已修 · 待整院落"
        : h.street === "underway"
          ? "檐廊修缮中"
          : "待修旧宅";
