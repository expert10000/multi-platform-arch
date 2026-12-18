import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const base = new URL("../apps/hosts/admin/public/", import.meta.url);

test("deployment dashboard is the initial Central Admin view with separate Architecture and Document Flow tabs", async () => {
  const html = await readFile(new URL("index.html", base), "utf8");
  const script = await readFile(new URL("app.js", base), "utf8");
  assert.match(script, /activeCentralSection:\s*"dashboard"/);
  assert.match(script, /mountDeploymentSelector/);
  assert.match(script, /mountRuntimeDashboard/);
  assert.match(script, /mountCrossRuntimePanel/);
  assert.match(html, /id="deploymentSelector"/);
  assert.match(html, /id="crossRuntimeReadback"/);
  assert.match(html, /data-dashboard-nav="platform"/);
  assert.match(html, /class="central-view active"[^>]+data-central-view="dashboard"/);
  assert.match(html, /class="central-tab active"[^>]+data-central-section="dashboard"/);
  assert.ok(html.indexOf('data-central-section="dashboard"') < html.indexOf('data-central-section="platform"'));
  assert.ok(html.indexOf('data-central-section="platform"') < html.indexOf('data-central-section="setup"'));
  assert.ok(html.indexOf('data-central-section="setup"') < html.indexOf('data-central-section="flow"'));
});

test("storage configuration is advanced while shared mode is the default visible path", async () => {
  const html = await readFile(new URL("index.html", base), "utf8");
  const diagram = await readFile(new URL("diagrams/shared-platform-overview.svg", base), "utf8");
  assert.match(html, /<details class="local-setup-advanced">\s*<summary>Storage diagnostics/);
  assert.match(diagram, /Shared SQLite metadata · Default local configuration/);
  assert.doesNotMatch(diagram, /Mode A · Independent persistence|Mode B · Shared SQLite persistence/);
});

test("backend quick start retains explicit limitations and separate host controls", async () => {
  const wizard = await readFile(new URL("setupWizard.js", base), "utf8");
  assert.match(wizard, /Application host/);
  assert.match(wizard, /Document backend/);
  assert.match(wizard, /Prepare application host/);
  assert.match(wizard, /Installation requires explicit confirmation/);
  assert.match(wizard, /onRunBackendDemo\(backend.key, selectedHost\)/);
  assert.match(wizard, /onCompareBackends/);
  assert.match(wizard, /"Run Demo"/);
  assert.match(wizard, /Open Web Host/);
  assert.match(wizard, /Install " \+ tool.name/);
  assert.match(wizard, /Install missing prerequisites, launch the selected backend/);
  assert.match(wizard, /"Launch " \+ host.name/);
  assert.match(wizard, /advancedOpen/);
});

test("selected backend demo runs the real contract experiment and shared comparison remains separate", async () => {
  const script = await readFile(new URL("app.js", base), "utf8");
  const lab = await readFile(new URL("runtimeExperimentLab.js", base), "utf8");
  assert.match(script, /guidedDocumentDemo\.open\(\{ backend: key, host, storageMode: setupWizard\.storageMode\(\) \}\)/);
  assert.match(script, /guidedDocumentDemoDialog\.showModal\(\)/);
  assert.match(script, /runtimeExperimentLab\.runShared\(\)/);
  assert.match(lab, /async function runBackend\(key, \{ host = "web" \} = \{\}\)/);
  assert.match(lab, /runBackendExperiment\(key, createApi/);
  assert.match(lab, /async function runShared\(\)/);
  assert.match(lab, /storageMode = "shared"/);
  assert.doesNotMatch(lab, /Mode A —|Mode B —/);
});

test("guided flow renders automatic stage progression as HTTP steps finish", async () => {
  const lab = await readFile(new URL("runtimeExperimentLab.js", base), "utf8");
  assert.match(lab, /JOURNEY_STAGES/);
  assert.match(lab, /function renderJourney/);
  assert.match(lab, /visualStep = Math.max\(visualStep, stageForLabel\(step.label\)\)/);
  assert.match(lab, /require separate native verification/);
});

test("architecture diagram selections route to the guided wizard, not directly to installers", async () => {
  const explorer = await readFile(new URL("sharedPlatformExplorer.js", base), "utf8");
  const script = await readFile(new URL("app.js", base), "utf8");
  const wizard = await readFile(new URL("setupWizard.js", base), "utf8");
  assert.match(explorer, /platform-diagram-hotspot/);
  assert.match(explorer, /onSelectRuntime\(\{ host: selectedHost, backend: selectedBackend \}\)/);
  assert.match(script, /setupWizard\.selectTarget\(\{ host, backend \}\)/);
  assert.match(script, /openArchitectureSetup\(\{ host, backend \}\)/);
  assert.match(wizard, /selectTarget: \(\{ host, backend \} = \{\}\) =>/);
  assert.match(wizard, /detailsForTool\(tool, result\)/);
  assert.match(wizard, /result\.lastOutput/);
  assert.match(wizard, /Run the allowlisted local installation/);
  assert.doesNotMatch(explorer, /setupPythonTooling|setupSpringBackend|setupMauiHost|setupDotnetTooling/);
});

test("diagram selection opens a modal without switching Central Admin tabs", async () => {
  const script = await readFile(new URL("app.js", base), "utf8");
  const html = await readFile(new URL("index.html", base), "utf8");
  const css = await readFile(new URL("styles.css", base), "utf8");
  assert.match(html, /<dialog class="architecture-setup-dialog" id="architectureSetupDialog"/);
  assert.match(html, /id="architectureSetupMount"/);
  assert.match(script, /architectureSetupMount\.append\(architectureSetupContent\)/);
  assert.match(script, /architectureSetupDialog\.showModal\(\)/);
  assert.match(script, /architectureSetupHome\.insertBefore\(architectureSetupContent, architectureSetupNextSibling\)/);
  assert.match(script, /architectureSetupDialog\.addEventListener\("close", restoreArchitectureSetup\)/);
  assert.match(css, /\.architecture-setup-dialog::backdrop/);
  const clickHandler = script.match(/onSelectRuntime: \(\{ host, backend \}\) => \{([^}]+)\}/);
  assert.ok(clickHandler, "diagram has a route selection handler");
  assert.doesNotMatch(clickHandler[1], /activeCentralSection|renderCentralView/);
});

test("journey labels first step OK and displays directional arrows without changing health logic", async () => {
  const lab = await readFile(new URL("runtimeExperimentLab.js", base), "utf8");
  const styles = await readFile(new URL("styles.css", base), "utf8");
  assert.match(lab, /JOURNEY_STAGES = \["OK", "Create", "Update", "Read", "Queue job", "Verify", "Cleanup"\]/);
  assert.match(lab, /\/health\|identity\/i/);
  assert.match(styles, /\.guided-journey-stage:not\(:last-child\)::after/);
  assert.match(styles, /content: "→"/);
});

test("guided demo requires the selected desktop host to be launched for the current backend", async () => {
  const wizard = await readFile(new URL("setupWizard.js", base), "utf8");
  const lab = await readFile(new URL("runtimeExperimentLab.js", base), "utf8");
  const css = await readFile(new URL("styles.css", base), "utf8");
  assert.match(wizard, /launchedHostRoute/);
  assert.match(wizard, /!hostLaunchRequested/);
  assert.match(wizard, /Install missing prerequisites, launch the selected backend/);
  assert.match(lab, /guided-route-summary/);
  assert.match(lab, /failedStage/);
  assert.match(css, /\.guided-journey-stage:not\(:last-child\)::after/);
  assert.match(css, /clip-path:polygon/);
  assert.match(css, /width:52px/);
});

test("guided continue executes only the next confirmed installation or launch step", async () => {
  const wizard = await readFile(new URL("setupWizard.js", base), "utf8");
  assert.match(wizard, /async function continueSelectedRoute\(\)/);
  assert.match(wizard, /await install\(tool\);/);
  assert.match(wizard, /await launch\(backend\);/);
  assert.match(wizard, /await launch\(host\);/);
  assert.match(wizard, /onRunBackendDemo\(selectedBackend, selectedHost\)/);
  assert.match(wizard, /actionButton\(next\.action, \(\) => continueSelectedRoute\(\)/);
  assert.match(wizard, /installation is still running/);
  assert.match(wizard, /Run the allowlisted local installation/);
});

test("native host selection must be manually confirmed before HTTP demo", async () => {
  const wizard = await readFile(new URL("setupWizard.js", base), "utf8");
  assert.match(wizard, /confirmedHostRoute/);
  assert.match(wizard, /!hostConfirmed/);
  assert.match(wizard, /Confirm " \+ host.name \+ " opened"/);
  assert.match(wizard, /Confirm the native host window is open/);
});

test("guided document demo offers the three real modes in an overlay", async () => {
  const script = await readFile(new URL("app.js", base), "utf8");
  const dialog = await readFile(new URL("index.html", base), "utf8");
  const demo = await readFile(new URL("guidedDocumentDemo.js", base), "utf8");
  assert.match(dialog, /id="guidedDocumentDemoDialog"/);
  assert.match(demo, /FLOW_MODES/);
  assert.match(demo, /executeGuidedDocumentDemo/);
  assert.match(demo, /prepareDemoDocument/);
  assert.match(demo, /cleanupTemporaryDocument/);
  assert.match(script, /guidedDocumentDemoDialog\.showModal/);
  assert.doesNotMatch(script.match(/onRunBackendDemo: \(key, host\)[\s\S]*?onCompareBackends:/)?.[0] ?? "",
    /state\.activeCentralSection = "experiment"/);
});

test("user-facing runtime verification wording is connection and readiness, not health", async () => {
  const wizard = await readFile(new URL("setupWizard.js", base), "utf8");
  const lab = await readFile(new URL("runtimeExperimentLab.js", base), "utf8");
  const demo = await readFile(new URL("guidedDocumentDemo.js", base), "utf8");
  assert.match(wizard, /Backend connection verified/);
  assert.match(wizard, /Refresh runtime status/);
  assert.match(lab, /Check connection \(read-only\)/);
  assert.doesNotMatch(wizard, /Backend health verified|Check health on|Refresh runtime health/);
  assert.doesNotMatch(lab, /Check health \(read-only\)|Check health or run/);
  assert.match(demo, /Selected backend connection or runtime identity mismatch/);
  // The actual HTTP endpoint stays unchanged for protocol compatibility.
  assert.match(demo, /GET \/health/);
});

test("Architecture Explorer precedes Setup and links to all main application workflows", async () => {
  const html = await readFile(new URL("index.html", base), "utf8");
  const explorer = await readFile(new URL("sharedPlatformExplorer.js", base), "utf8");
  const app = await readFile(new URL("app.js", base), "utf8");
  const nav = html.match(/<nav class="central-tabs"[\s\S]*?<\/nav>/)?.[0] ?? "";
  assert.ok(nav.indexOf('data-central-section="platform"') < nav.indexOf('data-central-section="setup"'));
  for (const label of ["Configure & launch", "Run Document Demo", "Workspace Data",
    "Document Flow", "Experiment Lab", "Technical Details"]) {
    assert.ok(explorer.includes(label), "Explorer is missing " + label);
  }
  for (const callback of ["onOpenWorkspace", "onOpenFlow", "onOpenTechnical",
    "onOpenGuidedDemo", "onOpenExperiments", "onSelectRuntime"]) {
    assert.ok(explorer.includes(callback));
    assert.ok(app.includes(callback + ":"), callback + " isn't wired to a real view");
  }
  assert.match(explorer, /renderQuickAccess\(\)/);
  assert.match(app, /openArchitectureSetup\(\{ host, backend \}\)/);
});

test("setup overlay prominently explains next step and last action without navigating away", async () => {
  const wizard = await readFile(new URL("setupWizard.js", base), "utf8");
  const css = await readFile(new URL("styles.css", base), "utf8");
  assert.match(wizard, /guided-next-panel/);
  assert.match(wizard, /NEXT ACTION/);
  assert.match(wizard, /guided-route-checklist/);
  assert.match(wizard, /guided-last-action/);
  assert.match(wizard, /wizard-last-action", lastAction/);
  assert.match(wizard, /installation was not approved/);
  assert.match(wizard, /launch was cancelled/);
  assert.match(css, /\.guided-next-panel/);
  assert.match(css, /\.guided-last-action/);
});

test("installer diagnostics are grouped below the focused next step", async () => {
  const wizard = await readFile(new URL("setupWizard.js", base), "utf8");
  const css = await readFile(new URL("styles.css", base), "utf8");
  assert.match(wizard, /guided-log-group/);
  assert.match(wizard, /Installer logs and diagnostics/);
  assert.match(wizard, /if \(logCount\) section\.append\(logGroup\)/);
  assert.match(css, /\.architecture-setup-body \.wizard-heading/);
  assert.match(css, /\.guided-log-group/);
});

test("setup keeps a visible timeline of install and launch operations", async () => {
  const wizard = await readFile(new URL("setupWizard.js", base), "utf8");
  const css = await readFile(new URL("styles.css", base), "utf8");
  for (const marker of [
    "guided-activity", "guided-activity-list", "Installer output",
    "Installer request returned", "Installation declined",
    "Backend connected", "Native host confirmed by user"
  ]) assert.ok(wizard.includes(marker), marker + " event missing");
  assert.match(wizard, /status !== previous.status/);
  assert.match(wizard, /current.exitCode/);
  assert.match(css, /\.guided-activity-item/);
  assert.match(css, /\.guided-installer-output/);
});

test("operation log appears directly after next action and before setup details", async () => {
  const wizard = await readFile(new URL("setupWizard.js", base), "utf8");
  const next = wizard.indexOf("section.append(guidance)");
  const log = wizard.indexOf('const activityPanel = nodeElement("section", "guided-activity")');
  const cards = wizard.indexOf("// Check the selected host first, then the backend.");
  assert.ok(next >= 0 && log > next && cards > log);
});

test("diagram overlay is a compact host/backend gate; full setup stays available elsewhere", async () => {
  const wizard = await readFile(new URL("setupWizard.js", base), "utf8");
  const script = await readFile(new URL("app.js", base), "utf8");
  const css = await readFile(new URL("styles.css", base), "utf8");
  assert.match(wizard, /function renderCompactSetup\(\)/);
  assert.match(wizard, /if \(compact\) \{\s*renderCompactSetup\(\);[\s\S]*?return;\s*\}/);
  assert.match(wizard, /setCompact: \(value\) =>/);
  assert.match(wizard, /"HOST"/);
  assert.match(wizard, /"BACKEND"/);
  assert.match(wizard, /"Run Document Demo"/);
  assert.match(wizard, /onRunBackendDemo\(backend.key, selectedHost\)/);
  assert.match(wizard, /install\(nextTool\)/);
  assert.match(wizard, /launch\(host\)/);
  assert.match(wizard, /confirm/);
  assert.match(script, /setupWizard\.setCompact\(true\)/);
  assert.match(script, /setupWizard\.setCompact\(false\)/);
  assert.match(css, /\.compact-route-setup/);
  assert.match(css, /font-size:17px/);
});

test("Paper 5 docs are public-source-only and static viewer links real source", async () => {
  const { readFile } = await import("node:fs/promises");
  const docs = new URL("../../../../docs/", base);
  const viewer = await readFile(new URL("source-viewer/index.html", docs), "utf8");
  const manuscript = await readFile(new URL("paper5-paper.md", docs), "utf8");
  assert.match(viewer, /DocumentService\.java/);
  assert.match(viewer, /createPlatform\.js/);
  assert.match(viewer, /github\.com\/expert10000\/multi-platform-arch/);
  assert.match(viewer, /Public-code viewer only/);
  assert.match(manuscript, /Spring Boot/);
  assert.match(manuscript, /Shared Platform/);
});

