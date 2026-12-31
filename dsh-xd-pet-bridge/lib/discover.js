/**
 * 局域网自动找桌宠：探测 GET /api/agent → { ok:1, state }
 * 缓存上次成功地址到 ~/.dsh/xd-pet-bridge.device
 */
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { getAgent } from "./push.js";

const CACHE_FILE = path.join(os.homedir(), ".dsh", "xd-pet-bridge.device");

export function loadCachedDeviceUrl() {
  try {
    const t = fs.readFileSync(CACHE_FILE, "utf8").trim();
    if (/^https?:\/\//i.test(t)) return t.replace(/\/$/, "");
  } catch {
    /* ignore */
  }
  return "";
}

export function saveCachedDeviceUrl(url) {
  try {
    const u = String(url || "").replace(/\/$/, "");
    if (!u) return;
    fs.mkdirSync(path.dirname(CACHE_FILE), { recursive: true });
    fs.writeFileSync(CACHE_FILE, u + "\n", "utf8");
  } catch {
    /* ignore */
  }
}

async function looksLikePet(url, timeoutMs) {
  try {
    const j = await getAgent(url, { timeoutMs });
    return !!(j && j.ok === 1 && typeof j.state === "string");
  } catch {
    return false;
  }
}

/** 本机 IPv4 网段，如 192.168.10. */
function localPrefixes() {
  const out = [];
  const ifaces = os.networkInterfaces();
  for (const list of Object.values(ifaces || {})) {
    for (const info of list || []) {
      if (!info || info.internal) continue;
      if ((info.family !== "IPv4" && info.family !== 4) || !info.address) continue;
      const parts = info.address.split(".");
      if (parts.length !== 4) continue;
      out.push({
        prefix: `${parts[0]}.${parts[1]}.${parts[2]}.`,
        self: Number(parts[3]),
      });
    }
  }
  return out;
}

async function mapPool(items, concurrency, fn) {
  const results = new Array(items.length);
  let i = 0;
  async function worker() {
    while (i < items.length) {
      const idx = i++;
      results[idx] = await fn(items[idx], idx);
    }
  }
  const n = Math.min(concurrency, Math.max(1, items.length));
  await Promise.all(Array.from({ length: n }, () => worker()));
  return results;
}

/**
 * @param {{ prefer?: string, timeoutMs?: number, onProgress?: (msg:string)=>void }} opts
 * @returns {Promise<string>} 找到的 base URL，找不到抛错
 */
export async function discoverPet(opts = {}) {
  const timeoutMs = Math.max(200, Number(opts.timeoutMs) || 450);
  const prefer = String(opts.prefer || "").replace(/\/$/, "");
  const cached = loadCachedDeviceUrl();
  const tried = new Set();

  async function tryOne(url) {
    const u = String(url || "").replace(/\/$/, "");
    if (!u || tried.has(u)) return "";
    tried.add(u);
    opts.onProgress?.(`试 ${u}`);
    if (await looksLikePet(u, timeoutMs)) {
      saveCachedDeviceUrl(u);
      return u;
    }
    return "";
  }

  for (const u of [prefer, cached]) {
    const hit = await tryOne(u);
    if (hit) return hit;
  }

  /* 先扫常见尾号，再扫整段 */
  const hot = [1, 2, 20, 30, 50, 100, 101, 200, 250, 251];
  const prefixes = localPrefixes();
  if (!prefixes.length) {
    throw new Error("本机没有可用局域网 IP，请先连 Wi‑Fi");
  }

  for (const { prefix, self } of prefixes) {
    const first = hot
      .filter((n) => n !== self && n >= 1 && n <= 254)
      .map((n) => `http://${prefix}${n}`);
    const hitHot = await mapPool(first, 24, async (url) => tryOne(url));
    const foundHot = hitHot.find(Boolean);
    if (foundHot) return foundHot;

    const rest = [];
    for (let n = 1; n <= 254; n++) {
      if (n === self || hot.includes(n)) continue;
      rest.push(`http://${prefix}${n}`);
    }
    opts.onProgress?.(`扫描 ${prefix}* …`);
    const hitRest = await mapPool(rest, 40, async (url) => tryOne(url));
    const foundRest = hitRest.find(Boolean);
    if (foundRest) return foundRest;
  }

  throw new Error("局域网没找到桌宠。请确认桌宠已连同一 Wi‑Fi，且「AI助手联动」开关是开的");
}

export function isAutoDeviceUrl(url) {
  const u = String(url || "").trim().toLowerCase();
  return !u || u === "auto" || u === "discover" || u === "lan";
}
