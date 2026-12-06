import {
  PLATFORM_LAYERS, getPlatformLayer, sourceUrl, mapTraceStep, layerEvidence
} from "./sharedPlatformModel.js";
import { runBackendExperiment } from "./runtimeExperimentCore.js";
import { MODULE_EXAMPLES, NODE_RESPONSIBILITY_MAP, getModuleExample, evidenceForModule } from "./sharedPlatformExamples.js";

function el(tag, className = "", value) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (value !== undefined) node.textContent = String(value);
  return node;
}

function clickButton(title, callback, options = {}) {
  const node = el("button", options.secondary ? "platform-explorer-button secondary" : "platform-explorer-button", title);
  node.type = "button";
  node.disabled = Boolean(options.disabled);
  node.addEventListener("click", callback);
  return node;
}

function sourceLink(path) {
  const node = el("a", "platform-explorer-link", path);
  node.href = sourceUrl(path);
  node.target = "_blank";
  node.rel = "noopener noreferrer";
  return node;
}

export function createSharedPlatformExplorer({
  root, createApi, onOpenSetup = () => {}, onOpenExperiments = () => {},
  onOpenWorkspace = () => {}, onOpenFlow = () => {},
  onOpenTechnical = () => {}, onOpenGuidedDemo = () => {},
  onSelectRuntime = () => {},
  confirm = (question) => window.confirm(question),
  copy = (value) => navigator.clipboard.writeText(value),
  locationInfo = () => window.location
}) {
  if (!root || typeof createApi !== "function") {
    throw new Error("Shared Platform Explorer requires a root and API client factory.");
  }

  let selected = "overview";
  let selectedHost = "web";
  let selectedBackend = "node";
  let running = false;
  let evidence = null;
  let trace = [];
  let feedback = "";

  function localNodeAdmin() {
    const location = locationInfo();
    return ["127.0.0.1", "localhost"].includes(location.hostname) &&
      location.port === "3400" && location.protocol === "http:";
  }

  async function copyCommand(command) {
    try {
      await copy(command);
      feedback = "Verification command copied. Run it in the repository root.";
    } catch {
      feedback = "Clipboard unavailable; select and copy the command shown in this panel.";
    }
    render();
  }

  async function runExample() {
    if (running || !localNodeAdmin()) return;
    if (!confirm(
      "Run a Node document scenario? This creates and updates a temporary document, " +
      "queues a job, and attempts document deletion. The workspace and job history " +
      "may remain. This action does not install software."
    )) return;

    running = true;
    feedback = "";
    trace = [];
    evidence = null;
    render();
    try {
      evidence = await runBackendExperiment("node", createApi, {
        onStep: (step) => {
          trace.push(mapTraceStep(step));
          render();
        }
      });
      feedback = evidence.outcome === "passed"
        ? "PASS: the Node HTTP scenario completed, including cleanup."
        : "Scenario did not pass. Inspect the failed steps and cleanup status.";
    } catch (error) {
      feedback = "Scenario could not finish: " + String(error?.message || error).slice(0, 250);
    } finally {
      running = false;
      render();
    }
  }

  function renderHeader() {
    const header = el("header", "platform-explorer-header");
    const text = el("div");
    text.append(
      el("p", "eyebrow", "Shared Platform · Interactive control center"),
      el("h2", "", "Explore, prepare and run"),
      el("p", "platform-explorer-muted",
        "Choose a host and backend on the diagram, prepare the selected route, then run a document demo. " +
        "Explore the actual contract, implementation, workspace and evidence from one place.")
    );
    header.append(text);
    const actions = el("div", "platform-explorer-header-actions");
    actions.append(
      clickButton("Prepare selected route", () =>
        onSelectRuntime({ host: selectedHost, backend: selectedBackend })),
      clickButton("Run document demo", () =>
        onOpenGuidedDemo({ host: selectedHost, backend: selectedBackend }), { secondary: true })
    );
    header.append(actions);
    return header;
  }

  function renderQuickAccess() {
    const section = el("section", "platform-hub-panel");
    const header = el("div", "platform-hub-heading");
    header.append(
      el("div", "", ""),
      el("span", "platform-hub-hint", "All existing tools, one starting point")
    );
    header.firstChild.append(
      el("p", "eyebrow", "What would you like to do?"),
      el("h3", "", "Explore the application")
    );
    section.append(header);
    const options = [
      { title: "Configure & launch", detail: "Install prerequisites and start the selected host/backend", icon: "⚙", action: () =>
        onSelectRuntime({ host: selectedHost, backend: selectedBackend }) },
      { title: "Run Document Demo", detail: "Reuse, create or temporarily verify a real document", icon: "▶", action: () =>
        onOpenGuidedDemo({ host: selectedHost, backend: selectedBackend }) },
      { title: "Workspace Data", detail: "Browse workspaces, documents and processing jobs", icon: "▣", action: onOpenWorkspace },
      { title: "Document Flow", detail: "Open the original cross-host walkthrough and history", icon: "→", action: onOpenFlow },
      { title: "Experiment Lab", detail: "Inspect runtime comparison and cross-backend evidence", icon: "◈", action: onOpenExperiments },
      { title: "Technical Details", detail: "Review contracts, services, runtimes and workers", icon: "⌘", action: onOpenTechnical }
    ];
    const grid = el("div", "platform-hub-grid");
    for (const option of options) {
      const control = clickButton(option.title, option.action, { secondary: true });
      control.className = "platform-hub-card";
      control.replaceChildren();
      control.append(el("span", "platform-hub-icon", option.icon));
      const body = el("span", "platform-hub-copy");
      body.append(el("strong", "", option.title), el("small", "", option.detail));
      control.append(body, el("span", "platform-hub-arrow", "→"));
      grid.append(control);
    }
    section.append(grid);
    return section;
  }

  function renderDiagram() {
    const figure = el("figure", "platform-explorer-figure");
    const image = el("img", "platform-explorer-diagram");
    image.src = "/admin/diagrams/shared-platform-overview.svg";
    image.alt = "Web, Electron and MAUI are three selectable application hosts; a separate shared client contract represents API calls and DTOs. The OpenAPI specification connects hosts to four backend implementations and shared SQLite metadata.";
    image.loading = "lazy";
    const stage = el("div", "platform-diagram-interactive");
    stage.append(image);
    // Hit areas match the fixed 1440 × 1060 SVG viewBox; keep the SVG downloadable
    // and use real HTML buttons for accessible, keyboard-operable selection.
    const hotspots = [
      { kind: "host", key: "web", label: "Select Web host", x: 70, y: 185, w: 295, h: 73 },
      { kind: "host", key: "electron", label: "Select Electron host", x: 388, y: 185, w: 295, h: 73 },
      { kind: "host", key: "maui", label: "Select MAUI native host", x: 706, y: 185, w: 295, h: 73 },
      { kind: "backend", key: "node", label: "Select Node.js backend", x: 88, y: 527, w: 293, h: 221 },
      { kind: "backend", key: "spring", label: "Select Spring Boot backend", x: 411, y: 527, w: 293, h: 221 },
      { kind: "backend", key: "aspnet", label: "Select ASP.NET Core backend", x: 735, y: 527, w: 293, h: 221 },
      { kind: "backend", key: "python", label: "Select Python backend", x: 1059, y: 527, w: 293, h: 221 }
    ];
    for (const item of hotspots) {
      const active = item.kind === "host" ? selectedHost === item.key : selectedBackend === item.key;
      const control = clickButton(item.label, () => {
        if (item.kind === "host") selectedHost = item.key;
        else selectedBackend = item.key;
        onSelectRuntime({ host: selectedHost, backend: selectedBackend });
        render();
      });
      control.className = "platform-diagram-hotspot" + (active ? " selected" : "");
      control.setAttribute("aria-pressed", String(active));
      control.setAttribute("title", item.label + " and open its setup");
      control.setAttribute("style", [
        "left:" + (item.x / 1440 * 100) + "%",
        "top:" + (item.y / 1060 * 100) + "%",
        "width:" + (item.w / 1440 * 100) + "%",
        "height:" + (item.h / 1060 * 100) + "%"
      ].join(";"));
      stage.append(control);
    }
    figure.append(stage);
    const route = el("div", "platform-selected-route");
    route.append(el("strong", "", "Selected demo route"),
      el("span", "", selectedHost === "web" ? "Web" : selectedHost === "electron" ? "Electron" : "MAUI"),
      el("span", "platform-route-arrow", "→"),
      el("span", "", "OpenAPI"),
      el("span", "platform-route-arrow", "→"),
      el("span", "", ({node:"Node.js",spring:"Spring Boot",aspnet:"ASP.NET Core",python:"Python"})[selectedBackend]),
      el("span", "platform-route-arrow", "→"),
      el("span", "", "Shared SQLite"));
    route.append(clickButton("Configure / install selected", () =>
      onSelectRuntime({ host: selectedHost, backend: selectedBackend }), { secondary: true }));
    figure.append(route);
    const caption = el("figcaption", "platform-explorer-caption");
    caption.append(el("span", "", "Figure 1. Runtime-independent architecture and implementation boundaries."));
    const link = el("a", "platform-explorer-link", "Open scalable SVG for the paper");
    link.href = image.src;
    link.target = "_blank";
    link.rel = "noopener noreferrer";
    caption.append(link);
    figure.append(caption);
    return figure;
  }

  function renderIntro() {
    const section = el("section", "platform-explorer-intro");
    section.append(
      el("h3", "", "The shared platform is more than an API"),
      el("p", "platform-explorer-muted",
        "The four core responsibilities—domain, application service, HTTP contract and repository abstraction—" +
        "are complemented by worker protocols, backend implementations and application hosts.")
    );
    const parts = el("div", "platform-explorer-intro-grid");
    for (const [name, subtitle] of [
      ["Domain model", "Valid states and IDs"],
      ["Application service", "Business use cases"],
      ["OpenAPI boundary", "Language-neutral HTTP"],
      ["Repository ports", "Storage-agnostic operations"],
      ["Worker protocol", "Queued job lifecycle"]
    ]) {
      const item = el("div", "platform-explorer-intro-card");
      item.append(el("strong", "", name), el("span", "", subtitle));
      parts.append(item);
    }
    section.append(parts);
    return section;
  }

  function renderNavigation() {
    const nav = el("nav", "platform-explorer-layer-nav");
    nav.setAttribute("aria-label", "Shared platform layers");
    for (const layer of PLATFORM_LAYERS) {
      const button = clickButton(layer.title, () => {
        selected = layer.key;
        render();
      }, { secondary: selected !== layer.key });
      button.classList.add("platform-explorer-layer-option");
      button.setAttribute("aria-pressed", String(selected === layer.key));
      nav.append(button);
    }
    return nav;
  }

  function renderLayer() {
    const layer = getPlatformLayer(selected);
    const panel = el("section", "platform-explorer-layer");
    panel.append(
      el("p", "eyebrow", selected === "overview" ? "Architecture map" : "Architectural responsibility"),
      el("h3", "", layer.title),
      el("p", "platform-explorer-subtitle", layer.subtitle),
      el("p", "platform-explorer-description", layer.description)
    );

    const responsibilities = el("div", "platform-explorer-responsibilities");
    const left = el("div");
    left.append(el("h4", "", "What it owns"));
    const items = el("ul");
    for (const item of layer.responsible) items.append(el("li", "", item));
    left.append(items);
    const right = el("div", "platform-explorer-limit");
    right.append(el("h4", "", "Important boundary"), el("p", "", layer.limitation));
    responsibilities.append(left, right);
    panel.append(responsibilities);

    panel.append(el("h4", "", "Open the implementation"));
    const files = el("div", "platform-explorer-files");
    for (const path of layer.files) files.append(sourceLink(path));
    panel.append(files);

    const verification = el("div", "platform-explorer-test");
    verification.append(el("div", "platform-explorer-test-title", "Runnable verification (from repository root)"));
    verification.append(el("code", "", layer.test));
    verification.append(clickButton("Copy command", () => copyCommand(layer.test), { secondary: true }));
    panel.append(verification);

    if (evidence) {
      const related = layerEvidence(selected, evidence);
      panel.append(el("p", "platform-explorer-evidence-summary",
        "Last Node scenario: " + evidence.outcome.toUpperCase() + " · " +
        related.steps.length + " related operation(s) · " + related.passed +
        " passed · " + related.failed + " failed · cleanup " + related.cleanup));
    } else {
      panel.append(el("p", "platform-explorer-muted",
        "Run the example below to see API operations mapped to this layer. The mapping reflects code responsibilities, not instrumented calls."));
    }
    return panel;
  }


  function renderDocumentJourney() {
    const section = el("section", "platform-explorer-journey");
    section.append(el("h3", "", "One document journey across the platform"));
    section.append(el("p", "platform-explorer-muted",
      'All examples use the actual document application: workspace "DZONE Runtime Experiment Lab", ' +
      'a temporary draft document, an update to "review", a second-client read, processing request, and cleanup.'
    ));

    const flow = el("div", "platform-explorer-journey-steps");
    for (const [label, operation] of [
      ["Create", "POST /documents"],
      ["Update", "PUT /documents/{id}"],
      ["Read", "GET /documents/{id}"],
      ["Process", "POST /documents/{id}/process"],
      ["Cleanup", "DELETE /documents/{id}"]
    ]) {
      const item = el("div", "platform-explorer-journey-step");
      item.append(el("strong", "", label), el("code", "", operation));
      flow.append(item);
    }
    section.append(flow);
    const heading = el("h4", "", "Select a responsibility in this application");
    section.append(heading);
    const map = el("div", "platform-explorer-responsibility-map");
    for (const entry of NODE_RESPONSIBILITY_MAP) {
      const button = clickButton(entry.title, () => {
        selected = entry.key;
        render();
      }, { secondary: selected !== entry.key });
      button.classList.add("platform-explorer-responsibility");
      button.setAttribute("aria-pressed", String(selected === entry.key));
      button.append(el("small", "", entry.description));
      map.append(button);
    }
    section.append(map);
    const demoCommand = el("div", "platform-explorer-example-exercise");
    demoCommand.append(
      el("strong", "", "Verify the implemented document application's modules end to end"),
      el("p", "", "Run a safe local example using a temporary SQLite database, real DocumentService, an injected test job handler, and the Node HTTP adapter. It does not install software or access your normal workspace data."),
      el("code", "", "npm run demo:platform"),
      clickButton("Copy demo command", () => copyCommand("npm run demo:platform"), { secondary: true })
    );
    section.append(demoCommand);
    section.append(el("p", "platform-explorer-footnote",
      "This flow is a logical explanation of code responsibilities. Live HTTP evidence is displayed separately; it is not an instrumented internal call trace."
    ));
    return section;
  }

  function renderModuleExample() {
    const example = getModuleExample(selected);
    if (!example) return el("div");
    const panel = el("section", "platform-explorer-document-example");
    panel.append(
      el("p", "eyebrow", "Concrete module example · Document application"),
      el("h3", "", example.title),
      el("p", "platform-explorer-description", example.input)
    );

    const grid = el("div", "platform-explorer-example-grid");
    const input = el("div", "platform-explorer-example-detail");
    input.append(el("strong", "", "What the document application does"));
    input.append(el("p", "", example.observed));
    const significance = el("div", "platform-explorer-example-detail");
    significance.append(el("strong", "", "Why this is a shared-platform responsibility"));
    significance.append(el("p", "", example.significance));
    grid.append(input, significance);
    panel.append(grid);

    const codePanel = el("div", "platform-explorer-code-sample");
    const heading = el("div", "platform-explorer-section-head");
    heading.append(
      el("strong", "", "Implementation excerpt from this repository"),
      sourceLink(example.source)
    );
    codePanel.append(heading);
    const pre = el("pre");
    pre.append(el("code", "", example.code));
    codePanel.append(pre);
    panel.append(codePanel);

    const exercise = el("div", "platform-explorer-example-exercise");
    exercise.append(el("strong", "", "Verify the example"));
    exercise.append(el("p", "", example.exercise));
    exercise.append(el("code", "", example.command));
    exercise.append(clickButton("Copy test command", () => copyCommand(example.command), { secondary: true }));
    panel.append(exercise);

    const observation = evidenceForModule(example, evidence);
    const status = el("div", "platform-explorer-module-observation");
    if (observation) {
      status.append(
        el("strong", "", "Observed in last Node HTTP run"),
        el("span", "platform-explorer-step-status " + observation.outcome, observation.outcome.toUpperCase()),
        el("code", "", observation.operation),
        el("p", "", observation.detail + " · " + observation.durationMs + " ms"),
        el("small", "", observation.interpretation)
      );
    } else {
      status.append(
        el("strong", "", "Live document-app evidence"),
        el("p", "", "Select 'Run Node HTTP example' below to execute the real API journey. " +
          "The matching operation and timing will appear here. This does not execute internal JavaScript modules directly.")
      );
    }
    panel.append(status);
    if (example.caveat) panel.append(el("p", "platform-explorer-alert", example.caveat));
    return panel;
  }

  function renderTrace() {
    const box = el("section", "platform-explorer-trace");
    const heading = el("div", "platform-explorer-section-head");
    const headingText = el("div");
    headingText.append(
      el("h3", "", "Observe the document flow"),
      el("p", "platform-explorer-muted",
        "Create → update → read → second HTTP client → queue job → cleanup. " +
        "HTTP results are live; highlighted layers are an explanatory mapping.")
    );
    heading.append(
      headingText,
      clickButton(running ? "Running…" : "Run Node HTTP example", runExample, {
        disabled: running || !localNodeAdmin()
      })
    );
    box.append(heading);
    if (!localNodeAdmin()) {
      box.append(el("p", "platform-explorer-alert",
        "Live execution requires local Node Central Admin at http://127.0.0.1:3400/. The diagram and source links are still readable here."));
    }
    if (feedback) box.append(el("p", "platform-explorer-feedback", feedback));
    if (evidence) {
      box.append(el("p", "platform-explorer-result",
        "Node: " + evidence.outcome.toUpperCase() + " · " + evidence.totalMs +
        " ms · cleanup " + evidence.cleanup + " · " +
        evidence.steps.filter((step) => step.outcome === "pass").length +
        "/" + evidence.steps.length + " steps passed"));
    }

    if (!trace.length) {
      box.append(el("p", "platform-explorer-muted", running ? "Contacting local Node backend…" :
        "No example run yet. A reusable workspace and retained job-history records may be created."));
    } else {
      const list = el("div", "platform-explorer-trace-list");
      for (const step of trace) {
        const node = el("div", "platform-explorer-trace-item");
        const top = el("div", "platform-explorer-trace-top");
        top.append(
          el("span", "platform-explorer-step-status " + step.outcome, step.outcome.toUpperCase()),
          el("strong", "", step.label),
          el("small", "", step.durationMs + " ms")
        );
        node.append(top, el("code", "", step.operation), el("p", "", step.detail));
        const owners = el("div", "platform-explorer-trace-owners");
        for (const key of step.layerKeys) {
          const layer = getPlatformLayer(key);
          owners.append(clickButton(layer.title, () => {
            selected = key;
            render();
          }, { secondary: selected !== key }));
        }
        node.append(owners);
        list.append(node);
      }
      box.append(list);
    }
    box.append(el("p", "platform-explorer-footnote",
      "Timings are diagnostic, not benchmarks. Default Node worker handlers do not perform real content extraction. " +
      "The Experiment Lab compares independently stored backend implementations."));
    return box;
  }

  function render() {
    root.replaceChildren();
    root.append(renderHeader(), renderQuickAccess(), renderDiagram(), renderIntro(),
      renderDocumentJourney(), renderNavigation(), renderLayer(), renderModuleExample(), renderTrace());
  }

  render();
  return {
    render,
    selectLayer: (key) => {
      if (!getPlatformLayer(key)) throw new Error("Unknown layer.");
      selected = key;
      render();
    },
    selectedLayer: () => selected,
    getEvidence: () => evidence,
    runExample,
    setRoute: ({ host, backend }) => {
      if (host) selectedHost = host;
      if (backend) selectedBackend = backend;
      render();
    }
  };
}
