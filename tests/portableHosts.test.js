import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { mkdir, mkdtemp, rm, rmdir, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { createPortableHostController } from "../apps/backends/node/src/portableHosts.js";
import { createServer } from "../apps/backends/node/src/server.js";
import { createPlatformApi } from "../apps/hosts/shared/public/apiClient.js";

async function packageFixture(t) {
  const root = await mkdtemp(join(tmpdir(), "dzone-portable-hosts-"));
  const uno = join(root, "uno", "DzoneUno.exe");
  const maui = join(root, "maui", "DzoneMauiHost.exe");
  for (const host of ["uno", "maui"]) await mkdir(join(root, host));
  t.after(async () => {
    await Promise.all([rm(uno, { force: true }), rm(maui, { force: true })]);
    await Promise.all([rmdir(join(root, "uno")), rmdir(join(root, "maui"))]);
    await rmdir(root);
  });
  return { root, uno, maui };
}

test("portable discovery checks the two Windows x64 package locations without starting a process", async t => {
  const { root, uno } = await packageFixture(t);
  await writeFile(uno, "package fixture");
  const options = { root, spawnProcess: () => assert.fail("Discovery started a process") };

  const windows = createPortableHostController({ ...options, platform: "win32", architecture: "x64" });
  const status = await windows.getStatus();
  assert.equal(status.supported, true);
  assert.deepEqual(status.hosts.map(({ key, state }) => [key, state]), [["uno", "available"], ["maui", "missing"]]);

  for (const [platform, architecture] of [["linux", "x64"], ["win32", "arm64"]]) {
    const other = createPortableHostController({ ...options, platform, architecture });
    assert.equal((await other.getStatus()).supported, false);
    assert.equal((await other.open("uno", { backend: "node" })).state, "unsupported");
  }
});

test("portable endpoints require local authorization and launch only the selected package and backend", async t => {
  const { root, uno, maui } = await packageFixture(t);
  await Promise.all([writeFile(uno, "package fixture"), writeFile(maui, "package fixture")]);
  const launches = [];
  const dockerChecks = [];
  const dockerHealth = new Map();
  const portableHostController = createPortableHostController({
    root,
    platform: "win32",
    architecture: "x64",
    spawnProcess(path, args, { cwd, env, shell, windowsHide }) {
      const child = new EventEmitter();
      child.unref = () => {};
      launches.push({ path, args, cwd, backendUrl: env.DZONE_BACKEND_URL, shell, windowsHide, child });
      if (path === maui && env.DZONE_BACKEND_URL === "http://127.0.0.1:3300") {
        queueMicrotask(() => child.emit("error", new Error("fixture launch failure")));
      } else {
        queueMicrotask(() => child.emit("spawn"));
      }
      return child;
    }
  });
  const server = createServer(undefined, {
    portableHostController,
    dockerBackendRequest: async (url, options) => {
      assert.equal(options.redirect, "error");
      dockerChecks.push(url);
      const runtime = dockerHealth.get(url);
      if (!runtime) throw new Error("connection failed");
      return Response.json({ ok: true, runtime });
    }
  });
  await new Promise(resolve => server.listen(0, "127.0.0.1", resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const baseUrl = `http://127.0.0.1:${server.address().port}`;
  const api = createPlatformApi({ baseUrl });
  const endpoint = `${baseUrl}/runtime/deployments/portable`;
  const { token } = await (await fetch(`${baseUrl}/runtime/admin-session`)).json();
  const adminHeader = { "x-dzone-admin-token": token };
  const open = (host, body, headers = adminHeader) => fetch(`${endpoint}/${host}/open`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body
  });

  const forbiddenStatus = await fetch(`${endpoint}/status`, { headers: { origin: "http://other.example" } });
  assert.equal(forbiddenStatus.status, 403);
  assert.equal(forbiddenStatus.headers.get("access-control-allow-origin"), null);
  assert.equal((await open("uno", '{"backend":"node"}', {})).status, 401);
  assert.equal((await open("uno", '{"backend":"node"}', { ...adminHeader, origin: "http://other.example" })).status, 403);
  assert.equal((await open("electron", '{"backend":"node"}')).status, 404);
  assert.equal((await open("uno", '{"backend":"http://localhost:9000"}')).status, 400);
  assert.equal((await open("uno", '{"backend":"node","path":"other.exe"}')).status, 400);
  assert.equal((await open("uno", '{"backend":"node","backendSource":"https://other.example"}')).status, 400);
  assert.equal((await open("uno", '{"backend":"node","backendSource":"docker","backendUrl":"https://other.example"}')).status, 400);
  assert.equal((await open("uno", "{")).status, 400);
  assert.equal(launches.length, 0);
  assert.deepEqual(dockerChecks, []);

  const results = await Promise.all([api.launchPortableHost("uno", "node"), api.launchPortableHost("uno", "node")]);
  assert.ok(results.every(({ host, status, backend }) => host === "uno" && ["starting", "running"].includes(status) && backend === "node"));
  const [{ child: unoProcess, ...launch }] = launches;
  assert.equal(launches.length, 1);
  assert.deepEqual(launch, { path: uno, args: [], cwd: join(root, "uno"), backendUrl: baseUrl, shell: false, windowsHide: false });
  assert.equal((await open("uno", '{"backend":"python"}')).status, 409);
  assert.equal((await api.getPortableStatus()).hosts[0].state, "running");

  unoProcess.emit("exit", 7, null);
  assert.equal((await api.getPortableStatus()).hosts[0].state, "failed");
  assert.equal((await api.launchPortableHost("uno", "python")).backendUrl, "http://127.0.0.1:3100");
  launches[1].child.emit("exit", 0, null);
  assert.equal((await api.getPortableStatus()).hosts[0].state, "available");

  await assert.rejects(api.launchPortableHost("maui", "aspnet"), /Windows could not start/);
  assert.equal(launches[2].path, maui);
  assert.equal(launches[2].backendUrl, "http://127.0.0.1:3300");
  assert.equal((await api.getPortableStatus()).hosts[1].state, "failed");

  await assert.rejects(api.launchPortableHost("uno", "node", "docker"), /not ready at http:\/\/127\.0\.0\.1:13400/);
  dockerHealth.set("http://127.0.0.1:13200/health", "node");
  await assert.rejects(api.launchPortableHost("maui", "spring", "docker"), /not ready at http:\/\/127\.0\.0\.1:13200/);
  assert.equal(launches.length, 3);

  dockerHealth.set("http://127.0.0.1:13400/health", "node");
  dockerHealth.set("http://127.0.0.1:13200/health", "spring-boot");
  await api.launchPortableHost("uno", "node", "docker");
  await api.launchPortableHost("maui", "spring", "docker");
  assert.deepEqual(launches.slice(3).map(({ path, backendUrl }) => ({ path, backendUrl })), [
    { path: uno, backendUrl: "http://127.0.0.1:13400" },
    { path: maui, backendUrl: "http://127.0.0.1:13200" }
  ]);
  assert.deepEqual(dockerChecks, ["http://127.0.0.1:13400/health", "http://127.0.0.1:13200/health",
    "http://127.0.0.1:13400/health", "http://127.0.0.1:13200/health"]);
  assert.ok((await api.getPortableStatus()).hosts.every(host => host.state === "running" && host.backendSource === "docker"));
});
