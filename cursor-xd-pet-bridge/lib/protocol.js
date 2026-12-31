/** Agent 六态协议（与 ESP32 / DSH mock 一致） */

export const STATES = Object.freeze({
  idle: "idle",
  running: "running",
  waiting: "waiting",
  done: "done",
  error: "error",
  offline: "offline",
});

export const EXPR_ID = Object.freeze({
  idle: "NEUTRAL",
  running: "AGENT_RUN",
  waiting: "AGENT_WAIT",
  done: "AGENT_DONE",
  error: "AGENT_ERROR",
  offline: "AGENT_OFFLINE",
});

export function isState(s) {
  return typeof s === "string" && Object.prototype.hasOwnProperty.call(STATES, s);
}

export function stateZh(state) {
  switch (state) {
    case STATES.running:
      return "任务运行中";
    case STATES.waiting:
      return "等待批准";
    case STATES.done:
      return "任务完成";
    case STATES.error:
      return "异常";
    case STATES.offline:
      return "断开";
    case STATES.idle:
    default:
      return "待命";
  }
}

export function emptySnapshot() {
  return {
    ok: 1,
    state: STATES.idle,
    state_zh: stateZh(STATES.idle),
    expr: EXPR_ID.idle,
    source: "cursor",
    approval_id: null,
    tool: null,
    hint: null,
    ttl_s: null,
    pending_decision: null,
    updated_at: Date.now(),
  };
}

export function normalizePush(body) {
  const state = isState(body?.state) ? body.state : STATES.idle;
  const snap = emptySnapshot();
  snap.state = state;
  snap.state_zh = stateZh(state);
  snap.expr = EXPR_ID[state];
  snap.source = typeof body?.source === "string" && body.source ? body.source : "cursor";
  snap.approval_id =
    state === STATES.waiting && body?.approval_id ? String(body.approval_id) : null;
  snap.tool = body?.tool ? String(body.tool).slice(0, 48) : null;
  snap.hint = body?.hint ? String(body.hint).slice(0, 64) : null;
  if (body?.ttl_s != null && Number.isFinite(Number(body.ttl_s))) {
    snap.ttl_s = Math.max(0, Math.floor(Number(body.ttl_s)));
  } else if (state === STATES.waiting) {
    snap.ttl_s = 90;
  } else if (state === STATES.done) {
    snap.ttl_s = 5;
  } else if (state === STATES.error) {
    snap.ttl_s = 3;
  } else {
    snap.ttl_s = null;
  }
  snap.pending_decision = null;
  snap.updated_at = Date.now();
  return snap;
}
