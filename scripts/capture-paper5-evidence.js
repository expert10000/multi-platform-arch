#!/usr/bin/env node
/**
 * Paper 5 evidence capture — real Spring ↔ Node API calls against shared SQLite.
 *
 * Requires two already-running localhost backends configured to the same
 * DZONE_SHARED_SQLITE_PATH. This script never installs or launches processes.
 * It creates only uniquely named fixtures, deletes its test document in finally,
 * and leaves its workspace (the public API has no DELETE workspace operation).
 * Run only with explicit --execute acknowledgement.
 */
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { platform, arch } from "node:os";
import { createPlatformApi } from "../apps/hosts/shared/public/apiClient.js";

const TARGETS = Object.freeze({
  spring: Object.freeze({ runtime: "spring-boot", url: "http://127.0.0.1:3200" }),
  node: Object.freeze({ runtime: "node", url: "http://127.0.0.1:3400" })
});

const assert = (condition, message) => {
  if (!condition) throw new Error(message);
};

const trimmedError = error => String(error instanceof Error ? error.message : error).slice(0, 400);

export async function capturePaper5Evidence({
  createApi = createPlatformApi,
  targets = TARGETS,
  verifyStorageMode = true,
  uid = randomUUID,
  clock = () => performance.now(),
  timestamp = () => new Date().toISOString(),
  onStep = () => {}
} = {}) {
  assert(targets?.spring?.url && targets?.node?.url &&
    targets.spring.runtime === "spring-boot" && targets.node.runtime === "node",
    "Expected a Spring/Node local test topology.");
  // Override targets are for the isolated integration harness only;
  // the user-facing CLI keeps the fixed localhost ports.
  const started = clock();
  const runId = uid();
  const spring = createApi({ baseUrl: targets.spring.url });
  const node = createApi({ baseUrl: targets.node.url });
  const nodeReader = createApi({ baseUrl: targets.node.url });
  const report = {
    schema: "dzone-paper5-spring-node-evidence/v1",
    runId,
    startedAt: timestamp(),
    finishedAt: null,
    elapsedMs: null,
    mode: "API-only cross-runtime verification",
    hostUiVerified: false,
    backendUrls: { spring: targets.spring.url, node: targets.node.url },
    runtimeIdentity: {},
    workspaceId: null,
    documentId: null,
    jobId: null,
    jobStatus: null,
    documentTitle: null,
    documentStatus: null,
    steps: [],
    cleanup: "not-attempted",
    result: "running",
    warning: "This tests backend HTTP behavior, not Web/Electron/MAUI UI clicks or completed worker execution."
  };

  let documentId = null;
  let workspaceId = null;
  let failed = false;

  async function step(name, actor, action) {
    const startedStep = clock();
    onStep({ name, actor, state: "running" });
    try {
      const value = await action();
      const entry = {
        name, actor, outcome: "PASS",
        durationMs: Math.max(0, Math.round(clock() - startedStep))
      };
      report.steps.push(entry);
      onStep({ ...entry, state: "passed" });
      return value;
    } catch (error) {
      failed = true;
      const entry = {
        name, actor, outcome: "FAIL",
        durationMs: Math.max(0, Math.round(clock() - startedStep)),
        error: trimmedError(error)
      };
      report.steps.push(entry);
      onStep({ ...entry, state: "failed" });
      throw error;
    }
  }

  try {
    await step("Verify backend identities", "Spring + Node", async () => {
      const [springHealth, nodeHealth] = await Promise.all([
        spring.getHealth(), node.getHealth()
      ]);
      assert(springHealth?.ok === true &&
        springHealth.runtime === targets.spring.runtime,
        "Expected Spring Boot at " + targets.spring.url);
      assert(nodeHealth?.ok === true &&
        nodeHealth.runtime === targets.node.runtime,
        "Expected Node.js at " + targets.node.url);
      report.runtimeIdentity.spring = springHealth.runtime;
      report.runtimeIdentity.node = nodeHealth.runtime;
    });

    if (verifyStorageMode) {
      await step("Confirm Node shared storage mode", "Node", async () => {
        const mode = await node.getStorageMode();
        assert(mode?.mode === "shared",
          "Node must use shared SQLite mode, not independent mode.");
        report.nodeStorageMode = mode.mode;
        // Do not publish host-machine database paths automatically.
        assert(mode?.workers === "paused" || mode?.workers === undefined,
          "Shared-mode worker status differs from the accepted baseline.");
      });
    } else {
      // Docker bridge peers cannot access privileged loopback-only admin URLs.
      // Shared metadata is proven by Spring writes + independent Node reads.
      report.nodeStorageMode = "not-queried-admin-restricted";
    }

    const workspace = await step("Create isolated test workspace", "Spring", async () => {
      const value = await spring.createWorkspace({
        name: "PAPER5-EVIDENCE-" + runId,
        description: "Cross-runtime verification; document deleted on completion"
      });
      assert(typeof value?.id === "string", "Spring workspace has no ID.");
      return value;
    });
    workspaceId = workspace.id;
    report.workspaceId = workspaceId;

    const created = await step("Create draft document", "Spring", async () => {
      const value = await spring.createDocument({
        workspaceId, title: "Paper 5 draft " + runId,
        status: "draft", tags: ["paper5", "evidence"]
      });
      assert(typeof value?.id === "string" && value.workspaceId === workspaceId &&
        value.status === "draft", "Spring create contract mismatch.");
      return value;
    });
    documentId = created.id;
    report.documentId = documentId;

    await step("Read Spring draft through Node", "Node", async () => {
      const readback = await nodeReader.getDocument(documentId);
      assert(readback?.id === documentId && readback?.title === created.title &&
        readback.status === "draft", "Node cannot read the Spring draft.");
    });

    const updatedTitle = "Paper 5 reviewed " + runId;
    await step("Update document status and title", "Spring", async () => {
      const value = await spring.updateDocument(documentId, {
        title: updatedTitle, status: "review", tags: ["paper5", "verified"]
      });
      assert(value?.id === documentId && value.title === updatedTitle &&
        value.status === "review", "Spring update contract mismatch.");
      report.documentTitle = value.title;
      report.documentStatus = value.status;
    });

    await step("Independently verify updated document", "Node", async () => {
      const record = await nodeReader.getDocument(documentId);
      assert(record?.id === documentId && record.title === updatedTitle &&
        record.status === "review" && record.tags?.includes("verified"),
        "Node readback does not match the Spring update.");
      const list = await nodeReader.listDocuments(workspaceId);
      assert(Array.isArray(list) && list.some(item =>
        item.id === documentId && item.title === updatedTitle &&
        item.status === "review"),
      "Node workspace listing does not contain the updated document.");
    });

    const job = await step("Queue processing job", "Spring", async () => {
      const value = await spring.processDocument(documentId, { type: "extract-text" });
      assert(typeof value?.id === "string" && value.documentId === documentId &&
        value.type === "extract-text", "Spring job acceptance mismatch.");
      return value;
    });
    report.jobId = job.id;

    await step("Inspect job from another runtime", "Node", async () => {
      const record = await node.getJob(job.id);
      assert(record?.id === job.id && record.documentId === documentId,
        "Node cannot read Spring-created job.");
      report.jobStatus = record.status;
      assert(record.status === "queued",
        "Shared-mode workers should leave the job queued.");
    });
  } catch (error) {
    report.failure = trimmedError(error);
  } finally {
    if (documentId) {
      try {
        await step("Delete test document", "Spring", () =>
          spring.deleteDocument(documentId));
        await step("Verify deletion through Node", "Node", async () => {
          const remaining = await nodeReader.listDocuments(workspaceId);
          assert(Array.isArray(remaining) &&
            !remaining.some(item => item.id === documentId),
            "Document remains visible after deletion.");
        });
        report.cleanup = "verified";
      } catch (error) {
        report.cleanup = "failed";
        report.cleanupError = trimmedError(error);
      }
    } else {
      report.cleanup = "no-document-created";
    }
    report.finishedAt = timestamp();
    report.elapsedMs = Math.max(0, Math.round(clock() - started));
    report.result = !failed && report.cleanup === "verified" ? "PASS" : "FAIL";
  }
  return report;
}

function parseArgs(args) {
  const options = { execute: false, output: "data/runtime/paper5-spring-node-evidence.json" };
  for (let i = 0; i < args.length; i++) {
    if (args[i] === "--execute") options.execute = true;
    else if (args[i] === "--output" && args[i + 1]) options.output = args[++i];
    else if (args[i] === "--help") options.help = true;
    else throw new Error("Unknown or incomplete argument: " + args[i]);
  }
  return options;
}

async function main() {
  const options = parseArgs(process.argv.slice(2));
  if (options.help || !options.execute) {
    console.log("Usage: node scripts/capture-paper5-evidence.js --execute [--output data/runtime/paper5-evidence.json]");
    console.log("This writes a temporary Spring document to shared SQLite, checks readback from Node, and deletes that document.");
    console.log("A dedicated test workspace remains. Start Node on :3400 and Spring on :3200 with shared SQLite first.");
    process.exitCode = options.help ? 0 : 2;
    return;
  }
  const output = resolve(options.output);
  const report = await capturePaper5Evidence({
    onStep: step => {
      if (step.state !== "running")
        console.log(step.outcome + " · " + step.actor + " · " + step.name +
          " · " + step.durationMs + " ms");
    }
  });
  report.runner = { node: process.version, os: platform(), architecture: arch() };
  try {
    report.gitCommit = execFileSync("git", ["rev-parse", "HEAD"], {
      encoding: "utf8", timeout: 5000
    }).trim();
  } catch {
    report.gitCommit = "not-available";
  }
  await mkdir(dirname(output), { recursive: true });
  await writeFile(output, JSON.stringify(report, null, 2) + "\n", "utf8");
  console.log("Evidence: " + output);
  console.log("Result: " + report.result +
    " · Document: " + (report.documentId || "not created") +
    " · Cleanup: " + report.cleanup);
  if (report.result !== "PASS") process.exitCode = 1;
}

if (process.argv[1] && pathToFileURL(resolve(process.argv[1])).href === import.meta.url) {
  main().catch(error => {
    console.error(trimmedError(error));
    process.exitCode = 1;
  });
}
