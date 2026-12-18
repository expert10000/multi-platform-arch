import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";
import test from "node:test";
import { createServer } from "../apps/backends/node/src/server.js";
import { createPlatform } from "../packages/platform/src/index.js";
import {
  PLATFORM_LAYERS, getPlatformLayer, sourceUrl, mapTraceStep, layerEvidence
} from "../apps/hosts/admin/public/sharedPlatformModel.js";
import { createSharedPlatformExplorer } from "../apps/hosts/admin/public/sharedPlatformExplorer.js";

test("explorer describes every implementation layer and links to real source files", async () => {
  const keys = PLATFORM_LAYERS.map((layer) => layer.key);
  assert.deepEqual(keys, [
    "overview", "domain", "service", "contract", "repository", "worker", "hosts", "backends"
  ]);
  assert.equal(new Set(keys).size, keys.length);
  for (const layer of PLATFORM_LAYERS) {
    assert.ok(layer.description.length > 40);
    assert.ok(layer.limitation.length > 30);
    assert.ok(layer.responsible.length >= 2);
    assert.match(layer.test, /^node --test tests\//);
    for (const file of layer.files) {
      await access(new URL("../" + file, import.meta.url));
      assert.ok(sourceUrl(file).startsWith(
        "https://github.com/expert10000/multi-platform-arch/blob/MULTI-PLATFORM-ARCH/"
      ));
    }
  }
  assert.equal(getPlatformLayer("not-found"), null);
  assert.throws(() => sourceUrl("somewhere/evil.js"), /Unrecognized/);
});

test("architectural trace is a labelled logical mapping, not instrumented calls", () => {
  const step = mapTraceStep({
    label: "Queue processing job", operation: "POST /documents/a/process",
    outcome: "pass", durationMs: 16, detail: "queued"
  });
  assert.ok(step.layerKeys.includes("worker"));
  assert.ok(step.layerKeys.includes("service"));
  assert.ok(step.layerKeys.includes("repository"));
  assert.match(step.interpretation, /not server-side instrumentation/);
  const related = layerEvidence("worker", {
    outcome: "passed", cleanup: "passed", steps: [
      step,
      { label: "Read processing job", outcome: "pass", operation: "GET /jobs/1" },
      { label: "Read persisted document", outcome: "fail", operation: "GET /documents/1" }
    ]
  });
  assert.equal(related.passed, 2);
  assert.equal(related.failed, 0);
  assert.equal(related.steps.length, 2);
  assert.equal(related.cleanup, "passed");
  const overview = layerEvidence("overview", {
    outcome: "failed", steps: [
      step, { label: "Read processing job", outcome: "pass" },
      { label: "Read persisted document", outcome: "fail" }
    ]
  });
  assert.equal(overview.steps.length, 3, "overview includes all observed HTTP operations");
  assert.equal(overview.failed, 1);
  assert.throws(() => layerEvidence("not-found", {}), /Unknown/);
});

class FakeElement {
  constructor(tagName) {
    this.tagName = tagName;
    this.children = [];
    this.listeners = {};
    this.classList = { add: () => {} };
    this.textContent = "";
    this.disabled = false;
  }
  append(...items) { this.children.push(...items); }
  replaceChildren(...items) { this.children = [...items]; }
  addEventListener(name, fn) { this.listeners[name] = fn; }
  setAttribute(name, value) { this[name] = value; }
  find(predicate) {
    if (predicate(this)) return this;
    for (const child of this.children) {
      const match = child.find?.(predicate);
      if (match) return match;
    }
    return null;
  }
}

test("Explorer is opt-in: browsing layers does not create data or install software", async () => {
  const originalDocument = globalThis.document;
  try {
    globalThis.document = { createElement: (tag) => new FakeElement(tag) };
    const root = new FakeElement("section");
    let confirmations = 0;
    let apiClients = 0;
    const explorer = createSharedPlatformExplorer({
      root,
      createApi: () => { apiClients++; throw new Error("should not run on page load"); },
      confirm: () => { confirmations++; return false; },
      copy: async () => {},
      locationInfo: () => ({ protocol: "http:", hostname: "localhost", port: "3400" })
    });
    assert.equal(explorer.selectedLayer(), "overview");
    explorer.selectLayer("repository");
    assert.equal(explorer.selectedLayer(), "repository");
    const svg = root.find((item) => item.tagName === "img");
    assert.equal(svg.src, "/admin/diagrams/shared-platform-overview.svg");
    const cmd = root.find((item) => item.tagName === "code" &&
      item.textContent === "node --test tests/sqlitePersistence.test.js");
    assert.ok(cmd);
    assert.equal(apiClients, 0);
    await explorer.runExample();
    assert.equal(confirmations, 1);
    assert.equal(apiClients, 0, "denied confirmation must not instantiate API clients");
  } finally {
    globalThis.document = originalDocument;
  }
});

test("Explorer does not run the Node demo when loaded from a non-local origin", async () => {
  const originalDocument = globalThis.document;
  try {
    globalThis.document = { createElement: (tag) => new FakeElement(tag) };
    const root = new FakeElement("section");
    let confirmed = 0;
    const explorer = createSharedPlatformExplorer({
      root,
      createApi: () => { throw new Error("never"); },
      confirm: () => { confirmed++; return true; },
      locationInfo: () => ({ protocol: "https:", hostname: "docs.example", port: "" })
    });
    await explorer.runExample();
    assert.equal(confirmed, 0);
    const btn = root.find((item) => item.tagName === "button" &&
      item.textContent === "Run Node HTTP example");
    assert.ok(btn.disabled);
  } finally {
    globalThis.document = originalDocument;
  }
});

test("SVG introduction is served as a scalable image through the real Node backend", async () => {
  const diagram = await readFile(new URL(
    "../apps/hosts/admin/public/diagrams/shared-platform-overview.svg", import.meta.url
  ), "utf8");
  assert.match(diagram, /<svg [^>]+viewBox=/);
  assert.match(diagram, /<title id="diagram-title">/);
  assert.match(diagram, /One logical Shared Platform/);
  assert.match(diagram, /Direct JavaScript source reuse/);
  for (const host of ["Web Host", "Electron Host", ".NET MAUI Host", "Shared client contract"]) assert.ok(diagram.includes(host));
  assert.doesNotMatch(diagram, /<text[^>]+>Central Admin<\/text>/);
  assert.doesNotMatch(diagram, /Central Admin \+ Web|Browser · Electron/);
  assert.match(diagram, /Independent Java service/);
  assert.match(diagram, /Shared SQLite metadata · Default local configuration/);
  assert.match(diagram, /does not imply a single shared process|not a single running service|not a single shared business process|not automatically one running platform/i);
  assert.doesNotMatch(diagram, /<script\b|foreignObject|onload=/i);

  const server = createServer(createPlatform());
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  try {
    const response = await fetch(
      "http://127.0.0.1:" + server.address().port +
      "/admin/diagrams/shared-platform-overview.svg"
    );
    assert.equal(response.status, 200);
    assert.equal(response.headers.get("content-type"), "image/svg+xml");
    assert.match(await response.text(), /One logical Shared Platform/);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
});

test("Central Admin integrates the explorer and keeps existing wizard and experiment", async () => {
  const [html, app, stylesheet] = await Promise.all([
    readFile(new URL("../apps/hosts/admin/public/index.html", import.meta.url), "utf8"),
    readFile(new URL("../apps/hosts/admin/public/app.js", import.meta.url), "utf8"),
    readFile(new URL("../apps/hosts/admin/public/styles.css", import.meta.url), "utf8")
  ]);
  assert.match(html, /data-central-section="platform"/);
  assert.match(html, /id="sharedPlatformExplorer"/);
  assert.match(html, /id="setupWizard"/);
  assert.match(html, /id="runtimeExperimentLab"/);
  assert.match(app, /createSharedPlatformExplorer/);
  assert.match(app, /createRuntimeExperimentLab/);
  assert.match(stylesheet, /platform-explorer-trace/);
});

test("clicking diagram rectangle selects a runtime and requests guided setup only", () => {
  const prior = globalThis.document;
  try {
    globalThis.document = { createElement: (tag) => new FakeElement(tag) };
    const root = new FakeElement("section");
    const selections = [];
    let apiClients = 0;
    const explorer = createSharedPlatformExplorer({
      root,
      createApi: () => { apiClients++; throw new Error("No API call on selection"); },
      onSelectRuntime: (route) => selections.push(route),
      locationInfo: () => ({ protocol: "http:", hostname: "localhost", port: "3400" }),
      copy: async () => {}
    });
    const spring = root.find(node => node.tagName === "button" &&
      node.textContent === "Select Spring Boot backend");
    assert.ok(spring, "Spring rectangle has a keyboard-operable button");
    spring.listeners.click();
    assert.deepEqual(selections, [{ host: "web", backend: "spring" }]);
    const maui = root.find(node => node.tagName === "button" &&
      node.textContent === "Select MAUI native host");
    assert.ok(maui);
    maui.listeners.click();
    assert.deepEqual(selections[1], { host: "maui", backend: "spring" });
    assert.equal(apiClients, 0, "selection must never run installers or API mutations");
  } finally { globalThis.document = prior; }
});

test("diagram Shared Platform opens a component map and both views reveal the same source", () => {
  const prior = globalThis.document;
  try {
    globalThis.document = { createElement: tag => new FakeElement(tag) };
    const root = new FakeElement("section");
    const explorer = createSharedPlatformExplorer({
      root,
      createApi: () => { throw Error("Source browsing should not contact a backend"); },
      onSelectRuntime: () => { throw Error("Source browsing should not open setup"); },
      locationInfo: () => ({ protocol: "http:", hostname: "localhost", port: "3400" })
    });
    const button = label => root.find(node => node.tagName === "button" &&
      (node["aria-label"] === label || node.textContent === label));
    const diagram = root.find(node => node.className === "platform-explorer-figure");
    const components = () => root.find(node => node.id === "platformComponents");
    const detail = () => components().find(node => node.id === "platformLayerDetail");
    const code = () => detail().find(node => node.id === "platformSourceExcerpt").find(node => node.tagName === "code");

    assert.equal(components().hidden, true);
    assert.ok(diagram.find(node => node.textContent === "Inspect Shared Platform"));
    button("Inspect Shared Platform").listeners.click();
    assert.equal(components().hidden, false);
    assert.equal(explorer.selectedLayer(), "overview");
    assert.ok(components().find(node => node["aria-label"] === "Shared platform component diagram"));
    assert.equal(button("Diagram")["aria-pressed"], "true");
    assert.equal(detail(), null);

    button("Shared specification").listeners.click();
    assert.equal(explorer.selectedLayer(), "contract");
    assert.equal(button("Shared specification")["aria-expanded"], "true");
    assert.match(code().textContent, /operationId: createDocument/);

    button("Table").listeners.click();
    assert.equal(button("Table")["aria-pressed"], "true");
    assert.ok(components().find(node => node.tagName === "table"));
    assert.equal(button("Shared specification")["aria-expanded"], "true");
    assert.match(code().textContent, /operationId: createDocument/);
    button("C# client").listeners.click();
    assert.equal(button("Shared specification")["aria-expanded"], "false");
    assert.match(code().textContent, /public Task<Doc> CreateDocument/);

    button("Inspect shared SQLite metadata").listeners.click();
    assert.equal(button("Persistent metadata")["aria-expanded"], "true");
    button("Portable data mount").listeners.click();
    assert.match(code().textContent, /source: ..\/..\/data\/docker/);
    button("Diagram").listeners.click();
    assert.equal(button("Persistent metadata")["aria-expanded"], "true");
    assert.match(code().textContent, /source: ..\/..\/data\/docker/);
  } finally { globalThis.document = prior; }
});

test("diagram shows three application hosts and the client contract separately", async () => {
  const svg = await readFile(new URL("../apps/hosts/admin/public/diagrams/shared-platform-overview.svg", import.meta.url), "utf8");
  const explorer = await readFile(new URL("../apps/hosts/admin/public/sharedPlatformExplorer.js", import.meta.url), "utf8");
  assert.doesNotMatch(svg, /Central Admin<\/text>/);
  assert.match(svg, /Shared client contract<\/text>/);
  assert.match(svg, /Web Host<\/text>/);
  assert.match(svg, /Electron Host<\/text>/);
  assert.match(svg, /\.NET MAUI Host<\/text>/);
  assert.match(explorer, /key: "web"[^\n]*x: 70/);
  assert.match(explorer, /key: "electron"[^\n]*x: 388/);
  assert.match(explorer, /key: "maui"[^\n]*x: 706/);
});

test("Explorer hub cards open existing workflows without creating data", () => {
  const prior = globalThis.document;
  try {
    globalThis.document = { createElement: tag => new FakeElement(tag) };
    const root = new FakeElement("section");
    const opened = [];
    let apiClients = 0;
    createSharedPlatformExplorer({
      root,
      createApi: () => { apiClients++; throw new Error("No API call on navigation"); },
      onSelectRuntime: route => opened.push(["setup", route]),
      onOpenGuidedDemo: route => opened.push(["demo", route]),
      onOpenWorkspace: () => opened.push(["workspace"]),
      onOpenFlow: () => opened.push(["flow"]),
      onOpenExperiments: () => opened.push(["experiment"]),
      onOpenTechnical: () => opened.push(["technical"]),
      locationInfo: () => ({ protocol: "http:", hostname: "localhost", port: "3400" })
    });
    for (const [label, expected] of [
      ["Configure & launch", "setup"], ["Run Document Demo", "demo"],
      ["Workspace Data", "workspace"], ["Document Flow", "flow"],
      ["Experiment Lab", "experiment"], ["Technical Details", "technical"]
    ]) {
      const card = root.find(node => node.tagName === "button" &&
        node.find?.(child => child.tagName === "strong" && child.textContent === label));
      assert.ok(card, label + " navigation card exists");
      card.listeners.click();
      assert.equal(opened.at(-1)[0], expected);
    }
    assert.equal(apiClients, 0, "navigation itself must never install or mutate data");
  } finally { globalThis.document = prior; }
});
