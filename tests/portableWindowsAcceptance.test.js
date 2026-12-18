import assert from "node:assert/strict";
import { once } from "node:events";
import { cp, mkdir, mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { spawn } from "node:child_process";
import test from "node:test";

const repo = fileURLToPath(new URL("../", import.meta.url));
// Exactly the backend-only source paths exported by the PowerShell build script.
const sourcePaths = ["package.json", "apps/backends/node", "packages/platform",
  "apps/hosts/admin/public", "apps/hosts/web/public", "apps/hosts/shared/public"];

async function freePort() {
  const socket = createServer();
  await new Promise((resolve, reject) => {
    socket.once("error", reject);
    socket.listen(0, "127.0.0.1", resolve);
  });
  const { port } = socket.address();
  await new Promise(resolve => socket.close(resolve));
  return port;
}

test("backend-only fixture persists a document after two process restarts (not a Windows GUI test)", { timeout: 60000 }, async t => {
  const root = await mkdtemp(join(tmpdir(), "paper5-portable-acceptance-"));
  const backend = join(root, "independent backend source");
  let child;
  async function stop() {
    if (!child) return;
    if (child.exitCode === null && child.signalCode === null) {
      const exited = once(child, "exit");
      child.kill("SIGKILL");
      await exited;
    }
    child = undefined;
  }
  t.after(async () => { await stop(); await rm(root, { recursive: true, force: true }); });
  for (const path of sourcePaths) {
    await mkdir(join(backend, path, ".."), { recursive: true });
    await cp(join(repo, path), join(backend, path), { recursive: true });
  }
  const port = await freePort();
  const base = `http://127.0.0.1:${port}`;
  async function api(route, method = "GET", data, expected = 200) {
    const response = await fetch(base + route, {
      method, signal: AbortSignal.timeout(2000),
      ...(data ? { headers: { "content-type": "application/json" }, body: JSON.stringify(data) } : {})
    });
    assert.equal(response.status, expected);
    return response.json();
  }
  async function start() {
    let output = "";
    child = spawn(process.execPath, ["apps/backends/node/src/index.js"], {
      cwd: backend, env: { ...process.env, PORT: String(port), DZONE_HOST: "127.0.0.1",
        DZONE_STORAGE_MODE: "shared", DZONE_ADMIN_MANAGED: "0",
        DZONE_SHARED_SQLITE_PATH: join(root, "state", "platform.sqlite"),
        DZONE_FILE_STORAGE_PATH: join(root, "state", "files") }, stdio: ["ignore", "pipe", "pipe"]
    });
    child.stdout.on("data", chunk => { output += chunk; });
    child.stderr.on("data", chunk => { output += chunk; });
    for (let i = 0; i < 80; i++) {
      if (child.exitCode !== null || child.signalCode !== null) assert.fail(output);
      try {
        const health = await api("/health");
        if (health.ok === true && health.runtime === "node") return;
      } catch {}
      await new Promise(resolve => setTimeout(resolve, 100));
    }
    assert.fail("Backend did not start: " + output);
  }
  await start();
  assert.deepEqual(await api("/workspaces"), []);
  const ws = await api("/workspaces", "POST", { name: "Portable VM fixture" }, 201);
  const doc = await api("/documents", "POST", { workspaceId: ws.id, title: "Portable document", tags: ["portable-vm"] }, 201);
  assert.equal(doc.status, "draft");
  await stop();
  await start();
  const before = await api("/documents/" + doc.id);
  assert.equal(before.title, doc.title);
  assert.equal(before.workspaceId, ws.id);
  assert.deepEqual(before.tags, ["portable-vm"]);
  await api("/documents/" + doc.id, "PUT", { title: "Portable document relocated", status: "review", tags: ["portable-vm"] });
  await stop();
  await start();
  const persisted = await api("/documents/" + doc.id);
  assert.equal(persisted.id, doc.id);
  assert.equal(persisted.title, "Portable document relocated");
  assert.equal(persisted.status, "review");
  assert.deepEqual(persisted.tags, ["portable-vm"]);
  assert.equal((await api("/documents?workspaceId=" + ws.id)).length, 1);
});
