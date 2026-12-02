import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { PLATFORM_LAYERS } from "../apps/hosts/admin/public/sharedPlatformModel.js";
import {
  MODULE_EXAMPLES, NODE_RESPONSIBILITY_MAP,
  getModuleExample, evidenceForModule
} from "../apps/hosts/admin/public/sharedPlatformExamples.js";
import { demonstrateSharedPlatform } from "../scripts/demo-shared-platform.js";

test("every explorer module uses a source-accurate excerpt from the document application", async () => {
  assert.deepEqual(
    MODULE_EXAMPLES.map((item) => item.key),
    PLATFORM_LAYERS.map((item) => item.key)
  );
  for (const example of MODULE_EXAMPLES) {
    const source = await readFile(new URL("../" + example.source, import.meta.url), "utf8");
    const normalize = (value) => value.replace(/\s+/g, "");
    assert.ok(
      normalize(source).includes(normalize(example.code)),
      "Source excerpt drifted from " + example.source
    );
    assert.match(example.command, /^node --test tests\//);
    assert.ok(example.input.length > 20);
    assert.ok(example.observed.length > 20);
    assert.ok(example.significance.length > 20);
    assert.match(example.mode, /source-excerpt/);
  }
  assert.equal(getModuleExample("unlisted"), null);
  assert.deepEqual(NODE_RESPONSIBILITY_MAP.map((entry) => entry.key),
    ["hosts", "contract", "backends", "service", "domain", "repository", "worker"]);
});

test("per-module evidence maps to the actual HTTP step, not an imaginary internal trace", () => {
  const example = getModuleExample("service");
  const evidence = {
    outcome: "passed",
    steps: [
      { label: "Create document", outcome: "pass", operation: "POST /documents", durationMs: 8, detail: "Resource ID a" }
    ]
  };
  const observed = evidenceForModule(example, evidence);
  assert.equal(observed.operation, "POST /documents");
  assert.equal(observed.durationMs, 8);
  assert.match(observed.interpretation, /does not instrument its function calls/);
  assert.equal(evidenceForModule(getModuleExample("worker"), evidence), null);
  assert.equal(evidenceForModule(example, null), null);
});

test("real document modules work together without modifying persistent user data", async () => {
  const report = await demonstrateSharedPlatform();
  assert.equal(report.schema, "dzone-shared-platform-example/v1");
  assert.equal(report.outcome, "passed");
  assert.equal(report.events.every((event) => event.result === "PASS"), true);
  for (const key of ["domain", "service", "worker", "contract", "hosts", "backends", "repository"]) {
    assert.ok(report.events.some((event) => event.layer === key), "missing " + key);
  }
  assert.match(report.events.find((event) => event.layer === "repository").detail, /SQLite.*survived/);
  assert.ok(report.events.some((event) => /no real text extraction/.test(event.detail)));
});

test("Explorer presents the document journey, examples, and copyable integrated demo", async () => {
  const [explorer, code, packageJson, css] = await Promise.all([
    readFile(new URL("../apps/hosts/admin/public/sharedPlatformExplorer.js", import.meta.url), "utf8"),
    readFile(new URL("../apps/hosts/admin/public/sharedPlatformExamples.js", import.meta.url), "utf8"),
    readFile(new URL("../package.json", import.meta.url), "utf8"),
    readFile(new URL("../apps/hosts/admin/public/styles.css", import.meta.url), "utf8")
  ]);
  assert.match(explorer, /renderDocumentJourney/);
  assert.match(explorer, /renderModuleExample/);
  assert.match(explorer, /Run Node HTTP example/);
  assert.match(explorer, /npm run demo:platform/);
  assert.match(code, /DZONE Runtime Experiment Lab/);
  assert.equal(explorer.includes("fetch("), false);
  assert.equal(packageJson.includes('"demo:platform"'), true);
  assert.match(css, /platform-explorer-journey-steps/);
});
