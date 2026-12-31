#!/usr/bin/env node
/**
 * 本地桌宠网页 Mock（不用烧录）
 *
 *   node mock/server.mjs
 *   → http://127.0.0.1:18766/
 */
import http from "node:http";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { emptySnapshot, normalizePush, STATES, isState } from "../lib/protocol.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const HOST = process.env.XD_PET_HOST || "127.0.0.1";
const PORT = Number(process.env.XD_PET_PORT || 18766);
const ROOT = __dirname;

let snap = emptySnapshot();
let ttlTimer = null;

const MIME = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".json": "application/json; charset=utf-8",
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
      applyPush({ state: STATES.idle, source: snap.source || "cursor" });
      console.log(`[mock] ${from} ttl → idle`);
    }
  }, seconds * 1000);
}

function applyPush(body) {
  let next = normalizePush(body);
  if (next.state === STATES.offline) {
    next = normalizePush({ state: STATES.idle, source: body?.source || "cursor" });
  }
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
        `[mock] ← ${out.state}` +
          (out.tool ? ` tool=${out.tool}` : "") +
          (out.source ? ` src=${out.source}` : "")
      );
      sendJson(res, 200, { ok: 1, ...out });
      return;
    }

    if (p === "/api/agent/decision" && req.method === "POST") {
      const body = await readBody(req);
      const action =
        body.action === "reject" ? "reject" : body.action === "approve" ? "approve" : null;
      if (!action) {
        sendJson(res, 400, { ok: 0, error: "action must be approve|reject" });
        return;
      }
      if (snap.state !== STATES.waiting) {
        sendJson(res, 409, { ok: 0, error: "not waiting" });
        return;
      }
      snap = { ...snap, pending_decision: action, updated_at: Date.now() };
      console.log(`[mock] decision ${action}`);
      sendJson(res, 200, { ok: 1, pending_decision: action, approval_id: snap.approval_id });
      return;
    }

    let rel = p === "/" ? "/index.html" : p;
    if (rel.includes("..")) {
      sendJson(res, 400, { ok: 0, error: "bad path" });
      return;
    }
    const filePath = path.join(ROOT, rel.replace(/^\//, ""));
    if (!filePath.startsWith(ROOT)) {
      sendJson(res, 400, { ok: 0, error: "bad path" });
      return;
    }
    serveFile(res, filePath);
  } catch (e) {
    console.error("[mock]", e);
    sendJson(res, 500, { ok: 0, error: String(e?.message || e) });
  }
});

server.listen(PORT, HOST, () => {
  console.log("");
  console.log(`xd cursor mock   http://${HOST}:${PORT}/`);
  console.log(`API              http://${HOST}:${PORT}/api/agent`);
  console.log("把 Cursor 配置 deviceUrl 指到上面即可试水（一键Mock.cmd 会自动写）。");
  console.log("");
});
