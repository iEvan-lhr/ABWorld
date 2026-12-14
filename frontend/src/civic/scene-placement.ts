import * as T from "three";
import type { Blueprint, Placement } from "../workshop/blueprint.ts";
import { buildObject } from "../workshop/geometry.ts";
import { contains, modelVolume, type Volume } from "./regions.ts";
import {
  box,
  checkPlacement,
  intersects,
  modelSolids,
  type SceneQuery,
} from "./placement-space.ts";
import { aimSurface, restAt } from "./placement-aim.ts";
import { carryInput } from "./carry-input.ts";
import { contactMarks } from "./contact-marks.ts";
export interface SceneProduct {
  id: number;
  blueprint: Blueprint;
  state: string;
  position?: string | null;
}
export interface PlacementView {
  scene: T.Scene;
  camera: T.Camera;
  canvas: HTMLCanvasElement;
  player: { x: number; y: number; z: number };
  query: SceneQuery;
  rotate: (dx: number, dy: number) => void;
  clearMovement: () => void;
  refreshCamera: () => void;
}
type End = "placed" | "cancel";
interface Carry {
  product: SceneProduct;
  local: Volume;
  ghost: ReturnType<typeof buildObject>;
  marks: ReturnType<typeof contactMarks>;
  materials: T.MeshLambertMaterial[];
  areas: Volume[] | null;
  yaw: number;
  rightsError: string;
}
export function scenePlacement(
  view: PlacementView,
  save: (product: SceneProduct, pose: Placement) => Promise<void>,
  readAreas: () => Promise<Volume[]>,
) {
  const el = (id: string) => document.getElementById(id)!,
    hud = el("placeHud"),
    note = el("placeStatus"),
    confirm = el("placeConfirm") as HTMLButtonElement;
  const center = new T.Vector2(0, 0),
    ray = new T.Raycaster();
  let hand: Carry | undefined,
    valid: Placement | undefined,
    busy = false,
    tint = "",
    lastCheck = -Infinity,
    previousAim = "",
    rejected = "",
    retryAt = 0,
    serverError = "";
  const input = carryInput(view.canvas, {
    look: view.rotate,
    place: () => void commit(),
    turn: rotate,
    cancel: () => {
      if (!busy) finish("cancel");
    },
    mode: (m) => (hud.dataset.input = m),
  });
  function finish(result: End) {
    if (!hand) return;
    input.end(result === "placed" && document.hasFocus() && !document.hidden);
    hand.marks.removeFromParent();
    hand.marks.geometry.dispose();
    hand.marks.material.dispose();
    hand.ghost.dispose();
    hand = undefined;
    valid = undefined;
    busy = false;
    hud.hidden = true;
    tint = "";
    rejected = "";
    previousAim = "";
    serverError = "";
    lastCheck = -Infinity;
    document.body.classList.remove("arranging");
    view.clearMovement();
  }
  function feedback(message: string, state: "ready" | "blocked" | "wait") {
    if (note.textContent !== message) note.textContent = message;
    const retry = !!hand?.rightsError;
    confirm.disabled = busy || (state !== "ready" && !retry);
    const label = retry ? "重试" : "放下";
    if (confirm.textContent !== label) confirm.textContent = label;
    hud.dataset.valid = String(state === "ready");
    hud.dataset.state = state;
    if (!hand || tint === state) return;
    tint = state;
    const bad = state === "blocked";
    hand.marks.material.color.setHex(bad ? 0xff8c72 : 0xc4f1b8);
    for (const m of hand.materials) {
      m.emissive.setHex(bad ? 0x823329 : 0x262b22);
      m.opacity = bad ? 0.53 : 0.87;
    }
  }
  const signature = (p: Placement) =>
    [p.x, p.y, p.z, p.yaw].map((v) => v.toFixed(4)).join(",");
  function update(now: number, force = false) {
    if (!hand || busy || (!force && now - lastCheck < 1000 / 30)) return;
    ray.setFromCamera(center, view.camera);
    // Update moving views at up to 30 Hz. A stationary gaze still follows world changes.
    const key = [
      ...ray.ray.origin.toArray(),
      ...ray.ray.direction.toArray(),
      hand.yaw,
    ]
      .map((v) => v.toFixed(5))
      .join(",");
    if (!force && key === previousAim && now - lastCheck < 160) return;
    previousAim = key;
    lastCheck = now;
    valid = undefined;
    const hit = aimSurface(ray.ray.origin, ray.ray.direction, view.query);
    hand.marks.visible = !!hit && hit.support;
    if (!hit) {
      // The work stays in view at its real scale while the player looks for a surface.
      const { local, yaw, ghost } = hand;
      const reach = Math.max(
        1.5,
        Math.hypot(
          local.maxX - local.minX,
          local.maxY - local.minY,
          local.maxZ - local.minZ,
        ) * 1.25,
      );
      const point = view.camera.localToWorld(
        new T.Vector3(reach * 0.32, -reach * 0.18, -reach),
      );
      point.y -= (local.maxY - local.minY) / 2;
      const held = restAt(point, local, yaw);
      ghost.group.position.set(held.x, held.y, held.z);
      ghost.group.rotation.y = yaw;
      feedback(hand.rightsError || "看向要放置的地面或台面", "wait");
      return;
    }
    const pose = {
      ...restAt(hit, hand.local, hand.yaw),
      blueprint: hand.product.blueprint,
    };
    hand.ghost.group.position.set(pose.x, pose.y, pose.z);
    hand.ghost.group.rotation.y = pose.yaw;
    if (!hand.areas) {
      feedback(hand.rightsError || "正在确认摆放权限…", "wait");
      return;
    }
    try {
      if (!hit.support) throw Error(hit.reason);
      const bounds = modelVolume(pose);
      if (!hand.areas.some((v) => contains(v, bounds)))
        throw Error("已超出授权区域");
      checkPlacement(pose, view.query);
      const { x, y, z } = view.player,
        body = box(x, y, z, 0.62, 1.7, 0.62, "玩家");
      body.round = true;
      if (modelSolids(pose).some((b) => intersects(body, b)))
        throw Error("请给自己留出站立空间");
      if (rejected === signature(pose) && now < retryAt)
        throw Error(serverError);
      valid = pose;
      feedback("可以放下", "ready");
    } catch (e) {
      feedback((e as Error).message, "blocked");
    }
  }
  function rotate(step: number) {
    if (!hand || busy) return;
    hand.yaw = (hand.yaw + (step * Math.PI) / 12) % (2 * Math.PI);
    view.refreshCamera();
    update(performance.now(), true);
  }
  function rights(session: Carry) {
    session.rightsError = "";
    void readAreas()
      .then((areas) => {
        if (hand !== session) return;
        session.areas = areas;
        update(performance.now(), true);
      })
      .catch((e: Error) => {
        if (hand !== session) return;
        session.rightsError = e.message + " · 重试";
        update(performance.now(), true);
      });
  }
  async function commit() {
    if (!hand || busy) return;
    if (hand.rightsError) {
      rights(hand);
      return;
    }
    view.refreshCamera();
    update(performance.now(), true);
    if (!valid) return;
    const pose = valid;
    busy = true;
    feedback("正在安放…", "wait");
    try {
      await save(hand.product, pose);
      finish("placed");
    } catch (e) {
      busy = false;
      rejected = signature(pose);
      retryAt = performance.now() + 2200;
      serverError = (e as Error).message;
      feedback(serverError, "blocked");
    }
  }
  el("placeLeft").onclick = () => rotate(-1);
  el("placeRight").onclick = () => rotate(1);
  confirm.onclick = () => void commit();
  el("placeClose").onclick = () => {
    if (!busy) finish("cancel");
  };
  return {
    active: () => hand?.product.id,
    update,
    cancel() {
      if (busy) return false;
      finish("cancel");
      return true;
    },
    command(code: string) {
      if (!hand) return false;
      if (code === "Escape") {
        if (!busy) finish("cancel");
      } else if (code === "KeyQ" || code === "KeyR")
        rotate(code === "KeyQ" ? -1 : 1);
      else if (code === "Enter") void commit();
      else return false;
      return true;
    },
    start(product: SceneProduct) {
      if (hand || product.state !== "草案") return;
      const origin = { x: 0, y: 0, z: 0, yaw: 0, blueprint: product.blueprint },
        local = modelVolume(origin),
        ghost = buildObject(origin),
        marks = contactMarks(local);
      const mats = new Set<T.MeshLambertMaterial>();
      ghost.group.traverse((o) => {
        if (o instanceof T.Mesh && o.material instanceof T.MeshLambertMaterial)
          mats.add(o.material);
      });
      for (const m of mats) {
        m.transparent = true;
        m.depthWrite = false;
      }
      ghost.group.name = "carried-work";
      ghost.group.add(marks);
      view.scene.add(ghost.group);
      hand = {
        product,
        local,
        ghost,
        marks,
        materials: [...mats],
        yaw: product.position ? JSON.parse(product.position).yaw : 0,
        areas: null,
        rightsError: "",
      };
      el("placeName").textContent = product.blueprint.name;
      hud.hidden = false;
      document.body.classList.add("arranging");
      view.clearMovement();
      input.begin();
      view.refreshCamera();
      update(performance.now(), true);
      rights(hand);
    },
  };
}
