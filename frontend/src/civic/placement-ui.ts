import type { Region, Volume } from "./regions.ts";
interface Areas {
  home: Volume;
  granted: Region[];
  managed: Region[];
}
export function setupRegionGrants(
  api: (route: string, body?: unknown) => Promise<any>,
) {
  const byId = (id: string) => document.getElementById(id)!,
    input = (id: string) => byId(id) as HTMLInputElement;
  const access = byId("regionDialog") as HTMLDialogElement;
  let areas: Areas;
  function boxText(v: Volume) {
    return `X ${v.minX.toFixed(2)} ～ ${v.maxX.toFixed(2)}　Y ${v.minY.toFixed(2)} ～ ${v.maxY.toFixed(2)}　Z ${v.minZ.toFixed(2)} ～ ${v.maxZ.toFixed(2)}`;
  }
  const keys = ["minX", "maxX", "minY", "maxY", "minZ", "maxZ"] as const;
  async function grants(fill: boolean) {
    areas = await api("regions");
    byId("myPlotBounds").textContent = "我的宅地　" + boxText(areas.home);
    if (fill)
      for (const k of keys)
        input("area" + k).value = String(Number(areas.home[k].toFixed(4)));
    const list = byId("areaGrants");
    list.replaceChildren();
    for (const r of areas.managed) {
      const row = document.createElement("p"),
        btn = document.createElement("button");
      row.textContent = `${r.name} · 账号 ${r.uid} · ${boxText(r.volume)} `;
      btn.textContent = "撤销";
      btn.onclick = async () => {
        try {
          await api("revoke-region", { id: r.id });
          await grants(false);
        } catch (e) {
          byId("areaNotice").textContent = (e as Error).message;
        }
      };
      row.append(btn);
      list.append(row);
    }
  }
  byId("manageAreas").onclick = async () => {
    access.showModal();
    try {
      await grants(true);
    } catch (e) {
      byId("areaNotice").textContent = (e as Error).message;
    }
  };
  byId("areaClose").onclick = () => access.close();
  (byId("areaForm") as HTMLFormElement).onsubmit = async (e) => {
    e.preventDefault();
    try {
      await api("grant-region", {
        name: input("areaName").value,
        uid: input("areaUid").valueAsNumber,
        volume: Object.fromEntries(
          keys.map((k) => [k, input("area" + k).valueAsNumber]),
        ),
      });
      byId("areaNotice").textContent = "摆放授权已保存";
      await grants(false);
    } catch (err) {
      byId("areaNotice").textContent = (err as Error).message;
    }
  };
}
