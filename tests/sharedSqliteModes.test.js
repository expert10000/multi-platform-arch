import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createPlatformApi } from "../apps/hosts/shared/public/apiClient.js";

const projectRoot = new URL("..", import.meta.url);
const full = process.env.DZONE_INTEROP_ALL === "1";

async function freePort() {
  const socket = createServer();
  await new Promise(resolve => socket.listen(0, "127.0.0.1", resolve));
  const port = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  return port;
}

async function startBackend(kind, path, mode, root) {
  const port = await freePort();
  const env = {
    ...process.env,
    DZONE_STORAGE_MODE: mode,
    DZONE_SHARED_SQLITE_PATH: path,
    DZONE_DATABASE_PATH: join(root, "independent-node.sqlite"),
    DZONE_FILE_STORAGE_PATH: join(root, kind + "-files"),
    PORT: String(port), SERVER_PORT: String(port),
    PYTHONDONTWRITEBYTECODE: "1"
  };
  const names = {
    node: ["node", ["apps/backends/node/src/index.js"]],
    python: [process.env.PYTHON || (process.platform === "win32" ? "python" : "python3"),
      ["apps/backends/python/app.py", "--port", String(port), "--file-root", join(root,"python-files")]],
    spring: [process.platform === "win32" ? "mvn.cmd" : "mvn",
      ["-f", "apps/backends/spring/pom.xml", "spring-boot:run"]],
    aspnet: ["dotnet", ["run", "--project",
      "apps/backends/aspnet-core/DzoneAspNetCoreBackend.csproj",
      "--urls", "http://127.0.0.1:" + port]]
  };
  const [backendCommand, backendArgs] = names[kind];
  // Windows cannot reliably CreateProcess() a .cmd batch file directly.
  // Launch Maven via cmd.exe, without enabling a shell for other runtimes.
  // All arguments here are fixed repository-owned strings.
  const usesBatch = process.platform === "win32" && kind === "spring";
  const cmd = usesBatch ? (process.env.ComSpec || "cmd.exe") : backendCommand;
  const args = usesBatch ? ["/d", "/c", backendCommand, ...backendArgs] : backendArgs;
  let child;
  try {
    child = spawn(cmd, args, {
      cwd: projectRoot, env,
      shell: false,
      detached: process.platform !== "win32",
      stdio: ["ignore", "pipe", "pipe"]
    });
  } catch (error) {
    throw new Error("Cannot launch " + kind + " using " + cmd + ": " + error.message, { cause: error });
  }
  let log = "";
  for (const stream of [child.stdout, child.stderr]) {
    if (stream) stream.on("data", chunk => { log = (log + chunk).slice(-6000); });
  }
  let exit = null;
  let spawnError = null;
  child.once("error", error => { spawnError = error; });
  child.once("exit", code => { exit = code; });
  const baseUrl = "http://127.0.0.1:" + port;
  const deadline = Date.now() + (kind === "spring" ? 120000 : 65000);
  try {
    while (Date.now() < deadline) {
      if (spawnError) throw new Error(
        "Cannot launch " + kind + " using " + cmd + ": " + spawnError.message, { cause: spawnError });
      if (exit !== null) throw new Error(kind + " exited " + exit + ": " + log);
      try {
        const response = await fetch(baseUrl + "/health", { signal: AbortSignal.timeout(2000) });
        if (response.ok && (await response.json()).ok) {
          return { baseUrl, api: createPlatformApi({ baseUrl }), async stop() { await stop(child); } };
        }
      } catch {
        // Wait for process startup.
      }
      await new Promise(resolve => setTimeout(resolve, 300));
    }
    throw new Error(kind + " startup timed out: " + log);
  } catch (error) {
    await stop(child);
    throw error;
  }
}

async function stop(child) {
  if (child.exitCode !== null || child.signalCode !== null) return;
  await new Promise(resolve => {
    const timeout = setTimeout(resolve, 4000);
    child.once("exit", () => { clearTimeout(timeout); resolve(); });
    try {
      if (process.platform === "win32") {
        // Maven runs as a child of cmd.exe; stop the entire test process tree.
        const killer = spawn("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], {
          stdio: "ignore"
        });
        killer.once("error", () => { try { child.kill(); } catch {} });
      } else {
        process.kill(-child.pid, "SIGTERM");
      }
    } catch { clearTimeout(timeout); resolve(); }
  });
}

test("independent mode retains separate document state in every selected backend", async () => {
  const root = await mkdtemp(join(tmpdir(), "dzone-independent-"));
  const processes = [];
  try {
    const backends = {};
    for (const kind of (full ? ["node", "python", "spring", "aspnet"] : ["node", "python"])) {
      backends[kind] = await startBackend(kind, join(root, "unused.sqlite"), "independent", root);
      processes.push(backends[kind]);
    }
    const workspace = await backends.node.api.createWorkspace({ name: "Separate state" });
    const document = await backends.node.api.createDocument({
      workspaceId: workspace.id, title: "Not shared", status: "draft"
    });
    for (const [kind, backend] of Object.entries(backends)) {
      if (kind === "node") continue;
      const foreignWorkspaces = await backend.api.listWorkspaces();
      assert.equal(foreignWorkspaces.some(item => item.id === workspace.id), false,
        kind + " unexpectedly shares Node storage in independent mode");
      // Every backend can run the same contract scenario with its own data.
      const own = await backend.api.createWorkspace({ name: "Independent " + kind });
      const separate = await backend.api.createDocument({
        workspaceId: own.id, title: "Independent draft", status: "draft"
      });
      const changed = await backend.api.updateDocument(separate.id, { status: "review" });
      assert.equal(changed.status, "review");
      assert.equal((await backend.api.getDocument(separate.id)).status, "review");
      const job = await backend.api.processDocument(separate.id, { type: "extract-text" });
      assert.equal((await backend.api.getJob(job.id)).documentId, separate.id);
      await backend.api.deleteDocument(separate.id);
      assert.equal((await backend.api.listDocuments(own.id)).length, 0);
    }
    await backends.node.api.deleteDocument(document.id);
  } finally {
    for (const item of processes.reverse()) await item.stop();
    await rm(root, { recursive: true, force: true, maxRetries: 6, retryDelay: 500 });
  }
});

test("shared SQLite exposes one document across active runtimes", async () => {
  const root = await mkdtemp(join(tmpdir(), "dzone-shared-"));
  const dbPath = join(root, "shared.sqlite");
  const processes = [];
  try {
    const backends = {};
    for (const kind of (full ? ["node", "python", "spring", "aspnet"] : ["node", "python"])) {
      backends[kind] = await startBackend(kind, dbPath, "shared", root);
      processes.push(backends[kind]);
    }

    const workspace = await backends.node.api.createWorkspace({ name: "Shared SQLite fixture" });
    const document = await backends.node.api.createDocument({
      workspaceId: workspace.id, title: "Draft from Node", status: "draft",
      tags: ["shared", "sqlite"]
    });
    assert.equal((await backends.python.api.getDocument(document.id)).title, "Draft from Node");

    // With four runtimes, every step is handled by a different implementation.
    const updater = full ? backends.spring : backends.python;
    const updated = await updater.api.updateDocument(document.id, {
      title: "Reviewed through another backend", status: "review", tags: ["shared", "verified"]
    });
    assert.equal(updated.status, "review");
    const reader = full ? backends.aspnet : backends.node;
    const seen = await reader.api.getDocument(document.id);
    assert.equal(seen.title, "Reviewed through another backend");
    assert.equal(seen.status, "review");
    assert.deepEqual(seen.tags, ["shared", "verified"]);

    const job = await backends.python.api.processDocument(document.id, { type: "extract-text" });
    const observed = await backends.node.api.getJob(job.id);
    assert.equal(observed.documentId, document.id);
    assert.equal(observed.status, "queued",
      "Shared mode leaves jobs queued until safe worker ownership is implemented");

    await backends.node.api.deleteDocument(document.id);
    const remaining = await backends.python.api.listDocuments(workspace.id);
    assert.equal(remaining.some(item => item.id === document.id), false);
    // Shared-file persistence still retains the workspace across server restarts.
    assert.equal((await backends.python.api.getWorkspace(workspace.id)).name, "Shared SQLite fixture");
  } finally {
    for (const item of processes.reverse()) await item.stop();
    await rm(root, { recursive: true, force: true, maxRetries: 6, retryDelay: 500 });
  }
});
