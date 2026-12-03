#!/usr/bin/env node
// One-command local Central Admin supervisor. The Setup Wizard may choose
// storage topology, then request a graceful Node child restart (exit code 76).
// No generic process or arbitrary command execution is exposed.
import { spawn } from "node:child_process";
import { readFile, mkdir } from "node:fs/promises";
import { join, resolve, dirname } from "node:path";

const root = resolve(import.meta.dirname, "..");
// Optional local environment overrides support isolated automated smoke tests.
// The browser runtime API never accepts arbitrary file paths.
const configPath = process.env.DZONE_ADMIN_CONFIG_PATH || join(root, "data", "runtime", "admin-storage.json");
const sharedPath = process.env.DZONE_SHARED_SQLITE_PATH || join(root, "data", "platform.sqlite");
const restartCode = 76;
let child = null;
let stopping = false;

async function configuredMode() {
  try {
    const data = JSON.parse(await readFile(configPath, "utf8"));
    return data.mode === "independent" ? "independent" : "shared";
  } catch {
    return process.env.DZONE_STORAGE_MODE === "independent" ? "independent" : "shared";
  }
}

async function start() {
  await mkdir(join(root, "data", "runtime"), { recursive: true });
  await mkdir(dirname(configPath), { recursive: true });
  const mode = await configuredMode();
  console.log(`[admin] Starting Central Admin in ${mode} storage mode`);
  child = spawn(process.execPath, ["apps/backends/node/src/index.js"], {
    cwd: root,
    stdio: "inherit",
    shell: false,
    env: {
      ...process.env,
      DZONE_HOST: "127.0.0.1",
      DZONE_STORAGE_MODE: mode,
      DZONE_SHARED_SQLITE_PATH: sharedPath,
      DZONE_ADMIN_MANAGED: "1",
      DZONE_ADMIN_CONFIG_PATH: configPath
    }
  });
  child.once("error", (error) => {
    console.error("[admin] Failed to launch Node backend:", error);
    process.exitCode = 1;
  });
  child.once("exit", (code, signal) => {
    child = null;
    if (stopping) {
      process.exitCode = 0;
      return;
    }
    if (code === restartCode) {
      start().catch(error => { console.error(error); process.exitCode = 1; });
      return;
    }
    console.log(`[admin] Server stopped (code=${code}, signal=${signal})`);
    process.exitCode = code ?? 1;
  });
}

function shutdown(signal) {
  stopping = true;
  if (child) child.kill(signal);
}
process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
start().catch(error => { console.error(error); process.exitCode = 1; });
