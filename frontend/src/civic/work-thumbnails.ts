import * as T from "three";
import { buildObject } from "../workshop/geometry.ts";
import type { Blueprint } from "../workshop/blueprint.ts";
export interface ThumbnailWork {
  blueprint: Blueprint;
  hash: string;
}
const thumbs = new Map<string, string>();
let renderer: T.WebGLRenderer | undefined;
function render(w: ThumbnailWork) {
  const key = `${w.hash}:${w.blueprint.seed}`;
  let url = thumbs.get(key);
  if (!url) {
    renderer ??= new T.WebGLRenderer({ antialias: true, alpha: true });
    renderer.setSize(165, 110, false);
    const scene = new T.Scene(),
      camera = new T.PerspectiveCamera(33, 1.5, 0.005, 150),
      model = buildObject({
        blueprint: w.blueprint,
        x: 0,
        y: 0,
        z: 0,
        yaw: 0,
      });
    scene.add(model.group, new T.HemisphereLight("#fff9e9", "#aab09a", 2.3));
    const sun = new T.DirectionalLight("#fff7dc", 2.3);
    sun.position.set(3, 6, 4);
    scene.add(sun);
    const box = new T.Box3().setFromObject(model.group),
      center = box.getCenter(new T.Vector3()),
      r = Math.max(0.1, box.getSize(new T.Vector3()).length()) * 1.65;
    camera.position
      .copy(center)
      .addScaledVector(new T.Vector3(0.72, 0.45, 0.86).normalize(), r);
    camera.lookAt(center);
    renderer.render(scene, camera);
    url = renderer.domElement.toDataURL("image/png");
    model.dispose();
    if (thumbs.size >= 120) thumbs.delete(thumbs.keys().next().value!);
    thumbs.set(key, url);
  }
  return url;
}
/** Only render cards entering the viewport. Both inventories share one WebGL context. */
export function workThumbnails(root: HTMLElement) {
  const works = new WeakMap<HTMLImageElement, ThumbnailWork>();
  const observer = new IntersectionObserver(
    (entries) => {
      for (const e of entries) {
        if (!e.isIntersecting) continue;
        const img = e.target as HTMLImageElement,
          w = works.get(img);
        observer.unobserve(img);
        if (w)
          try {
            img.src = render(w);
          } catch {
            img.alt = w.blueprint.name;
          }
      }
    },
    { root },
  );
  return {
    watch(img: HTMLImageElement, w: ThumbnailWork) {
      works.set(img, w);
      observer.observe(img);
    },
    clear: () => observer.disconnect(),
  };
}
