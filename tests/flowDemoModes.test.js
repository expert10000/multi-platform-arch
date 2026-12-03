import assert from "node:assert/strict";
import test from "node:test";
import {
  FLOW_MODES, FLOW_HISTORY_KEY, prepareDemoDocument, updateDemoDocument,
  cleanupTemporaryDocument, appendFlowHistory, loadFlowHistory,
  saveFlowHistory, clearFlowHistory, demoDocumentTitle
} from "../apps/hosts/admin/public/flowDemoModes.js";

function fakeApi() {
  const workspaces = [];
  const documents = [];
  let seq = 0;
  return {
    workspaces, documents,
    async listWorkspaces() { return [...workspaces]; },
    async createWorkspace(input) {
      const row = { id: "ws-" + (++seq), ...input };
      workspaces.push(row);
      return row;
    },
    async listDocuments(workspaceId) {
      return documents.filter(row => row.workspaceId === workspaceId).map(row => ({ ...row }));
    },
    async createDocument(input) {
      const row = { id: "doc-" + (++seq), ...input };
      documents.push(row);
      return { ...row };
    },
    async updateDocument(id, input) {
      const row = documents.find(item => item.id === id);
      if (!row) throw new Error("Document not found.");
      Object.assign(row, input);
      return { ...row };
    },
    async deleteDocument(id) {
      const index = documents.findIndex(row => row.id === id);
      if (index < 0) throw new Error("Document not found.");
      documents.splice(index, 1);
    }
  };
}

test("Document Flow exposes three optional modes with reuse as default", () => {
  assert.deepEqual(FLOW_MODES.map(item => item.value), ["reuse", "new", "temporary"]);
  assert.equal(demoDocumentTitle("reuse", "anything", true), "Project Plan - Updated");
  assert.throws(() => demoDocumentTitle("invalid", "x"), /Unsupported/);
});

test("repeated default runs reuse one document ID and leave one record", async () => {
  const api = fakeApi();
  let id;
  for (let i = 0; i < 3; i++) {
    const runId = "reuse-" + i;
    const prepared = await prepareDemoDocument({ api, runId });
    const updated = await updateDemoDocument({
      api, mode: "reuse", runId, document: prepared.document
    });
    if (i === 0) id = updated.id;
    assert.equal(updated.id, id);
    assert.equal(updated.status, "review");
  }
  assert.equal(api.workspaces.length, 1);
  assert.equal(api.documents.length, 1);
});

test("new-document mode retains three unique documents without replacing default", async () => {
  const api = fakeApi();
  const original = await prepareDemoDocument({ api, mode: "reuse", runId: "seed" });
  const ids = [];
  for (let i = 0; i < 3; i++) {
    const runId = "new-" + i;
    const prepared = await prepareDemoDocument({ api, mode: "new", runId });
    const updated = await updateDemoDocument({
      api, mode: "new", runId, document: prepared.document
    });
    ids.push(updated.id);
    assert.match(updated.title, / - Updated$/);
    assert.ok(updated.tags.includes("flow-new"));
  }
  assert.equal(new Set(ids).size, 3);
  assert.equal(api.documents.length, 4);
  const reused = await prepareDemoDocument({ api, mode: "reuse", runId: "fourth" });
  assert.equal(reused.document.id, original.document.id);
});

test("temporary mode verifies and deletes only its own fixture", async () => {
  const api = fakeApi();
  const permanent = await prepareDemoDocument({ api, mode: "reuse", runId: "permanent" });
  for (let i = 0; i < 3; i++) {
    const runId = "temp-" + i;
    const prepared = await prepareDemoDocument({ api, mode: "temporary", runId });
    const updated = await updateDemoDocument({
      api, mode: "temporary", runId, document: prepared.document
    });
    const readback = await api.listDocuments(prepared.workspace.id);
    assert.ok(readback.some(item => item.id === updated.id && item.status === "review"));
    await cleanupTemporaryDocument({
      api, readApi: api, workspace: prepared.workspace, document: updated
    });
  }
  assert.deepEqual(api.documents.map(item => item.id), [permanent.document.id]);
});

test("temporary cleanup detects a retained document", async () => {
  const api = fakeApi();
  const prepared = await prepareDemoDocument({ api, mode: "temporary", runId: "failing" });
  await assert.rejects(() => cleanupTemporaryDocument({
    api: { deleteDocument: async () => {} }, readApi: api,
    workspace: prepared.workspace, document: prepared.document
  }), /still visible/);
});

test("run history is capped, recoverable and browser local", () => {
  const memory = new Map();
  const storage = {
    getItem: key => memory.get(key) ?? null,
    setItem: (key, value) => memory.set(key, value),
    removeItem: key => memory.delete(key)
  };
  let history = [];
  for (let i = 0; i < 25; i++) {
    history = appendFlowHistory(history, { runId: "run-" + i, mode: "reuse", outcome: "passed" });
  }
  assert.equal(history.length, 20);
  assert.equal(history[0].runId, "run-24");
  assert.equal(saveFlowHistory(storage, history), true);
  assert.deepEqual(loadFlowHistory(storage), history);
  storage.setItem(FLOW_HISTORY_KEY, "{bad-json");
  assert.deepEqual(loadFlowHistory(storage), []);
  clearFlowHistory(storage);
  assert.equal(storage.getItem(FLOW_HISTORY_KEY), null);
  assert.equal(saveFlowHistory({ setItem() { throw new Error("disabled"); } }, history), false);
});
