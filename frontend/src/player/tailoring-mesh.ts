import * as T from "three";

export type Point = [number, number, number];
export type Weights = [number, number, number, number]; // bone A, weight A, bone B, weight B; remainder follows trunk
export type Swatch = T.Color;
const colors = new Map<string, T.Color>();
export function color(hex: string) {
  if (!colors.has(hex)) colors.set(hex, new T.Color(hex));
  return colors.get(hex)!;
}
export const tau = Math.PI * 2;
export const smooth = (a: number, b: number, t: number) =>
  T.MathUtils.smoothstep(t, a, b);

// Assemble one indexed mesh for an entire hairstyle or garment, including its piping.
export class TailoringMesh {
  private uv: number[] = [];
  private detail: number[] = [];
  readonly detailedSwatches?: ReadonlySet<T.Color>;
  private xyz: number[] = [];
  private rgb: number[] = [];
  private indices: number[] = [];
  private bones: number[] = [];
  private weights: number[] = [];
  readonly light: boolean;
  constructor(light = false, detailedSwatches?: ReadonlySet<T.Color>) {
    this.light = light;
    this.detailedSwatches = detailedSwatches;
  }
  vertex(
    x: number,
    y: number,
    z: number,
    dye: Swatch,
    light = 1,
    weights?: Weights,
  ) {
    if (this.detailedSwatches)
      this.detail.push(this.detailedSwatches.has(dye) ? 1 : 0);
    this.xyz.push(x, y, z);
    this.rgb.push(dye.r * light, dye.g * light, dye.b * light);
    const [a, wa, b, wb] = weights ?? [0, 0, 0, 0];
    this.bones.push(0, a, b, 0);
    this.weights.push(1 - wa - wb, wa, wb, 0);
  }
  panel(columns: number, rows: number, sample: (u: number, v: number) => void) {
    const first = this.xyz.length / 3,
      stride = columns + 1;
    for (let j = 0; j <= rows; j++)
      for (let i = 0; i <= columns; i++) {
        this.uv.push(i / columns, j / rows);
        sample(i / columns, j / rows);
      }
    for (let j = 0; j < rows; j++)
      for (let i = 0; i < columns; i++) {
        const a = first + j * stride + i;
        this.indices.push(
          a,
          a + 1,
          a + stride,
          a + 1,
          a + stride + 1,
          a + stride,
        );
      }
  }
  // Elliptical sections along a spline give locks and ties a changing width and taper.
  cord(
    points: Point[],
    width: (v: number) => number,
    thickness: number,
    dye: Swatch,
    rib = 0,
    steps = 22,
    sides = 10,
  ) {
    const curve = new T.CatmullRomCurve3(
      points.map((p) => new T.Vector3(...p)),
    );
    const count = this.light ? Math.max(6, Math.ceil(steps * 0.6)) : steps;
    const rings = this.light ? Math.max(5, Math.ceil(sides * 0.65)) : sides;
    const frames = curve.computeFrenetFrames(count, false);
    const centers = curve.getSpacedPoints(count);
    this.panel(rings, count, (u, v) => {
      const j = Math.round(v * count),
        a = u * tau;
      const r = width(v) * (1 + rib * Math.cos(6 * a + v * 3));
      const p = centers[j]
        .clone()
        .addScaledVector(frames.normals[j], Math.cos(a) * r)
        .addScaledVector(frames.binormals[j], Math.sin(a) * r * thickness);
      this.vertex(p.x, p.y, p.z, dye, 1 + rib * 2.2 * Math.cos(4 * a + v * 4));
    });
  }
  ellipsoid(origin: Point, radius: Point, dye: Swatch, rib = 0, twist = 0) {
    this.panel(this.light ? 18 : 40, this.light ? 9 : 16, (u, v) => {
      const lat = (v - 0.5) * Math.PI,
        lon = u * tau;
      const grain = Math.cos(12 * lon + twist * v);
      const r = Math.cos(lat) * (1 + rib * grain);
      this.vertex(
        origin[0] + radius[0] * Math.sin(lon) * r,
        origin[1] + radius[1] * Math.sin(lat),
        origin[2] + radius[2] * Math.cos(lon) * r,
        dye,
        1 + rib * 3.2 * grain,
      );
    });
  }
  geometry(skinned = false) {
    const g = new T.BufferGeometry();
    g.setAttribute("position", new T.Float32BufferAttribute(this.xyz, 3));
    g.setAttribute("color", new T.Float32BufferAttribute(this.rgb, 3));
    g.setAttribute("uv", new T.Float32BufferAttribute(this.uv, 2));
    if (this.detailedSwatches)
      g.setAttribute(
        "detailMask",
        new T.Float32BufferAttribute(this.detail, 1),
      );
    g.setIndex(this.indices);
    if (skinned) {
      g.setAttribute("skinIndex", new T.Uint16BufferAttribute(this.bones, 4));
      g.setAttribute(
        "skinWeight",
        new T.Float32BufferAttribute(this.weights, 4),
      );
    }
    g.computeVertexNormals();
    g.computeBoundingSphere();
    return g;
  }
}
