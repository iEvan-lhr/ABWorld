export type Door = "gate" | "hall";
export const doorZ = { gate: 14, hall: 2.5 };
export type HousePiece = (
  x: number,
  y: number,
  z: number,
  w: number,
  h: number,
  d: number,
  color: string,
  solid?: boolean,
  pitch?: number,
  round?: boolean,
) => void;
interface Condition {
  id: number;
  roof: unknown;
  yard: unknown;
}
export function courtyardPieces(piece: HousePiece, condition?: Condition) {
  const seed = condition ? Math.imul(condition.id + 71, 2654435761) >>> 0 : 0;
  const missingBay = (seed % 6) + 1,
    wornRoof = !!condition && !condition.roof,
    wornYard = !!condition && !condition.yard;
  const earth = condition
      ? ["#b5a082", "#ad977b", "#b9a78c", "#ac9c81"][(seed >>> 7) % 4]
      : "#b4a384",
    base = "#897c68",
    wood = "#6f4a31",
    tiles = "#56615e",
    trim = "#424d4a";
  function roof(
    x: number,
    z: number,
    w: number,
    d: number,
    height: number,
    rise: number,
  ) {
    const half = d / 2,
      angle = Math.atan2(rise, half),
      len = Math.hypot(half, rise);
    for (const side of [-1, 1]) {
      const damaged = wornRoof && w > 8 && side === 1;
      if (damaged) {
        const bay = w / 9;
        for (let i = 0; i < 9; i++) {
          const cx = x - w / 2 + (i + 0.5) * bay;
          if (i === missingBay || i === missingBay + 1) {
            piece(
              cx,
              height + rise * 0.5 - 0.09,
              z + side * half * 0.5,
              0.1,
              0.13,
              len,
              "#77634d",
              false,
              side * angle,
            );
          } else
            piece(
              cx,
              height + rise * 0.5,
              z + side * half * 0.5,
              bay,
              0.14,
              len,
              tiles,
              false,
              side * angle,
            );
        }
      } else
        piece(
          x,
          height + rise * 0.5,
          z + side * half * 0.5,
          w,
          0.14,
          len,
          tiles,
          false,
          side * angle,
        );
      for (let i = 0; i <= Math.floor(w / 0.23); i++) {
        const bay = Math.floor(((i * 0.23) / w) * 9);
        if (damaged && (bay === missingBay || bay === missingBay + 1)) continue;
        piece(
          x - w / 2 + i * 0.23,
          height + rise * 0.5 + 0.088,
          z + side * half * 0.5,
          0.055,
          0.058,
          len,
          trim,
          false,
          side * angle,
        );
      }
    }
    piece(x, height + rise + 0.04, z, w + 0.28, 0.17, 0.21, trim);
  }
  function wall(x: number, z: number, w: number, d: number, h = 1.75) {
    piece(x, 0, z, w, 0.24, d + 0.05, base, true);
    piece(x, 0.24, z, w, h - 0.24, d, earth, true);
    piece(x, h, z, w + 0.09, 0.1, d + 0.12, tiles);
  }
  // Rear residence, clear central threshold, enclosed family courtyard and side utility shed.
  wall(0, -2.5, 8.4, 0.23, 2.8);
  wall(-4.2, 0, 0.24, 5.2, 2.8);
  wall(4.2, 0, 0.24, 5.2, 2.8);
  for (const side of [-1, 1]) {
    wall(side * 2.55, 2.5, 3.3, 0.22, 2.68);
    piece(side * 1.02, 0, 2.57, 0.15, 2.48, 0.21, wood, true);
    piece(side * 2.8, 0.93, 2.64, 1.3, 0.94, 0.06, "#424438");
    for (let i = 0; i < 6; i++)
      piece(side * 2.8 - 0.58 + i * 0.23, 0.93, 2.7, 0.046, 0.94, 0.055, wood);
  }
  piece(0, 2.25, 2.54, 1.93, 0.49, 0.23, wood);
  roof(0, 0, 9.25, 6.25, 2.78, 1.38);
  piece(0, 0.015, 0, 8.1, 0.028, 4.8, "#a59476");
  for (const sign of [-1, 1]) {
    wall(sign * 7, 5.4, 0.32, 17.2);
    if (wornYard && sign === (seed % 2 ? 1 : -1)) {
      const heights = [1.72, 1.36, 0.78, 1.15, 1.58];
      for (let i = 0; i < 5; i++)
        wall(
          sign * (1.24 + (i + 0.5) * 1.152),
          14,
          1.152,
          0.35,
          heights[i] - (seed % 5) * 0.023,
        );
    } else wall(sign * 4.12, 14, 5.76, 0.35);
    wall(sign * 3.5, -3.2, 7, 0.35);
    piece(sign * 1.25, 0, 14, 0.28, 2.38, 0.34, wood, true);
  }
  roof(0, 14, 3.45, 2.25, 2.34, 0.55);
  piece(0, 2.12, 14, 2.72, 0.23, 0.29, wood);
  for (let i = 0; i < 12; i++)
    if (!wornYard || (i + missingBay) % 4 !== 0)
      piece(
        ((i % 3) - 1) * 0.065,
        0.025,
        3.1 + i * 0.94,
        1.23,
        0.045,
        0.76,
        i % 3 === 0 ? "#998d76" : "#aaa08b",
      );
  if (wornYard) {
    // Salvaged tiles or squared repair timbers stay off the central path.
    for (let i = 0; i < 7; i++) {
      const x = 3.1 + (i % 3) * 0.34;
      if (wornRoof)
        piece(
          x,
          0.025 + Math.floor(i / 3) * 0.052,
          4.65,
          0.32,
          0.055,
          0.48,
          "#6f7266",
          true,
        );
      else
        piece(
          3.5 + (i % 3) * 0.18,
          0.025 + Math.floor(i / 3) * 0.145,
          4.75,
          0.15,
          0.14,
          1.55,
          "#a48459",
          true,
        );
    }
  }
  piece(-4.8, 0.03, 8.2, 2.4, 0.11, 3.5, "#8b8164");
  for (let i = 0; i < 12; i++)
    piece(
      -5.6 + (i % 3) * 0.7,
      0.12,
      6.8 + Math.floor(i / 3) * 0.8,
      0.32,
      0.23,
      0.36,
      i % 2 ? "#788459" : "#92935a",
    );
  for (const sign of [-1, 1])
    for (const side of [-1, 1])
      piece(
        4.65 + sign * 0.87,
        0,
        7.6 + side * 1.2,
        0.12,
        1.9,
        0.12,
        wood,
        true,
      );
  roof(4.65, 7.6, 2.5, 3.15, 1.89, 0.55);
  piece(4.65, 0, 7.65, 1.7, 0.38, 0.6, base, true);
}
