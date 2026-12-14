import * as T from "three";
import { luoyangSun, worldNow } from "./world-clock.ts";
const colour = (n: number) => new T.Color(n);
const skies = [colour(0x394c62), colour(0xddb99c), colour(0xcfd9d6)];
const haze = [colour(0x39485b), colour(0xc0a89b), colour(0xcbd3d4)];
const ambient = [colour(0xb2cee4), colour(0xffe3cc), colour(0xfffae9)];
const sunTint = [colour(0xa2c3e2), colour(0xffbd81), colour(0xfff0d7)];
const smooth = (a: number, b: number, x: number) =>
  T.MathUtils.smoothstep(x, a, b);
export function cityLighting(
  sky: T.Color,
  air: T.Color,
  far: T.MeshBasicMaterial,
  hemis: T.HemisphereLight[],
  lights: T.DirectionalLight[],
  crowd: { dir: T.Vector3; fill: T.Color; key: T.Color },
) {
  let last = -Infinity;
  const nightDirection = new T.Vector3(-0.45, 0.8, -0.39).normalize(),
    scratch = new T.Color();
  return (now: number) => {
    if (now - last < 1000) return;
    last = now;
    const { east, up, south, altitude } = luoyangSun(worldNow());
    const twilight = smooth(-10, 1, altitude),
      daylight = smooth(1, 22, altitude),
      direct = smooth(-1, 13, altitude);
    const mix = (target: T.Color, ramp: T.Color[]) =>
      target.copy(ramp[0]).lerp(ramp[1], twilight).lerp(ramp[2], daylight);
    mix(sky, skies);
    mix(air, haze);
    const fill = 0.52 + 0.73 * twilight + 0.45 * daylight,
      sun = 0.19 * (1 - twilight) + 2.05 * direct;
    for (const light of hemis) {
      mix(light.color, ambient);
      light.intensity = fill;
    }
    crowd.dir
      .set(east, Math.max(0.09, up), south)
      .normalize()
      .lerp(nightDirection, 1 - twilight)
      .normalize();
    for (const light of lights) {
      mix(light.color, sunTint);
      light.intensity = sun;
      light.position.copy(crowd.dir).multiplyScalar(120);
    }
    // The baked horizon and the low-detail pedestrian shader do not use scene lights.
    far.color
      .copy(mix(scratch, ambient))
      .multiplyScalar(0.2 + 0.43 * twilight + 0.37 * daylight);
    crowd.fill.copy(hemis[0].color).multiplyScalar(fill / 1.7);
    crowd.key.copy(lights[0].color).multiplyScalar(sun / 2.05);
  };
}
