import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";

const root = new URL("../", import.meta.url);

async function source(file) {
  return readFile(new URL(file, root), "utf8");
}

test("all three alternate backend cards expose managed Start and Stop commands", async () => {
  const app = await source("apps/hosts/admin/public/app.js");
  for (const [label, launch, stop] of [
    ["Spring Boot Backend", "launchSpringBackend", "closeSpringBackend"],
    ["ASP.NET Core Backend", "launchAspNetCoreBackend", "closeAspNetCoreBackend"],
    ["Python Backend", "launchPythonBackend", "closePythonBackend"]
  ]) {
    const start = app.indexOf('name: "' + label + '"');
    assert.ok(start !== -1, label + " card missing");
    const snippet = app.slice(start, start + 850);
    assert.ok(snippet.includes('command: "' + launch + '"'), label + " missing start");
    assert.ok(snippet.includes('stopCommand: "' + stop + '"'), label + " missing stop");
  }
  assert.match(app, /window\.confirm\("Stop " \+ name/);
  assert.match(app, /Externally started processes are not terminated/);
  assert.match(app, /await loadRuntimeHealth\(\);\s*renderImplementations\(\)/);
});

test("Python stop action uses the existing secured local backend endpoint", async () => {
  const [server, security, client] = await Promise.all([
    source("apps/backends/node/src/server.js"),
    source("apps/backends/node/src/localManagementSecurity.js"),
    source("apps/hosts/shared/public/apiClient.js")
  ]);
  assert.match(server, /closePythonBackend: closePythonBackend/);
  assert.match(security, /"\/runtime\/backends\/python\/close"/);
  assert.match(client, /closePythonBackend\(\)/);
});

test("architecture figure describes the shared-SQLite-first logical platform", async () => {
  const [figure, model] = await Promise.all([
    source("apps/hosts/admin/public/diagrams/shared-platform-overview.svg"),
    source("apps/hosts/admin/public/sharedPlatformModel.js")
  ]);
  assert.match(figure, /One logical Shared Platform/);
  assert.match(figure, /Shared SQLite metadata · Default local configuration/);
  assert.doesNotMatch(figure, /Mode A ·|Mode B ·/);
  assert.match(model, /One logical Shared Platform/);
  assert.match(model, /one same-machine database file/);
  assert.match(model, /not business-service source or file bytes/);
});
