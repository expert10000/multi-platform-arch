import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { runSharedSqliteScenario } from "../apps/hosts/admin/public/sharedSqliteExperiment.js";

function fakeApis(shared = true) {
  const repository = { workspaces: [], documents: [], jobs: [], next: 0 };
  const perBackend = {};
  const kinds = {
    "3400": "node", "3100": "python", "3200": "spring-boot", "3300": "aspnet-core"
  };
  function client({ baseUrl }) {
    const port = new URL(baseUrl).port;
    const store = shared ? repository : (perBackend[port] ??= { workspaces:[], documents:[], jobs:[], next:0 });
    const newId = () => String(++store.next) + "-" + port;
    const find = (rows, id) => {
      const row = rows.find(item => item.id === id);
      if (!row) throw new Error("Missing resource " + id);
      return row;
    };
    return {
      getHealth: async () => ({ ok: true, runtime: kinds[port] }),
      createWorkspace: async (input) => {
        const ws = { ...input, id: newId() };
        store.workspaces.push(ws);
        return ws;
      },
      createDocument: async input => {
        find(store.workspaces, input.workspaceId);
        const doc = { ...input, id: newId() };
        store.documents.push(doc);
        return { ...doc };
      },
      updateDocument: async (id, patch) => {
        const doc = find(store.documents, id);
        Object.assign(doc, patch);
        return { ...doc };
      },
      getDocument: async id => ({ ...find(store.documents, id) }),
      processDocument: async (id, input) => {
        find(store.documents, id);
        const job = { id: newId(), documentId: id, type: input.type, status: "queued" };
        store.jobs.push(job);
        return { ...job };
      },
      getJob: async id => ({ ...find(store.jobs, id) }),
      deleteDocument: async id => {
        store.documents = store.documents.filter(item => item.id !== id);
      },
      listDocuments: async wsId => store.documents.filter(item => item.workspaceId === wsId).map(item => ({ ...item }))
    };
  }
  return { client, repository };
}

test("four backend operations against the same store produce shared-mode evidence", async () => {
  const { client, repository } = fakeApis(true);
  const observed = [];
  const evidence = await runSharedSqliteScenario({
    createApi: client, id: () => "case-123",
    onStep: step => observed.push(step)
  });
  assert.equal(evidence.outcome, "passed");
  assert.equal(evidence.cleanup, "passed");
  assert.equal(observed.length, evidence.steps.length);
  assert.deepEqual(evidence.steps.filter(step => step.label !== "Verify backend identity").map(step => step.backend),
    ["node", "node", "spring", "aspnet", "python", "node", "node", "python"]);
  assert.equal(repository.documents.length, 0);
  assert.ok(evidence.steps.every(step => step.outcome === "pass"));
});

test("sharing is genuinely checked: separate stores fail and cleanup is attempted", async () => {
  const { client } = fakeApis(false);
  const evidence = await runSharedSqliteScenario({ createApi: client });
  assert.equal(evidence.outcome, "failed");
  assert.ok(evidence.steps.some(step => step.backend === "spring" && step.outcome === "fail"));
  assert.ok(evidence.steps.some(step => step.label === "Delete temporary document"));
});

test("Experiment Lab defaults to shared SQLite and keeps contract checks advanced", async () => {
  const [ui, html, css] = await Promise.all([
    readFile(new URL("../apps/hosts/admin/public/runtimeExperimentLab.js", import.meta.url), "utf8"),
    readFile(new URL("../apps/hosts/admin/public/index.html", import.meta.url), "utf8"),
    readFile(new URL("../apps/hosts/admin/public/styles.css", import.meta.url), "utf8")
  ]);
  assert.match(ui, /Shared SQLite · Cross-backend demo/);
  assert.match(ui, /Single-backend contract checks · Advanced/);
  assert.doesNotMatch(ui, /Mode A —|Mode B —/);
  assert.match(ui, /runSharedSqliteScenario/);
  assert.match(ui, /confirm\(/);
  assert.equal(ui.includes("fetch("), false);
  assert.match(html, /runtimeExperimentLab/);
  assert.match(css, /experiment-storage-modes/);
});
