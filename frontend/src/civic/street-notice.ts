import { communityAt } from "../community.ts";
import { tasks, type Task, type CivicState } from "./rules.ts";
import { streetLabel, type StreetHome } from "./street-types.ts";
import plots from "../data/civic-homes.json";

export function streetNotice(
  release: () => void,
  commission: (route: string) => Promise<void>,
) {
  const el = (id: string) => document.getElementById(id)!;
  const dialog = el("streetNotice") as HTMLDialogElement,
    steps = el("streetSteps"),
    record = el("streetRecord");
  const button = el("streetCommission") as HTMLButtonElement;
  let selected: number | undefined,
    current: StreetHome | undefined,
    message = "";
  function paint(
    homes: StreetHome[],
    state: CivicState | undefined,
    busy: boolean,
  ) {
    if (!dialog.open) return;
    current = homes.find((h) => h.id === selected);
    button.hidden = true;
    steps.replaceChildren();
    if (!current) {
      record.textContent = "工牌已撤下";
      return;
    }
    const h = current,
      p = plots[h.id];
    el("streetTitle").textContent = `${h.id + 1} 号院`;
    el("streetPlace").textContent =
      `${communityAt(p.x, p.z)} · ${streetLabel(h)}`;
    for (const [key, label] of [
      ["roof", "檐廊与立柱"],
      ["yard", "窗棂与院落"],
    ] as const) {
      const li = document.createElement("li"),
        text = document.createElement("strong"),
        detail = document.createElement("span");
      text.textContent = label;
      detail.textContent = h[key]
        ? "已验收"
        : key === "yard" && !h.roof
          ? "待檐廊修好"
          : "待修缮";
      li.dataset.done = String(!!h[key]);
      li.append(text, detail);
      steps.append(li);
    }
    const task: Task = h.roof ? "yard" : "roof";
    const sponsor = h.sponsor ? `承修人 ${h.sponsor}。` : "";
    record.textContent =
      message ||
      (h.street === "ready"
        ? sponsor + "已登记为空宅，可供新公民选住。"
        : h.street === "occupied"
          ? "已有公民在这里安家。"
          : h.canRepair
            ? `${sponsor}验收后可得 ${tasks[task].pay} 工、${tasks[task].merit} 贡献。精力按 AI 实际用量结算。`
            : sponsor +
              (h.street === "underway"
                ? "此项由承修人继续完成。"
                : "完成手上已接的修缮后，可再委托这一处。"));
    button.hidden = !h.canRepair;
    button.disabled = busy || !!state?.pending;
    button.textContent = busy ? "AI 正在修缮…" : `委托 AI ${tasks[task].name}`;
  }
  button.onclick = () => {
    if (!current?.canRepair || button.disabled) return;
    button.disabled = true;
    message = "";
    void commission(
      `housing/repair/${current.id}/${current.roof ? "yard" : "roof"}`,
    );
  };
  el("streetClose").onclick = () => dialog.close();
  dialog.addEventListener("close", () => {
    selected = undefined;
    current = undefined;
    message = "";
  });
  return {
    paint,
    open(
      h: StreetHome,
      homes: StreetHome[],
      state: CivicState | undefined,
      busy: boolean,
    ) {
      release();
      selected = h.id;
      message = "";
      dialog.showModal();
      paint(homes, state, busy);
    },
    feedback(id: number, value: string) {
      if (dialog.open && selected === id) {
        message = value;
        record.textContent = value;
      }
    },
  };
}
