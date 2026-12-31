import fs from "node:fs";
import os from "node:os";
import path from "node:path";

export const CONFIG_PATH = path.join(os.homedir(), ".cursor", "xd-pet-bridge.json");
export const LOG_PATH = path.join(os.homedir(), ".cursor", "xd-pet-bridge.log");

const DEFAULTS = {
  enabled: true,
  deviceUrl: "auto",
  pushTimeoutMs: 2500,
  doneTtlS: 5,
  errorTtlS: 3,
  /* Shell 先推 waiting，等网页/桌宠批准（短按=批、长按=拒） */
  approveShell: true,
  approvalTimeoutMs: 90000,
  pollDecisionMs: 400,
};

export function loadConfig() {
  try {
    const raw = JSON.parse(fs.readFileSync(CONFIG_PATH, "utf8"));
    const v = raw && typeof raw === "object" ? raw : {};
    let deviceUrl = String(v.deviceUrl ?? DEFAULTS.deviceUrl).trim().replace(/\/$/, "");
    if (!deviceUrl) deviceUrl = "auto";
    return {
      enabled: v.enabled !== false,
      deviceUrl,
      pushTimeoutMs: Math.max(500, Number(v.pushTimeoutMs) || DEFAULTS.pushTimeoutMs),
      doneTtlS: Math.max(1, Number(v.doneTtlS) || DEFAULTS.doneTtlS),
      errorTtlS: Math.max(1, Number(v.errorTtlS) || DEFAULTS.errorTtlS),
      approveShell: v.approveShell !== false,
      approvalTimeoutMs: Math.max(5000, Number(v.approvalTimeoutMs) || DEFAULTS.approvalTimeoutMs),
      pollDecisionMs: Math.max(200, Number(v.pollDecisionMs) || DEFAULTS.pollDecisionMs),
    };
  } catch {
    return { ...DEFAULTS };
  }
}

export function saveConfig(partial) {
  const cur = loadConfig();
  const next = { ...cur, ...(partial || {}) };
  fs.mkdirSync(path.dirname(CONFIG_PATH), { recursive: true });
  fs.writeFileSync(CONFIG_PATH, JSON.stringify(next, null, 2) + "\n", "utf8");
  return next;
}

export function diagLog(line) {
  try {
    fs.mkdirSync(path.dirname(LOG_PATH), { recursive: true });
    fs.appendFileSync(LOG_PATH, `[${new Date().toISOString()}] ${line}\n`, "utf8");
  } catch {
    /* ignore */
  }
}
