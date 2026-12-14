import { ensembles, hairStyles, outfits } from "./wardrobe.ts";
import type { FaceStyle } from "./face-schema.ts";

type Tab = "ensemble" | "hair" | "outfit";
const catalogs = { ensemble: ensembles, hair: hairStyles, outfit: outfits };
const labels = { ensemble: "整套搭配", hair: "发式", outfit: "衣装" };
export function wardrobePicker(
  root: HTMLElement,
  face: FaceStyle,
  show: (portrait: boolean) => void,
  change: (patch: Partial<FaceStyle>) => void,
) {
  let tab: Tab = "ensemble";
  const tabs = document.createElement("div");
  tabs.className = "dresserTabs";
  tabs.setAttribute("aria-label", "试穿类别");
  const grid = document.createElement("div");
  grid.className = "dresserGrid";
  const selected = (i: number) =>
    tab === "ensemble"
      ? ["hair", "outfit", "robe"].every(
          (k) =>
            face[k as "hair" | "outfit" | "robe"] ===
            ensembles[i][k as "hair" | "outfit" | "robe"],
        )
      : face[tab] === i;
  let selectedStyle = "";
  function sync() {
    const signature = `${tab}/${face.hair}/${face.outfit}/${face.robe}`;
    if (signature === selectedStyle) return;
    selectedStyle = signature;
    for (const b of grid.querySelectorAll<HTMLButtonElement>("button"))
      b.setAttribute("aria-pressed", String(selected(Number(b.dataset.index))));
  }
  function draw() {
    for (const b of tabs.querySelectorAll("button"))
      b.setAttribute("aria-pressed", String(b.dataset.tab === tab));
    grid.replaceChildren();
    selectedStyle = "";
    catalogs[tab].forEach((item, index) => {
      const b = document.createElement("button"),
        pic = document.createElement("img"),
        caption = document.createElement("span");
      b.type = "button";
      b.dataset.index = String(index);
      b.setAttribute("aria-label", item.name);
      pic.alt = "";
      pic.loading = "lazy";
      pic.decoding = "async";
      pic.src = `./洛阳漫游资源/wardrobe/${tab}-${index}.webp`;
      caption.textContent = item.name;
      b.append(pic, caption);
      b.onclick = () => {
        show(tab === "hair");
        if (tab === "ensemble") {
          const { hair, outfit, robe } = ensembles[index];
          change({ hair, outfit, robe });
        } else change({ [tab]: index });
      };
      grid.append(b);
    });
    grid.scrollTop = 0;
    sync();
  }
  for (const id of Object.keys(labels) as Tab[]) {
    const b = document.createElement("button");
    b.type = "button";
    b.dataset.tab = id;
    b.textContent = labels[id];
    b.onclick = () => {
      tab = id;
      draw();
      show(id === "hair");
    };
    tabs.append(b);
  }
  root.replaceChildren(tabs, grid);
  draw();
  return sync;
}
