import { occupiedHome, streetReader } from "./street.ts";
import { selectedProvider } from "./custom-provider.ts";
import { housingMarket } from "./housing.ts";
import { gateEditing } from "./gate-editing.ts";
import { objectAccess } from "./object-access.ts";
import { creationStore } from "./creations.ts";
import { Worker } from "node:worker_threads";
import { localOwner, subscriptionKey } from "./go-subscription.ts";
import { DatabaseSync } from "node:sqlite";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { IncomingMessage, ServerResponse } from "node:http";
import {
  allowance,
  income,
  dayNumber,
  tasks,
  type Task,
  type CivicState,
} from "../../frontend/src/civic/rules.ts";
import { runDesigner, taskBudget } from "./local-designer.ts";
export function civicService(
  dir: string,
  root: string,
  designer = runDesigner,
  previewHousing = false,
) {
  const db = new DatabaseSync(path.join(dir, "accounts.sqlite"));
  const plots = JSON.parse(
    readFileSync(path.join(root, "frontend/src/data/civic-homes.json"), "utf8"),
  ) as { x: number; z: number }[];
  db.exec(
    `PRAGMA busy_timeout=5000;CREATE TABLE IF NOT EXISTS citizens(no INTEGER PRIMARY KEY, uid INTEGER UNIQUE, balance INTEGER NOT NULL DEFAULT 0,merit INTEGER NOT NULL DEFAULT 0,paid INTEGER NOT NULL,roof TEXT,yard TEXT,resident INTEGER DEFAULT 0);CREATE TABLE IF NOT EXISTS civic_log(id INTEGER PRIMARY KEY,uid INTEGER,day INTEGER,event TEXT,amount INTEGER,tokens INTEGER);CREATE INDEX IF NOT EXISTS civic_log_by_day ON civic_log(uid,day);CREATE TABLE IF NOT EXISTS civic_jobs(uid INTEGER PRIMARY KEY,task TEXT,day INTEGER,status TEXT);`,
  );
  const columns = db.prepare("PRAGMA table_info(citizens)").all();
  for (const k of ["gate", "hall"])
    if (!columns.some((c) => c.name === k))
      db.exec(
        `ALTER TABLE citizens ADD COLUMN ${k} INTEGER NOT NULL DEFAULT 0`,
      );
  if (!columns.some((c) => c.name === "gate_style"))
    db.exec("ALTER TABLE citizens ADD COLUMN gate_style TEXT");
  const housing = housingMarket(db, plots, previewHousing);
  const editGate = gateEditing(db);
  const access = objectAccess(db, root);
  const streets = streetReader(db, plots, previewHousing);
  const creations = creationStore(db, access.requireEdit, plots, root, streets);
  function tx<T>(fn: () => T) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const val = fn();
      db.exec("COMMIT");
      return val;
    } catch (e) {
      db.exec("ROLLBACK");
      throw e;
    }
  }
  const log = (
    uid: number,
    day: number,
    event: string,
    amount: number,
    tokens: number,
  ) =>
    db
      .prepare(
        "INSERT INTO civic_log(uid,day,event,amount,tokens) VALUES(?,?,?,?,?)",
      )
      .run(uid, day, event, amount, tokens);
  function issue(uid: number) {
    const row = db.prepare("SELECT * FROM citizens WHERE uid=?").get(uid);
    if (!row) return;
    const today = dayNumber(),
      days = today - Number(row.paid);
    if (days <= 0) return;
    const coins = days * income(Number(row.merit));
    db.prepare("UPDATE citizens SET paid=?,balance=balance+? WHERE uid=?").run(
      today,
      coins,
      uid,
    );
    log(uid, today, days === 1 ? "公民日薪" : `${days} 天公民日薪`, coins, 0);
  }
  function seatFounder(uid: number) {
    db.prepare(
      `INSERT INTO citizens(no,uid,paid) SELECT 1,id,? FROM users WHERE id=? AND name='Evan'
                ON CONFLICT DO NOTHING`,
    ).run(dayNumber() - 1, uid);
  }
  function enroll(uid: number) {
    if (!db.prepare("SELECT 1 FROM citizens WHERE uid=?").get(uid)) {
      seatFounder(uid);
      if (!db.prepare("SELECT 1 FROM citizens WHERE uid=?").get(uid))
        throw Error("请先选择一套已修缮的空宅办理入住");
    }
    issue(uid);
  }
  tx(() => {
    const founder = db.prepare("SELECT id FROM users WHERE name='Evan'").get();
    if (founder) {
      seatFounder(Number(founder.id));
      issue(Number(founder.id));
    }
    housing.stockPreviewHomes();
  });
  const routing = new Set<number>();
  function sweep() {
    tx(() => {
      for (const row of db
        .prepare("SELECT uid FROM citizens WHERE paid<?")
        .all(dayNumber()))
        issue(Number(row.uid));
    });
  }
  const timer = setInterval(sweep, 60000);
  timer.unref();
  function state(uid: number): CivicState {
    const r = db.prepare("SELECT * FROM citizens WHERE uid=?").get(uid)!;
    return {
      no: Number(r.no),
      balance: Number(r.balance),
      merit: Number(r.merit),
      spent: Number(
        db
          .prepare(
            "SELECT COALESCE(SUM(tokens),0) AS n FROM civic_log WHERE uid=? AND day=?",
          )
          .get(uid, dayNumber())!.n,
      ),
      pending: !!db.prepare("SELECT uid FROM civic_jobs WHERE uid=?").get(uid),
      home: occupiedHome(r),
      ledger: db
        .prepare(
          "SELECT day,event,amount,tokens FROM civic_log WHERE uid=? ORDER BY id DESC LIMIT 20",
        )
        .all(uid) as unknown as CivicState["ledger"],
    };
  }
  async function repair(
    uid: number,
    task: Task,
    key?: string,
    selectedPlot?: number,
  ) {
    const day = dayNumber();
    let remaining = 0,
      projectPlot = -1;
    tx(() => {
      enroll(uid);
      const s = state(uid);
      const target =
        selectedPlot !== undefined
          ? housing.prepare(uid, selectedPlot)
          : s.home;
      if (selectedPlot !== undefined)
        projectPlot = Number((target as Record<string, unknown>).plot);
      if (target[task] || s.pending || (task === "yard" && !target.roof))
        throw Error("任务已完成、正在处理，或尚未解锁");
      remaining = allowance(s.merit) - s.spent;
      if (remaining < taskBudget)
        throw Error("今日剩余精力不足以预留单次任务预算");
      db.prepare("INSERT INTO civic_jobs VALUES(?,?,?,?)").run(
        uid,
        task,
        day,
        "running",
      );
    });
    const result = await designer(root, dir, task, key, remaining);
    return tx(() => {
      issue(uid);
      if (result.tokens === null) {
        if (result.started) {
          db.prepare(
            "UPDATE civic_jobs SET status='unmetered' WHERE uid=?",
          ).run(uid);
        } else db.prepare("DELETE FROM civic_jobs WHERE uid=?").run(uid);
        return { error: result.error || "模型未提供用量，待核对" };
      }
      const plan = result.plan;
      let pay = 0;
      if (plan) {
        const t = tasks[task];
        pay = t.pay;
        if (selectedPlot !== undefined) {
          db.prepare(
            `UPDATE housing_projects SET ${task}=? WHERE plot=? AND sponsor=?`,
          ).run(JSON.stringify(plan), projectPlot, uid);
          db.prepare(
            "UPDATE citizens SET balance=balance+?,merit=merit+? WHERE uid=?",
          ).run(pay, t.merit, uid);
        } else
          db.prepare(
            `UPDATE citizens SET ${task}=?,balance=balance+?,merit=merit+? WHERE uid=?`,
          ).run(JSON.stringify(plan), pay, t.merit, uid);
      }
      log(
        uid,
        day,
        (selectedPlot !== undefined ? `${selectedPlot + 1} 号院 · ` : "") +
          tasks[task].name +
          (plan ? "" : "（未通过）"),
        pay,
        result.tokens,
      );
      db.prepare("DELETE FROM civic_jobs WHERE uid=?").run(uid);
      return plan
        ? { ok: true }
        : { error: result.error || "模型设计未通过验收" };
    });
  }
  return {
    close() {
      clearInterval(timer);
      db.close();
    },
    state,
    repair,
    async handle(
      uid: number,
      route: string,
      req: IncomingMessage,
      res: ServerResponse,
    ) {
      const send = (n: number, v: unknown) =>
        res
          .writeHead(n, {
            "Content-Type": "application/json; charset=utf-8",
            "Cache-Control": "no-store",
          })
          .end(JSON.stringify(v));
      try {
        if (route === "housing" && req.method === "GET") {
          const view = tx(() => {
            seatFounder(uid);
            let result = housing.listings(uid);
            if (!result.member && !result.homes.length && previewHousing) {
              housing.stockPreviewHomes();
              result = housing.listings(uid);
            }
            return result;
          });
          send(200, view);
          return;
        }
        if (
          route.startsWith("housing/claim/") &&
          req.method === "POST" &&
          req.headers["content-type"] === "application/json" &&
          (!req.headers.origin ||
            new URL(req.headers.origin).host === req.headers.host)
        ) {
          const m = /^housing\/claim\/(\d+)$/.exec(route);
          if (!m) throw Error("住宅无效");
          tx(() => {
            housing.claim(uid, Number(m[1]));
            issue(uid);
          });
          send(200, housing.listings(uid));
          return;
        }
        tx(() => enroll(uid));
        if (route === "housing/candidates" && req.method === "GET") {
          send(200, housing.candidates(uid));
          return;
        }
        if (route === "logs" || route.startsWith("gate/")) {
          send(200, await editGate(uid, route, req, state(uid)));
          return;
        }
        if (route.startsWith("access/")) {
          try {
            send(200, await access.handle(uid, route.slice(7), req));
          } catch (e) {
            send(403, { error: (e as Error).message });
          }
          return;
        }
        if (route.startsWith("creations/")) {
          send(
            200,
            await creations.handle(uid, state(uid), route.slice(10), req),
          );
          return;
        }
        if (route === "route" && req.method === "GET") {
          const url = new URL(req.url!, "http://localhost");
          const start = {
            x: Number(url.searchParams.get("x")),
            z: Number(url.searchParams.get("z")),
            y: Number(url.searchParams.get("y")),
          };
          if (
            !Object.values(start).every(Number.isFinite) ||
            Math.abs(start.x) > 4050 ||
            Math.abs(start.z) > 4630 ||
            Math.abs(start.y) > 260
          )
            throw Error("起点无效");
          const street = streets(uid),
            target = url.searchParams.get("plot");
          const dest = target === null ? state(uid).home.id : Number(target);
          if (
            target !== null &&
            (!/^\d+$/.test(target) ||
              !Number.isSafeInteger(dest) ||
              !street.some((h) => h.id === dest && h.street !== "occupied"))
          )
            throw Error("该空宅已下架或已入住，请重新选房");
          if (routing.has(uid) || routing.size >= 4)
            throw Error("正在计算路线，请稍后重试");
          routing.add(uid);
          try {
            const worker = new Worker(
              new URL("./home-route.ts", import.meta.url),
              {
                workerData: {
                  root,
                  start,
                  home: plots[dest],
                  streets: street.map((home) => ({
                    home,
                    plot: plots[home.id],
                  })),
                },
              },
            );
            try {
              const result = await new Promise<{
                points?: unknown;
                error?: string;
              }>((resolve, reject) => {
                const timer = setTimeout(
                  () => reject(Error("路线计算超时，请在街道上重试")),
                  16000,
                );
                worker.once("message", (v) => {
                  clearTimeout(timer);
                  resolve(v);
                });
                worker.once("error", (e) => {
                  clearTimeout(timer);
                  reject(e);
                });
              });
              send(result.error ? 422 : 200, result);
            } finally {
              await worker.terminate();
            }
          } finally {
            routing.delete(uid);
          }
          return;
        }
        if (route === "state" && req.method === "GET") {
          send(200, state(uid));
          return;
        }
        if (route === "homes" && req.method === "GET") {
          send(200, streets(uid));
          return;
        }
        if (
          req.method !== "POST" ||
          (req.headers.origin &&
            new URL(req.headers.origin).host !== req.headers.host) ||
          req.headers["content-type"] !== "application/json"
        ) {
          send(403, { error: "请求无效" });
          return;
        }
        if (/^door\/(gate|hall)\/(open|close)$/.test(route)) {
          const [, which, action] = route.split("/");
          db.prepare(`UPDATE citizens SET ${which}=? WHERE uid=?`).run(
            Number(action === "open"),
            uid,
          );
          send(200, state(uid));
          return;
        }
        if (route === "resident") {
          const changed = db
            .prepare(
              "UPDATE citizens SET resident=1 WHERE uid=? AND roof IS NOT NULL AND yard IS NOT NULL AND resident=0",
            )
            .run(uid);
          if (!changed.changes) throw Error("完成两项任务后可接纳一位居民");
        } else if (
          ["roof", "yard"].includes(route) ||
          /^housing\/repair\/(\d+)\/(roof|yard)$/.test(route)
        ) {
          let key = req.headers.authorization?.match(/^Bearer (.+)$/)?.[1];
          const owner = db
            .prepare("SELECT name FROM users WHERE id=?")
            .get(uid);
          if (
            !key &&
            !selectedProvider.getStore() &&
            designer === runDesigner &&
            localOwner(req, owner?.name)
          )
            key = subscriptionKey();
          if (!key && !selectedProvider.getStore() && designer === runDesigner)
            throw Error("请先在设置中连接 OpenCode Go 订阅");
          const result = await repair(
            uid,
            route.endsWith("roof") ? "roof" : "yard",
            key,
            route.startsWith("housing/")
              ? Number(route.split("/")[2])
              : undefined,
          );
          if (result.error) throw Error(result.error);
        } else {
          send(404, {});
          return;
        }
        send(200, state(uid));
      } catch (e) {
        send(409, { error: (e as Error).message });
      }
    },
  };
}
