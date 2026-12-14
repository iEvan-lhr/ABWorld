import { geoFrom } from "../packed-geometry.ts";
import {
  decodePortrait,
  shapeFace,
  playerRigId,
  type PortraitBank,
} from "./portrait-morph.ts";
import type { RigPacket } from "../types.ts";
import { wardrobePicker } from "./wardrobe-picker.ts";
import { fitArmPose } from "./wardrobe-pose.ts";
import { fabricDyes, hairStyles } from "./wardrobe.ts";
import {
  harmonizeFace,
  presetAppearance,
  randomAppearance,
  relaxedFace,
} from "./face-generation.ts";
import {
  portraitMaterial,
  bindPortraitSurface,
  loadPortraitAtlases,
} from "./portrait-surface.ts";
import { portraitAnchors } from "./portrait-focus.ts";
import { FaceHistory } from "./face-history.ts";
import { facialHandle } from "./face-handles.ts";
import * as T from "three";
import { gunzipSync, strFromU8 } from "fflate";
import {
  baseFace,
  rememberFace,
  skins,
  robes,
  type FaceStyle,
} from "./face.ts";
import {
  faceTraits as traits,
  materialTraits,
  looks,
  sculptPresets,
  sculptRegions,
  type Choice,
} from "./face-schema.ts";
import { adornments } from "./adornments.ts";
import { characterAI, setupCharacterAI } from "./ai-setup.ts";
import { suggestAppearance } from "../workshop/model.ts";
async function previewGeometry() {
  const r = await fetch(`./洛阳漫游资源/people/${playerRigId}.js`);
  if (!r.ok) throw Error("角色模型载入失败");
  const payload = (await r.text()).split("'")[3];
  const bytes = (s: string) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
  const model = JSON.parse(strFromU8(gunzipSync(bytes(payload)))) as RigPacket;
  const geo = geoFrom(model.body);
  for (const group of model.groups) geo.addGroup(...group);
  return {
    geo,
    idle: model.cycles.idle[0],
    bank: decodePortrait(model.portrait, geo),
  };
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
  const f: FaceStyle = saved ? { ...baseFace, ...saved } : { ...relaxedFace };
  const history = new FaceHistory(f);
  const undo = document.querySelector<HTMLButtonElement>("#faceUndo")!;
  const redo = document.querySelector<HTMLButtonElement>("#faceRedo")!;
  const focus = document.querySelector<HTMLButtonElement>("#faceFocus")!;
  let revision = 0,
    yaw = 0,
    full = false,
    closeup = false;
  function updateHistoryButtons() {
    undo.disabled = !history.canUndo;
    redo.disabled = !history.canRedo;
  }
  function recordDraft() {
    history.record(f, preset.value);
    revision++;
    updateHistoryButtons();
  }
  function restoreDraft(direction: -1 | 1) {
    const saved = history.step(direction);
    if (!saved) return;
    Object.assign(f, saved.face);
    preset.value = saved.preset;
    revision++;
    syncControls();
    updateHistoryButtons();
    render(true);
  }
  undo.onclick = () => restoreDraft(-1);
  redo.onclick = () => restoreDraft(1);
  const historyKeys = (e: KeyboardEvent) => {
    if (
      panel.hidden ||
      document.querySelector("dialog[open]") ||
      !(e.ctrlKey || e.metaKey) ||
      e.altKey
    )
      return;
    if (
      e.target instanceof HTMLElement &&
      e.target.matches(
        'textarea, input:not([type="range"]), [contenteditable="true"]',
      )
    )
      return;
    const key = e.key.toLowerCase();
    if (key !== "z" && key !== "y") return;
    e.preventDefault();
    restoreDraft(key === "y" || e.shiftKey ? 1 : -1);
  };
  document.addEventListener("keydown", historyKeys);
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
    line.dataset.trait = k;
    line.textContent = label;
    input.type = "range";
    input.min = "-100";
    input.max = "100";
    input.value = String(Math.round(f[k] * 100));
    out.textContent = input.value;
    input.oninput = () => {
      f[k] = Number(input.value) / 100;
      out.textContent = input.value;
      preset.value = "";
      revision++;
      if (materialTraits.has(k)) render(false);
      else scheduleMorph();
    };
    input.onchange = recordDraft;
    line.append(input, out);
    document.getElementById("faceTraits")!.append(line);
    ctrls.set(k, input);
  }
  const preset = document.querySelector<HTMLSelectElement>("#facePreset")!;
  for (const name of Object.keys(sculptPresets))
    preset.add(new Option(name, name));
  preset.onchange = () => {
    const selected = sculptPresets[preset.value as keyof typeof sculptPresets];
    if (!selected) return;
    Object.assign(f, presetAppearance(selected, f));
    syncControls();
    recordDraft();
    render(true);
  };
  let region: keyof typeof sculptRegions = "骨相";
  const tabs = document.getElementById("sculptRegions")!;
  function showRegion() {
    const keys = new Set<string>(sculptRegions[region]);
    for (const [k, input] of ctrls) input.parentElement!.hidden = !keys.has(k);
    for (const button of tabs.querySelectorAll("button"))
      button.setAttribute(
        "aria-pressed",
        String(button.textContent === region),
      );
  }
  for (const name of Object.keys(
    sculptRegions,
  ) as (keyof typeof sculptRegions)[]) {
    const button = document.createElement("button");
    button.textContent = name;
    button.onclick = () => {
      region = name;
      if (closeup && name === "耳部" && Math.abs(Math.sin(yaw)) < 0.5)
        yaw = Math.PI * 0.42;
      showRegion();
      render(false);
    };
    tabs.append(button);
  }
  showRegion();
  document.getElementById("regionReset")!.onclick = () => {
    for (const k of sculptRegions[region]) f[k] = 0;
    if (region === "眉眼") f.eyeShape = 0;
    if (region === "鼻部") f.noseShape = 0;
    if (region === "口唇") f.mouthShape = 0;
    preset.value = "";
    recordDraft();
    syncControls();
    render(true);
  };
  const choices: HTMLButtonElement[][] = [];
  for (const [key, colors] of [
    ["skin", skins],
    ["robe", robes],
  ] as const) {
    const buttons = colors.map((c, i) => {
      const b = document.createElement("button");
      b.style.background = c;
      if (key === "robe") b.title = fabricDyes[i].name;
      b.setAttribute(
        "aria-label",
        (key === "skin" ? "肤色" : "衣色") + (i + 1),
      );
      b.onclick = () => {
        f[key] = i;
        recordDraft();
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
    if (key === "hair" || key === "outfit") continue;
    const label = document.createElement("label"),
      select = document.createElement("select");
    label.textContent = choiceLabels[key];
    select.dataset.choice = key;
    looks[key].forEach((text, i) => select.add(new Option(text, String(i))));
    select.value = String(f[key]);
    select.onchange = () => {
      if (["eyeShape", "noseShape", "mouthShape"].includes(key))
        preset.value = "";
      f[key] = Number(select.value);
      recordDraft();
      render(true);
    };
    label.append(select);
    document.getElementById("lookChoices")!.append(label);
    selectors.set(key, select);
  }
  let restPose: number[] | undefined;
  const syncWardrobe = wardrobePicker(
    document.getElementById("wardrobePicker")!,
    f,
    (portraitView) => {
      full = !portraitView;
      closeup = false;
      focus.setAttribute("aria-pressed", "false");
      dragButton.hidden = full;
      document.getElementById("faceZoom")!.textContent = full ? "面部" : "全身";
      render(false);
    },
    (patch) => {
      Object.assign(f, patch);
      recordDraft();
      render(true);
    },
  );
  function syncControls() {
    for (const [k, input] of ctrls) {
      input.value = String(Math.round(f[k] * 100));
      input.nextElementSibling!.textContent = input.value;
    }
    for (const [k, select] of selectors) select.value = String(f[k]);
  }
  let ornamentKey = "",
    worn: ReturnType<typeof adornments> | undefined;
  let geom: T.BufferGeometry | undefined,
    source: T.BufferAttribute | undefined,
    bank: PortraitBank | undefined,
    fittedFocus: ReturnType<typeof portraitAnchors> | undefined,
    renderer: T.WebGLRenderer | undefined;
  const portrait = portraitMaterial();
  const focusPoint = new T.Vector3();
  const upAxis = new T.Vector3(0, 1, 0);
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
    ].map((color, i) =>
      i === 0
        ? portrait.material
        : new T.MeshLambertMaterial({
            color,
            vertexColors: true,
            side: T.DoubleSide,
          }),
    );
  scene.background = null;
  scene.add(group, new T.HemisphereLight("#e8eff6", "#bda99f", 1.65));
  const keyLight = new T.DirectionalLight("#fff1df", 2.35);
  keyLight.position.set(-65, 82, 95);
  const rimLight = new T.DirectionalLight("#d4e6fb", 1.6);
  rimLight.position.set(62, 60, -75);
  const fill = new T.DirectionalLight("#f3efeb", 0.58);
  fill.position.set(58, 17, 85);
  scene.add(keyLight, rimLight, fill);
  let pendingFrame = 0,
    viewWidth = 0,
    viewHeight = 0;
  function scheduleMorph() {
    if (!pendingFrame)
      pendingFrame = requestAnimationFrame(() => {
        pendingFrame = 0;
        render(true);
      });
  }
  function render(morph: boolean) {
    syncWardrobe();
    choices[0]?.forEach((b, i) =>
      b.setAttribute("aria-pressed", String(f.skin === i)),
    );
    choices[1]?.forEach((b, i) =>
      b.setAttribute("aria-pressed", String(f.robe === i)),
    );
    if (!geom || !source || !renderer || !bank) return;
    if (morph) shapeFace(geom, source, f, bank);
    portrait.update(f);
    const appearanceKey = [f.hair, f.outfit, f.robe, f.gender].join("/");
    if (bodyMesh && restPose && appearanceKey !== ornamentKey) {
      bodyMesh.skeleton.bones.forEach((bone, i) => {
        bone.position.fromArray(restPose!, i * 7);
        bone.quaternion.fromArray(restPose!, i * 7 + 3);
      });
      fitArmPose(bodyMesh.skeleton.bones, f.outfit, 1);
      worn?.dispose();
      worn = adornments(f, bodyMesh);
      ornamentKey = appearanceKey;
    }
    if (morph) worn?.fit(f);
    group.rotation.y = yaw;
    for (const b of panel.querySelectorAll<HTMLButtonElement>("[data-yaw]"))
      b.setAttribute(
        "aria-pressed",
        String(
          Math.cos(yaw - (Number(b.dataset.yaw) * Math.PI) / 180) > 0.9999,
        ),
      );
    const w = canvas.clientWidth,
      h = canvas.clientHeight;
    if (!w || !h) return;
    if (viewWidth !== w || viewHeight !== h) {
      renderer.setSize(w, h, false);
      viewWidth = w;
      viewHeight = h;
    }
    camera.aspect = w / h;
    const crownExtra = hairStyles[f.hair].top - 180;
    let distance = full ? 344 + crownExtra * 1.5 : 75 + crownExtra * 1.75;
    focusPoint.set(
      full ? 0 : Math.sin(yaw) * 4.5,
      full ? 90 + crownExtra * 0.35 : 164 + crownExtra * 0.45,
      0,
    );
    if (closeup && fittedFocus) {
      distance = fittedFocus(
        region,
        yaw,
        geom.getAttribute("position") as T.BufferAttribute,
        focusPoint,
      );
      focusPoint.applyAxisAngle(upAxis, yaw);
    }
    if (!dragging || !closeup) {
      camera.position.copy(focusPoint);
      camera.position.z += distance * Math.max(1, 0.8 / camera.aspect);
      camera.position.y += closeup ? 0 : 1;
      camera.lookAt(focusPoint);
    }
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
  }
  const dragButton = document.querySelector<HTMLButtonElement>("#faceDrag")!;
  let direct = false;
  dragButton.onclick = () => {
    direct = !direct;
    dragButton.setAttribute("aria-pressed", String(direct));
    canvas.style.cursor = direct ? "crosshair" : "grab";
  };
  const ray = new T.Raycaster();
  let bodyMesh: T.SkinnedMesh | undefined;
  let dragging:
    | {
        handle: NonNullable<ReturnType<typeof facialHandle>>;
        x: number;
        y: number;
        h: number;
        v: number;
        sign: number;
      }
    | undefined;
  let lastX: number | undefined;
  canvas.onpointerdown = (e) => {
    if (direct && !full && bodyMesh && source) {
      const rect = canvas.getBoundingClientRect();
      ray.setFromCamera(
        new T.Vector2(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          1 - ((e.clientY - rect.top) / rect.height) * 2,
        ),
        camera,
      );
      const hit = ray.intersectObject(bodyMesh, false)[0];
      if (!hit?.face || hit.face.materialIndex !== 0) return;
      const id = hit.face.a,
        x = source.getX(id),
        profile = Math.abs(Math.sin(yaw)) > 0.6;
      const handle = facialHandle(x, source.getY(id), source.getZ(id), profile);
      if (!handle) return;
      const sign = profile
        ? Math.sign(Math.sin(yaw))
        : (Math.sign(x) || 1) * (Math.sign(Math.cos(yaw)) || 1);
      dragging = {
        handle,
        x: e.clientX,
        y: e.clientY,
        h: f[handle.horizontal],
        v: f[handle.upward],
        sign: handle.horizontal === "socket" ? -sign : sign,
      };
      region = handle.region;
      document.querySelector<HTMLDetailsElement>("#faceFine")!.open = true;
      showRegion();
    }
    lastX = e.clientX;
    canvas.setPointerCapture(e.pointerId);
  };
  canvas.onpointermove = (e) => {
    if (lastX === undefined) return;
    if (dragging) {
      const { handle, x, y, h, v, sign } = dragging;
      const scale = Math.max(50, canvas.clientHeight * 0.19);
      const up = ["chin", "earLength", "faceLength"].includes(handle.upward)
        ? -1
        : 1;
      f[handle.horizontal] = T.MathUtils.clamp(
        h + (sign * (e.clientX - x)) / scale,
        -1,
        1,
      );
      f[handle.upward] = T.MathUtils.clamp(
        v + (up * (y - e.clientY)) / scale,
        -1,
        1,
      );
      preset.value = "";
      revision++;
      syncControls();
      scheduleMorph();
      return;
    }
    yaw += (e.clientX - lastX) * 0.012;
    lastX = e.clientX;
    render(false);
  };
  canvas.onlostpointercapture = () => {
    const movedFace = !!dragging;
    dragging = undefined;
    if (movedFace) {
      recordDraft();
      render(false);
    }
    lastX = undefined;
  };
  for (const button of panel.querySelectorAll<HTMLButtonElement>("[data-yaw]"))
    button.onclick = () => {
      yaw = (Number(button.dataset.yaw) * Math.PI) / 180;
      render(false);
    };
  focus.onclick = () => {
    closeup = !closeup;
    full = false;
    if (closeup && region === "耳部" && Math.abs(Math.sin(yaw)) < 0.5)
      yaw = Math.PI * 0.42;
    dragButton.hidden = false;
    document.getElementById("faceZoom")!.textContent = "全身";
    focus.setAttribute("aria-pressed", String(closeup));
    render(false);
  };
  document.getElementById("faceZoom")!.onclick = () => {
    full = !full;
    closeup = false;
    focus.setAttribute("aria-pressed", "false");
    dragButton.hidden = full;
    document.getElementById("faceZoom")!.textContent = full ? "面部" : "全身";
    render(false);
  };
  function applyGenerated(fresh: FaceStyle) {
    preset.value = "";
    Object.assign(f, fresh);
    syncControls();
    recordDraft();
    render(true);
  }
  document.getElementById("faceRandom")!.onclick = () =>
    applyGenerated(randomAppearance());
  document.getElementById("faceHarmonize")!.onclick = () =>
    applyGenerated(harmonizeFace(f));
  const aiNote = document.getElementById("faceAIStatus")!,
    aiButton = document.querySelector<HTMLButtonElement>("#generateFace")!,
    aiCfg = document.querySelector<HTMLButtonElement>("#configureFaceAI")!;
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
      applyGenerated(next);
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
      const [loaded, atlases] = await Promise.all([
        previewGeometry(),
        loadPortraitAtlases(),
      ]);
      portrait.setAtlases(atlases);
      geom = loaded.geo;
      bank = loaded.bank;
      restPose = loaded.idle;
      source = (geom.getAttribute("position") as T.BufferAttribute).clone();
      bindPortraitSurface(geom, source);
      fittedFocus = portraitAnchors(source);
      renderer = new T.WebGLRenderer({ canvas, antialias: true, alpha: true });
      renderer.setPixelRatio(Math.min(devicePixelRatio, 1.5));
      bodyMesh = new T.SkinnedMesh(geom, materials);
      const bones = Array.from({ length: loaded.idle.length / 7 }, (_, i) => {
        const bone = new T.Bone();
        bone.position.fromArray(loaded.idle, i * 7);
        bone.quaternion.fromArray(loaded.idle, i * 7 + 3);
        bodyMesh!.add(bone);
        return bone;
      });
      bodyMesh.bind(
        new T.Skeleton(
          bones,
          bones.map(() => new T.Matrix4()),
        ),
        new T.Matrix4(),
      );
      bodyMesh.boundingSphere = new T.Sphere(new T.Vector3(0, 90, 0), 125);
      group.add(bodyMesh);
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
  worn?.dispose();
  cancelAnimationFrame(pendingFrame);
  obs.disconnect();
  document.removeEventListener("keydown", historyKeys);
  renderer?.dispose();
  renderer?.forceContextLoss();
  bodyMesh?.skeleton.dispose();
  geom?.dispose();
  materials.forEach((m) => m.dispose());
  panel.hidden = true;
  document.getElementById("gate")!.classList.remove("onboarding");
}
