import plots from "./data/civic-homes.json";
import atlas from "./data/minimap.json";
import overview from "./data/city-overview.json";
import { communityAt } from "./community.ts";
import { precincts, residentialPlot, listingPin } from "./civic/residential.ts";
const housingPlots = plots.filter(residentialPlot);
interface Listing {
  id: number;
  district: string;
  quarter: string;
  sponsor: string;
  x: number;
  z: number;
}
type View = { member: boolean; homes: Listing[] };
export async function chooseHousing(
  name: string,
): Promise<{ x: number; z: number } | null> {
  const status = async (): Promise<View> => {
    const r = await fetch("/api/civic/housing", { cache: "no-store" }),
      v = await r.json();
    if (!r.ok) throw Error(v.error ?? "读取房源失败");
    return v;
  };
  let data = await status();
  if (data.member) return null;
  const by = (id: string) => document.getElementById(id)!,
    wrap = by("housingEntry"),
    stage = by("homeViewport"),
    canvas = by("homeAtlas") as HTMLCanvasElement,
    g = canvas.getContext("2d")!,
    pins = by("homePins"),
    side = by("housingList"),
    query = by("homeSearch") as HTMLInputElement;
  const gate = by("gate");
  gate.classList.add("houseStage");
  wrap.hidden = false;
  by("housingUser").textContent = name;
  const rootImage = new Image();
  let trail: string[] = [],
    chosen: number | undefined,
    level = 0,
    cx = 0,
    cz = 0,
    scale = 1,
    drag: { x: number; y: number } | undefined,
    working = false,
    done = false,
    fetching = false;
  const community = new Map<number, string>();
  function path(h: Listing) {
    if (!community.has(h.id)) community.set(h.id, communityAt(h.x, h.z));
    return [h.district, h.quarter, community.get(h.id)!];
  }
  function filtered() {
    const search = query.value.trim().toLowerCase();
    return data.homes.filter(
      (h) =>
        trail.every((p, i) => p === path(h)[i]) &&
        (!search ||
          [...path(h), `${h.id + 1}号院`, h.sponsor]
            .join(" ")
            .toLowerCase()
            .includes(search)),
    );
  }
  function fit() {
    const rows = filtered();
    const xs = rows.map((h) => h.x),
      zs = rows.map((h) => h.z);
    if (!xs.length) {
      cx = -600;
      cz = 0;
      scale = Math.min(stage.clientWidth / 2200, stage.clientHeight / 1200);
      return;
    }
    let pad = [600, 350, 170, 75][level];
    const minX = Math.min(...xs),
      maxX = Math.max(...xs),
      minZ = Math.min(...zs),
      maxZ = Math.max(...zs);
    cx = (minX + maxX) / 2;
    cz = (minZ + maxZ) / 2;
    scale = Math.max(
      0.035,
      Math.min(
        5,
        (stage.clientWidth - 100) / (maxX - minX + pad),
        (stage.clientHeight - 95) / (maxZ - minZ + pad),
      ),
    );
  }
  function goto(parts: string[]) {
    trail = parts;
    district.value = parts[0] ?? "";
    level = parts.length;
    chosen = undefined;
    fit();
    draw();
  }
  function select(h: Listing) {
    trail = path(h);
    district.value = h.district;
    level = 3;
    chosen = h.id;
    cx = h.x;
    cz = h.z;
    scale = Math.min(5, (stage.clientWidth - 100) / 65);
    draw();
  }
  function draw() {
    if (done) return;
    const w = stage.clientWidth,
      h = stage.clientHeight;
    if (w < 1 || h < 1) return;
    const ratio = Math.min(2, devicePixelRatio);
    canvas.width = Math.round(w * ratio);
    canvas.height = Math.round(h * ratio);
    g.setTransform(ratio, 0, 0, ratio, 0, 0);
    const X = (x: number) => w / 2 + (x - cx) * scale,
      Z = (z: number) => h / 2 + (z - cz) * scale;
    g.fillStyle = "#eff3f1";
    g.fillRect(0, 0, w, h);
    if (rootImage.naturalWidth) {
      g.globalAlpha = 0.115;
      g.drawImage(rootImage, X(-4096), Z(-3776), 8192 * scale, 8448 * scale);
      g.globalAlpha = 1;
    }
    for (const { wall, name } of precincts) {
      g.beginPath();
      wall.forEach((p, i) =>
        i ? g.lineTo(X(p.x), Z(p.z)) : g.moveTo(X(p.x), Z(p.z)),
      );
      g.closePath();
      g.fillStyle = "#ddd8ce";
      g.strokeStyle = "#af9d83";
      g.lineWidth = 1;
      g.fill();
      g.stroke();
      const mid = wall.reduce(
        (a, p) => ({ x: a.x + p.x / wall.length, z: a.z + p.z / wall.length }),
        { x: 0, z: 0 },
      );
      const left = Math.max(0, Math.min(...wall.map((p) => X(p.x)))),
        right = Math.min(w, Math.max(...wall.map((p) => X(p.x))));
      const top = Math.max(0, Math.min(...wall.map((p) => Z(p.z)))),
        bottom = Math.min(h, Math.max(...wall.map((p) => Z(p.z))));
      if (right - left > 105 && bottom - top > 52) {
        g.textAlign = "center";
        g.font = "500 12px system-ui";
        g.fillStyle = "#766855";
        g.fillText(
          name + " · 非住宅",
          Math.max(left + 48, Math.min(right - 48, X(mid.x))),
          Math.max(top + 20, Math.min(bottom - 12, Z(mid.z))),
        );
      }
    }
    for (const l of [
      ...atlas.water.map((q) => ({ ...q, col: "#aed1d8" })),
      ...atlas.roads.map((q) => ({ ...q, col: "#f2dcad" })),
    ]) {
      g.beginPath();
      g.strokeStyle = l.col;
      g.lineWidth = Math.max(1.5, l.w * scale);
      l.p.forEach(([x, z], i) =>
        i ? g.lineTo(X(x), Z(z)) : g.moveTo(X(x), Z(z)),
      );
      g.stroke();
    }
    g.font = "500 11px system-ui";
    g.textAlign = "center";
    const placed: { x: number; z: number }[] = [];
    for (const road of atlas.roads) {
      for (let k = 1; k < road.p.length; k++) {
        const a = road.p[k - 1],
          b = road.p[k];
        const x = X((a[0] + b[0]) / 2),
          z = Z((a[1] + b[1]) / 2);
        if (
          x < 48 ||
          x > w - 48 ||
          z < 45 ||
          z > h - 35 ||
          placed.some((v) => Math.hypot(v.x - x, v.z - z) < 90)
        )
          continue;
        g.fillStyle = "#657772";
        g.fillText(road.name, x, z - 4);
        placed.push({ x, z });
      }
    }
    const metres =
      [10, 25, 50, 100, 250, 500, 1000, 2000].find((n) => n * scale >= 40) ??
      2000;
    by("listingScale").textContent = metres + " 米";
    by("listingScale").style.width = metres * scale + "px";
    if (scale > 0.45)
      for (const p of housingPlots) {
        const x = X(p.x),
          z = Z(p.z);
        if (x < -40 || z < -40 || x > w + 40 || z > h + 40) continue;
        g.fillStyle = "#e8ebdc";
        g.strokeStyle = "#bec8b8";
        g.lineWidth = 1;
        g.fillRect(x - 7 * scale, z - 3.2 * scale, 14 * scale, 17.2 * scale);
        g.strokeRect(x - 7 * scale, z - 3.2 * scale, 14 * scale, 17.2 * scale);
        g.fillStyle = "#b9c2b7";
        g.fillRect(x - 4.2 * scale, z - 2.5 * scale, 8.4 * scale, 5 * scale);
      }
    const rows = filtered(),
      groups = new Map<string, Listing[]>();
    for (const r of rows) {
      const key = level === 3 ? `${r.id + 1} 号院` : path(r)[level];
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key)!.push(r);
    }
    pins.replaceChildren();
    for (const [key, homes] of groups) {
      const anchor = listingPin(homes),
        x = X(anchor.x),
        z = Z(anchor.z);
      if (x < 0 || x > w || z < 0 || z > h) continue;
      const b = document.createElement("button");
      b.className = "listingPin";
      b.dataset.selected = String(level === 3 && chosen === homes[0].id);
      b.style.left = x + "px";
      b.style.top = z + "px";
      const pinName = document.createElement("strong");
      pinName.textContent = key;
      b.append(pinName);
      if (level < 3) {
        const count = document.createElement("small");
        count.textContent = `${homes.length} 套`;
        b.append(count);
      }
      b.onclick = () =>
        level === 3 ? select(homes[0]) : goto([...trail, key]);
      pins.append(b);
    }
    by("mapBreadcrumb").replaceChildren();
    ["全城", ...trail].forEach((part, i) => {
      const b = document.createElement("button");
      b.textContent = part;
      b.onclick = () => goto(trail.slice(0, i));
      by("mapBreadcrumb").append(b);
    });
    by("homeCount").textContent = `可入住 ${rows.length} 套`;
    side.replaceChildren();
    const detail = rows.find((r) => r.id === chosen);
    if (detail) {
      const card = document.createElement("article"),
        title = document.createElement("h3"),
        desc = document.createElement("p"),
        claim = document.createElement("button");
      title.textContent = `${detail.id + 1} 号院`;
      desc.textContent =
        path(detail).join(" · ") + `　修缮人 ${detail.sponsor}`;
      claim.textContent = "选择并入住";
      claim.className = "cta";
      claim.disabled = working;
      claim.onclick = () => void settle(detail);
      card.className = "selectedListing";
      const facts = document.createElement("div");
      facts.className = "homeFacts";
      for (const [value, caption] of [
        ["42 m²", "正房面积"],
        ["独立庭院", "院落类型"],
      ]) {
        const cell = document.createElement("span"),
          num = document.createElement("strong"),
          label = document.createElement("small");
        num.textContent = value;
        label.textContent = caption;
        cell.append(num, label);
        facts.append(cell);
      }
      card.append(title, desc, facts, claim);
      side.append(card);
    }
    for (const r of rows.filter((r) => r.id !== chosen)) {
      const b = document.createElement("button");
      b.className = "listingRow";
      const icon = document.createElement("span"),
        info = document.createElement("span"),
        number = document.createElement("strong"),
        area = document.createElement("small"),
        arrow = document.createElement("span");
      icon.className = "planGlyph";
      icon.setAttribute("aria-hidden", "true");
      number.textContent = `${r.id + 1} 号院`;
      area.textContent = [r.district, r.quarter, path(r)[2]].join(" · ");
      info.append(number, area);
      arrow.textContent = "›";
      arrow.setAttribute("aria-hidden", "true");
      b.append(icon, info, arrow);
      b.onclick = () => select(r);
      side.append(b);
    }
    by("housingHint").textContent = data.homes.length
      ? rows.length
        ? "檐廊与院落已验收，入住可领取首日 50 工。"
        : "当前筛选没有房源。"
      : "暂无可入住空宅。其他公民完成修缮后，房源会自动出现。";
  }
  function zoom(
    f: number,
    px = stage.clientWidth / 2,
    py = stage.clientHeight / 2,
  ) {
    const mx = cx + (px - stage.clientWidth / 2) / scale,
      mz = cz + (py - stage.clientHeight / 2) / scale;
    if (f > 1 && level < 3 && filtered().length) {
      const nearest = filtered().reduce((a, b) =>
        Math.hypot(a.x - mx, a.z - mz) < Math.hypot(b.x - mx, b.z - mz) ? a : b,
      );
      goto([...trail, path(nearest)[level]]);
      return;
    }
    if (f < 1 && level > 0) {
      goto(trail.slice(0, -1));
      return;
    }
    scale = Math.max(0.035, Math.min(12, scale * f));
    draw();
  }
  canvas.onwheel = (e) => {
    e.preventDefault();
    zoom(e.deltaY < 0 ? 1.3 : 1 / 1.3, e.offsetX, e.offsetY);
  };
  canvas.onpointerdown = (e) => {
    canvas.setPointerCapture(e.pointerId);
    drag = { x: e.clientX, y: e.clientY };
  };
  canvas.onpointermove = (e) => {
    if (drag) {
      cx -= (e.clientX - drag.x) / scale;
      cz -= (e.clientY - drag.y) / scale;
      drag = { x: e.clientX, y: e.clientY };
      draw();
    }
  };
  canvas.onlostpointercapture = () => (drag = undefined);
  by("housingZoomIn").onclick = () => zoom(1.5);
  by("housingZoomOut").onclick = () => zoom(1 / 1.5);
  query.oninput = () => goto([]);
  const district = by("housingDistrict") as HTMLSelectElement;
  function districts() {
    district.replaceChildren(
      new Option("全部区域", ""),
      ...[...new Set(data.homes.map((r) => r.district))].map(
        (n) => new Option(n, n),
      ),
    );
    district.value = trail[0] ?? "";
  }
  district.onchange = () => goto(district.value ? [district.value] : []);
  const obs = new ResizeObserver(() => {
    fit();
    draw();
  });
  obs.observe(stage);
  rootImage.onload = draw;
  rootImage.src = overview;
  let settle: (r: Listing) => Promise<void>;
  return await new Promise((resolve) => {
    function finish(arrival: { x: number; z: number } | null) {
      done = true;
      obs.disconnect();
      clearInterval(timer);
      wrap.hidden = true;
      gate.classList.remove("houseStage");
      resolve(arrival);
    }
    async function refresh() {
      if (working || fetching || done || document.hidden) return;
      fetching = true;
      try {
        const latest = await status();
        if (done || working) return;
        data = latest;
        if (data.member) {
          finish(null);
          return;
        }
        districts();
        draw();
      } catch (e) {
        by("housingHint").textContent = (e as Error).message;
      } finally {
        fetching = false;
      }
    }
    settle = async (r) => {
      if (working) return;
      working = true;
      draw();
      try {
        const res = await fetch("/api/civic/housing/claim/" + r.id, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: "{}",
          }),
          v = await res.json();
        if (!res.ok) throw Error(v.error);
        finish({ x: r.x, z: r.z + 15.8 });
      } catch (e) {
        working = false;
        await refresh();
        by("housingHint").textContent = (e as Error).message;
      }
    };
    by("housingLogout").onclick = async () => {
      if (
        (
          await fetch("/api/auth/logout", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: "{}",
          })
        ).ok
      )
        location.reload();
    };
    const timer = setInterval(refresh, 12000);
    by("housingRefresh").onclick = refresh;
    districts();
    fit();
    draw();
  });
}
