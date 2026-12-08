import assert from "node:assert/strict";
import test from "node:test";
import { executeGuidedDocumentDemo, GUIDED_DEMO_STEPS, shortDemoReference } from "../apps/hosts/admin/public/guidedDocumentDemo.js";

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
  assert.equal(first.backendName, "Node.js");
  assert.equal(first.backendUrl, "http://127.0.0.1:3400");
  assert.equal(first.documentAction, "Created new demo document");
  assert.equal(second.documentAction, "Reused existing demo document");
  assert.match(second.documentTitle, /Updated$/);
  assert.equal(second.documentStatus, "review");
  assert.equal(second.readbackVerified, true);
  assert.equal(second.processingAccepted, true);
  assert.equal(second.verified, true);
  assert.equal(second.jobStatus, "queued");
  assert.ok(second.totalMs >= 0);
  assert.ok(second.startedAt && second.finishedAt);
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
  assert.equal(temp.host, "maui");
  assert.match(temp.documentTitle, /Updated$/);
  assert.equal(temp.readbackVerified, true);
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

test("guided demo pins HTTP clients to fixed local backend and rejects unsupported host", async () => {
  const f = fixture();
  const urls = [];
  const createApi = ({ baseUrl }) => { urls.push(baseUrl); return f.createApi(); };
  const report = await executeGuidedDocumentDemo({
    backend: { ...backend, baseUrl: "https://untrusted.example" },
    mode: "temporary", host: "web", createApi, runId: "allowlist"
  });
  assert.equal(report.outcome, "passed");
  assert.deepEqual(urls, ["http://127.0.0.1:3400", "http://127.0.0.1:3400"]);
  await assert.rejects(executeGuidedDocumentDemo({
    backend, mode: "reuse", host: "remote", createApi
  }), /Unsupported host selection/);
});

test("UI emphasizes actual document evidence and resets prior stage status on mode change", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../apps/hosts/admin/public/guidedDocumentDemo.js", import.meta.url), "utf8");
  const css = await readFile(new URL("../apps/hosts/admin/public/styles.css", import.meta.url), "utf8");
  for (const token of ["documentTitle", "documentStatus", "documentAction",
    "documentId", "workspaceId", "jobId", "jobStatus", "readbackVerified", "cleanup"]) {
    assert.ok(source.includes("evidence." + token), token + " must be present in observed results");
  }
  assert.match(source, /activity = Array\(GUIDED_DEMO_STEPS\.length\)\.fill\("pending"\)/);
  assert.match(source, /guided-demo-result-grid/);
  assert.match(source, /guided-demo-route-card/);
  assert.match(source, /storageMode === "shared"/);
  assert.match(source, /storageMode === "independent"/);
  assert.match(source, /"Not checked"/);
  assert.match(css, /\.guided-demo-mode \{ padding:9px 12px;/);
  assert.match(css, /\.guided-demo-result-grid \{/);
});

test("guided demo controls remain compact and do not inherit generic full-width inputs", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../apps/hosts/admin/public/styles.css", import.meta.url), "utf8");
  const ui = await readFile(new URL("../apps/hosts/admin/public/guidedDocumentDemo.js", import.meta.url), "utf8");
  assert.match(source, /\.guided-demo-mount \.guided-demo-mode input\[type="radio"\]/);
  assert.match(source, /width:18px !important/);
  assert.match(source, /min-height:18px !important/);
  assert.match(source, /\.guided-demo-mount \.guided-demo-mode > span/);
  assert.match(source, /\.architecture-setup-dialog, \.flow-walkthrough/);
  assert.match(source, /overflow-x:hidden/);
  assert.match(source, /\.guided-demo-mount \.guided-demo-journey/);
  assert.match(ui, /guided-demo-result-explanation/);
  assert.match(ui, /Selected host: /);
  assert.match(ui, /HTTP API readback/);
  assert.match(ui, /This does not prove that extraction completed/);
});

test("result panel labels selected host, actual API caller and verified backend", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../apps/hosts/admin/public/guidedDocumentDemo.js", import.meta.url), "utf8");
  const styles = await readFile(new URL("../apps/hosts/admin/public/styles.css", import.meta.url), "utf8");
  assert.match(source, /SELECTED HOST/);
  assert.match(source, /TEST METHOD/);
  assert.match(source, /BACKEND TESTED/);
  assert.match(source, /HTTP API readback/);
  assert.match(source, /evidence.backendName \+ " · " \+ evidence.backendUrl/);
  assert.match(source, /native UI was not exercised/);
  assert.match(styles, /\.guided-demo-observed-route/);
});

test("Paper 5 published viewer links a clean-VM installation guide and Node-versus-Spring comparison", async () => {
  const { readFile } = await import("node:fs/promises");
  const root = new URL("../docs/", import.meta.url);
  const viewer = await readFile(new URL("source-viewer/index.html", root), "utf8");
  const compare = await readFile(new URL("source-viewer/compare.html", root), "utf8");
  const install = await readFile(new URL("paper5-clean-windows-install.md", root), "utf8");
  const workflow = await readFile(new URL("../.github/workflows/publish-paper5-pages.yml", root), "utf8");
  assert.match(viewer, /compare.html/);
  assert.match(compare, /Node.js · shared JavaScript service/);
  assert.match(compare, /Spring Boot · language-local service/);
  assert.match(compare, /updateDocument/);
  assert.match(install, /mvn -B -f apps\/backends\/spring\/pom.xml clean package/);
  assert.match(install, /dotnet workload install maui/);
  assert.match(install, /No separate SQLite database server|do \*\*not\*\* install a SQLite database server/);
  assert.match(workflow, /cp docs\/source-viewer\/compare.html/);
});

test("article capture layout fits seven stages at desktop width and scrolls only when narrow", async () => {
  const { readFile } = await import("node:fs/promises");
  const source = await readFile(new URL("../apps/hosts/admin/public/styles.css", import.meta.url), "utf8");
  const demo = await readFile(new URL("../apps/hosts/admin/public/guidedDocumentDemo.js", import.meta.url), "utf8");
  assert.match(source, /\.guided-demo-dialog \.guided-journey-track \{[\s\S]*?grid-template-columns:repeat\(7,minmax\(0,1fr\)\)/);
  assert.match(source, /\.guided-demo-dialog \.guided-demo-journey \{[\s\S]*?overflow-x:visible/);
  assert.match(source, /@media\(max-width:750px\) \{\s*\.guided-demo-dialog \.guided-demo-journey \{ overflow-x:auto;/);
  assert.match(demo, /guided-demo-heading-compact/);
  assert.doesNotMatch(demo, /"Automatic Document Demo"/);
  assert.match(demo, /"TEST METHOD"/);
  assert.match(demo, /"BACKEND TESTED"/);
  assert.match(demo, /its native UI was not exercised/);
  assert.match(demo, /el\("details", "guided-demo-result-explanation"\)/);
  assert.match(demo, /Full verification notes/);
});

test("short demo references show recognisable segments while full IDs remain accessible", async () => {
  assert.equal(
    shortDemoReference("document_44b2de86-00ad-4af5-960e-ba0fdf59c330", "Document"),
    "Document · 44b2de86…c330"
  );
  assert.equal(
    shortDemoReference("job_03076c89-f82b-4cdf-a950-57afcea4681d", "Job"),
    "Job · 03076c89…681d"
  );
  assert.equal(
    shortDemoReference("workspace_894443ff-6974-45e0-a812-234320098736", "Workspace"),
    "Workspace · 894443ff…8736"
  );
  assert.equal(shortDemoReference("", "Document"), "Not available");
  assert.equal(shortDemoReference("document_abc", "Document"), "Document · abc");
  const source = await readFile(new URL("../apps/hosts/admin/public/guidedDocumentDemo.js", import.meta.url), "utf8");
  const css = await readFile(new URL("../apps/hosts/admin/public/styles.css", import.meta.url), "utf8");
  assert.match(source, /"DOCUMENT REF", shortDemoReference\(evidence\.documentId/);
  assert.match(source, /"PROCESSING JOB", shortDemoReference\(evidence\.jobId/);
  assert.match(source, /el\("details", "guided-demo-full-references"\)/);
  assert.match(source, /await navigator\.clipboard\.writeText\(value\)/);
  assert.match(source, /el\("code", "guided-demo-reference-value", value\)/);
  assert.match(css, /\.guided-demo-dialog \.guided-demo-reference-line/);
  assert.match(source, /evidence\.documentId/);
  assert.match(source, /evidence\.jobId/);
});
