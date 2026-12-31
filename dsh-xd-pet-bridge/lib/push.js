/** HTTP push / poll helpers for xd pet (mock or ESP32). */

export async function pushAgent(deviceUrl, payload, { timeoutMs = 2500 } = {}) {
  const base = String(deviceUrl || "").replace(/\/$/, "");
  if (!base) throw new Error("deviceUrl empty");
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${base}/api/agent`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
      signal: ctrl.signal,
    });
    const text = await res.text();
    let json = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      json = { raw: text };
    }
    if (!res.ok) {
      const err = new Error(`push ${res.status}`);
      err.status = res.status;
      err.body = json;
      throw err;
    }
    return json;
  } finally {
    clearTimeout(t);
  }
}

export async function getAgent(deviceUrl, { timeoutMs = 2500 } = {}) {
  const base = String(deviceUrl || "").replace(/\/$/, "");
  if (!base) throw new Error("deviceUrl empty");
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), timeoutMs);
  try {
    const res = await fetch(`${base}/api/agent`, {
      method: "GET",
      signal: ctrl.signal,
    });
    const json = await res.json();
    if (!res.ok) {
      const err = new Error(`get ${res.status}`);
      err.status = res.status;
      err.body = json;
      throw err;
    }
    return json;
  } finally {
    clearTimeout(t);
  }
}

export async function clearDecision(deviceUrl, nextState = "running") {
  return pushAgent(deviceUrl, {
    state: nextState,
    source: "dsh",
  });
}
