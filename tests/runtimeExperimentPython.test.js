import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createPlatformApi } from "../apps/hosts/shared/public/apiClient.js";
import { EXPERIMENT_BACKENDS, runContractScenario } from "../apps/hosts/admin/public/runtimeExperimentCore.js";

async function available(command) {
  return new Promise((resolve) => {
    const child = spawn(command, ["--version"], { stdio: "ignore" });
    child.once("error", () => resolve(false));
    child.once("close", (code) => resolve(code === 0));
  });
}
const pythonCommand = await available("python3") ? "python3" : await available("python") ? "python" : null;

test("Python backend passes the actual runtime experiment over HTTP", { skip: !pythonCommand }, async () => {
  const fileRoot = await mkdtemp(join(tmpdir(), "dzone-runtime-lab-python-"));
  const child = spawn(pythonCommand, [
    "apps/backends/python/app.py", "--port", "0", "--file-root", fileRoot
  ], {
    cwd: new URL("..", import.meta.url),
    env: { ...process.env, DZONE_STORAGE_MODE: "independent" },
    stdio: ["ignore", "pipe", "pipe"]
  });
  let stderr = "";
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (data) => { stderr += data; });

  try {
    const url = await new Promise((resolve, reject) => {
      let stdout = "";
      const timer = setTimeout(() => reject(new Error(`Python startup timed out: ${stderr}`)), 15000);
      const finish = (error, value) => {
        clearTimeout(timer);
        child.stdout.off("data", onData);
        child.off("exit", onExit);
        if (error) reject(error);
        else resolve(value);
      };
      function onData(chunk) {
        stdout += chunk.toString();
        if (!stdout.includes("\n")) return;
        try {
          const started = JSON.parse(stdout.split("\n")[0]);
          finish(null, started.url);
        } catch (error) { finish(error); }
      }
      function onExit(code) { finish(new Error(`Python exited ${code}: ${stderr}`)); }
      child.stdout.on("data", onData);
      child.once("exit", onExit);
    });

    const backend = { ...EXPERIMENT_BACKENDS.find((item) => item.key === "python"), baseUrl: url };
    const result = await runContractScenario({
      backend,
      api: createPlatformApi({ baseUrl: url }),
      secondClient: createPlatformApi({ baseUrl: url }),
      newId: () => "python-http-smoke"
    });
    assert.equal(result.outcome, "passed", JSON.stringify(result.steps, null, 2));
    assert.equal(result.cleanup, "passed");
    assert.ok(result.steps.some((step) => step.label === "Read processing job"));
  } finally {
    if (child.exitCode === null) {
      const exited = new Promise((resolve) => child.once("exit", resolve));
      child.kill();
      await exited;
    }
    await rm(fileRoot, { recursive: true, force: true });
  }
});
