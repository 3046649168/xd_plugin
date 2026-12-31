import { loadConfig, diagLog } from "./config.js";
import { discoverPet, isAutoDeviceUrl, loadCachedDeviceUrl, saveCachedDeviceUrl } from "./discover.js";
import { getAgent, pushAgent } from "./push.js";

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

let resolving = null;

export async function resolveDeviceUrl(config) {
  const cfg = config || loadConfig();
  if (!isAutoDeviceUrl(cfg.deviceUrl)) {
    return String(cfg.deviceUrl).replace(/\/$/, "");
  }
  const cached = loadCachedDeviceUrl();
  if (cached) return cached;
  if (!resolving) {
    resolving = discoverPet({ prefer: cached, timeoutMs: 400 })
      .then((url) => {
        saveCachedDeviceUrl(url);
        return url;
      })
      .finally(() => {
        resolving = null;
      });
  }
  return resolving;
}

/**
 * @param {"idle"|"running"|"waiting"|"done"|"error"|"offline"} state
 * @param {{ tool?: string, hint?: string, ttl_s?: number, approval_id?: string }} extra
 */
export async function pushState(state, extra = {}) {
  const cfg = loadConfig();
  if (!cfg.enabled) {
    diagLog("skip (disabled)");
    return { skipped: true };
  }
  try {
    const url = await resolveDeviceUrl(cfg);
    const payload = {
      state,
      source: "cursor",
      tool: extra.tool ? String(extra.tool).slice(0, 48) : undefined,
      hint: extra.hint ? String(extra.hint).slice(0, 64) : undefined,
      ttl_s: extra.ttl_s,
      approval_id: extra.approval_id,
    };
    const j = await pushAgent(url, payload, { timeoutMs: cfg.pushTimeoutMs });
    diagLog(`push ${state} tool=${payload.tool || "-"} ok`);
    return j;
  } catch (e) {
    const msg = e?.message || String(e);
    diagLog(`push FAIL ${state}: ${msg}`);
    /* 缓存可能过期：清掉再试一次发现 */
    try {
      if (/push|fetch|abort|ECONN|timeout/i.test(msg)) {
        const url = await discoverPet({ timeoutMs: 350 });
        saveCachedDeviceUrl(url);
        const j = await pushAgent(
          url,
          {
            state,
            source: "cursor",
            tool: extra.tool,
            hint: extra.hint,
            ttl_s: extra.ttl_s,
          },
          { timeoutMs: cfg.pushTimeoutMs }
        );
        diagLog(`push ${state} after rediscover ok`);
        return j;
      }
    } catch (e2) {
      diagLog(`rediscover FAIL: ${e2?.message || e2}`);
    }
    return { ok: 0, error: msg };
  }
}

/**
 * 推 waiting 后轮询 pending_decision（approve|reject）。
 * @returns {"approve"|"reject"|"timeout"|"error"}
 */
export async function waitPetDecision({ tool, hint, approvalId } = {}) {
  const cfg = loadConfig();
  const apr = String(approvalId || `cur_${Date.now()}`);
  await pushState("waiting", {
    tool: tool || "Shell",
    hint: hint || "短按批准 · 长按拒绝",
    approval_id: apr,
    ttl_s: Math.ceil(cfg.approvalTimeoutMs / 1000),
  });

  const deadline = Date.now() + cfg.approvalTimeoutMs;
  try {
    const url = await resolveDeviceUrl(cfg);
    while (Date.now() < deadline) {
      await sleep(cfg.pollDecisionMs);
      try {
        const j = await getAgent(url, { timeoutMs: cfg.pushTimeoutMs });
        const d = String(j?.pending_decision || "").toLowerCase();
        if (d === "approve" || d === "reject") {
          diagLog(`decision=${d} apr=${apr}`);
          return d;
        }
      } catch {
        /* keep polling */
      }
    }
    diagLog(`decision timeout apr=${apr}`);
    return "timeout";
  } catch (e) {
    diagLog(`waitDecision err: ${e?.message || e}`);
    return "error";
  }
}
