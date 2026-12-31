#!/usr/bin/env node
/**
 * HTML Mock 桌宠：实现与未来 ESP32 相同的 /api/agent 协议。
 *
 *   node tools/dsh-xd-pet-bridge/mock/server.mjs
 *   → http://127.0.0.1:18765/agent-status.html
 */

import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { emptySnapshot, normalizePush, STATES, isState } from "../lib/protocol.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PKG_ROOT = path.resolve(__dirname, "..");
const CANDIDATE_PREVIEWS = [
  process.env.XD_PET_PREVIEW,
  path.resolve(PKG_ROOT, "../web-preview"), // C:\Users\...\dsh-plugins\web-preview
  path.resolve(PKG_ROOT, "../../web-preview"), // repo: tools/../web-preview
  path.resolve(PKG_ROOT, "../../../web-preview"),
].filter(Boolean);
const PREVIEW =
  CANDIDATE_PREVIEWS.find((p) => fs.existsSync(path.join(p, "agent-status.html"))) ||
  CANDIDATE_PREVIEWS[0];
const HOST = process.env.XD_PET_HOST || "127.0.0.1";
const PORT = Number(process.env.XD_PET_PORT || 18765);

let snap = emptySnapshot();
let ttlTimer = null;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

function sendJson(res, code, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(code, {
    "Content-Type": "application/json; charset=utf-8",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type",
    "Cache-Control": "no-store",
  });
  res.end(body);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (c) => chunks.push(c));
    req.on("end", () => {
      const raw = Buffer.concat(chunks).toString("utf8");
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
    req.on("error", reject);
  });
}

function clearTtl() {
  if (ttlTimer) {
    clearTimeout(ttlTimer);
    ttlTimer = null;
  }
}

function armTtl(seconds) {
  clearTtl();
  if (!seconds || seconds <= 0) return;
  ttlTimer = setTimeout(() => {
    if (
      snap.state === STATES.done ||
      snap.state === STATES.error ||
      snap.state === STATES.waiting ||
      snap.state === STATES.offline
    ) {
      const from = snap.state;
      applyPush({ state: STATES.idle, source: snap.source || "dsh" });
      console.log(`[mock-pet] ${from} ttl → idle`);
    }
  }, seconds * 1000);
}

function applyPush(body) {
  let next = normalizePush(body);
  /* 断开不钉脸：直接回待命闲着 */
  if (next.state === STATES.offline) {
    next = normalizePush({ state: STATES.idle, source: body?.source || "dsh" });
    console.log("[mock-pet] offline → idle");
  }
  /* keep unread decision only if same approval still waiting — else clear */
  if (
    snap.pending_decision &&
    next.state === STATES.waiting &&
    next.approval_id &&
    next.approval_id === snap.approval_id
  ) {
    next.pending_decision = snap.pending_decision;
  }
  snap = next;
  if (snap.ttl_s) armTtl(snap.ttl_s);
  else clearTtl();
  return snap;
}

function serveFile(res, filePath) {
  fs.readFile(filePath, (err, data) => {
    if (err) {
      sendJson(res, 404, { ok: 0, error: "not found" });
      return;
    }
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, {
      "Content-Type": MIME[ext] || "application/octet-stream",
      "Cache-Control": "no-store",
      "Access-Control-Allow-Origin": "*",
    });
    res.end(data);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", `http://${HOST}:${PORT}`);
  const p = url.pathname;

  if (req.method === "OPTIONS") {
    res.writeHead(204, {
      "Access-Control-Allow-Origin": "*",
      "Access-Control-Allow-Methods": "GET,POST,OPTIONS",
      "Access-Control-Allow-Headers": "Content-Type",
    });
    res.end();
    return;
  }

  try {
    if (p === "/api/agent" && req.method === "GET") {
      sendJson(res, 200, { ...snap, ok: 1 });
      return;
    }

    if (p === "/api/agent" && req.method === "POST") {
      const body = await readBody(req);
      if (body.state && !isState(body.state)) {
        sendJson(res, 400, { ok: 0, error: "unknown state" });
        return;
      }
      const out = applyPush(body);
      console.log(
        `[mock-pet] ← ${out.state}` +
          (out.approval_id ? ` apr=${out.approval_id}` : "") +
          (out.tool ? ` tool=${out.tool}` : "")
      );
      sendJson(res, 200, { ok: 1, ...out });
      return;
    }

    if (p === "/api/agent/decision" && req.method === "POST") {
      const body = await readBody(req);
      const action = body.action === "reject" ? "reject" : body.action === "approve" ? "approve" : null;
      if (!action) {
        sendJson(res, 400, { ok: 0, error: "action must be approve|reject" });
        return;
      }
      if (snap.state !== STATES.waiting) {
        sendJson(res, 409, { ok: 0, error: "not waiting" });
        return;
      }
      if (body.approval_id && snap.approval_id && body.approval_id !== snap.approval_id) {
        sendJson(res, 409, { ok: 0, error: "stale approval_id" });
        return;
      }
      snap = {
        ...snap,
        pending_decision: action,
        updated_at: Date.now(),
      };
      console.log(`[mock-pet] decision ${action} apr=${snap.approval_id || "-"}`);
      sendJson(res, 200, { ok: 1, pending_decision: action, approval_id: snap.approval_id });
      return;
    }

    /* static: prefer web-preview */
    let rel = p === "/" ? "/agent-status.html" : p;
    if (rel.includes("..")) {
      sendJson(res, 400, { ok: 0, error: "bad path" });
      return;
    }
    const filePath = path.join(PREVIEW, rel.replace(/^\//, ""));
    if (!filePath.startsWith(PREVIEW)) {
      sendJson(res, 400, { ok: 0, error: "bad path" });
      return;
    }
    serveFile(res, filePath);
  } catch (e) {
    console.error("[mock-pet]", e);
    sendJson(res, 500, { ok: 0, error: String(e?.message || e) });
  }
});

server.listen(PORT, HOST, () => {
  console.log(`xd pet mock  http://${HOST}:${PORT}/agent-status.html`);
  console.log(`API          http://${HOST}:${PORT}/api/agent`);
  console.log(`sim events   npm run sim   (in this package)`);
});
