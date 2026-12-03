import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { createPlatformApi } from "../apps/hosts/shared/public/apiClient.js";

const projectRoot = fileURLToPath(new URL("..", import.meta.url));
const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function openPort() {
  const socket = createServer();
  await new Promise(resolve => socket.listen(0, "127.0.0.1", resolve));
  const port = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  return port;
}

async function startRuntime(runtime, databasePath, root) {
  const port = await openPort();
  const env = {
    ...process.env,
    PORT: String(port),
    DZONE_SHARED_SQLITE_PATH: databasePath,
    DZONE_FILE_STORAGE_PATH: join(root, runtime + "-files"),
    PYTHONDONTWRITEBYTECODE: "1"
  };
  // Exercise the real implicit mode selection, not an explicit test override.
  delete env.DZONE_STORAGE_MODE;
  delete env.DZONE_ADMIN_MANAGED;
  delete env.DZONE_DATABASE_PATH;
  const file = runtime === "node" ? process.execPath
    : env.PYTHON || (process.platform === "win32" ? "python.exe" : "python3");
  const args = runtime === "node"
    ? ["apps/backends/node/src/index.js"]
    : ["apps/backends/python/app.py", "--port", String(port), "--file-root", join(root, "python-files")];
  const child = spawn(file, args, {
    cwd: projectRoot, env, shell: false, windowsHide: true,
    detached: process.platform !== "win32",
    stdio: ["ignore", "pipe", "pipe"]
  });
  let exited = null;
  let error = null;
  let log = "";
  child.once("error", event => { error = event; });
  child.once("exit", code => { exited = code; });
  for (const stream of [child.stdout, child.stderr]) {
    stream?.on("data", data => { log = (log + data.toString()).slice(-4000); });
  }
  const baseUrl = "http://127.0.0.1:" + port;
  const api = createPlatformApi({ baseUrl });
  try {
    const until = Date.now() + 25000;
    while (Date.now() < until) {
      if (error) throw error;
      if (exited !== null) throw new Error(runtime + " exited " + exited + ": " + log);
      try {
        const health = await api.getHealth();
        if (health.ok === true && health.runtime === runtime) return { child, api };
      } catch {
        // Backend is starting.
      }
      await pause(250);
    }
    throw new Error(runtime + " did not start: " + log);
  } catch (reason) {
    stopRuntime(child);
    throw reason;
  }
}

function stopRuntime(child) {
  if (!child?.pid) return;
  if (process.platform === "win32") {
    spawnSync("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
  } else {
    try { process.kill(-child.pid, "SIGTERM"); } catch {}
  }
}

test("fresh Node and Python runtimes share committed documents without an explicit mode", { timeout: 60000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "dzone-default-shared-"));
  const database = join(root, "platform.sqlite");
  const running = [];
  try {
    const node = await startRuntime("node", database, root);
    running.push(node);
    const status = await node.api.getStorageMode();
    assert.equal(status.mode, "shared");
    assert.equal(status.databasePath, database);

    const python = await startRuntime("python", database, root);
    running.push(python);

    const workspace = await node.api.createWorkspace({ name: "One default platform" });
    assert.equal((await python.api.getWorkspace(workspace.id)).id, workspace.id);
    const document = await python.api.createDocument({
      workspaceId: workspace.id, title: "Initial draft", status: "draft", tags: ["shared"]
    });
    assert.equal((await node.api.getDocument(document.id)).title, "Initial draft");

    await node.api.updateDocument(document.id, {
      title: "Reviewed through Node", status: "review", tags: ["shared", "verified"]
    });
    const readback = await python.api.getDocument(document.id);
    assert.equal(readback.id, document.id);
    assert.equal(readback.title, "Reviewed through Node");
    assert.equal(readback.status, "review");
    assert.deepEqual(readback.tags, ["shared", "verified"]);

    await python.api.deleteDocument(document.id);
    assert.ok(!(await node.api.listDocuments(workspace.id)).some(item => item.id === document.id));
  } finally {
    for (const runtime of running.reverse()) stopRuntime(runtime.child);
    await pause(350);
    await rm(root, { recursive: true, force: true, maxRetries: 8, retryDelay: 250 });
  }
});
