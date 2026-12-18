#!/usr/bin/env node
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { createInterface } from "node:readline/promises";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";
import { createPlatformApi } from "../apps/hosts/shared/public/apiClient.js";
import {
  collection, documentFields, readbackEnvironment, verifyReadback
} from "../apps/hosts/admin/public/crossRuntimeReadback.js";
import { deploymentPlan } from "../apps/backends/node/src/dockerController.js";

const backends = readbackEnvironment("docker").backends;
const hosts = ["web", "electron", "uno", "maui", "uno-wasm"];
const historical = { web: "node", electron: "python", uno: "aspnet", maui: "spring" };
const canEdit = new Set(["electron", "uno", "uno-wasm"]);
const readback = reference => verifyReadback({ createApi: createPlatformApi, reference, environment: "docker" });
const admin = createPlatformApi({ baseUrl: "http://127.0.0.1:3400" });
const nodeApi = createPlatformApi({ baseUrl: backends.find(item => item.key === "node").baseUrl });
const wasmBaseUrl = "http://127.0.0.1:16083";
const pngSignature = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

export function routeFor(host, backend) {
  const { key, runtime, baseUrl } = backend;
  const webUrl = key === "spring" ? "http://127.0.0.1:13400/web/?backend=spring" :
    deploymentPlan("web", key).url;
  const apiUrl = host === "uno-wasm" ? wasmBaseUrl + "/api/" + key : baseUrl;
  return {
    host, backend: key, runtime, apiUrl,
    webUrl: host === "web" ? webUrl : host === "uno-wasm" ? wasmBaseUrl + "/" : null,
    guiEditSupported: canEdit.has(host), historicalCA19: historical[host] === key
  };
}

async function assertSingleDocument(api, reference) {
  const documents = collection(await api.listDocuments(reference.workspaceId));
  assert.equal(documents.length, 1, "Expected exactly one document in the test workspace");
  assert.deepEqual(documentFields(documents[0]), reference);
}

export async function verifyDockerMutation({ target, api, previous, update, row, verify = readback }) {
  row.health = await api.getHealth();
  assert.equal(row.health.ok, true);
  assert.equal(row.health.runtime, target.runtime, "Wrong backend runtime");
  row.before = documentFields(await api.getDocument(previous.id));
  assert.deepEqual(row.before, previous);
  row.expected = { ...previous, ...update };
  row.written = documentFields(await api.updateDocument(previous.id, update));
  assert.deepEqual(row.written, row.expected, "Update changed identity or returned unexpected metadata");
  await assertSingleDocument(api, row.expected);
  row.readback = await verify(row.expected);
  assert.equal(row.readback.outcome, "passed", "Cross-runtime readback failed after update");
  return row.expected;
}

async function probeGuiRoute(route, document, row) {
  if (route.host === "uno" || route.host === "maui") {
    const { hosts: packages } = await admin.getPortableStatus();
    const host = packages.find(item => item.key === route.host);
    row.connection = host?.connection ?? null;
    assert.equal(host?.state, "running", "Launch the portable package from Central Admin");
    assert.equal(host.backendSource, "docker");
    assert.equal(host.backendUrl, route.apiUrl);
    assert.equal(row.connection?.connected, true, "No fresh portable host health report");
    assert.equal(row.connection.backendUrl, route.apiUrl);
    assert.equal(row.connection.runtime, route.runtime);
  }
  if (route.host === "uno-wasm") {
    const proxy = createPlatformApi({ baseUrl: route.apiUrl });
    row.gatewayHealth = await proxy.getHealth();
    const selected = createPlatformApi({ baseUrl: wasmBaseUrl + "/api/selected" });
    row.selectedGatewayHealth = await selected.getHealth();
    for (const health of [row.gatewayHealth, row.selectedGatewayHealth]) {
      assert.equal(health.ok, true);
      assert.equal(health.runtime, route.runtime);
    }
    await assertSingleDocument(proxy, document);
  }
}

async function captureWindow(answer, output, filename, instructions) {
  console.log(instructions);
  const path = join(output, filename);
  console.log("Save a cropped PNG at " + path);
  const result = (await answer.question("Enter OBSERVED, FAIL, or SKIP: ")).trim().toUpperCase();
  if (result === "SKIP") return null;
  assert.equal(result, "OBSERVED", "Operator did not confirm the window observation");
  const screenshot = await readFile(path);
  assert(screenshot.length > 33 && screenshot.subarray(0, 8).equals(pngSignature), "Missing or invalid PNG");
  return filename;
}

function launchInstructions(route) {
  switch (route.host) {
    case "web":
      return "Open " + route.webUrl +
        ". Open browser DevTools > Network, reload, and select the test workspace.";
    case "electron":
      return "In the Windows Electron window, enter " + route.apiUrl +
        " in Backend URL, open DevTools > Network (Ctrl+Shift+I), click Connect, then select the test workspace.";
    case "uno":
    case "maui":
      return "Close the previous window. In Central Admin choose Portable Windows > " +
        route.host + " > Docker Desktop > " + route.backend + " and launch. Select or find the test workspace.";
    case "uno-wasm":
      return "In Central Admin choose Docker Desktop > Uno WASM > " + route.backend +
        " and launch. Open " + route.webUrl +
        " with DevTools Network open, select the matching backend button, then select the test workspace.";
  }
}

async function qualifyWindow({ route, row, previous, update, output, answer, api, save }) {
  console.log("\n" + launchInstructions(route));
  console.log("Current title: " + previous.title + " | status: " + previous.status + " | ID: " + previous.id);
  const routing = route.host !== "uno" && route.host !== "maui"
    ? " Include the successful /documents list request to " + route.apiUrl + " in Network."
    : " Include the runtime and URL shown by the app.";
  row.beforeScreenshot = await captureWindow(answer, output, route.backend + "-before.png",
    "Capture the window showing the current fixture and the selected backend." + routing);
  if (!row.beforeScreenshot) return;
  await save();
  await probeGuiRoute(route, previous, row);
  const expected = { ...previous, ...update };
  row.expected = expected;

  if (route.guiEditSupported) {
    console.log("Edit the existing document in the app. Title: " + update.title +
      " | status: " + update.status + " | tag: " + update.tags[0]);
  } else {
    row.apiWrite = documentFields(await api.updateDocument(previous.id, update));
    assert.deepEqual(row.apiWrite, expected);
    console.log("The HTTP probe updated the document. Refresh the app to show " + update.title +
      " with status " + update.status + ".");
  }
  await save();
  row.afterScreenshot = await captureWindow(answer, output, route.backend + "-after.png",
    route.host === "electron" || route.host === "uno-wasm"
      ? "Capture the updated document and the successful PUT to " + route.apiUrl + "/documents/" + expected.id + "."
      : "Capture the updated document, runtime and full document ID where the UI exposes it.");
  if (!row.afterScreenshot) return;
  await probeGuiRoute(route, expected, row);
  row.after = documentFields(await api.getDocument(expected.id));
  assert.deepEqual(row.after, expected);
  await assertSingleDocument(api, expected);
  row.readback = await readback(expected);
  assert.equal(row.readback.outcome, "passed", "Cross-runtime readback failed");
  row.outcome = "OBSERVED_REVIEW_REQUIRED";
  return expected;
}

async function main() {
  const { values } = parseArgs({ options: {
    execute: { type: "boolean" }, host: { type: "string" }, help: { type: "boolean" }
  } });
  if (values.help || !values.execute) {
    console.log("Usage: node scripts/test-paper5-docker-matrix.js --execute [--host " + hosts.join("|") + "]");
    console.log("Without --host: HTTP-only switch/write/read. With --host: four interactive window checks.");
    process.exitCode = values.help ? 0 : 2;
    return;
  }
  const host = values.host;
  if (host && !hosts.includes(host)) throw Error("Unknown host: " + host);
  if (host && !process.stdin.isTTY) throw Error("GUI qualification requires an interactive terminal");
  if (["electron", "uno", "maui"].includes(host) && process.platform !== "win32") {
    throw Error("This matrix row requires the Windows application");
  }

  const runId = randomUUID();
  const output = resolve(".local", "paper5-docker-matrix", runId);
  await mkdir(output, { recursive: true });
  const report = {
    schema: "paper5-docker-matrix/v1", runId, scope: host ?? "http", startedAt: new Date().toISOString(),
    revision: execFileSync("git", ["rev-parse", "HEAD"], { encoding: "utf8" }).trim(),
    cleanTrackedCheckout: !execFileSync("git", ["status", "--porcelain", "--untracked-files=no"], { encoding: "utf8" }).trim(),
    platform: process.platform, outcome: "INCOMPLETE",
    rows: backends.map(backend => host
      ? { ...routeFor(host, backend), outcome: "NOT_RUN" }
      : { backend: backend.key, runtime: backend.runtime, apiUrl: backend.baseUrl, outcome: "NOT_RUN" })
  };
  const save = () => writeFile(join(output, "matrix.json"), JSON.stringify(report, null, 2) + "\n");
  console.log("Evidence: " + output);

  const answer = host ? createInterface({ input: process.stdin, output: process.stdout }) : null;
  try {
    await save();
    report.docker = await admin.getDockerStatus();
    assert.equal(report.docker.project, "paper5-shared-platform-checkout",
      "Start Central Admin for the checkout-local Compose project");
    for (const backend of backends) {
      assert(report.docker.services.some(row => row.service === backend.key && row.state === "running"),
        "Docker service is not running: " + backend.key);
      const health = await createPlatformApi({ baseUrl: backend.baseUrl }).getHealth();
      assert.equal(health.ok, true);
      assert.equal(health.runtime, backend.runtime);
    }
    report.workspace = await nodeApi.createWorkspace({ name: "Paper5 matrix " + runId });
    await save();
    let document = documentFields(await nodeApi.createDocument({
      workspaceId: report.workspace.id, title: "Paper5 baseline " + runId, tags: ["paper5-matrix"]
    }));
    report.baseline = document;
    report.baselineReadback = await readback(document);
    assert.equal(report.baselineReadback.outcome, "passed", "Fixture is not shared across all four backends");
    console.log("Workspace: " + report.workspace.name);
    await save();

    for (const [index, target] of backends.entries()) {
      const row = report.rows[index];
      const api = createPlatformApi({ baseUrl: target.baseUrl });
      const step = index + 1;
      const update = {
        title: "Paper5 " + (host ?? "HTTP") + " " + target.key + " " + runId,
        status: step % 2 ? "review" : "draft", tags: ["paper5-" + target.key]
      };
      row.outcome = "IN_PROGRESS";
      await save();
      try {
        if (host) {
          const observed = await qualifyWindow({ route: row, row, previous: document, update, output, answer, api, save });
          if (!observed) {
            row.outcome = "SKIPPED";
            break;
          }
          document = observed;
        } else {
          document = await verifyDockerMutation({ target, api, previous: document, update, row });
          row.outcome = "PASS_HTTP";
        }
      } catch (error) {
        row.outcome = "FAIL";
        row.error = error.message;
        throw error;
      } finally {
        await save();
      }
    }
    if (report.rows.every(row => row.outcome === "PASS_HTTP")) report.outcome = "PASS_HTTP";
    if (report.rows.every(row => row.outcome === "OBSERVED_REVIEW_REQUIRED")) report.outcome = "REVIEW_REQUIRED";
  } catch (error) {
    report.outcome = "FAIL";
    report.error = error.message;
    console.error(error.message);
  } finally {
    answer?.close();
    report.finishedAt = new Date().toISOString();
    await save();
    console.log(report.outcome + " · " + join(output, "matrix.json"));
    if (!["PASS_HTTP", "REVIEW_REQUIRED"].includes(report.outcome)) process.exitCode = 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => {
    console.error(error.message);
    process.exitCode = 1;
  });
}
