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
import { faceTraits as traits, looks, type Choice } from "./face-schema.ts";
import { adornments } from "./adornments.ts";
import { characterAI, setupCharacterAI } from "./ai-setup.ts";
import { suggestAppearance } from "../workshop/model.ts";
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
  if (!saved) await setupCharacterAI();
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
  const selectors = new Map<Choice, HTMLSelectElement>();
  const choiceLabels = {
    gender: "性别",
    hair: "发式",
    outfit: "衣装",
    eyeShape: "眼型",
    noseShape: "鼻型",
    mouthShape: "唇型",
  };
  for (const key of Object.keys(looks) as Choice[]) {
    const label = document.createElement("label"),
      select = document.createElement("select");
    label.textContent = choiceLabels[key];
    select.dataset.choice = key;
    looks[key].forEach((text, i) => select.add(new Option(text, String(i))));
    select.value = String(f[key]);
    select.onchange = () => {
      f[key] = Number(select.value);
      render(true);
    };
    label.append(select);
    document.getElementById("lookChoices")!.append(label);
    selectors.set(key, select);
  }
  function syncControls() {
    for (const [k, input] of ctrls) {
      input.value = String(Math.round(f[k] * 100));
      input.nextElementSibling!.textContent = input.value;
    }
    for (const [k, select] of selectors) select.value = String(f[k]);
  }
  let ornamentKey = "",
    removeOrnaments: (() => void) | undefined;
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
    const appearanceKey = [f.hair, f.outfit, f.robe].join("/");
    if (appearanceKey !== ornamentKey) {
      removeOrnaments?.();
      removeOrnaments = adornments(f, group, group);
      ornamentKey = appearanceKey;
    }
    group.rotation.y = yaw;
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    const target = full ? 90 : f.hair === 1 ? 159 : 157;
    const distance =
      (full ? 345 : f.hair === 1 ? 105 : 92) * Math.max(1, 0.8 / camera.aspect);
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
    for (const k of Object.keys(looks) as Choice[])
      f[k] = Math.floor(Math.random() * looks[k].length);
    syncControls();
    f.skin = Math.floor(Math.random() * skins.length);
    f.robe = Math.floor(Math.random() * robes.length);
    render(true);
  };
  const aiNote = document.getElementById("faceAIStatus")!,
    aiButton = document.querySelector<HTMLButtonElement>("#generateFace")!,
    aiCfg = document.querySelector<HTMLButtonElement>("#configureFaceAI")!;
  let revision = 0;
  panel.addEventListener("input", () => revision++);
  document
    .getElementById("faceRandom")!
    .addEventListener("click", () => revision++);
  for (const buttons of choices)
    for (const b of buttons) b.addEventListener("click", () => revision++);
  let aiRequest: AbortController | undefined;
  aiCfg.onclick = async () => {
    await setupCharacterAI();
    aiNote.textContent = characterAI()
      ? "模型已连接，可生成外观。"
      : "你可以手动捏脸，或配置 AI 后生成。";
  };
  aiButton.onclick = async () => {
    if (aiRequest) return;
    const conn = characterAI();
    if (!conn) {
      aiNote.textContent = "请先配置 AI，再生成角色外观。";
      aiCfg.focus();
      return;
    }
    const text = document
      .querySelector<HTMLTextAreaElement>("#faceDescription")!
      .value.trim();
    if (!text) {
      aiNote.textContent = "请描述希望生成的角色外观。";
      return;
    }
    const generation = revision,
      ctrl = (aiRequest = new AbortController());
    const timeout = setTimeout(() => ctrl.abort(), 120000);
    aiButton.disabled = aiCfg.disabled = true;
    confirm.disabled = true;
    aiNote.textContent = "正在生成角色外观…";
    try {
      const next = await suggestAppearance(conn, text, f, ctrl.signal);
      if (revision !== generation) {
        aiNote.textContent = "你已更改预览，保留当前外观。";
        return;
      }
      Object.assign(f, next);
      syncControls();
      render(true);
      aiNote.textContent = "外观已应用到预览，可继续微调。";
    } catch (e) {
      aiNote.textContent = ctrl.signal.aborted
        ? "生成超时，请重试。"
        : (e as Error).message;
    } finally {
      clearTimeout(timeout);
      aiRequest = undefined;
      aiButton.disabled = aiCfg.disabled = false;
      confirm.disabled = false;
    }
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
  removeOrnaments?.();
  obs.disconnect();
  renderer?.dispose();
  renderer?.forceContextLoss();
  geom?.dispose();
  materials.forEach((m) => m.dispose());
  panel.hidden = true;
  document.getElementById("gate")!.classList.remove("onboarding");
}
