import type { Part } from "./blueprint.ts";
/** Meter-scale primitives shared by the renderer and the placement solver. */
export function primitivePieces(
  part: Part,
  piece: (
    x: number,
    y: number,
    z: number,
    w: number,
    h: number,
    d: number,
    linen?: boolean,
    round?: boolean,
  ) => void,
) {
  const [w, h, d] = part.size;
  if (part.type === "clay_jar") {
    piece(0, 0, 0, w, h, d, false, true);
    return;
  }
  if (part.type === "timber_canopy" || part.type === "bench") {
    const canopy = part.type === "timber_canopy",
      leg = Math.min(canopy ? 0.13 : 0.075, w * 0.16, d * 0.16),
      top = Math.min(canopy ? 0.11 : 0.075, h * 0.2);
    for (const signX of [-1, 1])
      for (const signZ of [-1, 1])
        piece(
          signX * (w / 2 - leg),
          0,
          signZ * (d / 2 - leg),
          leg,
          h - top,
          leg,
        );
    if (canopy) {
      for (const sign of [-1, 1])
        piece(0, h - top * 2, sign * (d / 2 - leg), w, top, leg);
      piece(0, h - top, 0, w, top, d, true);
    } else piece(0, h - top, 0, w, top, d);
    return;
  }
  if (part.type === "wood_counter") {
    const rim = Math.min(0.06, h * 0.15);
    piece(0, 0, 0, w * 0.95, h - rim, d * 0.92);
    piece(0, h - rim, 0, w, rim, d);
    return;
  }
  piece(0, 0, 0, w, h, d);
}
