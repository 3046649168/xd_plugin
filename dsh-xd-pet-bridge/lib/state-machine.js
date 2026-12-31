import { STATE_PRIORITY, STATES } from "./protocol.js";

/**
 * Fold per-agent activity into one pet face.
 * Tracks coarse phase from DSH agent/status + tool/approval hints.
 */
export function createStateMachine() {
  /** @type {Map<string, { state: string, tool?: string, approvalId?: string, at: number }>} */
  const agents = new Map();
  let lastPushed = null;

  function agentKey(agent) {
    if (!agent) return "default";
    return String(agent.id || agent.agent_id || agent.session_id || agent.name || "default");
  }

  function setAgent(id, patch) {
    const prev = agents.get(id) || { state: STATES.idle, at: Date.now() };
    agents.set(id, { ...prev, ...patch, at: Date.now() });
  }

  function fold() {
    let best = { state: STATES.idle, tool: null, approvalId: null, score: -1 };
    for (const v of agents.values()) {
      const score = STATE_PRIORITY[v.state] ?? 0;
      if (score > best.score) {
        best = {
          state: v.state,
          tool: v.tool || null,
          approvalId: v.approvalId || null,
          score,
        };
      }
    }
    return {
      state: best.state,
      tool: best.tool,
      approval_id: best.state === STATES.waiting ? best.approvalId : null,
    };
  }

  function onAgentStatus(payload) {
    const agent = payload?.agent;
    const status = String(payload?.status || "").toLowerCase();
    const id = agentKey(agent);

    if (status === "running" || status === "busy" || status === "working") {
      setAgent(id, { state: STATES.running, approvalId: undefined });
    } else if (status === "blocked" || status === "waiting" || status === "paused") {
      setAgent(id, {
        state: STATES.waiting,
        approvalId: payload?.approval_id || payload?.request_id || `apr_${id}_${Date.now()}`,
      });
    } else if (status === "error" || status === "failed") {
      setAgent(id, { state: STATES.error, approvalId: undefined });
    } else if (status === "completed" || status === "done" || status === "success") {
      setAgent(id, { state: STATES.done, approvalId: undefined });
    } else if (status === "idle" || status === "ready") {
      setAgent(id, { state: STATES.idle, approvalId: undefined, tool: undefined });
    } else {
      /* unknown — keep */
    }
    return fold();
  }

  function onToolPre(payload) {
    const id = agentKey(payload?.agent || payload);
    const tool =
      payload?.tool?.name ||
      payload?.name ||
      payload?.tool_name ||
      payload?.tool ||
      null;
    setAgent(id, { state: STATES.running, tool: tool ? String(tool) : undefined });
    return fold();
  }

  function onApprovalAsked(payload) {
    const id = agentKey(payload?.agent || payload);
    const approvalId =
      payload?.id ||
      payload?.approval_id ||
      payload?.request_id ||
      `apr_${Date.now()}`;
    const tool =
      payload?.toolName ||
      payload?.tool?.name ||
      payload?.tool_name ||
      payload?.tool ||
      null;
    setAgent(id, {
      state: STATES.waiting,
      approvalId: String(approvalId),
      tool: tool ? String(tool) : undefined,
    });
    return fold();
  }

  function onApprovalDecided(payload) {
    const id = agentKey(payload?.agent || payload);
    const outcome = String(payload?.outcome || "").toLowerCase();
    if (outcome === "allowed-once" || outcome === "allowed" || outcome === "approve") {
      setAgent(id, { state: STATES.running, approvalId: undefined });
    } else {
      setAgent(id, { state: STATES.idle, approvalId: undefined, tool: undefined });
    }
    return fold();
  }

  function onError(payload) {
    const id = agentKey(payload?.agent || payload);
    setAgent(id, { state: STATES.error });
    return fold();
  }

  /** session/event types → pet face */
  function onSessionEvent(payload) {
    const type = String(payload?.type || payload?.event?.type || "");
    const id = agentKey(payload?.agent || payload?.event?.agent || payload);
    const tool =
      payload?.event?.tool?.name ||
      payload?.event?.name ||
      payload?.event?.tool_name ||
      null;

    if (type === "tool/call" || type === "step/start" || type === "turn/start") {
      setAgent(id, { state: STATES.running, tool: tool || undefined });
    } else if (type === "tool/result") {
      setAgent(id, { state: STATES.running, tool: tool || undefined });
    } else if (
      type === "approval/requested" ||
      type === "approval/asked" ||
      type.includes("approval")
    ) {
      const approvalId =
        payload?.event?.approval_id ||
        payload?.event?.id ||
        payload?.event?.request_id ||
        `apr_${Date.now()}`;
      setAgent(id, { state: STATES.waiting, approvalId: String(approvalId), tool: tool || undefined });
    } else if (type === "turn/end") {
      const reason = String(payload?.event?.reason || payload?.event?.end_reason || "");
      if (/error|fail|abort/i.test(reason)) setAgent(id, { state: STATES.error });
      else setAgent(id, { state: STATES.done });
    } else if (type === "assistant/message" || type === "step/end") {
      /* keep current coarse state */
      return null;
    } else {
      return null;
    }
    return fold();
  }

  function markOffline() {
    agents.clear();
    setAgent("bridge", { state: STATES.offline });
    return fold();
  }

  function markOnlineIdle() {
    agents.clear();
    return fold();
  }

  function shouldPush(folded) {
    const key = `${folded.state}|${folded.approval_id || ""}|${folded.tool || ""}`;
    if (key === lastPushed) return false;
    lastPushed = key;
    return true;
  }

  function forcePushKey(folded) {
    lastPushed = `${folded.state}|${folded.approval_id || ""}|${folded.tool || ""}`;
  }

  return {
    onAgentStatus,
    onToolPre,
    onApprovalAsked,
    onApprovalDecided,
    onError,
    onSessionEvent,
    markOffline,
    markOnlineIdle,
    fold,
    shouldPush,
    forcePushKey,
    _debugAgents: () => agents,
  };
}
