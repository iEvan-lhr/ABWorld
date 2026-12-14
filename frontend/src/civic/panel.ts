import { vacantModel } from "./vacant-model.ts";
import { noticeAt } from "./vacant-plan.ts";
import { streetNotice } from "./street-notice.ts";
import type { StreetHome } from "./street-types.ts";
import { generationHeaders } from "../model-base.ts";
import { repairPicker } from "./repair-picker.ts";
import { courtyard, doorZ, type Door } from "./courtyard.ts";
import { homeGuide } from "./home-guide.ts";
import * as T from "three";
import plots from "../data/civic-homes.json";
import { buildObject } from "../workshop/geometry.ts";
import { furnishings } from "./furnishings.ts";
import { homeSolids } from "./placement-home.ts";
import {
  level,
  income,
  allowance,
  tokensPerPoint,
  currency,
  tasks,
  type CivicState,
} from "./rules.ts";
export function civicPanel(
  scene: T.Scene,
  player: { x: number; y: number; z: number; angle: number },
  release: () => void,
  spawnResident: (
    id: number,
    x: number,
    z: number,
    yaw: number,
  ) => Promise<() => void>,
) {
  const el = (id: string) => document.getElementById(id)!,
    dlg = el("civicDialog") as HTMLDialogElement;
  const online = location.protocol !== "file:";
  let state: CivicState | undefined,
    homes: StreetHome[] = [],
    busy = false,
    last = -Infinity;
  const guide = homeGuide(scene, player);
  const notice = streetNotice(release, act);
  const sites = new Map<
    number,
    {
      key: string;
      object: ReturnType<typeof vacantModel>;
      solids?: ReturnType<typeof homeSolids>;
    }
  >();
  let nearSite: StreetHome | undefined,
    sequence = 0;
  let nearDoor: Door | null = null,
    doorBusy = false,
    lastFrame = 0;
  const interact = el("doorAction") as HTMLButtonElement;
  interact.onclick = async () => {
    if (nearSite && !nearDoor) {
      guide.arrive(nearSite.id);
      notice.open(nearSite, homes, state, busy);
      return;
    }
    if (!nearDoor || !state || doorBusy) return;
    const door = nearDoor;
    doorBusy = true;
    try {
      const v = (await api(
        `door/${door}/${state.home[door] ? "close" : "open"}`,
        true,
      )) as CivicState;
      state = v;
      homes = homes.map((h) => (h.id === v.home.id ? { ...h, ...v.home } : h));
      const o = visible.get(v.home.id);
      if (o) o.yard.opened[door] = v.home[door];
    } catch (e) {
      interact.textContent = (e as Error).message;
    } finally {
      doorBusy = false;
    }
  };
  const neighbors = new Map<number, { dispose?: () => void }>();
  const visible = new Map<
    number,
    {
      key: string;
      yard: ReturnType<typeof courtyard>;
      obj: ReturnType<typeof buildObject>;
      solids: ReturnType<typeof homeSolids>;
      doors: string;
    }
  >();
  async function api(route: string, post = false) {
    const headers: Record<string, string> = {};
    if (post) {
      headers["Content-Type"] = "application/json";
      if (
        route === "roof" ||
        route === "yard" ||
        route.startsWith("housing/repair/")
      )
        Object.assign(headers, generationHeaders());
    }
    const r = await fetch("/api/civic/" + route, {
      method: post ? "POST" : "GET",
      headers,
      cache: "no-store",
    });
    const v = await r.json();
    if (!r.ok) throw Error(v.error ?? "公民服务暂不可用");
    return v;
  }
  function render() {
    if (!state) return;
    notice.paint(homes, state, busy);
    guide.mark(
      state.home.id,
      plots[state.home.id],
      el("accountName").textContent || "公民",
    );
    const s = state,
      max = allowance(s.merit);
    el("civicTitle").textContent =
      `公民 ${String(s.no).padStart(4, "0")} · 等级 ${level(s.merit)}`;
    el("wallet").textContent =
      `${currency(s.balance)}　·　贡献 ${s.merit}　·　日薪 ${currency(income(s.merit))}`;
    el("tokenRecord").textContent =
      `今日精力 ${((max - s.spent) / tokensPerPoint).toFixed(6)} / ${max / tokensPerPoint} 点　·　已用 ${s.spent.toLocaleString()} token`;
    el("civicEnergy").textContent =
      `精力 ${((max - s.spent) / tokensPerPoint).toFixed(3)}`;
    el("occupancy").textContent =
      `住房 ${s.home.id + 1}　·　${s.home.yard ? "可入住" : "待完善"}　·　新居民 ${s.home.resident} / ${s.home.yard ? 1 : 0}`;
    for (const k of ["roof", "yard"] as const) {
      const b = el("task" + k) as HTMLButtonElement;
      b.textContent = s.home[k]
        ? tasks[k].name + " ✓"
        : `${tasks[k].name}　+${tasks[k].pay}工`;
      b.disabled =
        !!s.home[k] || busy || s.pending || (k === "yard" && !s.home.roof);
    }
    (el("admitResident") as HTMLButtonElement).disabled =
      busy || !s.home.yard || !!s.home.resident;
    el("civicLedger").replaceChildren(
      ...s.ledger.map((l) => {
        const li = document.createElement("li");
        li.textContent = `${l.event}　${l.amount < 0 ? "−" : "+"}${currency(Math.abs(l.amount))}${l.tokens ? "　" + l.tokens + " token" : ""}`;
        return li;
      }),
    );
  }
  async function refresh() {
    if (!online || document.hidden) return;
    try {
      const id = ++sequence;
      const [nextState, nextHomes, market] = await Promise.all([
        api("state"),
        api("homes"),
        api("housing"),
      ]);
      if (id !== sequence) return;
      state = nextState;
      homes = nextHomes;
      last = -Infinity;
      if (state)
        window.dispatchEvent(
          new CustomEvent("civic-home", { detail: plots[state.home.id] }),
        );
      const p = market.project;
      const b = el("restoreVacant") as HTMLButtonElement;
      b.textContent = p
        ? `继续修缮 ${Number(p.plot) + 1} 号院`
        : "选择待修住宅";
      b.disabled = busy || !!state?.pending;
      el("vacantStatus").textContent = `可入住空宅 ${market.vacantCount} 套`;
      render();
    } catch (e) {
      el("civicFeedback").textContent = (e as Error).message;
    }
  }
  async function act(route: string) {
    if (busy) return;
    busy = true;
    (el("restoreVacant") as HTMLButtonElement).disabled = true;
    render();
    el("civicFeedback").textContent =
      route === "resident" ? "正在办理入住…" : "模型正在设计并核算用量…";
    try {
      state = await api(route, true);
      el("civicFeedback").textContent =
        route === "resident" ? "新居民已入住" : "已验收并发放报酬";
    } catch (e) {
      el("civicFeedback").textContent = (e as Error).message;
    } finally {
      if (route.startsWith("housing/repair/"))
        notice.feedback(
          Number(route.split("/")[2]),
          el("civicFeedback").textContent || "",
        );
      busy = false;
      await refresh();
    }
  }
  window.addEventListener("gate-style-saved", () => void refresh());
  el("homeGateEdit").onclick = () => {
    if (state) {
      dlg.close();
      window.dispatchEvent(
        new CustomEvent("edit-gate", { detail: state.home.id }),
      );
    }
  };
  el("restoreVacant").onclick = repairPicker(
    player,
    () => api("housing/candidates"),
    act,
    (id) => {
      dlg.close();
      guide.visit(id, plots[id]);
    },
  );
  el("openCivic").onclick = () => {
    release();
    dlg.showModal();
    void refresh();
  };
  el("closeCivic").onclick = () => dlg.close();
  for (const k of ["roof", "yard"]) el("task" + k).onclick = () => void act(k);
  el("admitResident").onclick = () => void act("resident");
  el("findHouse").onclick = () => {
    if (!state) return;
    void guide.plan();
    dlg.close();
  };
  if (online) {
    void refresh();
    setInterval(() => void refresh(), 15000);
  } else el("openCivic").hidden = true;
  return {
    placementSolids: () => {
      const solids = [...visible.values()].flatMap((o) => o.solids);
      for (const h of homes) {
        const site = sites.get(h.id),
          p = plots[h.id];
        if (site && Math.hypot(p.x - player.x, p.z - player.z) < 56) {
          site.solids ??= homeSolids(h, p);
          solids.push(...site.solids);
        }
      }
      return solids;
    },
    interact: () => {
      if (nearDoor || nearSite) interact.click();
    },
    open: () => dlg.open || (el("streetNotice") as HTMLDialogElement).open,
    update(now: number) {
      const dt = Math.min(0.1, (now - lastFrame) / 1000);
      lastFrame = now;
      for (const o of visible.values()) o.yard.update(dt);
      if (state) {
        const p = plots[state.home.id];
        nearDoor =
          (["gate", "hall"] as const).find(
            (k) => Math.hypot(player.x - p.x, player.z - p.z - doorZ[k]) < 2.9,
          ) ?? null;
        nearSite = homes.find(
          (h) =>
            h.street !== "occupied" &&
            player.z > plots[h.id].z + noticeAt.z &&
            Math.abs(player.y - 0.09) < 2 &&
            Math.hypot(
              player.x - plots[h.id].x - noticeAt.x,
              player.z - plots[h.id].z - noticeAt.z,
            ) < 3.15,
        );
        interact.hidden = !nearDoor && !nearSite;
        if (!nearDoor && nearSite)
          interact.textContent = `E · 查看 ${nearSite.id + 1} 号院工牌`;
        if (nearDoor && !doorBusy)
          interact.textContent = `E · ${state.home[nearDoor] ? "关闭" : "推开"}${nearDoor === "gate" ? "院门" : "正房门"}`;
      }
      if (now - last < 450) return;
      last = now;
      const near = new Set<number>(),
        publicNear = new Set<number>();
      for (const h of homes) {
        const p = plots[h.id];
        if (Math.hypot(player.x - p.x, player.z - p.z) > 205) continue;
        if (h.street !== "occupied") {
          publicNear.add(h.id);
          const key = JSON.stringify([h.street, h.roof, h.yard]),
            prior = sites.get(h.id);
          if (prior?.key !== key) {
            prior?.object.dispose();
            const object = vacantModel(h, p);
            sites.set(h.id, { key, object });
            scene.add(object.group);
          }
          continue;
        }
        near.add(h.id);
        if (h.resident && !neighbors.has(h.id)) {
          const entry: { dispose?: () => void } = {};
          neighbors.set(h.id, entry);
          const depth = p.d / 2 + 2.2;
          void spawnResident(
            h.id,
            p.x + Math.sin(p.yaw) * depth,
            p.z + Math.cos(p.yaw) * depth,
            p.yaw,
          )
            .then((dispose) => {
              if (neighbors.get(h.id) === entry) entry.dispose = dispose;
              else dispose();
            })
            .catch(() => neighbors.delete(h.id));
        }
        const key = JSON.stringify([h.roof, h.yard, h.gateStyle]),
          prior = visible.get(h.id);
        const doors = `${h.gate}:${h.hall}`;
        if (prior?.key === key) {
          if (prior.doors !== doors) {
            prior.solids = homeSolids(h, p);
            prior.doors = doors;
          }
          prior.yard.opened.gate = h.gate;
          prior.yard.opened.hall = h.hall;
          continue;
        }
        prior?.obj.dispose();
        prior?.yard.dispose();
        const obj = buildObject(furnishings(h, p));
        obj.group.userData = { asset: `home:${h.id}`, display: "住宅陈设" };
        scene.add(obj.group);
        const yard = courtyard(
          p,
          h.id,
          { gate: h.gate, hall: h.hall },
          h.gateStyle,
        );
        scene.add(yard.group);
        visible.set(h.id, { key, obj, yard, doors, solids: homeSolids(h, p) });
      }
      for (const [id, site] of sites)
        if (!publicNear.has(id)) {
          site.object.dispose();
          sites.delete(id);
        }
      for (const [id, o] of visible)
        if (!near.has(id)) {
          o.obj.dispose();
          o.yard.dispose();
          visible.delete(id);
        }
      for (const [id, entry] of neighbors)
        if (!near.has(id)) {
          entry.dispose?.();
          neighbors.delete(id);
        }
      guide.update();
    },
    blocks(x: number, z: number, y: number) {
      for (const site of sites.values())
        if (site.object.blocks(x, z, y)) return true;
      return [...visible.values()].some(
        (v) => v.obj.blocks(x, z, y) || v.yard.blocks(x, z, y),
      );
    },
  };
}
