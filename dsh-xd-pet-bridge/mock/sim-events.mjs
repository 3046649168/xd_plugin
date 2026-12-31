#!/usr/bin/env node
/**
 * 不启 DSH 也能演一遍状态流 → Mock 桌宠。
 *
 *   # 终端 1
 *   npm run mock
 *   # 终端 2
 *   npm run sim
 */

import { pushAgent, getAgent } from "../lib/push.js";
import { STATES } from "../lib/protocol.js";

const BASE = (process.env.XD_PET_URL || "http://127.0.0.1:18765").replace(/\/$/, "");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function step(label, payload, waitMs = 1800) {
  console.log(`→ ${label}`);
  const j = await pushAgent(BASE, { source: "sim", ...payload });
  console.log(`  state=${j.state} expr=${j.expr}`);
  await sleep(waitMs);
}

async function main() {
  console.log(`sim → ${BASE}`);
  await step("idle", { state: STATES.idle }, 800);
  await step("running", { state: STATES.running, tool: "Shell" }, 2200);
  const apr = `apr_sim_${Date.now()}`;
  await step(
    "waiting",
    { state: STATES.waiting, approval_id: apr, tool: "Shell", hint: "允许执行?" },
    500
  );
  console.log("  (open HTML: short-press approve / long-press reject within ~8s)");
  const deadline = Date.now() + 8000;
  let decided = null;
  while (Date.now() < deadline) {
    const cur = await getAgent(BASE);
    if (cur.pending_decision) {
      decided = cur.pending_decision;
      console.log(`  got decision=${decided}`);
      break;
    }
    await sleep(350);
  }
  if (decided === "approve") {
    await step("running after approve", { state: STATES.running, tool: "Shell" }, 1500);
    await step("done", { state: STATES.done, ttl_s: 3 }, 3200);
  } else if (decided === "reject") {
    await step("idle after reject", { state: STATES.idle }, 1200);
  } else {
    console.log("  no decision — continue demo");
    await step("done", { state: STATES.done, ttl_s: 3 }, 3200);
  }
  await step("error", { state: STATES.error, ttl_s: 3 }, 3200);
  await step("offline", { state: STATES.offline }, 2000);
  await step("idle", { state: STATES.idle }, 500);
  console.log("sim done");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
