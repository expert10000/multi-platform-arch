import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createServer } from "../apps/backends/node/src/server.js";
import { createPlatform } from "../packages/platform/src/index.js";
import { createPlatformApi } from "../apps/hosts/shared/public/apiClient.js";
import { RUNTIME_CHOICES } from "../apps/hosts/admin/public/setupWizard.js";

async function withServer(options, fn) {
  const server = createServer(createPlatform(), options);
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  try {
    await fn(`http://127.0.0.1:${server.address().port}`);
  } finally {
    await new Promise(resolve => server.close(resolve));
  }
}

test("wizard includes Python backend and displays both real storage modes", async () => {
  const python = RUNTIME_CHOICES.find(item => item.key === "python");
  assert.deepEqual(
    [python.launch, python.close, python.prerequisite],
    ["launchPythonBackend", "closePythonBackend", "python"]
  );
  const wizard = await readFile(new URL("../apps/hosts/admin/public/setupWizard.js", import.meta.url), "utf8");
  assert.match(wizard, /Shared database active/);
  assert.match(wizard, /Use the Installers & storage tab for advanced database configuration/);
  assert.doesNotMatch(wizard, /api\.configureStorageMode\(\{ mode \}\)/);
  assert.match(wizard, /Stop other backends before switching/);
});

test("storage and Python process control endpoints are restricted to local admin session", async () => {
  const calls = [];
  await withServer({
    getStorageMode: () => ({ mode: "independent", managed: true }),
    updateStorageMode: async mode => {
      calls.push(mode);
      return { changed: true, restarting: true, mode };
    },
    launchPythonBackend: async () => {
      calls.push("python-launch");
      return { host: "python-backend", status: "starting" };
    },
    closePythonBackend: async () => {
      calls.push("python-stop");
      return { host: "python-backend", status: "stopping" };
    }
  }, async baseUrl => {
    const direct = await fetch(baseUrl + "/runtime/storage-mode", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ mode: "shared" })
    });
    assert.equal(direct.status, 401);
    assert.deepEqual(calls, []);

    const api = createPlatformApi({ baseUrl });
    const status = await api.getStorageMode();
    assert.equal(status.mode, "independent");
    await assert.rejects(() => api.configureStorageMode({ mode: "invalid" }), /Choose independent or shared/);
    const changed = await api.configureStorageMode({ mode: "shared" });
    assert.equal(changed.restarting, true);
    assert.deepEqual(calls, ["shared"]);
    await api.launchPythonBackend();
    await api.closePythonBackend();
    assert.deepEqual(calls, ["shared", "python-launch", "python-stop"]);
  });
});

test("unmanaged Central Admin refuses storage mode changes", async () => {
  await withServer({}, async baseUrl => {
    const api = createPlatformApi({ baseUrl });
    const result = await api.getStorageMode();
    assert.equal(result.managed, false);
    await assert.rejects(
      () => api.configureStorageMode({ mode: "shared" }),
      /Central Admin using npm run start:admin/
    );
  });
});

test("npm exposes the supervised bootstrap command", async () => {
  const pkg = JSON.parse(await readFile(new URL("../package.json", import.meta.url), "utf8"));
  assert.equal(pkg.scripts["start:admin"], "node scripts/start-central-admin.js");
  const source = await readFile(new URL("../scripts/start-central-admin.js", import.meta.url), "utf8");
  assert.match(source, /DZONE_ADMIN_MANAGED: "1"/);
  assert.match(source, /DZONE_SHARED_SQLITE_PATH: sharedPath/);
  assert.match(source, /code === restartCode/);
  assert.doesNotMatch(source, /shell: true/);
});
