import assert from "node:assert/strict";
import test from "node:test";
import { executeGuidedDocumentDemo, GUIDED_DEMO_STEPS } from "../apps/hosts/admin/public/guidedDocumentDemo.js";

function fixture() {
  const state = { workspaces: [], documents: [], jobs: [], next: 0, calls: [] };
  const id = () => "guided-" + ++state.next;
  const client = () => ({
    async getHealth() { return { ok: true, runtime: "node" }; },
    async listWorkspaces() { return [...state.workspaces]; },
    async createWorkspace(input) {
      const row = { ...input, id: id() };
      state.workspaces.push(row);
      return row;
    },
    async listDocuments(workspaceId) {
      return state.documents.filter(d => d.workspaceId === workspaceId).map(d => ({ ...d }));
    },
    async createDocument(input) {
      const row = { ...input, id: id() };
      state.documents.push(row);
      state.calls.push("create");
      return { ...row };
    },
    async updateDocument(key, input) {
      const row = state.documents.find(d => d.id === key);
      if (!row) throw new Error("Missing document");
      Object.assign(row, input);
      state.calls.push("update");
      return { ...row };
    },
    async getDocument(key) { return { ...state.documents.find(d => d.id === key) }; },
    async processDocument(documentId, input) {
      const job = { id: id(), documentId, type: input.type, status: "queued" };
      state.jobs.push(job);
      return job;
    },
    async getJob(key) { return { ...state.jobs.find(j => j.id === key) }; },
    async deleteDocument(key) {
      state.documents = state.documents.filter(d => d.id !== key);
      state.calls.push("delete");
    }
  });
  return { state, createApi: () => client() };
}

const backend = { key: "node", name: "Node.js", runtime: "node", baseUrl: "http://127.0.0.1:3400" };

test("guided demo retains and reuses the same dedicated document", async () => {
  const f = fixture();
  const first = await executeGuidedDocumentDemo({
    backend, host: "web", mode: "reuse", createApi: f.createApi, runId: "first"
  });
  const second = await executeGuidedDocumentDemo({
    backend, host: "web", mode: "reuse", createApi: f.createApi, runId: "second"
  });
  assert.equal(first.outcome, "passed");
  assert.equal(second.outcome, "passed");
  assert.equal(first.documentId, second.documentId);
  assert.equal(f.state.documents.length, 1);
  assert.equal(second.cleanup, "retained");
  assert.ok(f.state.documents[0].tags.includes("web"));
  assert.deepEqual(GUIDED_DEMO_STEPS,
    ["OK", "Prepare", "Update", "Read", "Queue job", "Verify", "Cleanup"]);
});

test("new mode keeps a separate document, temporary mode deletes its fixture", async () => {
  const f = fixture();
  const first = await executeGuidedDocumentDemo({
    backend, mode: "new", host: "electron", createApi: f.createApi, runId: "a"
  });
  const second = await executeGuidedDocumentDemo({
    backend, mode: "new", host: "electron", createApi: f.createApi, runId: "b"
  });
  const activity = [];
  const temp = await executeGuidedDocumentDemo({
    backend, mode: "temporary", host: "maui", createApi: f.createApi,
    runId: "c", onStep: step => activity.push(step)
  });
  assert.equal(first.cleanup, "retained");
  assert.equal(second.cleanup, "retained");
  assert.notEqual(first.documentId, second.documentId);
  assert.equal(temp.outcome, "passed");
  assert.equal(temp.cleanup, "passed");
  assert.equal(f.state.documents.length, 2);
  assert.ok(!f.state.documents.some(d => d.id === temp.documentId));
  assert.ok(activity.some(s => s.index === 6 && s.state === "passed"));
  assert.equal(f.state.jobs.length, 3, "job history remains");
});

test("invalid backend or mode is rejected before creating any data", async () => {
  const f = fixture();
  await assert.rejects(executeGuidedDocumentDemo({
    backend, mode: "destructive", createApi: f.createApi
  }), /Unsupported demo document mode/);
  await assert.rejects(executeGuidedDocumentDemo({
    backend: { ...backend, key: "unknown" }, mode: "new", createApi: f.createApi
  }), /Unsupported backend selection/);
  assert.equal(f.state.workspaces.length, 0);
});

test("backend health failure is recorded and no document is created", async () => {
  const f = fixture();
  const report = await executeGuidedDocumentDemo({
    backend, mode: "temporary",
    createApi: () => ({ getHealth: async () => ({ ok: false, runtime: "node" }) })
  });
  assert.equal(report.outcome, "failed");
  assert.equal(report.steps[0].outcome, "fail");
  assert.equal(report.documentId, null);
  assert.equal(f.state.documents.length, 0);
});
