import { workThumbnails, type ThumbnailWork } from "./work-thumbnails.ts";
import type { SceneProduct } from "./scene-placement.ts";

type Draft = SceneProduct & ThumbnailWork;
export function workTray(
  load: () => Promise<Draft[]>,
  equip: (p: Draft) => void,
  manage: () => void,
  create: () => void,
) {
  const el = (id: string) => document.getElementById(id)!;
  const root = el("workTray"),
    slots = el("workSlots"),
    status = el("workTrayStatus"),
    thumbs = workThumbnails(slots);
  let epoch = 0,
    selected = 0,
    buttons: HTMLButtonElement[] = [];
  function close() {
    epoch++;
    root.hidden = true;
    document.body.classList.remove("choosingWork");
    thumbs.clear();
  }
  function focusSlot(i: number) {
    selected = i;
    buttons.forEach((btn, j) => {
      btn.tabIndex = j === i ? 0 : -1;
    });
    buttons[i]?.focus({ preventScroll: true });
    buttons[i]?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }
  function open() {
    const token = ++epoch;
    selected = 0;
    buttons = [];
    thumbs.clear();
    slots.replaceChildren();
    root.hidden = false;
    document.body.classList.add("choosingWork");
    status.textContent = "正在取作品…";
    root.focus({ preventScroll: true });
    void load()
      .then((list) => {
        if (token !== epoch) return;
        for (const p of list.filter((w) => w.state === "草案")) {
          const btn = document.createElement("button"),
            img = document.createElement("img"),
            label = document.createElement("span");
          btn.type = "button";
          btn.className = "workSlot";
          btn.dataset.id = String(p.id);
          btn.tabIndex = -1;
          img.alt = "";
          label.textContent = p.blueprint.name;
          btn.setAttribute("aria-label", "拿起" + p.blueprint.name);
          btn.append(img, label);
          const index = buttons.length;
          btn.onfocus = () => {
            selected = index;
          };
          btn.onclick = () => {
            close();
            equip(p);
          };
          slots.append(btn);
          buttons.push(btn);
          thumbs.watch(img, p);
        }
        status.textContent = buttons.length ? "" : "这里还没有待摆放的作品。";
        if (buttons.length && document.activeElement === root) focusSlot(0);
        else if (buttons.length) buttons[0].tabIndex = 0;
      })
      .catch((e) => {
        if (token === epoch) status.textContent = (e as Error).message;
      });
  }
  el("workTrayClose").onclick = close;
  el("workManage").onclick = () => {
    close();
    manage();
  };
  el("workNew").onclick = () => {
    close();
    create();
  };
  return {
    open,
    close,
    visible: () => !root.hidden,
    command(e: KeyboardEvent) {
      if (root.hidden) return false;
      if (e.code === "Escape" || e.code === "KeyP") {
        if (!e.repeat) close();
        return true;
      }
      if (
        buttons.length &&
        (e.code === "ArrowLeft" || e.code === "ArrowRight")
      ) {
        focusSlot(
          (selected + buttons.length + (e.code === "ArrowLeft" ? -1 : 1)) %
            buttons.length,
        );
        return true;
      }
      return false;
    },
  };
}
