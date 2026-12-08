import assert from "node:assert/strict";
import { readFile, access } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

const read = (path) => readFile(new URL(path, root), "utf8");

test("Paper 5 implementation chapter is integrated into the main narrative", async () => {
  const paper = await read("docs/paper5-paper.md");
  const chapter = await read("docs/paper5-code-walkthrough.md");
  const figure = await read("docs/figures/paper5-node-spring-update.svg");
  const main = paper.indexOf("## Follow a real request through the platform");
  const reproduce = paper.indexOf("## Reproduce the smallest working example first");
  assert.ok(main > 0 && reproduce > main);
  assert.match(paper, /updateDocument\(id, input\)/);
  assert.match(paper, /PlatformController\.java/);
  assert.match(paper, /DZONE_INTEROP_ALL=1/);
  assert.match(paper, /figures\/paper5-node-spring-update.svg/);
  assert.match(chapter, /tests\/sharedSqliteModes\.test\.js/);
  assert.match(figure, /OpenAPI 3\.1/);
  assert.match(figure, /Shared SQLite metadata/);
  assert.doesNotMatch(figure, /one shared compiled service/i);
});

test("Paper 5 source claims correspond to current implementation", async () => {
  const node = await read("packages/platform/src/services/documentService.js");
  const spring = await read("apps/backends/spring/src/main/java/com/dzone/platform/DocumentService.java");
  const springController = await read("apps/backends/spring/src/main/java/com/dzone/platform/PlatformController.java");
  const springSqlite = await read("apps/backends/spring/src/main/java/com/dzone/platform/SqlitePlatformRepository.java");
  const nodeRuntime = await read("apps/backends/node/src/index.js");
  const cross = await read("tests/sharedSqliteModes.test.js");
  assert.match(node, /nextTimestampAfter\(existing\.updatedAt\)/);
  assert.match(node, /this\.documents\.update\(updated\)/);
  assert.match(spring, /return repository\.saveDocument\(updated\)/);
  assert.match(spring, /Instant\.now\(\)/);
  assert.match(springController, /@PutMapping\("\/documents\/\{id\}"\)/);
  assert.match(springSqlite, /ON CONFLICT\(id\) DO UPDATE/);
  assert.match(nodeRuntime, /DZONE_STORAGE_MODE \?\? "shared"/);
  assert.match(cross, /DZONE_INTEROP_ALL === "1"/);
  assert.match(cross, /shared SQLite exposes one document across active runtimes/);
});

test("Paper 5 code and figure source links refer to existing files", async () => {
  const text = (await read("docs/paper5-paper.md")) +
    (await read("docs/paper5-code-walkthrough.md"));
  const fileLinks = [...text.matchAll(/\]\((\.\.?\/[^)#]+)(?:#[^)]+)?\)/g)]
    .map(match => match[1]);
  assert.ok(fileLinks.length >= 15);
  for (const relativePath of new Set(fileLinks)) {
    await access(new URL(relativePath, new URL("docs/", root)));
  }
});
