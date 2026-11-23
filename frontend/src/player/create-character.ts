import * as T from "three";
import { gunzipSync, strFromU8 } from "fflate";
import {
  baseFace,
  rememberFace,
  shapeFace,
  skins,
  robes,
  type FaceStyle,
} from "./face.ts";
const traits = {
  width: "脸宽",
  jaw: "下颌宽度",
  eyes: "眼距",
  nose: "鼻梁立体度",
  chin: "下巴长度",
} as const;
async function previewGeometry() {
  const r = await fetch("./洛阳漫游资源/people/3.js");
  if (!r.ok) throw Error("角色模型载入失败");
  const payload = (await r.text()).split("'")[3];
  const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const model = JSON.parse(strFromU8(gunzipSync(bytes(payload))));
  const geo = new T.BufferGeometry();
  const read = (a: [string, number, string, boolean?]) => {
    const b = bytes(a[2]).buffer;
    const data =
      a[0] === "Uint32Array"
        ? new Uint32Array(b)
        : a[0] === "Uint16Array"
          ? new Uint16Array(b)
          : a[0] === "Uint8Array"
            ? new Uint8Array(b)
            : new Float32Array(b);
    return new T.BufferAttribute(data, a[1], !!a[3]);
  };
  for (const [src, dst] of Object.entries({
    POSITION: "position",
    COLOR_0: "color",
    NORMAL: "normal",
    JOINTS_0: "skinIndex",
    WEIGHTS_0: "skinWeight",
  }))
    geo.setAttribute(dst, read(model.body.attrs[src]));
  if (model.body.indices) geo.setIndex(read(model.body.indices));
  for (const [start, count, material] of model.groups)
    geo.addGroup(start, count, material);
  return geo;
}
export async function createCharacter(name: string, edit = false) {
  const r = await fetch("/api/character/appearance", { cache: "no-store" });
  if (!r.ok) throw Error("角色档案读取失败，请刷新重试");
  const saved = await r.json();
  if (saved && !edit) {
    rememberFace(saved);
    return;
  }
  const panel = document.getElementById("faceEntry")!,
    canvas = document.querySelector<HTMLCanvasElement>("#faceCanvas")!,
    note = document.getElementById("faceNote")!,
    confirm = document.querySelector<HTMLButtonElement>("#faceConfirm")!;
  const f: FaceStyle = { ...baseFace, ...(saved ?? {}) };
  let yaw = 0,
    full = false;
  if (edit) {
    confirm.textContent = "保存角色，返回洛阳";
    document.getElementById("faceStepNext")!.textContent = "返回洛阳";
  }
  panel.hidden = false;
  document.getElementById("gate")!.classList.add("onboarding");
  document.getElementById("faceName")!.textContent = name;
  const ctrls = new Map<keyof typeof traits, HTMLInputElement>();
  for (const [trait, label] of Object.entries(traits)) {
    const k = trait as keyof typeof traits,
      line = document.createElement("label"),
      input = document.createElement("input"),
      out = document.createElement("output");
    line.textContent = label;
    input.type = "range";
    input.min = "-100";
    input.max = "100";
    input.value = String(Math.round(f[k] * 100));
    out.textContent = input.value;
    input.oninput = () => {
      f[k] = Number(input.value) / 100;
      out.textContent = input.value;
      render(true);
    };
    line.append(input, out);
    document.getElementById("faceTraits")!.append(line);
    ctrls.set(k, input);
  }
  const choices: HTMLButtonElement[][] = [];
  for (const [key, colors] of [
    ["skin", skins],
    ["robe", robes],
  ] as const) {
    const buttons = colors.map((c, i) => {
      const b = document.createElement("button");
      b.style.background = c;
      b.setAttribute(
        "aria-label",
        (key === "skin" ? "肤色" : "衣色") + (i + 1),
      );
      b.onclick = () => {
        f[key] = i;
        render(false);
      };
      document.getElementById("face" + key)!.append(b);
      return b;
    });
    choices.push(buttons);
  }
  let geom: T.BufferGeometry | undefined,
    source: T.BufferAttribute | undefined,
    renderer: T.WebGLRenderer | undefined;
  const scene = new T.Scene(),
    camera = new T.PerspectiveCamera(32, 1, 0.05, 800),
    group = new T.Group(),
    materials = [
      "#cba382",
      "#687e79",
      "#746d60",
      "#514a41",
      "#39332f",
      "#c9af84",
    ].map(
      (color) =>
        new T.MeshLambertMaterial({
          color,
          vertexColors: true,
          side: T.DoubleSide,
        }),
    );
  scene.background = null;
  scene.add(group, new T.HemisphereLight("#fff5db", "#afa999", 2));
  const sun = new T.DirectionalLight("#fff2da", 2);
  sun.position.set(-45, 110, 100);
  scene.add(sun);
  function render(morph: boolean) {
    choices[0]?.forEach((b, i) =>
      b.setAttribute("aria-pressed", String(f.skin === i)),
    );
    choices[1]?.forEach((b, i) =>
      b.setAttribute("aria-pressed", String(f.robe === i)),
    );
    if (!geom || !source || !renderer) return;
    if (morph) shapeFace(geom, source, f);
    materials[0].color.set(skins[f.skin]);
    materials[1].color.set(robes[f.robe]);
    group.rotation.y = yaw;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const target = full ? 90 : 157;
    const distance = (full ? 345 : 87) * Math.max(1, 0.8 / camera.aspect);
    camera.position.set(0, target + 1, distance);
    camera.lookAt(0, target, 0);
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }
  let lastX: number | undefined;
  canvas.onpointerdown = (e) => {
    lastX = e.clientX;
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (lastX === undefined) return;
    yaw += (e.clientX - lastX) * 0.012;
    lastX = e.clientX;
    render(false);
  };
  canvas.onlostpointercapture = () => (lastX = undefined);
  document.getElementById("faceRotate")!.onclick = () => {
    yaw = Math.abs(yaw) < 0.15 ? Math.PI * 0.45 : 0;
    document.getElementById("faceRotate")!.textContent =
      yaw === 0 ? "侧面" : "正面";
    render(false);
  };
  document.getElementById("faceZoom")!.onclick = () => {
    full = !full;
    document.getElementById("faceZoom")!.textContent = full ? "面部" : "全身";
    render(false);
  };
  document.getElementById("faceRandom")!.onclick = () => {
    for (const [k, input] of ctrls) {
      input.value = String(Math.round(Math.random() * 160 - 80));
      f[k] = Number(input.value) / 100;
      input.nextElementSibling!.textContent = input.value;
    }
    f.skin = Math.floor(Math.random() * skins.length);
    f.robe = Math.floor(Math.random() * robes.length);
    render(true);
  };
  const obs = new ResizeObserver(() => render(false));
  obs.observe(canvas);
  confirm.disabled = true;
  async function load() {
    try {
      note.textContent = "载入角色模型…";
      geom = await previewGeometry();
      source = (geom.getAttribute("position") as T.BufferAttribute).clone();
      renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
      group.add(new T.Mesh(geom, materials));
      render(true);
      note.textContent = "";
      confirm.disabled = false;
      document.getElementById("faceRetry")!.hidden = true;
    } catch {
      note.textContent = "三维预览载入失败。可重试或保存当前角色。";
      confirm.disabled = false;
      document.getElementById("faceRetry")!.hidden = false;
    }
  }
  document.getElementById("faceRetry")!.onclick = () => void load();
  await load();
  await new Promise<void>((resolve) => {
    confirm.onclick = async () => {
      confirm.disabled = true;
      try {
        const res = await fetch("/api/character/appearance", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify(f),
        });
        if (!res.ok) throw Error("角色保存失败，请重试");
        rememberFace(await res.json());
        resolve();
      } catch (e) {
        note.textContent = (e as Error).message;
        confirm.disabled = false;
      }
    };
  });
  obs.disconnect();
  renderer?.dispose();
  renderer?.forceContextLoss();
  geom?.dispose();
  materials.forEach((m) => m.dispose());
  panel.hidden = true;
  document.getElementById("gate")!.classList.remove("onboarding");
}
