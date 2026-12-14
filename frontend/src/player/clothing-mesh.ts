import * as T from "three";
import {
  color,
  smooth,
  TailoringMesh,
  tau,
  type Point,
  type Swatch,
  type Weights,
} from "./tailoring-mesh.ts";
import { formRadius } from "./dress-form.ts";
import { outfits } from "./wardrobe.ts";
import { robes, type FaceStyle } from "./face.ts";

// The underlying trousers and sleeves are skinned already. Lower panels share their thigh
// transforms and fade to the trunk at the sash, so walking does not detach the waist.
export function tailorOutfit(style: FaceStyle, light = false) {
  const spec = outfits[style.outfit];
  const cloth = color(robes[style.robe]),
    edge = color(spec.edging),
    piping = color(spec.braid);
  const facing = cloth.clone().lerp(edge, 0.53),
    lining = cloth.clone().lerp(piping, 0.2);
  const patterned =
    spec.cut === "pleated" || spec.cut === "wrap" || spec.layer === "scarf";
  const mesh = new TailoringMesh(
    light,
    new Set(patterned ? [edge, facing, lining] : []),
  );
  const waist = spec.waist,
    hem = spec.hem;
  const frame = (y: number) =>
    style.gender === 1
      ? 1 -
        0.095 * Math.exp(-(((y - 139) / 19) ** 2)) +
        0.095 * Math.exp(-(((y - 91) / 17) ** 2))
      : 1;
  function legWeights(angle: number, y: number): Weights {
    const follow = (1 - smooth(44, 97, y)) * 0.85;
    const left = smooth(-0.34, 0.34, Math.sin(angle));
    return [5, follow * left, 11, follow * (1 - left)];
  }
  function torso(angle: number, y: number, margin: number): Point {
    const r = formRadius(angle, y) + margin;
    return [Math.sin(angle) * r * frame(y), y, 1.3 + Math.cos(angle) * r];
  }
  function torsoBand(y: number, height: number, margin: number, dye: Swatch) {
    mesh.panel(light ? 36 : 64, 5, (u, v) => {
      const a = tau * u,
        sy = y + (v - 0.5) * height - 0.65 * Math.sin(a);
      mesh.vertex(
        ...torso(a, sy, margin + 0.24 * Math.sin(Math.PI * v)),
        v < 0.19 || v > 0.81 ? piping : dye,
        1,
      );
    });
  }
  const fullness =
    spec.cut === "pleated" ? 1.3 : spec.cut === "wrap" ? 0.82 : 0.54;
  function lower(a: number, t: number, out = 0): Point {
    const y = waist + (hem - waist) * t;
    const fold = Math.cos(spec.pleats * a + 0.6 * t + 0.28 * Math.sin(3 * a));
    const tapered = Math.pow(t, 0.82);
    const hip = Math.exp(-(((y - 90) / 11) ** 2));
    const width =
      (16.8 + (spec.spread - 16.8) * tapered + 3.2 * hip) * frame(y);
    const depth = 13.3 + (spec.spread * 0.69 - 13.3) * tapered + 1.9 * hip;
    const radius = 1 / Math.hypot(Math.sin(a) / width, Math.cos(a) / depth);
    const blend = smooth(0, 0.17, t);
    const r =
      (1 - blend) * (formRadius(a, waist) + 0.75) +
      blend * radius +
      (fold + 0.3 * Math.cos(2 * spec.pleats * a)) * (0.15 + t) * fullness +
      out;
    return [
      r * Math.sin(a),
      y + (1.0 + 0.72 * fold) * t * t,
      1.3 + r * Math.cos(a),
    ];
  }
  // Separate front and back openings on the riding/working clothes.
  const halves = spec.cut === "split" ? 2 : 1;
  for (let half = 0; half < halves; half++) {
    const columns = light ? 32 : 64;
    mesh.panel(columns, 24, (u, v) => {
      const t = 1 - v;
      const gap = halves === 2 ? 0.145 * smooth(0.12, 1, t) : 0;
      const a = (half * tau) / halves + gap + u * (tau / halves - gap * 2);
      const point = lower(a, t);
      let dye = cloth;

      if (halves === 2 && (u === 0 || u === 1)) dye = facing;
      mesh.vertex(
        ...point,
        dye,
        0.95 + 0.07 * Math.cos(a * spec.pleats + 0.6 * t),
        legWeights(a, point[1]),
      );
    });
  }
  // A second strip makes a crisp bound hem with interlocked lozenges for brocade.
  for (let half = 0; half < halves; half++) {
    const bandDepth = spec.cut === "pleated" ? 4.2 : 2.5;
    mesh.panel(light ? 48 : 96, 7, (u, v) => {
      const t = 1 - (0.25 + bandDepth * v) / (waist - hem),
        gap = halves === 2 ? 0.145 * smooth(0.12, 1, t) : 0;
      const a = (half * tau) / halves + gap + u * (tau / halves - 2 * gap);
      const point = lower(a, t, 0.28);
      const motif =
        spec.layer === "panel" || spec.cut === "wrap" || spec.cut === "pleated";
      const lozenge =
        motif &&
        Math.abs(
          Math.abs(((u * 16) % 1) - 0.5) * 2 + Math.abs(2 * v - 1) - 0.8,
        ) < 0.19;
      mesh.vertex(
        ...point,
        v > 0.84 || v < 0.1 || lozenge ? piping : edge,
        1,
        legWeights(a, point[1]),
      );
    });
  }
  if (spec.cut === "wrap") {
    mesh.panel(light ? 20 : 40, 22, (u, v) => {
      const t = 1 - v,
        a = -1.05 + t * 1.74 + u * (2.8 - 0.3 * t);
      const point = lower(a, t * 0.96, 0.54);
      mesh.vertex(
        ...point,
        u < 0.044 ? edge : u < 0.072 ? piping : lining,
        0.97 + 0.06 * Math.cos(spec.pleats * a),
        legWeights(a, point[1]),
      );
    });
  }
  // An opaque shoulder yoke covers the original jagged neck/robe seam. Openings
  // slope from the nape toward the clavicle and receive a narrow folded facing.
  mesh.panel(light ? 40 : 80, 32, (u, v) => {
    const a = u * tau,
      front = (Math.cos(a) + 1) * 0.5;
    const top = 152.4 - 1.15 * front,
      bottom = waist - 0.65;
    const y = bottom + (top - bottom) * v;
    const dye = y > top - 0.9 ? facing : cloth;
    const shoulder =
      smooth(133, 145, y) *
      (1 - smooth(146, 151.5, y)) *
      Math.abs(Math.sin(a)) ** 5 *
      0.48;
    mesh.vertex(...torso(a, y, 0.73 + 0.19 * Math.sin(v * Math.PI)), dye, 1, [
      Math.sin(a) > 0 ? 2 : 8,
      shoulder,
      0,
      0,
    ]);
  });
  mesh.panel(light ? 36 : 64, 2, (u, v) => {
    const a = u * tau,
      y = 152.4 - 1.15 * (Math.cos(a) + 1) * 0.5;
    mesh.vertex(...torso(a, y + 0.12 * v, 0.75 - 2.8 * v), facing);
  });
  // Collar facings follow the measured chest all the way to the waist.
  function lapel(side: number) {
    mesh.panel(5, light ? 18 : 36, (u, v) => {
      const xAlong = side * (1.16 - 1.93 * v),
        y = 151.6 - (151.6 - waist + 1.4) * v;
      const a = xAlong + (u - 0.5) * 0.32;
      mesh.vertex(...torso(a, y, 1.75), u === 0 || u === 1 ? piping : edge);
    });
  }
  // Recessed underlap ends where the overlapping collar crosses it.
  mesh.panel(5, 16, (u, v) => {
    const a = -1.16 + 1.18 * v + (u - 0.5) * 0.26,
      y = 151.6 - v * (151.6 - waist) * 0.63;
    mesh.vertex(...torso(a, y, 1.47), u === 1 ? piping : lining);
  });
  lapel(1);
  torsoBand(waist, style.outfit === 8 ? 5.3 : 4.0, 1.37, edge);

  function hangingPanel(
    a0: number,
    arc: number,
    length: number,
    dye: Swatch,
    slant = 0,
  ) {
    mesh.panel(light ? 8 : 16, 20, (u, v) => {
      const drop = (1 - v) * length,
        t = drop / (waist - hem),
        a = a0 + (u - 0.5) * arc * (1 + 0.24 * (1 - v)) + slant * (1 - v);
      const point = lower(a, t, 1.4 + 0.36 * Math.sin(v * Math.PI));
      point[1] += 0.48 * Math.cos(tau * u) * (1 - v);
      mesh.vertex(
        ...point,
        u < 0.08 || u > 0.92 || v < 0.055 ? piping : dye,
        0.98 + 0.09 * Math.cos(tau * u),
        legWeights(a, point[1]),
      );
    });
  }
  const length = waist - hem;
  hangingPanel(-0.62, 0.18, Math.min(18, length * 0.62), edge, 0.18);
  if (spec.layer === "apron")
    hangingPanel(0.03, 1.77, length * 0.88, edge, -0.08);
  if (spec.layer === "panel") hangingPanel(0, 0.65, length * 0.92, edge);
  if (spec.layer === "vest") {
    for (const side of [-1, 1])
      mesh.panel(14, 24, (u, v) => {
        const a = side * (0.26 + 0.6 * v + u * (1.88 - 1.23 * v));
        const y = waist + 1.9 + v * (47 - u * 8);
        mesh.vertex(
          ...torso(a, Math.min(y, 149), 1.6),
          u < 0.09 || u > 0.91 || v < 0.07 ? piping : facing,
        );
      });
  }
  if (spec.layer === "stole" || spec.layer === "scarf") {
    for (const side of [-1, 1]) {
      mesh.panel(8, 28, (u, v) => {
        const y = waist + (149 - waist) * v;
        const a = side * (0.57 + 0.36 * v + (u - 0.5) * 0.35);
        mesh.vertex(
          ...torso(a, y, 1.56),
          u < 0.13 || u > 0.87 ? piping : lining,
          1 + 0.055 * Math.cos(tau * u),
        );
      });
      hangingPanel(
        side * 0.57,
        0.31,
        Math.min(length * 0.85, spec.layer === "scarf" ? 65 : 33),
        lining,
        side * 0.23,
      );
    }
  }
  if (spec.layer === "cape" || spec.layer === "mantle") {
    const long = spec.layer === "mantle";
    mesh.panel(light ? 32 : 64, 22, (u, v) => {
      const a = 0.46 + u * (tau - 0.92),
        side = Math.sin(a),
        front = (Math.cos(a) + 1) * 0.5;
      const top = 151.8 - front,
        bottom = (long ? 79 : 116) + front * (long ? 24 : 11);
      const t = 1 - v,
        y = top + (bottom - top) * t;
      // Roof the shoulder from the collar, then let the back fall straight.
      const drop = smooth(0, long ? 0.19 : 0.41, t),
        r0 = formRadius(a, top) + 0.65;
      const broad =
        1 /
        Math.hypot(
          side / (long ? 26.3 : 25.0),
          Math.cos(a) / (long ? 17.0 : 15.9),
        );
      const r =
        r0 * (1 - drop) +
        broad * drop +
        (long ? 2.4 : 1.8) * t +
        0.56 * t * Math.cos(10 * a);
      const arms =
        0.43 * drop * (1 - smooth(0.43, 0.95, t)) * Math.abs(side) ** 4;
      mesh.vertex(
        r * side * frame(y),
        y,
        1.3 + r * Math.cos(a),
        u < 0.027 || u > 0.973 || v < 0.055 ? piping : facing,
        1 + 0.08 * Math.cos(10 * a),
        [side > 0 ? 2 : 8, arms, 0, 0],
      );
    });
  }
  function sewSleeve(side: number) {
    const points: Point[] = [
      [13.8, 144.3, 0.8],
      [22.9, 137.9, 1.0],
      [31.5, 126, 2.4],
      [36.8, 120.2, 4.9],
      [43.4, 114.4, 13.6],
      [49, 109.7, 22.4],
    ];
    const seam = new T.CatmullRomCurve3(
      points.map(([x, y, z]) => new T.Vector3(side * x, y, z)),
    );
    const rows = 22,
      centers = seam.getSpacedPoints(rows);
    const axes = centers.map((_, j) => {
      const tangent = seam.getTangentAt(j / rows);
      const down = new T.Vector3(0, -1, 0);
      down.addScaledVector(tangent, -down.dot(tangent)).normalize();
      return [down, new T.Vector3().crossVectors(tangent, down).normalize()];
    });
    mesh.panel(light ? 16 : 28, rows, (u, t) => {
      const j = Math.round(t * rows),
        a = tau * u;
      const width =
        6.75 -
        1.42 * t +
        0.6 * Math.sin(Math.PI * t) +
        spec.sleeve * 3.55 * smooth(0.32, 1, t);
      const capEase = 0.62 + 0.38 * smooth(0, 0.19, t);
      const drape =
        Math.max(0, spec.sleeve) * Math.max(0, Math.cos(a)) * t ** 1.5 * 3.2;
      const fold = 0.24 * Math.cos(5 * a + 2 * t) * t;
      const pos = centers[j]
        .clone()
        .addScaledVector(
          axes[j][0],
          (width * capEase + fold + drape) * Math.cos(a),
        )
        .addScaledVector(axes[j][1], (width * capEase + fold) * Math.sin(a));
      const forearm = smooth(0.43, 0.72, t),
        shoulder = smooth(0, 0.13, t);
      const dye = t > 0.975 ? piping : t > 0.87 ? edge : cloth;
      mesh.vertex(
        pos.x * frame(pos.y),
        pos.y,
        pos.z,
        dye,
        1 + 0.029 * Math.cos(5 * a + 2 * t),
        [side > 0 ? 2 : 8, (1 - forearm) * shoulder, side > 0 ? 3 : 9, forearm],
      );
    });
  }
  function trousers(side: number) {
    // End inside the hem. The side vents reveal an unbroken pair of trouser legs.
    const top = Math.min(97, hem + (spec.cut === "split" ? 20 : 4));
    const dye = cloth.clone().lerp(edge, 0.64).multiplyScalar(0.8);
    mesh.panel(light ? 14 : 24, 16, (u, v) => {
      const y = 9 + (top - 9) * v,
        angle = tau * u;
      const center = 20.2 - 0.103 * (y - 9);
      const calf = Math.sin(Math.PI * smooth(12, 50, y));
      const r = 3.65 + 0.92 * calf + 1.4 * smooth(43, 85, y);
      const thigh = smooth(43, 60, y);
      mesh.vertex(
        side * center + r * Math.sin(angle),
        y,
        0.6 + (r + 0.8) * Math.cos(angle),
        dye,
        0.97 + 0.04 * Math.cos(5 * angle),
        [side > 0 ? 5 : 11, thigh, side > 0 ? 6 : 12, 1 - thigh],
      );
    });
  }
  function makeShoe(side: number) {
    const foot = side > 0 ? 7 : 13,
      shin = side > 0 ? 6 : 12;
    const leather = color(spec.layer === "panel" ? "#342f32" : "#433a32"),
      sole = color("#322c28");
    mesh.panel(light ? 16 : 28, 22, (u, t) => {
      const a = u * tau,
        z = -7.4 + 30.0 * t;
      const toe = smooth(0.63, 1, t),
        upper = 4.85 - 2.35 * toe;
      const radius =
        (5.25 + 0.88 * Math.sin(t * Math.PI)) *
        Math.sqrt(Math.max(0.002, 1 - ((t - 0.5) / 0.5) ** 6));
      const x = side * (19.9 + 0.67 * t + radius * Math.sin(a));
      const y = -0.68 + 1.75 * toe * toe + (1 + Math.cos(a)) * upper;
      mesh.vertex(x, y, z, Math.cos(a) < -0.62 ? sole : leather, 1, [
        foot,
        1,
        0,
        0,
      ]);
    });
    const height = spec.cut === "split" ? 23 : 13.4;
    mesh.panel(light ? 16 : 24, 9, (u, v) => {
      const a = tau * u,
        y = 4.0 + v * (height - 4.0),
        shift = smooth(6, 13, y);
      mesh.vertex(
        side * (19.94 - 0.095 * (y - 5) + (4.8 + 0.52 * v) * Math.sin(a)),
        y,
        1.0 + (6.25 - 0.67 * v) * Math.cos(a),
        v > 0.91 ? edge : leather,
        1,
        [foot, 1 - shift, shin, shift],
      );
    });
  }
  for (const side of [-1, 1]) {
    sewSleeve(side);
    trousers(side);
    makeShoe(side);
  }
  return mesh.geometry(true);
}
