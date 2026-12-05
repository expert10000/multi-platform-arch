import assert from "node:assert/strict";
import { request as httpRequest } from "node:http";
import test from "node:test";
import { createLocalManagementSecurity } from "../apps/backends/node/src/localManagementSecurity.js";
import { createServer } from "../apps/backends/node/src/server.js";
import { createPlatform } from "../packages/platform/src/index.js";
import { createPlatformApi } from "../apps/hosts/shared/public/apiClient.js";

async function startLocalServer(options = {}) {
  const server = createServer(createPlatform(), options);
  await new Promise((resolve, reject) => {
    server.once("error", reject);
    server.listen(0, "127.0.0.1", resolve);
  });
  return { server, baseUrl: `http://127.0.0.1:${server.address().port}` };
}

async function closeServer(server) {
  await new Promise((resolve) => server.close(resolve));
}

test("runtime endpoints reject unauthenticated launches and keep document API separate", async () => {
  let launches = 0;
  const { server, baseUrl } = await startLocalServer({
    launchElectronHost: async () => {
      launches += 1;
      return { host: "electron", status: "starting" };
    }
  });

  try {
    const denied = await fetch(`${baseUrl}/runtime/hosts/electron/open`, { method: "POST" });
    assert.equal(denied.status, 401);
    assert.equal(denied.headers.get("access-control-allow-origin"), null);
    assert.equal(launches, 0);

    const sessionResponse = await fetch(`${baseUrl}/runtime/admin-session`);
    assert.equal(sessionResponse.status, 200);
    assert.equal(sessionResponse.headers.get("access-control-allow-origin"), null);
    assert.equal(sessionResponse.headers.get("cache-control"), "no-store");
    const { token } = await sessionResponse.json();
    assert.match(token, /^[a-f0-9]{64}$/);

    const authorized = await fetch(`${baseUrl}/runtime/hosts/electron/open`, {
      method: "POST",
      headers: { "x-dzone-admin-token": token }
    });
    assert.equal(authorized.status, 202);
    assert.equal(launches, 1);

    const ordinaryApi = await fetch(`${baseUrl}/health`);
    assert.equal(ordinaryApi.status, 200);
    assert.equal(ordinaryApi.headers.get("access-control-allow-origin"), "*");
  } finally {
    await closeServer(server);
  }
});

test("runtime administration rejects cross-origin, untrusted Host, token forgery and preflights", async () => {
  let setups = 0;
  const { server, baseUrl } = await startLocalServer({
    setupPythonTooling: async () => {
      setups += 1;
      return { host: "python", status: "starting" };
    }
  });

  try {
    const token = (await (await fetch(`${baseUrl}/runtime/admin-session`)).json()).token;
    const action = `${baseUrl}/runtime/setup/python`;
    const forbiddenOrigin = await fetch(action, {
      method: "POST",
      headers: { "x-dzone-admin-token": token, origin: "http://untrusted.example" }
    });
    assert.equal(forbiddenOrigin.status, 403);

    const deniedNullOrigin = await fetch(action, {
      method: "POST",
      headers: { "x-dzone-admin-token": token, origin: "null" }
    });
    assert.equal(deniedNullOrigin.status, 403);

    const deniedFetchSite = await fetch(action, {
      method: "POST",
      headers: { "x-dzone-admin-token": token, "sec-fetch-site": "cross-site" }
    });
    assert.equal(deniedFetchSite.status, 403);

    // Fetch/Undici rewrites Host; use a raw HTTP request to exercise Host validation.
    const deniedHost = await postWithHost(action, "untrusted.example", token);
    assert.equal(deniedHost, 403);

    const forgedToken = await fetch(action, {
      method: "POST",
      headers: { "x-dzone-admin-token": "0".repeat(64) }
    });
    assert.equal(forgedToken.status, 401);

    const preflight = await fetch(action, { method: "OPTIONS" });
    assert.equal(preflight.status, 404);
    assert.equal(preflight.headers.get("access-control-allow-origin"), null);
    assert.equal(setups, 0);
  } finally {
    await closeServer(server);
  }
});

test("shared admin client acquires a runtime token and can run allowlisted setup", async () => {
  let calls = 0;
  const { server, baseUrl } = await startLocalServer({
    setupDotnetTooling: async () => {
      calls += 1;
      return { host: "dotnet", status: "starting", command: "winget install Microsoft.DotNet.SDK.10" };
    }
  });
  try {
    const client = createPlatformApi({ baseUrl });
    const result = await client.setupDotnetTooling();
    assert.equal(result.host, "dotnet");
    assert.equal(calls, 1);
  } finally {
    await closeServer(server);
  }
});

test("loopback-only security helper rejects remote peers and DNS-rebinding hostnames", () => {
  const security = createLocalManagementSecurity();
  const request = (host, address = "127.0.0.1") => ({
    headers: { host, "x-dzone-admin-token": security.token },
    socket: { remoteAddress: address }
  });

  assert.deepEqual(security.authorize(request("127.0.0.1:3400"), "POST", "/runtime/setup/python"), { ok: true });
  assert.equal(security.authorize(request("127.0.0.1:3400", "10.2.1.55"), "POST", "/runtime/setup/python").status, 403);
  assert.equal(security.authorize(request("rebind.example:3400"), "POST", "/runtime/setup/python").status, 403);
  assert.equal(security.authorize(request("127.0.0.1:3400"), "POST", "/runtime/unlisted-command").status, 404);
});

test("runtime sessions are per-server, not a reusable global token", () => {
  const first = createLocalManagementSecurity();
  const second = createLocalManagementSecurity();
  assert.notEqual(first.token, second.token);
});

function postWithHost(address, host, token) {
  const url = new URL(address);
  return new Promise((resolve, reject) => {
    const request = httpRequest({
      hostname: url.hostname,
      port: url.port,
      path: url.pathname,
      method: "POST",
      headers: { host, "x-dzone-admin-token": token }
    }, (response) => {
      response.resume();
      response.on("end", () => resolve(response.statusCode));
    });
    request.once("error", reject);
    request.end();
  });
}

test("selected desktop backend is allowlisted and passed unchanged to host launcher", async () => {
  const calls = [];
  const { server, baseUrl } = await startLocalServer({
    launchElectronHost: async ({ backendUrl }) => {
      calls.push({ host: "electron", backendUrl });
      return { host: "electron", status: "starting", backendUrl };
    },
    launchMauiHost: async ({ backendUrl }) => {
      calls.push({ host: "maui", backendUrl });
      return { host: "maui", status: "starting", backendUrl };
    }
  });
  try {
    const { token } = await (await fetch(baseUrl + "/runtime/admin-session")).json();
    const headers = { "x-dzone-admin-token": token, "content-type": "application/json" };
    for (const [host, key, expected] of [
      ["electron", "spring", "http://127.0.0.1:3200"],
      ["maui", "python", "http://127.0.0.1:3100"]
    ]) {
      const result = await fetch(baseUrl + "/runtime/hosts/" + host + "/open", {
        method: "POST", headers, body: JSON.stringify({ backend: key })
      });
      assert.equal(result.status, 202);
      assert.equal((await result.json()).backendUrl, expected);
    }
    assert.deepEqual(calls, [
      { host: "electron", backendUrl: "http://127.0.0.1:3200" },
      { host: "maui", backendUrl: "http://127.0.0.1:3100" }
    ]);
    const rejected = await fetch(baseUrl + "/runtime/hosts/electron/open", {
      method: "POST", headers, body: JSON.stringify({ backend: "http://evil.example/" })
    });
    assert.equal(rejected.status, 400);
    assert.equal(calls.length, 2, "invalid target must never trigger host launch");
  } finally {
    await closeServer(server);
  }
});
