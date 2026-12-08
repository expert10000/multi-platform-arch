import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, mkdir, writeFile, rm } from "node:fs/promises";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { backendLaunch } from "./helpers/backendLaunch.js";
import { capturePaper5Evidence } from "../scripts/capture-paper5-evidence.js";

const projectRoot = fileURLToPath(new URL("../", import.meta.url));

async function randomPort() {
  const socket = createServer();
  await new Promise(resolve => socket.listen(0, "127.0.0.1", resolve));
  const port = socket.address().port;
  await new Promise(resolve => socket.close(resolve));
  return port;
}

async function stop(child) {
  if (!child || !child.pid || child.exitCode !== null || child.signalCode !== null) return;
  if (process.platform === "win32") {
    await new Promise(resolve => {
      const killer = spawn("taskkill.exe", ["/PID", String(child.pid), "/T", "/F"], {
        windowsHide: true, stdio: "ignore"
      });
      killer.once("error", () => { child.kill(); resolve(); });
      killer.once("exit", resolve);
    });
  } else {
    await new Promise(resolve => {
      const timeout = setTimeout(resolve, 6000);
      child.once("exit", () => { clearTimeout(timeout); resolve(); });
      try { process.kill(-child.pid, "SIGTERM"); }
      catch { clearTimeout(timeout); resolve(); }
    });
  }
}

async function start(kind, port, dbPath, root) {
  const { file, args } = backendLaunch(kind, port, root);
  const env = {
    ...process.env,
    DZONE_STORAGE_MODE: "shared",
    DZONE_SHARED_SQLITE_PATH: dbPath,
    DZONE_FILE_STORAGE_PATH: join(root, kind + "-files"),
    DZONE_HOST: "127.0.0.1",
    PORT: String(port), SERVER_PORT: String(port),
    PYTHONDONTWRITEBYTECODE: "1"
  };
  const child = spawn(file, args, {
    cwd: projectRoot, env,
    shell: false, windowsHide: true,
    detached: process.platform !== "win32",
    stdio: ["ignore", "pipe", "pipe"]
  });
  let log = "";
  let launchError = null;
  let exited = null;
  child.once("error", error => { launchError = error; });
  child.once("exit", code => { exited = code; });
  for (const stream of [child.stdout, child.stderr])
    stream.on("data", chunk => { log = (log + chunk).slice(-6000); });
  const url = "http://127.0.0.1:" + port;
  const deadline = Date.now() + (kind === "spring" ? 180_000 : 60_000);
  try {
    while (Date.now() < deadline) {
      if (launchError) throw launchError;
      if (exited !== null) throw new Error(kind + " terminated " + exited + ": " + log);
      try {
        const response = await fetch(url + "/health", { signal: AbortSignal.timeout(2500) });
        if (response.ok) {
          const health = await response.json();
          if (health.ok === true &&
              health.runtime === (kind === "spring" ? "spring-boot" : "node")) {
            return { child, url };
          }
        }
      } catch {
        // Process is still starting.
      }
      await new Promise(resolve => setTimeout(resolve, 300));
    }
    throw new Error(kind + " did not start: " + log);
  } catch (error) {
    await stop(child);
    throw error;
  }
}

test("actual Spring → Node document readback through shared SQLite", { timeout: 270_000 }, async () => {
  const root = await mkdtemp(join(tmpdir(), "paper5-native-evidence-"));
  const dbPath = join(root, "shared.sqlite");
  const processes = [];
  try {
    const nodePort = await randomPort();
    let springPort = await randomPort();
    while (springPort === nodePort) springPort = await randomPort();
    const node = await start("node", nodePort, dbPath, root);
    processes.push(node.child);
    const spring = await start("spring", springPort, dbPath, root);
    processes.push(spring.child);

    const events = [];
    const report = await capturePaper5Evidence({
      targets: {
        spring: { runtime: "spring-boot", url: spring.url },
        node: { runtime: "node", url: node.url }
      },
      onStep: step => {
        if (step.state !== "running") {
          console.info(step.outcome + ": " + step.actor + " / " + step.name);
          events.push(step);
        }
      }
    });
    report.runner = { ci: true, platform: process.platform, nodeVersion: process.version };
    const output = resolve("data/runtime/paper5-ci-evidence.json");
    await mkdir(dirname(output), { recursive: true });
    await writeFile(output, JSON.stringify(report, null, 2) + "\n");
    console.info("Evidence report: " + output);

    assert.equal(report.result, "PASS", report.failure || report.cleanupError);
    assert.equal(report.documentStatus, "review");
    assert.equal(report.jobStatus, "queued");
    assert.equal(report.cleanup, "verified");
    assert.ok(report.documentId);
    assert.ok(events.some(entry => entry.name === "Verify deletion through Node"));
    assert.equal(report.hostUiVerified, false);
  } finally {
    for (const child of processes.reverse()) await stop(child);
    await rm(root, { recursive: true, force: true, maxRetries: 6, retryDelay: 500 });
  }
});
