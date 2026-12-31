/**
 * dsh-xd-pet-bridge — DeepSeek Harness host plugin
 *
 * IMPORTANT: Cordis waterfalls (tools/pre-execute, approval/request, …):
 * always `return await next()` — never return undefined / bare return.
 * Otherwise host reads gate.kind → all tools die.
 */

import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { createStateMachine } from "./state-machine.js";
import { pushAgent, getAgent } from "./push.js";
import { STATES } from "./protocol.js";
import { discoverPet, isAutoDeviceUrl, saveCachedDeviceUrl } from "./discover.js";

export const name = "xd-pet-bridge";

const DEFAULTS = {
  enabled: true,
  /* auto = 局域网自动找桌宠，用户不用填 IP */
  deviceUrl: "auto",
  pollDecisionMs: 400,
  pushTimeoutMs: 2500,
  doneHoldMs: 5000,
  errorHoldMs: 2500,
  offlineFailStreak: 3,
  /* false: 宠物/预览直接答审批，不拉起 Harness 弹窗（避免批准后弹窗挂死） */
  approvalUiFallback: false,
};

export const Config = {
  ["~standard"]: {
    version: 1,
    vendor: "dsh-xd-pet-bridge",
    validate(value) {
      const v = value && typeof value === "object" ? value : {};
      let deviceUrl = String(v.deviceUrl ?? DEFAULTS.deviceUrl).trim().replace(/\/$/, "");
      if (!deviceUrl) deviceUrl = "auto";
      return {
        value: {
          enabled: v.enabled !== false,
          deviceUrl,
          pollDecisionMs: Math.max(200, Number(v.pollDecisionMs) || DEFAULTS.pollDecisionMs),
          pushTimeoutMs: Math.max(500, Number(v.pushTimeoutMs) || DEFAULTS.pushTimeoutMs),
          doneHoldMs: Math.max(500, Number(v.doneHoldMs) || DEFAULTS.doneHoldMs),
          errorHoldMs: Math.max(500, Number(v.errorHoldMs) || DEFAULTS.errorHoldMs),
          offlineFailStreak: Math.max(1, Number(v.offlineFailStreak) || DEFAULTS.offlineFailStreak),
          approvalUiFallback: v.approvalUiFallback === true,
        },
      };
    },
  },
};

function resolveConfig(input) {
  const result = Config["~standard"].validate(input);
  if (result.issues) return { ...DEFAULTS };
  return result.value;
}

function diagLog(line) {
  try {
    const file = path.join(os.homedir(), ".dsh", "xd-pet-bridge.log");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.appendFileSync(file, `[${new Date().toISOString()}] ${line}\n`, "utf8");
  } catch {
    /* ignore */
  }
}

export function apply(ctx, input) {
  const config = resolveConfig(input);
  const log = ctx.logger?.("xd-pet-bridge") || {
    info: (...a) => console.log("[xd-pet-bridge]", ...a),
    warn: (...a) => console.warn("[xd-pet-bridge]", ...a),
  };
  const sm = createStateMachine();

  let pollTimer = null;
  let holdTimer = null;
  let disposed = false;
  let failStreak = 0;
  let holdingKind = null;
  let sawRunning = false;
  let lastFace = STATES.idle;
  let liveUrl = isAutoDeviceUrl(config.deviceUrl) ? "" : config.deviceUrl;
  let discovering = null;

  diagLog(`apply enabled=${config.enabled} deviceUrl=${config.deviceUrl}`);
  log.info?.(
    config.enabled
      ? isAutoDeviceUrl(config.deviceUrl)
        ? "已开启 · 自动找桌宠"
        : `已开启 → ${config.deviceUrl}`
      : "已关闭"
  );

  async function ensureUrl(force = false) {
    if (disposed) return "";
    if (!force && liveUrl) return liveUrl;
    if (discovering) return discovering;
    discovering = (async () => {
      try {
        const prefer = !isAutoDeviceUrl(config.deviceUrl) ? config.deviceUrl : liveUrl;
        const url = await discoverPet({
          prefer,
          timeoutMs: Math.min(600, config.pushTimeoutMs),
          onProgress: (m) => diagLog(`discover ${m}`),
        });
        liveUrl = url;
        log.info?.(`已连上桌宠 ${url}`);
        diagLog(`discover ok ${url}`);
        return url;
      } catch (e) {
        const msg = e?.message || String(e);
        log.warn?.(`找不到桌宠: ${msg}`);
        diagLog(`discover FAIL ${msg}`);
        return "";
      } finally {
        discovering = null;
      }
    })();
    return discovering;
  }

  async function pushFolded(folded, extra = {}) {
    if (!config.enabled || disposed || !folded) return false;
    const url = await ensureUrl(false);
    if (!url) return false;
    const payload = {
      state: folded.state,
      source: "dsh",
      tool: folded.tool || undefined,
      approval_id: folded.approval_id || undefined,
      hint: extra.hint,
      ttl_s:
        folded.state === STATES.done
          ? Math.ceil(config.doneHoldMs / 1000)
          : folded.state === STATES.error
            ? Math.ceil(config.errorHoldMs / 1000)
            : folded.state === STATES.waiting
              ? 90
              : undefined,
    };
    try {
      await pushAgent(url, payload, { timeoutMs: config.pushTimeoutMs });
      saveCachedDeviceUrl(url);
      if (failStreak > 0) log.info?.("pet reconnected");
      failStreak = 0;
      lastFace = folded.state;
      sm.forcePushKey(folded);
      diagLog(`push ok state=${payload.state} tool=${payload.tool || "-"}`);
      return true;
    } catch (e) {
      failStreak += 1;
      const msg = e?.message || String(e);
      log.warn?.(`pet push failed: ${msg}`);
      diagLog(`push FAIL#${failStreak} ${msg}`);
      if (failStreak >= 2) {
        liveUrl = "";
        const again = await ensureUrl(true);
        if (again && again !== url) {
          try {
            await pushAgent(again, payload, { timeoutMs: config.pushTimeoutMs });
            saveCachedDeviceUrl(again);
            failStreak = 0;
            lastFace = folded.state;
            sm.forcePushKey(folded);
            diagLog(`push ok after rediscover state=${payload.state}`);
            return true;
          } catch {
            /* fall through */
          }
        }
      }
      if (failStreak >= config.offlineFailStreak && lastFace !== STATES.offline) {
        lastFace = STATES.offline;
        diagLog("face → offline (push streak)");
      }
      return false;
    }
  }

  function clearHold() {
    clearTimeout(holdTimer);
    holdTimer = null;
    holdingKind = null;
  }

  function holdThenIdle(kind) {
    clearHold();
    holdingKind = kind;
    const ms = kind === STATES.done ? config.doneHoldMs : config.errorHoldMs;
    holdTimer = setTimeout(() => {
      holdingKind = null;
      holdTimer = null;
      void pushFolded(sm.markOnlineIdle());
    }, ms);
  }

  function emitMaybe(folded, force = false) {
    if (!folded) return;
    if (!force && !sm.shouldPush(folded)) return;

    if (
      folded.state === STATES.idle &&
      (holdingKind === STATES.done || holdingKind === STATES.error)
    ) {
      diagLog(`skip idle while holding ${holdingKind}`);
      return;
    }

    if (folded.state === STATES.done || folded.state === STATES.error) {
      clearHold();
      void pushFolded(folded);
      holdThenIdle(folded.state);
    } else {
      clearHold();
      void pushFolded(folded);
    }

    if (folded.state !== STATES.waiting) stopDecisionPoll();
  }

  function onStatus(payload) {
    const status = String(payload?.status || "").toLowerCase();
    diagLog(`event agent/status ${status}`);

    if (status === "running" || status === "busy" || status === "working") {
      sawRunning = true;
      emitMaybe(sm.onAgentStatus(payload));
      return;
    }

    if (status === "idle" || status === "ready") {
      if (holdingKind === STATES.error || holdingKind === STATES.done) {
        diagLog(`skip idle (holding ${holdingKind})`);
        sm.onAgentStatus(payload);
        return;
      }
      if (sawRunning) {
        sawRunning = false;
        emitMaybe(sm.onAgentStatus({ ...payload, status: "done" }), true);
        return;
      }
      emitMaybe(sm.onAgentStatus(payload));
      return;
    }

    emitMaybe(sm.onAgentStatus(payload));
  }

  function sleep(ms) {
    return new Promise((r) => setTimeout(r, ms));
  }

  /** Map HTML/ESP32 decision → DSH ApprovalOutcome */
  function outcomeFromPet(dec) {
    if (dec === "approve") return "allowed-once";
    if (dec === "reject") return "rejected";
    return null;
  }

  /**
   * Poll mock/ESP32 until short-press approve / long-press reject.
   * Returns DSH outcome or null if aborted/timeout.
   */
  async function waitPetOutcome(req, shouldStop) {
    /* With UI fallback: wait up to 90s then let Harness dialog answer.
     * Pet-only (default): wait until decision / abort / dispose. */
    const deadline = config.approvalUiFallback ? Date.now() + 90000 : Number.POSITIVE_INFINITY;
    while (!disposed && !shouldStop() && Date.now() < deadline) {
      if (req?.signal?.aborted) return null;
      try {
        const url = await ensureUrl(false);
        if (!url) {
          await sleep(config.pollDecisionMs);
          continue;
        }
        const cur = await getAgent(url, { timeoutMs: config.pushTimeoutMs });
        const mapped = outcomeFromPet(cur?.pending_decision);
        if (mapped) {
          diagLog(`pet controls approval → ${mapped} apr=${cur.approval_id || "-"}`);
          return mapped;
        }
      } catch {
        /* ignore */
      }
      await sleep(config.pollDecisionMs);
    }
    return null;
  }

  function stopDecisionPoll() {
    if (pollTimer) {
      clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  if (!config.enabled) {
    log.info?.("disabled");
    diagLog("disabled by config");
    return;
  }

  /* emit only — safe */
  ctx.on("agent/status", onStatus);

  ctx.on("agent/error", (payload) => {
    diagLog("event agent/error");
    sawRunning = false;
    emitMaybe(sm.onError(payload), true);
  });

  /* Durable session stream (emit). Tool name comes from tool/call here —
   * do NOT use tools/pre-execute (waterfall). */
  ctx.on("session/event", (payload) => {
    const ev = payload?.event || payload;
    const type = ev?.type || payload?.type;
    if (!type) return;
    diagLog(`event session/event ${type}`);
    if (type === "tool/call" || type === "turn/start" || type === "step/start") {
      sawRunning = true;
    }
    const folded = sm.onSessionEvent({
      type,
      event: ev,
      agent: payload?.agent || ev?.agent,
    });
    if (type === "approval/asked") {
      emitMaybe(
        sm.onApprovalAsked({
          id: ev?.id,
          toolName: ev?.toolName,
          agent: payload?.agent,
          reason: ev?.reason,
        }),
        true
      );
      return;
    }
    if (type === "approval/decided") {
      emitMaybe(sm.onApprovalDecided(ev), true);
      return;
    }
    emitMaybe(folded, /turn\/end/i.test(type));
  });

  /* Log-only audits (may not fire on Desktop host — keep as backup). */
  try {
    ctx.on("approval/asked", (payload) => {
      diagLog(`event approval/asked id=${payload?.id || "-"} tool=${payload?.toolName || "-"}`);
      emitMaybe(sm.onApprovalAsked(payload), true);
    });
  } catch {
    /* ignore */
  }
  try {
    ctx.on("approval/decided", (payload) => {
      diagLog(`event approval/decided id=${payload?.id || "-"} outcome=${payload?.outcome || "-"}`);
      emitMaybe(sm.onApprovalDecided(payload), true);
    });
  } catch {
    /* ignore */
  }

  /*
   * Pet/HTML answers approval directly (return outcome, do NOT call next() first).
   * Racing next() left the Harness「等待审批」dialog orphaned after pet approve.
   * Optional approvalUiFallback: if pet never decides, fall through to UI.
   */
  try {
    ctx.on("approval/request", async (req, next) => {
      try {
        diagLog(
          `event approval/request tool=${req?.toolName || "-"} id=${req?.id || req?.callId || "-"} keys=${Object.keys(req || {}).join(",")}`
        );
        emitMaybe(sm.onApprovalAsked(req), true);
      } catch (e) {
        diagLog(`approval/request side-effect err: ${e?.message || e}`);
      }

      let outcome = null;
      try {
        outcome = await waitPetOutcome(req, () => disposed);
      } catch (e) {
        diagLog(`waitPetOutcome err: ${e?.message || e}`);
      }

      if (!outcome && req?.signal?.aborted) {
        outcome = "cancelled";
      }

      if (!outcome && config.approvalUiFallback && typeof next === "function") {
        diagLog("pet silent → fallback Harness UI next()");
        try {
          outcome = await next();
        } catch (e) {
          diagLog(`UI next err: ${e?.message || e}`);
          outcome = "unavailable";
        }
      }

      if (
        outcome !== "allowed-once" &&
        outcome !== "rejected" &&
        outcome !== "cancelled" &&
        outcome !== "unavailable"
      ) {
        /* no pet decision and no UI fallback — fail closed */
        outcome = "unavailable";
        diagLog("approval/request no decision → unavailable");
      } else {
        diagLog(`approval/request settled from=pet-or-ui outcome=${outcome}`);
      }

      try {
        emitMaybe(
          sm.onApprovalDecided({
            id: req?.id,
            outcome,
            agent: req?.agent,
            toolName: req?.toolName,
          }),
          true
        );
        if (outcome === "allowed-once") {
          sawRunning = true;
          void pushFolded({
            state: STATES.running,
            tool: req?.toolName || null,
            approval_id: null,
          });
        } else {
          sawRunning = false;
          void pushFolded({ state: STATES.idle, tool: null, approval_id: null });
        }
      } catch (e) {
        diagLog(`approval/request after err: ${e?.message || e}`);
      }

      return outcome;
    });
  } catch (e) {
    diagLog(`cannot bind approval/request: ${e?.message || e}`);
  }

  ctx.effect(() => {
    diagLog("effect: discover + idle");
    void (async () => {
      await ensureUrl(false);
      await pushFolded({ state: STATES.idle, tool: null, approval_id: null });
    })();
    return () => {
      disposed = true;
      stopDecisionPoll();
      clearHold();
      if (liveUrl) {
        try {
          void pushAgent(
            liveUrl,
            { state: STATES.offline, source: "dsh", hint: "插件卸载" },
            { timeoutMs: 800 }
          );
        } catch {
          /* ignore */
        }
      }
      diagLog("disposed → offline");
    };
  });
}
