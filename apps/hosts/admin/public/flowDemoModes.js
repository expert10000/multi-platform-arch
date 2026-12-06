// Document Flow fixture modes and browser-local run evidence.
// These helpers are independent of the DOM so their behavior can be tested
// against the same HTTP client contract used by Central Admin.
export const FLOW_MODES = Object.freeze([
  Object.freeze({ value: "reuse", title: "Reuse existing document",
    description: "Repeat updates to one stable document ID (default)." }),
  Object.freeze({ value: "new", title: "Create new document each run",
    description: "Keep one additional document per completed run." }),
  Object.freeze({ value: "temporary", title: "Temporary experiment",
    description: "Create, read back and delete the test document." })
]);

export const FLOW_HISTORY_KEY = "dzone-document-flow-history-v1";
const DEMO_WORKSPACE = "Cross-Host Demo";
const DEMO_TAG = "cross-host-demo";
const NEW_TAG = "flow-new";
const TEMP_TAG = "flow-temporary";

export function demoDocumentTitle(mode, runId, updated = false) {
  if (!FLOW_MODES.some(item => item.value === mode)) {
    throw new Error("Unsupported Document Flow mode.");
  }
  const base = mode === "reuse" ? "Project Plan"
    : "Project Plan - Run " + String(runId).slice(0, 8);
  return updated ? base + " - Updated" : base;
}

export function demoDocumentTags(mode, updated = false, host = "electron") {
  const tags = [DEMO_TAG];
  if (mode === "new") tags.push(NEW_TAG);
  if (mode === "temporary") tags.push(TEMP_TAG);
  if (updated) tags.push(["web", "electron", "maui"].includes(host) ? host : "electron");
  return tags;
}

export function reusableDemoDocument(documents) {
  return documents.find(item => Array.isArray(item.tags) &&
    item.tags.includes(DEMO_TAG) &&
    !item.tags.includes(NEW_TAG) && !item.tags.includes(TEMP_TAG)) ?? null;
}

export async function prepareDemoDocument({ api, mode = "reuse", runId, host = "electron" }) {
  // Validate mode before accessing or modifying a user's test database.
  demoDocumentTitle(mode, runId);
  const workspaces = await api.listWorkspaces();
  let workspace = workspaces.find(item => item.name === DEMO_WORKSPACE);
  if (!workspace) workspace = await api.createWorkspace({ name: DEMO_WORKSPACE });
  const documents = await api.listDocuments(workspace.id);
  const existing = mode === "reuse" ? reusableDemoDocument(documents) : null;
  const input = {
    title: demoDocumentTitle(mode, runId),
    status: "draft",
    tags: demoDocumentTags(mode, false, host)
  };
  const document = existing
    ? await api.updateDocument(existing.id, input)
    : await api.createDocument({ workspaceId: workspace.id, ...input });
  return { workspace, document, reused: Boolean(existing) };
}

export async function updateDemoDocument({ api, mode, runId, document, host = "electron" }) {
  if (!document?.id) throw new Error("Prepare a document first.");
  return api.updateDocument(document.id, {
    title: demoDocumentTitle(mode, runId, true),
    status: "review",
    tags: demoDocumentTags(mode, true, host)
  });
}

export async function cleanupTemporaryDocument({ api, readApi, workspace, document }) {
  if (!workspace?.id || !document?.id) throw new Error("No temporary document to clean up.");
  // Delete only the newly created fixture ID, never a reused business document.
  await api.deleteDocument(document.id);
  const remaining = await readApi.listDocuments(workspace.id);
  if (remaining.some(item => item.id === document.id)) {
    throw new Error("Temporary document is still visible after deletion.");
  }
  return document.id;
}

export function appendFlowHistory(items, entry, maxEntries = 20) {
  return [entry, ...items].slice(0, maxEntries);
}

export function loadFlowHistory(storage) {
  try {
    const data = JSON.parse(storage?.getItem(FLOW_HISTORY_KEY) ?? "[]");
    return Array.isArray(data) ? data.filter(row =>
      row && typeof row.runId === "string" && typeof row.mode === "string" &&
      typeof row.outcome === "string").slice(0, 20) : [];
  } catch {
    return [];
  }
}

export function saveFlowHistory(storage, entries) {
  try {
    storage?.setItem(FLOW_HISTORY_KEY, JSON.stringify(entries.slice(0, 20)));
    return true;
  } catch {
    // The browser may disable localStorage; in-memory history still works.
    return false;
  }
}

export function clearFlowHistory(storage) {
  try { storage?.removeItem(FLOW_HISTORY_KEY); } catch {}
}
