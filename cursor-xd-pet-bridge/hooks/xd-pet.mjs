#!/usr/bin/env node
/**
 * Cursor Agent Hook → xd 桌宠（只提醒，不代批）
 * - Write / Shell 审核：waiting（对应 Cursor「运行/跳过」）
 * - 真正执行后 → running；结束 done/error
 */
import { loadConfig, diagLog } from "../lib/config.js";
import { pushState } from "../lib/pet.js";

/** Cursor 常弹「运行」确认的工具 → 提醒脸 waiting */
const WAIT_TOOLS = new Set(["write", "delete", "editnotebook"]);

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

function pathHint(ev) {
  const input = ev.tool_input || ev.input || {};
  const p = String(input.path || input.file_path || input.target || "").trim();
  return (p || toolName(ev) || "Write").slice(0, 64);
}

function needsWaitFace(tool) {
  return WAIT_TOOLS.has(String(tool || "").toLowerCase());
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
  const t = toolName(ev) || shellHint(ev);
  diagLog(`hook=${name || "?"} tool=${t} enabled=${cfg.enabled ? 1 : 0}`);

  if (!cfg.enabled) {
    out({});
    return;
  }

  try {
    if (name === "beforeShellExecution") {
      await pushState("waiting", {
        tool: "Shell",
        hint: shellHint(ev),
        ttl_s: 120,
      });
      out({});
      return;
    }

    if (name === "afterShellExecution") {
      await pushState("running", { tool: "Shell", hint: shellHint(ev) });
      out({});
      return;
    }

    if (name === "preToolUse") {
      if (/^shell$/i.test(t)) {
        out({});
        return;
      }
      if (needsWaitFace(t)) {
        await pushState("waiting", {
          tool: t,
          hint: pathHint(ev),
          ttl_s: 120,
        });
        out({});
        return;
      }
      await pushState("running", { tool: t });
      out({});
      return;
    }

    if (name === "postToolUse") {
      const tool = toolName(ev) || "Tool";
      if (/^shell$/i.test(tool)) {
        out({});
        return;
      }
      await pushState("running", {
        tool,
        hint: pathHint(ev),
      });
      out({});
      return;
    }

    if (name === "beforeMCPExecution") {
      await pushState("running", { tool: toolName(ev) || "MCP" });
      out({});
      return;
    }

    if (name === "postToolUseFailure") {
      const failType = String(ev.failure_type || "").toLowerCase();
      if (failType === "permission_denied" || /skip|跳过|denied|cancel/i.test(String(ev.error_message || ""))) {
        await pushState("idle", {});
        out({});
        return;
      }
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
