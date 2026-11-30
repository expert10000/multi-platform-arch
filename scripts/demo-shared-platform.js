import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { resolve } from "node:path";
import {
  createPlatform, createSqlitePlatform, JobWorker, ValidationError
} from "../packages/platform/src/index.js";
import { createServer } from "../apps/backends/node/src/server.js";
import { createPlatformApi } from "../apps/hosts/shared/public/apiClient.js";

/**
 * Execute the real document application's modules in isolation from the user's
 * persistent data. SQLite uses an auto-deleted temporary directory and the
 * HTTP server binds to a random loopback port. Does not install software.
 */
export async function demonstrateSharedPlatform() {
  const events = [];
  const evidence = { schema: "dzone-shared-platform-example/v1", outcome: "running", events };
  const platform = createPlatform();
  const service = platform.services.documents;

  const workspace = await service.createWorkspace({ name: "DZONE Shared Platform Demo" });
  const doc = await service.createDocument({
    workspaceId: workspace.id,
    title: "Runtime Independent Document",
    status: "draft",
    tags: ["architecture", "contracts", "architecture"]
  });
  assert.equal(doc.status, "draft");
  assert.deepEqual(doc.tags, ["architecture", "contracts"]);
  events.push({ layer: "domain", result: "PASS", detail: "Draft status accepted and duplicate tags normalized" });

  await assert.rejects(() => service.updateDocument(doc.id, { status: "pending" }), ValidationError);
  events.push({ layer: "domain", result: "PASS", detail: 'Unsupported document status "pending" rejected' });

  const updated = await service.updateDocument(doc.id, {
    title: "Runtime Independent Document - Reviewed", status: "review"
  });
  assert.equal(updated.status, "review");
  const read = await service.getDocument(doc.id);
  assert.equal(read.title, updated.title);
  events.push({ layer: "service", result: "PASS", detail: "DocumentService created, updated and read back document" });

  const job = await service.processDocument(doc.id, "extract-text");
  const pending = await platform.workerQueue.pending();
  assert.ok(pending.some(item => item.id === job.id));
  events.push({ layer: "worker", result: "PASS", detail: "DocumentService queued an extract-text job" });

  let invoked = false;
  const worker = new JobWorker({
    jobs: platform.repositories.jobs,
    handlers: {
      "extract-text": async () => { invoked = true; }
    }
  });
  const completed = await worker.runNext();
  assert.equal(invoked, true);
  assert.equal(completed.status, "completed");
  events.push({
    layer: "worker", result: "PASS",
    detail: "A test handler executed; job moved to completed (no real text extraction)"
  });

  const server = createServer(platform);
  await new Promise((resolveListen, rejectListen) => {
    server.once("error", rejectListen);
    server.listen(0, "127.0.0.1", resolveListen);
  });
  try {
    const api = createPlatformApi({ baseUrl: "http://127.0.0.1:" + server.address().port });
    const health = await api.getHealth();
    const apiDocument = await api.getDocument(doc.id);
    assert.equal(health.runtime, "node");
    assert.equal(apiDocument.title, updated.title);
    events.push({ layer: "contract", result: "PASS", detail: "GET /health and GET /documents/{id} returned expected DTOs" });
    events.push({ layer: "hosts", result: "PASS", detail: "Shared browser API client read document through real HTTP" });
    events.push({ layer: "backends", result: "PASS", detail: "Node HTTP adapter served the same in-memory service instance" });
  } finally {
    await new Promise((resolveClose) => server.close(resolveClose));
  }

  const temporary = await mkdtemp(join(tmpdir(), "dzone-platform-examples-"));
  const databasePath = join(temporary, "demo.sqlite");
  let first = null;
  let second = null;
  try {
    first = createSqlitePlatform({ databasePath });
    const sqlWorkspace = await first.services.documents.createWorkspace({ name: "Persistent Demo" });
    const sqlDoc = await first.services.documents.createDocument({
      workspaceId: sqlWorkspace.id,
      title: "Persisted Document", status: "review"
    });
    first.close();
    first = null;
    second = createSqlitePlatform({ databasePath });
    const reopened = await second.services.documents.getDocument(sqlDoc.id);
    assert.equal(reopened.title, sqlDoc.title);
    events.push({ layer: "repository", result: "PASS", detail: "SQLite document survived platform close and reopen" });
  } finally {
    first?.close();
    second?.close();
    await rm(temporary, { recursive: true, force: true });
  }
  evidence.outcome = "passed";
  return evidence;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  demonstrateSharedPlatform().then(
    (result) => process.stdout.write(JSON.stringify(result, null, 2) + "\n"),
    (error) => {
      process.stderr.write((error.stack || String(error)) + "\n");
      process.exitCode = 1;
    }
  );
}
