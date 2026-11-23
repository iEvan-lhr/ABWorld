import { goBaseURL, goModel } from "../go-provider.ts";
import { checkChat, type Connection } from "../workshop/model.ts";
import { localModelHost, modelBase } from "../model-base.ts";
let configured: Connection | undefined;
export function characterAI() {
  return configured;
}
export function setupCharacterAI(): Promise<void> {
  const by = (id: string) => document.getElementById(id)!,
    field = (id: string) => by(id) as HTMLInputElement;
  const panel = by("arrivalAI") as HTMLDialogElement,
    form = by("arrivalAIForm") as HTMLFormElement,
    submit = by("arrivalAIConnect") as HTMLButtonElement,
    provider = field("arrivalProvider"),
    url = field("arrivalURL"),
    model = field("arrivalModel"),
    key = field("arrivalKey"),
    status = by("arrivalAIStatus");
  let request: AbortController | undefined;
  function stored(k: string) {
    try {
      return localStorage.getItem("abworld.model." + k) || "";
    } catch {
      return "";
    }
  }
  function transport() {
    let warn = false;
    try {
      const u = modelBase(url.value);
      warn =
        provider.value === "custom" &&
        u.protocol === "http:" &&
        !localModelHost(u.hostname);
    } catch {}
    by("arrivalWarning").hidden = !warn;
  }
  function setProvider() {
    const go = provider.value === "go";
    url.value = go ? goBaseURL : stored("url") || "http://127.0.0.1:11434/v1";
    url.readOnly = go;
    model.value = go ? goModel : stored("id");
    key.value = "";
    status.textContent = "";
    transport();
  }
  provider.value = configured
    ? configured.go
      ? "go"
      : "custom"
    : stored("provider") === "custom"
      ? "custom"
      : "go";
  setProvider();
  if (configured) {
    url.value = configured.url;
    model.value = configured.model;
    key.value = configured.key;
    transport();
  }
  provider.onchange = setProvider;
  url.oninput = () => {
    key.value = "";
    transport();
  };
  panel.showModal();
  return new Promise((resolve) => {
    const finish = () => {
      request?.abort();
      panel.close();
      key.value = "";
      resolve();
    };
    panel.oncancel = (e) => {
      e.preventDefault();
      finish();
    };
    by("arrivalSkip").onclick = finish;
    form.onsubmit = async (e) => {
      e.preventDefault();
      if (request) return;
      const ctrl = (request = new AbortController());
      const timer = setTimeout(() => ctrl.abort(), 120000);
      const controls = [provider, url, model, key, submit];
      controls.forEach((c) => (c.disabled = true));
      const c: Connection = {
        go: provider.value === "go",
        url: url.value.trim(),
        model: model.value.trim(),
        key: key.value.trim(),
      };
      status.textContent = "正在测试对话连接…";
      try {
        await checkChat(c, ctrl.signal);
        if (ctrl.signal.aborted) return;
        configured = c;
        try {
          localStorage.setItem(
            "abworld.model.provider",
            c.go ? "go" : "custom",
          );
          if (!c.go) localStorage.setItem("abworld.model.url", c.url);
          localStorage.setItem(
            "abworld.model." + (c.go ? "goId" : "id"),
            c.model,
          );
        } catch {}
        finish();
      } catch (err) {
        if (panel.open)
          status.textContent = ctrl.signal.aborted
            ? "测试已取消或超时"
            : (err as Error).message;
      } finally {
        clearTimeout(timer);
        request = undefined;
        controls.forEach((c) => (c.disabled = false));
      }
    };
  });
}
