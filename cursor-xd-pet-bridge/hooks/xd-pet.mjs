#!/usr/bin/env node
/**
 * Cursor Agent Hook → xd 桌宠（只提醒，不代批）
 * - Shell：waiting 提醒一下再 running，立刻 allow
 * - 其它工具：running
 * - 失败/结束：error/done/idle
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
  return String(ev.tool_name || ev.toolName || "").slice(0, 48);
}

function shellHint(ev) {
  const cmd = String(ev.command || "").replace(/\s+/g, " ").trim();
  return (cmd || "Shell").slice(0, 64);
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
  diagLog(`hook=${name || "?"} tool=${toolName(ev) || shellHint(ev)} enabled=${cfg.enabled ? 1 : 0}`);

  if (!cfg.enabled) {
    out({});
    return;
  }

  try {
    if (name === "beforeShellExecution") {
      await pushState("waiting", {
        tool: "Shell",
        hint: shellHint(ev),
        ttl_s: 3,
      });
      await pushState("running", { tool: "Shell", hint: shellHint(ev) });
      out({ permission: "allow" });
      return;
    }

    if (name === "preToolUse") {
      const t = toolName(ev) || "Tool";
      if (/^shell$/i.test(t)) {
        out({});
        return;
      }
      await pushState("running", { tool: t });
      out({});
      return;
    }

    if (name === "beforeMCPExecution") {
      await pushState("running", { tool: toolName(ev) || "MCP" });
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
