import { fabricDyes } from "../player/wardrobe.ts";
import { naturalSuggestion } from "../player/face-generation.ts";
import { looks, faceTraits, type FaceStyle } from "../player/face-schema.ts";
import { modelBase, localModelHost } from "../model-base.ts";
import { goBaseURL } from "../go-provider.ts";
import { instructions, parseBlueprint } from "./blueprint.ts";
export interface Connection {
  url: string;
  model: string;
  key: string;
  go?: boolean;
}
function endpoint(base: string, path: string) {
  const u = modelBase(base);
  u.pathname = u.pathname.replace(/\/+$/, "") + "/" + path;
  return u.href;
}
async function request(
  c: Connection,
  path: string,
  signal: AbortSignal,
  body?: object,
) {
  const headers: Record<string, string> = {};
  if (c.key) headers.Authorization = "Bearer " + c.key;
  if (body) headers["Content-Type"] = "application/json";
  const goCatalog = c.go && path === "models";
  if (goCatalog) delete headers.Authorization;
  const localRelay =
    c.go &&
    !goCatalog &&
    typeof location !== "undefined" &&
    (location.protocol === "https:" ||
      ["127.0.0.1", "localhost", "[::1]"].includes(location.hostname)) &&
    /^https?:$/.test(location.protocol);
  const customRelay =
    !c.go &&
    typeof location !== "undefined" &&
    /^https?:$/.test(location.protocol) &&
    !localModelHost(modelBase(c.url).hostname);
  if (customRelay) {
    headers["Content-Type"] = "application/json";
    headers["X-ABWorld-Base"] = encodeURIComponent(modelBase(c.url).href);
    headers["X-ABWorld-Model"] = encodeURIComponent(c.model);
  }
  const url = customRelay
    ? "/api/model/custom/" + (body ? "chat" : "models")
    : goCatalog
      ? goBaseURL + "/models"
      : localRelay
        ? "/api/model/go/chat"
        : endpoint(c.go ? goBaseURL : c.url, path);
  let r: Response;
  try {
    r = await fetch(url, {
      method: customRelay || body ? "POST" : "GET",
      headers,
      signal,
      redirect: "error",
      credentials: localRelay || customRelay ? "same-origin" : "omit",
      referrerPolicy: "no-referrer",
      body: customRelay
        ? JSON.stringify(body ?? {})
        : body
          ? JSON.stringify(body)
          : undefined,
    });
  } catch (e) {
    if (signal.aborted) throw e;
    throw Error(
      "浏览器无法连接模型。请检查服务地址、浏览器跨域许可（CORS）和网络。",
    );
  }
  if ((localRelay || customRelay) && !r.ok) {
    if (r.headers.get("X-ABWorld-Model-Upstream") === "1")
      throw Error(
        `${customRelay ? "自定义模型服务" : "OpenCode Go"}返回 HTTP ${r.status}。${r.status === 401 || r.status === 403 ? "请检查该服务的密钥与模型权限。" : r.status === 404 ? "请检查基础地址及模型名称。" : "请检查上游服务状态。"}`,
      );
    const detail = await r.json().catch(() => null);
    throw Error(
      typeof detail?.error === "string"
        ? detail.error
        : "请重新登录洛阳城后测试连接。",
    );
  }
  if (!r.ok)
    throw Error(
      `模型服务返回 HTTP ${r.status}。${r.status === 401 || r.status === 403 ? "请检查密钥和来源权限。" : r.status === 404 ? "请检查 /v1 地址与模型名称。" : "请检查模型服务状态或参数。"}`,
    );
  return r.json();
}
export async function models(
  c: Connection,
  signal: AbortSignal,
): Promise<string[]> {
  const data = await request(c, "models", signal);
  if (!Array.isArray(data.data))
    throw Error("模型服务返回了无法识别的模型列表");
  return data.data
    .filter(
      (m: { api?: Record<string, unknown> }) =>
        !c.go || !!m.api?.["chat-completions"],
    )
    .map((m: { id?: unknown }) => m?.id)
    .filter((id: unknown) => typeof id === "string");
}
export async function generate(
  c: Connection,
  text: string,
  signal: AbortSignal,
) {
  if (!c.model.trim() || !text.trim()) throw Error("请填写模型名称和物件描述");
  const messages = [
    { role: "system", content: instructions },
    { role: "user", content: text.trim().slice(0, 2000) },
  ];
  for (let n = 0; ; n++) {
    const data = await request(c, "chat/completions", signal, {
      model: c.model,
      messages,
      stream: false,
      temperature: 0.25,
    });
    const answer = data.choices?.[0]?.message?.content;
    if (typeof answer !== "string" || answer.length > 64000)
      throw Error("模型没有返回有效的建模内容");
    try {
      return parseBlueprint(
        JSON.parse(
          answer
            .trim()
            .replace(/^```(?:json)?\s*/i, "")
            .replace(/\s*```$/, ""),
        ),
      );
    } catch (e) {
      if (n) throw Error("模型蓝图未通过检查：" + (e as Error).message);
      messages.push(
        { role: "assistant", content: answer },
        {
          role: "user",
          content: "请修复并仅输出完整 JSON：" + (e as Error).message,
        },
      );
    }
  }
}

export async function checkChat(c: Connection, signal: AbortSignal) {
  if (!c.model.trim()) throw Error("请填写或选择模型名");

  const result = await request(c, "chat/completions", signal, {
    model: c.model,
    stream: false,
    messages: [{ role: "user", content: "Reply with OK." }],
  });
  if (typeof result.choices?.[0]?.message?.content !== "string")
    throw Error("响应缺少对话内容");
}

export async function suggestAppearance(
  c: Connection,
  description: string,
  current: FaceStyle,
  signal: AbortSignal,
) {
  const palette = {
    skin: ["浅米", "暖米", "麦色", "古铜", "深棕"],
    robe: fabricDyes.map((d) => d.name),
  };
  const schema = `Return only one JSON object containing character appearance parameters. Include a scope field: "portrait" for an overall look or broad request such as 帅一点, or "detail" when the user names a local feature to edit. Include only the appearance parameters that need changing. Use a relaxed human expression. For broad aesthetic descriptions such as 帅一点 choose two or three modest changes, usually 0.08–0.25 from current. Larger values mark distinctive features and should be rare. Coordinate chin, cheek and jaw proportions. Do not stack corner lift, Cupid’s bow and lip fullness to express attractiveness. Preserve all unmentioned features, coloring, gender and clothes. Each numeric slider ranges from -1 to 1: ${JSON.stringify(faceTraits)}. For choices use the zero-based index within each array: ${JSON.stringify({ ...looks, ...palette })}. Do not output code or mesh data.`;
  const result = await request(c, "chat/completions", signal, {
    model: c.model,
    stream: false,
    messages: [
      { role: "system", content: schema },
      { role: "user", content: JSON.stringify({ description, current }) },
    ],
  });
  const raw = result.choices?.[0]?.message?.content;
  if (typeof raw !== "string" || raw.length > 16000)
    throw Error("模型返回的角色方案无效");
  try {
    return naturalSuggestion(
      JSON.parse(
        raw
          .trim()
          .replace(/^```(?:json)?\s*/i, "")
          .replace(/\s*```$/, ""),
      ),
      current,
    );
  } catch (e) {
    if (e instanceof SyntaxError)
      throw Error("模型返回的角色参数不完整，请重试");
    throw e;
  }
}
