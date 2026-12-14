import {
  TailoringMesh,
  color,
  tau,
  type Point,
  type Swatch,
} from "./tailoring-mesh.ts";

const ink = color("#352a26"),
  sheen = color("#493731"),
  bronze = color("#b79358"),
  jade = color("#8fae9e"),
  silk = color("#994f4f");

export function groomHair(style: number, light = false) {
  const mesh = new TailoringMesh(light, new Set([ink, sheen]));
  const lock = (points: Point[], w: number, dye = ink, flat = 0.76) =>
    mesh.cord(
      points,
      (t) => w * (0.095 + 0.905 * Math.pow(1 - t, 0.5)),
      flat,
      dye,
      0.045,
    );
  function coil(x: number, y: number, z: number, r: number, height: number) {
    mesh.ellipsoid([x, y, z], [r, height, r * 0.78], ink, 0.043, 4.3);
    const coilPath: Point[] = Array.from({ length: 24 }, (_, i) => {
      const t = i / 23,
        a = t * tau * 2.65 + 0.8,
        rad = r * Math.sqrt(Math.max(0, 1 - (2 * t - 1) ** 2));
      return [
        x + rad * Math.sin(a),
        y + height * (t * 1.87 - 0.92),
        z + rad * 0.77 * Math.cos(a),
      ];
    });
    mesh.cord(
      coilPath,
      (t) => r * (0.05 + 0.13 * Math.sin(Math.PI * t)),
      0.72,
      sheen,
      0.045,
      44,
      8,
    );
  }
  function pin(
    x: number,
    y: number,
    z: number,
    diameter: number,
    bead: Swatch = jade,
  ) {
    mesh.cord(
      [
        [x - 5.4, y - 1.65, z],
        [x, y, z],
        [x + 5.2, y + 1.6, z],
      ],
      (v) => 0.1 + 0.11 * v,
      1,
      bronze,
      0,
      8,
      7,
    );
    mesh.ellipsoid(
      [x + 5.35, y + 1.65, z],
      [diameter, 0.76 * diameter, 0.65 * diameter],
      bead,
      0.015,
    );
  }
  function loose(side: number, endY: number, wide = 1) {
    lock(
      [
        [5.9 * side, 172.6, 10.7],
        [7.0 * side, 169.3, 9.0],
        [7.65 * side, 164.7, 8.0],
        [7.2 * side, endY + 1.6, 8.5],
        [7.5 * side, endY, 8.7],
      ],
      wide,
      sheen,
      0.36,
    );
  }
  function braid(points: Point[], width: number, loops: number) {
    const rows = loops * 8;
    for (let strand = 0; strand < 3; strand++) {
      const path: Point[] = Array.from({ length: rows + 1 }, (_, i) => {
        const t = i / rows,
          loc = t * (points.length - 1),
          a = Math.min(points.length - 2, Math.floor(loc)),
          alpha = loc - a;
        const phase = t * tau * loops + (strand * tau) / 3,
          r = width * (1 - 0.67 * t);
        return [
          points[a][0] * (1 - alpha) +
            points[a + 1][0] * alpha +
            Math.sin(phase) * r * 0.59,
          points[a][1] * (1 - alpha) + points[a + 1][1] * alpha,
          points[a][2] * (1 - alpha) +
            points[a + 1][2] * alpha +
            Math.cos(phase) * r * 0.42,
        ];
      });
      mesh.cord(
        path,
        (t) => width * (0.43 - 0.26 * t),
        0.9,
        strand === 1 ? sheen : ink,
        0.03,
        rows,
        8,
      );
    }
    const [ex, ey, ez] = points.at(-1)!;
    mesh.ellipsoid(
      [ex, ey + 0.12, ez],
      [width * 0.46, 0.45, width * 0.36],
      bronze,
    );
    lock(
      [
        [ex, ey, ez],
        [ex, ey - 1.2, ez],
        [ex + 0.55, ey - 3.4, ez + 0.2],
      ],
      width * 0.48,
      ink,
      0.6,
    );
  }
  function pony(high: boolean) {
    const y = high ? 180.4 : 168.9,
      z = high ? 1.5 : -4.1;
    coil(0, y, z, high ? 2.9 : 2.5, 1.8);
    for (let i = -2; i <= 2; i++) {
      const shift = i * 1.13;
      lock(
        [
          [shift * 0.38, y + 0.6, z],
          [shift * 0.82, y - 0.25, z - 5.1],
          [shift * 1.28, y - 6.7, z - 7.4],
          [shift * 1.25 + 0.9, y - 15.4, z - 8.3],
          [shift + 0.2, y - 24 + Math.abs(i) * 1.7, z - 6.5],
        ],
        1.75,
        i % 2 ? sheen : ink,
        0.7,
      );
    }
    mesh.ellipsoid(
      [0, y + 0.48, z - 2.2],
      [3.25, 0.86, 2.6],
      high ? silk : bronze,
    );
    if (high)
      for (const side of [-1, 1])
        lock(
          [
            [side, y, z - 2],
            [side * 3.1, y - 5, z - 6],
            [side * 4.3, y - 10, z - 6.9],
            [side * 3.5, y - 13, z - 7.5],
          ],
          0.7,
          silk,
          0.25,
        );
  }
  function cascade() {
    for (let i = -4; i <= 4; i++) {
      const d = i / 4;
      lock(
        [
          [d * 5.7, 175.4 - Math.abs(d) * 1.3, -1.0],
          [d * 7.8, 168.5, -6.7 + 3 * d * d],
          [d * 8.4, 159.4, -7.0 + 3 * d * d],
          [d * 9.2, 151.1, -8.3 + 2 * d * d],
          [d * 10.4, 139.5 + Math.abs(d) * 6.0, -10.6 + 1.8 * d * d],
        ],
        2.35 - Math.abs(d) * 0.37,
        i % 3 ? sheen : ink,
        0.61,
      );
    }
  }
  function loop(side: number, high = false) {
    const x = side * (high ? 1.9 : 5.8),
      y = high ? 177.6 : 175.4,
      rise = high ? 10.0 : 7.45;
    const p: Point[] = [
      [x, y, -0.4],
      [x + side * 1.3, y + rise * 0.76, -1.6],
      [x + side * 3.6, y + rise, -2.5],
      [x + side * 4.4, y + rise * 0.62, -3.5],
      [x + side * 2.8, y + 1.2, -3.6],
      [x, y, -2],
    ];
    mesh.cord(
      p,
      (t) => 1.03 + 0.38 * Math.sin(Math.PI * t),
      0.86,
      ink,
      0.07,
      32,
    );
    mesh.ellipsoid([x, y + 0.65, -1.7], [1.63, 0.59, 1.63], bronze);
  }
  function cap(folded: boolean) {
    const dye = color(folded ? "#344451" : "#343437");
    mesh.panel(light ? 32 : 64, 15, (u, v) => {
      const a = u * tau,
        front = (Math.cos(a) + 1) * 0.5,
        root = 164.4 + 7.8 * front;
      const b = v * Math.PI * 0.5,
        radius = Math.cos(b),
        peak = folded ? 3.6 * Math.abs(Math.sin(a)) ** 4 : 0;
      const h =
        root + (181.2 - root) * Math.sin(b) + peak * Math.sin(Math.PI * v);
      const ext = 1 + 0.025 * Math.cos(a * 7 + v * 3) * Math.sin(Math.PI * v);
      const ridge = v < 0.14 ? 1.26 : 1 + 0.065 * Math.cos(a * 5 + v * 4);
      mesh.vertex(
        (folded ? 8.9 : 8.4) * Math.sin(a) * radius * ext,
        h,
        4 + (folded ? 11.9 : 12.35) * Math.cos(a) * radius * ext,
        dye,
        ridge,
      );
    });
    for (const s of [-1, 1])
      lock(
        [
          [s * 2.4, 168.5, -5.1],
          [s * 3.5, 161, -6.7],
          [s * 3.8, 152, -7.5],
          [s * (folded ? 4.0 : 6.5), folded ? 150 : 146, -8.5],
        ],
        folded ? 1.4 : 2.35,
        dye,
        0.3,
      );
  }
  switch (style) {
    case 0:
      coil(0, 174, -3.2, 2.8, 2.2);
      break;
    case 1:
      coil(0, 180.6, 1.6, 4.1, 4.55);
      pin(0, 179.5, 1.0, 0.65);
      break;
    case 2:
      for (const s of [-1, 1]) coil(s * 6.0, 175, -0.8, 3.3, 3.0);
      break;
    case 3:
      coil(0, 160.4, -5.5, 4.9, 4.0);
      loose(1, 160.8, 0.8);
      break;
    case 4:
      cascade();
      coil(0, 175.3, -3.1, 3.1, 2.3);
      loose(-1, 158.5);
      break;
    case 5:
      pony(true);
      loose(-1, 164.0, 0.75);
      break;
    case 6:
      braid(
        [
          [-3.2, 171, -3.6],
          [-7.6, 164, 0],
          [-8.4, 155, 5.3],
          [-11, 148, 8.8],
          [-12.2, 140, 11.0],
        ],
        2.45,
        6,
      );
      loose(1, 160.6);
      break;
    case 7:
      for (const s of [-1, 1])
        braid(
          [
            [s * 6.3, 169.2, 0],
            [s * 7.4, 160, 2.7],
            [s * 8.4, 152.2, 5.8],
            [s * 11.1, 144.2, 9.1],
          ],
          1.8,
          5,
        );
      break;
    case 8:
      coil(0, 171.1, -6.4, 5.15, 4.3);
      pin(0, 171.9, -7.5, 0.68);
      break;
    case 9:
      coil(-1.6, 177.1, -2.8, 4.6, 3.55);
      pin(0.4, 178.0, -0.4, 1.24);
      loose(1, 159.6, 0.91);
      break;
    case 10:
      cascade();
      coil(-0.6, 178.8, -1, 3.4, 3.05);
      for (const s of [-1, 1])
        lock(
          [
            [s, 178.5, -1],
            [s * 3.0, 174.6, -3.9],
            [s * 4.5, 165, -6.8],
            [s * 5.4, 159, -7.8],
          ],
          1.23,
          color("#c1b7a4"),
          0.24,
        );
      break;
    case 11:
      loop(-1);
      loop(1);
      loose(-1, 161.5, 0.78);
      loose(1, 161.5, 0.78);
      break;
    case 12:
      cap(false);
      break;
    case 13:
      cap(true);
      mesh.ellipsoid([0, 172.85, 15.25], [1.1, 0.74, 0.23], bronze);
      break;
    case 14:
      pony(false);
      loose(-1, 155.7, 1.28);
      break;
    case 15: {
      coil(0, 170.6, -6, 4, 3.0);
      for (let thread = 0; thread < 3; thread++) {
        const points: Point[] = Array.from({ length: 49 }, (_, i) => {
          const a = (i / 48) * tau,
            osc = 8 * a + (thread * tau) / 3;
          return [
            (8 + 0.39 * Math.cos(osc)) * Math.sin(a),
            171.6 + 1.65 * Math.cos(a) + 0.4 * Math.sin(osc),
            4 + (11.65 + 0.39 * Math.cos(osc)) * Math.cos(a),
          ];
        });
        mesh.cord(
          points,
          () => 0.47,
          0.93,
          thread === 1 ? sheen : ink,
          0.035,
          68,
          7,
        );
      }
      break;
    }
    case 16:
      coil(-0.8, 179.3, -1.0, 4.2, 3.4);
      mesh.cord(
        [
          [-2, 179.6, 0],
          [-4.8, 182.6, -1.8],
          [-3.5, 185.5, -2.0],
          [0.9, 185.6, -1.2],
          [3.7, 182.7, -0.5],
          [1.7, 180.3, 0.4],
        ],
        (t) => 1.25 + 0.64 * Math.sin(Math.PI * t),
        0.74,
        ink,
        0.05,
        36,
      );
      mesh.cord(
        [
          [2.4, 180.3, -1.0],
          [4.5, 182.7, -2.2],
          [2.8, 184.1, -4],
          [-1.8, 182.1, -4.4],
          [-2.5, 180, -2],
        ],
        (t) => 0.82 + 0.66 * Math.sin(Math.PI * t),
        0.8,
        sheen,
        0.055,
        28,
      );
      pin(0, 179.4, 1.0, 1.03);
      loose(1, 160.0, 0.71);
      break;
    case 17: {
      coil(-3.3, 175.2, -2.6, 4.15, 3.15);
      loose(-1, 157.9, 1.3);
      pin(1.2, 176.8, 1.5, 0.91);
      for (let i = 0; i < 3; i++) {
        const x = 6.1 + i * 0.63,
          y = 178.4 - i * 0.15,
          end = y - 3.8 - i * 0.7;
        mesh.cord(
          [
            [x, y, 1.8],
            [x + 0.15, y - 1, 2.1],
            [x + 0.17, end, 2.25],
          ],
          () => 0.09,
          1,
          bronze,
          0,
          6,
          5,
        );
        mesh.ellipsoid([x + 0.17, end, 2.25], [0.32, 0.5, 0.31], jade);
      }
      break;
    }
  }
  return mesh.geometry();
}
