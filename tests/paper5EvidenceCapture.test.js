import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import test from "node:test";
import { capturePaper5Evidence } from "../scripts/capture-paper5-evidence.js";

function fixture({ isolated = false, nodeRuntime = "node" } = {}) {
  const springStore = { workspaces: [], documents: [], jobs: [], next: 0 };
  const nodeStore = isolated ? { workspaces: [], documents: [], jobs: [], next: 0 } : springStore;
  const calls = [];
  function client(baseUrl) {
    const spring = baseUrl.endsWith(":3200");
    const db = spring ? springStore : nodeStore;
    const id = () => "paper5-test-" + ++db.next;
    return {
      async getHealth() {
        calls.push(["health", baseUrl]);
        return { ok: true, runtime: spring ? "spring-boot" : nodeRuntime };
      },
      async getStorageMode() { return { mode: "shared", workers: "paused" }; },
      async createWorkspace(input) {
        const row = { ...input, id: id() };
        db.workspaces.push(row);
        return { ...row };
      },
      async createDocument(input) {
        const row = { ...input, id: id() };
        db.documents.push(row);
        return { ...row };
      },
      async getDocument(key) { return { ...db.documents.find(item => item.id === key) }; },
      async listDocuments(workspaceId) {
        return db.documents.filter(item => item.workspaceId === workspaceId).map(item => ({ ...item }));
      },
      async updateDocument(key, input) {
        const row = db.documents.find(item => item.id === key);
        if (!row) throw new Error("Missing document");
        Object.assign(row, input);
        return { ...row };
      },
      async processDocument(documentId, input) {
        const job = { id: id(), documentId, type: input.type, status: "queued" };
        db.jobs.push(job);
        return { ...job };
      },
      async getJob(key) { return { ...db.jobs.find(item => item.id === key) }; },
      async deleteDocument(key) {
        db.documents = db.documents.filter(item => item.id !== key);
        return null;
      }
    };
  }
  return {
    createApi: ({ baseUrl }) => client(baseUrl),
    springStore, nodeStore, calls
  };
}

test("Spring and Node using shared metadata yield full publication evidence", async () => {
  const f = fixture();
  const events = [];
  const report = await capturePaper5Evidence({
    createApi: f.createApi,
    uid: () => "repeatable",
    clock: (() => { let tick = 0; return () => (tick += 10); })(),
    timestamp: () => "2026-12-08T12:00:00Z",
    onStep: event => events.push(event)
  });
  assert.equal(report.result, "PASS");
  assert.equal(report.runtimeIdentity.spring, "spring-boot");
  assert.equal(report.runtimeIdentity.node, "node");
  assert.equal(report.documentStatus, "review");
  assert.equal(report.documentTitle, "Paper 5 reviewed repeatable");
  assert.ok(report.documentId);
  assert.ok(report.workspaceId);
  assert.ok(report.jobId);
  assert.equal(report.jobStatus, "queued");
  assert.equal(report.cleanup, "verified");
  assert.equal(report.hostUiVerified, false);
  assert.equal(f.springStore.documents.length, 0);
  assert.equal(f.springStore.workspaces.length, 1, "the API does not delete workspaces");
  assert.equal(f.springStore.jobs.length, 1, "job history remains");
  assert.ok(report.steps.every(item => item.outcome === "PASS"));
  assert.ok(events.some(item => item.name === "Verify deletion through Node" && item.state === "passed"));
});

test("isolated storage reports FAIL rather than claiming shared readback", async () => {
  const f = fixture({ isolated: true });
  const result = await capturePaper5Evidence({ createApi: f.createApi, uid: () => "isolated" });
  assert.equal(result.result, "FAIL");
  assert.equal(result.cleanup, "verified");
  assert.match(result.failure, /Node cannot read the Spring draft/);
  assert.equal(f.springStore.documents.length, 0);
});

test("wrong backend identity stops before fixture creation", async () => {
  const f = fixture({ nodeRuntime: "python" });
  const result = await capturePaper5Evidence({ createApi: f.createApi });
  assert.equal(result.result, "FAIL");
  assert.match(result.failure, /Expected Node.js/);
  assert.equal(result.workspaceId, null);
  assert.equal(result.cleanup, "no-document-created");
  assert.equal(f.springStore.workspaces.length, 0);
});

test("CLI requires explicit execution acknowledgement", () => {
  const location = fileURLToPath(new URL("../scripts/capture-paper5-evidence.js", import.meta.url));
  const result = spawnSync(process.execPath, [location], { encoding: "utf8", timeout: 5000 });
  assert.equal(result.status, 2);
  assert.match(result.stdout, /--execute/);
});
