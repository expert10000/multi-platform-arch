import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createPlatformApi } from "../apps/hosts/shared/public/apiClient.js";

const pause = ms => new Promise(resolve => setTimeout(resolve, ms));

async function openPort() {
  const server = createServer();
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  const port = server.address().port;
  await new Promise(resolve => server.close(resolve));
  return port;
}

async function until(task, limitMs = 16000) {
  const end = Date.now() + limitMs;
  let previous;
  while (Date.now() < end) {
    try {
      const result = await task();
      if (result !== null && result !== undefined && result !== false) return result;
    } catch (error) {
      previous = error;
    }
    await pause(250);
  }
  throw new Error("Central Admin did not reach expected state: " + String(previous?.message ?? "timeout"));
}

test("supervised Central Admin changes real SQLite mode and restarts from the UI API", { timeout: 50000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "dzone-admin-restart-"));
  const port = await openPort();
  const baseUrl = "http://127.0.0.1:" + port;
  const logs = [];
  const child = spawn(process.execPath, ["scripts/start-central-admin.js"], {
    cwd: new URL("..", import.meta.url),
    env: {
      ...process.env,
      PORT: String(port),
      DZONE_ADMIN_CONFIG_PATH: join(root, "mode.json"),
      DZONE_SHARED_SQLITE_PATH: join(root, "shared.sqlite"),
      DZONE_DATABASE_PATH: join(root, "independent.sqlite"),
      DZONE_HOST: "127.0.0.1"
    },
    shell: false,
    windowsHide: true,
    detached: process.platform !== "win32",
    stdio: ["ignore", "pipe", "pipe"]
  });
  for (const stream of [child.stdout, child.stderr]) {
    stream?.on("data", data => logs.push(data.toString()));
  }
  try {
    const api = createPlatformApi({ baseUrl });
    const first = await until(async () => {
      const value = await api.getStorageMode();
      return value.mode === "independent" && value.managed ? value : null;
    });
    assert.equal(first.workers, "running");
    const a = await api.createWorkspace({ name: "Original independent database" });
    assert.ok(a.id);
    const changed = await api.configureStorageMode({ mode: "shared" });
    assert.equal(changed.restarting, true);

    const second = await until(async () => {
      const value = await api.getStorageMode();
      return value.mode === "shared" && value.managed ? value : null;
    }, 25000);
    assert.equal(second.workers, "paused");
    assert.equal(second.databasePath, join(root, "shared.sqlite"));
    assert.deepEqual(await api.listWorkspaces(), [],
      "Shared SQLite must not silently migrate the independent-mode workspace");

    const b = await api.createWorkspace({ name: "Shared database" });
    assert.ok(b.id);
    const goBack = await api.configureStorageMode({ mode: "independent" });
    assert.equal(goBack.restarting, true);
    const third = await until(async () => {
      const value = await api.getStorageMode();
      return value.mode === "independent" && value.managed ? value : null;
    }, 25000);
    assert.equal(third.workers, "running");
    const workspaces = await api.listWorkspaces();
    assert.equal(workspaces.some(item => item.id === a.id), true);
    assert.equal(workspaces.some(item => item.id === b.id), false);
  } catch (error) {
    throw new Error(error.message + "\nSupervisor: " + logs.join("").slice(-2200), { cause: error });
  } finally {
    if (process.platform === "win32") {
      spawnSync("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], { stdio: "ignore" });
    } else {
      try { process.kill(-child.pid, "SIGTERM"); } catch {}
    }
    await rm(root, { recursive: true, force: true, maxRetries: 6, retryDelay: 300 });
  }
});
