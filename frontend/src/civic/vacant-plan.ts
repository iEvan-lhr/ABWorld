import { courtyardPieces, doorZ, type HousePiece } from "./courtyard-plan.ts";
import type { StreetHome } from "./street-types.ts";
export const noticeAt = { x: 2.58, y: 1.52, z: 14.25 };
export function vacantStructure(h: StreetHome, piece: HousePiece) {
  courtyardPieces(piece, h);
  for (const [door, z] of Object.entries(doorZ)) {
    const width = door === "gate" ? 1.18 : 0.91,
      height = door === "gate" ? 2.06 : 2.2;
    const open = door === "gate";
    for (const side of [-1, 1])
      for (let i = 0; i < 6; i++) {
        const n = ((i + 0.5) * width) / 6;
        const shortened =
          !h.roof && door === "gate" && (i + h.id) % 5 === 0 ? 0.2 : 0;
        piece(
          open ? side * width : side * (width - n),
          0,
          open ? z - n : z,
          open ? 0.1 : width / 6 - 0.008,
          height - shortened,
          open ? width / 6 - 0.008 : 0.1,
          (h.roof ? ["#795239", "#80583b"] : ["#80735b", "#776952"])[
            (i + h.id) % 2
          ],
          true,
        );
      }
  }
  const { x, y, z } = noticeAt;
  // A freestanding timber sign is readable even when the adjacent wall has crumbled.
  piece(x, 0, z, 0.1, 1.92, 0.09, "#664e37", true);
  piece(x, y - 0.24, z + 0.045, 1.18, 0.48, 0.08, "#54402e", true);
}
