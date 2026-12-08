#!/usr/bin/env node
// Run only after 'docker compose restart node spring' and health readiness.
import { readFile } from "node:fs/promises";
import assert from "node:assert/strict";
const report = JSON.parse(await readFile("data/runtime/paper5-docker-evidence.json", "utf8"));
assert.equal(report.result, "PASS", "Initial shared SQLite verification must pass");
assert.ok(report.workspaceId, "Expected retained test workspace ID");
for (const [name, url, runtime] of [
  ["Node", "http://127.0.0.1:13400", "node"],
  ["Spring", "http://127.0.0.1:13200", "spring-boot"]
]) {
  const waitUntil = Date.now() + 90000;
  let healthy = false;
  while (Date.now() < waitUntil) {
    try {
      const response = await fetch(url + "/health", { signal: AbortSignal.timeout(2500) });
      const health = await response.json();
      if (response.ok && health.ok && health.runtime === runtime) { healthy = true; break; }
    } catch { /* still starting */ }
    await new Promise(resolve => setTimeout(resolve, 750));
  }
  assert.ok(healthy, name + " did not recover after container restart");
  const response = await fetch(url + "/workspaces/" + encodeURIComponent(report.workspaceId));
  assert.equal(response.status, 200, name + " cannot read retained workspace");
  const workspace = await response.json();
  assert.equal(workspace.id, report.workspaceId);
  console.log("PASS · " + name + " · workspace persists after container restart");
}
const management = await fetch("http://127.0.0.1:13400/runtime/admin-session");
assert.equal(management.status, 403,
  "Privileged Node installer API must not be accessible through Docker host publishing");
console.log("PASS · Node installer API restricted from Docker bridge");
