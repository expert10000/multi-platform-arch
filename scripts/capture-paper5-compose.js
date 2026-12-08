#!/usr/bin/env node
// Real Compose evidence: Spring writes and Node reads the same local Docker volume.
// Explicit --execute is required. No runtime management endpoints are invoked.
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { capturePaper5Evidence } from "./capture-paper5-evidence.js";

const TARGETS = Object.freeze({
  spring: Object.freeze({ runtime: "spring-boot", url: "http://127.0.0.1:13200" }),
  node: Object.freeze({ runtime: "node", url: "http://127.0.0.1:13400" })
});

async function main(args) {
  if (args.length !== 1 || args[0] !== "--execute") {
    console.log("Usage: node scripts/capture-paper5-compose.js --execute");
    console.log("Starts no containers. First run: docker compose -f deploy/docker/compose.yaml up --build -d");
    process.exitCode = 2;
    return;
  }
  const report = await capturePaper5Evidence({
    targets: TARGETS,
    verifyStorageMode: false,
    onStep: step => {
      if (step.state !== "running")
        console.log(step.outcome + " · " + step.actor + " · " + step.name +
          " · " + step.durationMs + " ms");
    }
  });
  report.deployment = "docker-compose";
  report.storage = "single local Docker named volume at /data/platform.sqlite";
  const output = resolve("data/runtime/paper5-docker-evidence.json");
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(report, null, 2) + "\n");
  console.log("Report: " + output + " · " + report.result);
  if (report.result !== "PASS") process.exitCode = 1;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main(process.argv.slice(2)).catch(error => {
    console.error(String(error?.message ?? error));
    process.exitCode = 1;
  });
}
