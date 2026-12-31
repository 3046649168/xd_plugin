#!/usr/bin/env node
/**
 * Cursor Agent Hook → xd 桌宠状态
 * MVP：preToolUse→running；postToolUseFailure→error；stop→done/error/idle
 * 不拦截工具（返回 {}），摸头审批后续再做。
 */
import { loadConfig, diagLog } from "../lib/config.js";
import { pushState } from "../lib/pet.js";

function readStdin() {
  return new Promise((resolve, reject) => {
    const chunks = [];
    process.stdin.setEncoding("utf8");
    process.stdin.on("data", (c) => chunks.push(c));
    process.stdin.on("end", () => {
      const raw = chunks.join("").trim();
      if (!raw) {
        resolve({});
        return;
      }
      try {
        resolve(JSON.parse(raw));
      } catch (e) {
        reject(e);
      }
    });
    process.stdin.on("error", reject);
  });
}

function out(obj) {
  process.stdout.write(JSON.stringify(obj || {}) + "\n");
}

function toolName(ev) {
  return String(ev.tool_name || ev.toolName || ev.command || "").slice(0, 48);
}

async function main() {
  let ev = {};
  try {
    ev = await readStdin();
  } catch (e) {
    diagLog(`stdin parse fail: ${e?.message || e}`);
    out({});
    return;
  }

  const name = String(ev.hook_event_name || "").trim();
  const cfg = loadConfig();
  diagLog(`hook=${name || "?"} tool=${toolName(ev) || "-"} enabled=${cfg.enabled ? 1 : 0}`);

  if (!cfg.enabled) {
    out({});
    return;
  }

  try {
    if (name === "preToolUse" || name === "beforeShellExecution" || name === "beforeMCPExecution") {
      await pushState("running", { tool: toolName(ev) || "Tool" });
      out({});
      return;
    }

    if (name === "postToolUseFailure") {
      await pushState("error", {
        tool: toolName(ev) || "Tool",
        hint: String(ev.error_message || ev.failure_type || "fail").slice(0, 64),
        ttl_s: cfg.errorTtlS,
      });
      out({});
      return;
    }

    if (name === "stop") {
      const status = String(ev.status || "completed");
      if (status === "error") {
        await pushState("error", { hint: "agent error", ttl_s: cfg.errorTtlS });
      } else if (status === "aborted") {
        await pushState("idle", {});
      } else {
        await pushState("done", { hint: "完成", ttl_s: cfg.doneTtlS });
      }
      out({});
      return;
    }

    if (name === "sessionEnd") {
      await pushState("idle", {});
      out({});
      return;
    }

    out({});
  } catch (e) {
    diagLog(`hook err: ${e?.message || e}`);
    out({});
  }
}

main().catch((e) => {
  diagLog(`fatal: ${e?.message || e}`);
  out({});
  process.exit(0);
});
