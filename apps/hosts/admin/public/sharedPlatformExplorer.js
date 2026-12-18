import {
  getPlatformLayer, sourceUrl, mapTraceStep, layerEvidence
} from "./sharedPlatformModel.js";
import { runBackendExperiment } from "./runtimeExperimentCore.js";
import { technologyIcon } from "./technologyIcons.js";
import { PLATFORM_COMPONENTS, NODE_RESPONSIBILITY_MAP, getLayerSources, getModuleExample, evidenceForModule } from "./sharedPlatformExamples.js";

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

const COMPONENT_MARKS = {
  javascript: "JS",
  csharp: "C#",
  domain: "◇",
  services: "⚙",
  worker: "↻",
  verification: "✓"
};

function componentMark(key) {
  const icon = { specification: "contract", repositories: "independent", storage: "shared" }[key];
  if (icon) return technologyIcon(icon, "platform-component-mark");
  const mark = el("span", "platform-component-mark", COMPONENT_MARKS[key]);
  mark.setAttribute("aria-hidden", "true");
  return mark;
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
  let componentsOpen = false;
  let componentView = "diagram";
  let selectedComponent = null;
  const selectedSources = new Map();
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

  function showComponents(layer, component, reveal = true) {
    selected = layer;
    selectedComponent = component;
    componentsOpen = true;
    const target = render();
    if (reveal) {
      target.focus?.({ preventScroll: true });
      target.scrollIntoView?.({ block: "nearest" });
    }
  }

  function selectLayer(key, { reveal = false } = {}) {
    if (!getPlatformLayer(key)) throw new Error("Unknown layer.");
    const component = key === "overview" ? null : PLATFORM_COMPONENTS.find(item => item.layer === key);
    showComponents(key, component ?? null, reveal);
  }

  function renderHeader() {
    const header = el("header", "platform-explorer-header");
    const text = el("div");
    text.append(
      el("h2", "", "Shared Platform"),
      el("p", "platform-explorer-muted", "Select a host or backend to configure it. Select Shared Platform on the diagram to browse its components.")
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
    const heading = el("div");
    heading.append(
      el("p", "eyebrow", "What would you like to do?"),
      el("h3", "", "Explore the application")
    );
    header.append(heading,
      el("span", "platform-hub-hint", "All existing tools, one starting point"));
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
    image.width = 1440;
    image.height = 1060;
    image.loading = "lazy";
    const stage = el("div", "platform-diagram-interactive");
    stage.append(image);
    // Hit areas match the fixed 1440 × 1060 SVG viewBox; keep the SVG downloadable
    // and use real HTML buttons for accessible, keyboard-operable selection.
    const hotspots = [
      { kind: "host", key: "web", label: "Select Web host", x: 70, y: 185, w: 295, h: 73 },
      { kind: "host", key: "electron", label: "Select Electron host", x: 388, y: 185, w: 295, h: 73 },
      { kind: "host", key: "maui", label: "Select MAUI native host", x: 706, y: 185, w: 295, h: 73 },
      { kind: "layer", key: "contract", label: "Inspect shared OpenAPI contract", x: 184, y: 306, w: 1072, h: 75 },
      { kind: "layer", key: "overview", label: "Inspect Shared Platform", x: 60, y: 417, w: 1320, h: 104 },
      { kind: "backend", key: "node", label: "Select Node.js backend", x: 88, y: 527, w: 293, h: 221 },
      { kind: "backend", key: "spring", label: "Select Spring Boot backend", x: 411, y: 527, w: 293, h: 221 },
      { kind: "backend", key: "aspnet", label: "Select ASP.NET Core backend", x: 735, y: 527, w: 293, h: 221 },
      { kind: "backend", key: "python", label: "Select Python backend", x: 1059, y: 527, w: 293, h: 221 },
      { kind: "layer", key: "repository", component: "storage", label: "Inspect shared SQLite metadata", x: 260, y: 854, w: 920, h: 107 }
    ];
    const selection = { host: selectedHost, backend: selectedBackend, layer: selected };
    for (const item of hotspots) {
      const isPlatform = item.key === "overview";
      const active = item.kind === "layer"
        ? componentsOpen && (isPlatform || (item.component ? selectedComponent?.key === item.component : selected === item.key))
        : selection[item.kind] === item.key;
      const control = clickButton(item.label, () => {
        if (item.kind === "layer") {
          if (item.component) {
            showComponents(item.key, PLATFORM_COMPONENTS.find(component => component.key === item.component));
          } else {
            selectLayer(item.key, { reveal: true });
          }
          return;
        }
        if (item.kind === "host") selectedHost = item.key;
        else selectedBackend = item.key;
        onSelectRuntime({ host: selectedHost, backend: selectedBackend });
        render();
      });
      control.className = "platform-diagram-hotspot" + (isPlatform ? " platform-components-hotspot" : "") +
        (active ? " selected" : "");
      control.setAttribute(isPlatform ? "aria-expanded" : "aria-pressed", String(active));
      control.setAttribute("title", item.kind === "layer" ? item.label : item.label + " and open its setup");
      if (item.kind === "layer") control.setAttribute("aria-controls", "platformComponents");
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

  function toggleComponent(component) {
    if (selectedComponent === component) showComponents("overview", null);
    else showComponents(component.layer, component);
  }

  function componentButton(component, className) {
    const button = el("button", className + " component-" + component.key);
    button.type = "button";
    button.setAttribute("aria-label", component.title);
    button.append(componentMark(component.key), el("span", "platform-component-name", component.title));
    const active = selectedComponent === component;
    button.setAttribute("aria-expanded", String(active));
    if (active) button.setAttribute("aria-controls", "platformLayerDetail");
    button.addEventListener("click", () => toggleComponent(component));
    return button;
  }

  function renderComponentTable(detail) {
    const table = el("table", "platform-component-table");
    const header = el("thead");
    const headings = el("tr");
    for (const label of ["Layer", "Implementation (repository)", "Purpose"]) {
      const cell = el("th", "", label);
      cell.scope = "col";
      headings.append(cell);
    }
    header.append(headings);
    const body = el("tbody");
    for (const component of PLATFORM_COMPONENTS) {
      const active = selectedComponent === component;
      const row = el("tr", "platform-component-row" + (active ? " active" : ""));
      const name = el("th");
      name.scope = "row";
      name.append(componentButton(component, "platform-component-button"));
      const implementation = el("td");
      implementation.append(el("code", "", component.implementation));
      row.append(name, implementation, el("td", "", component.purpose));
      row.addEventListener("click", event => {
        if (!event.target.closest("button")) toggleComponent(component);
      });
      body.append(row);
      if (active && detail) {
        const expandedRow = el("tr", "platform-component-detail-row");
        const cell = el("td");
        cell.colSpan = 3;
        cell.append(detail);
        expandedRow.append(cell);
        body.append(expandedRow);
      }
    }
    table.append(header, body);
    return table;
  }

  function renderComponentDiagram() {
    const diagram = el("div", "platform-component-diagram");
    diagram.setAttribute("role", "group");
    diagram.setAttribute("aria-label", "Shared platform component diagram");

    function card(key, caption) {
      const component = PLATFORM_COMPONENTS.find(item => item.key === key);
      const button = componentButton(component, "platform-component-card");
      button.append(el("small", "", caption));
      button.setAttribute("aria-description", caption);
      return button;
    }

    function connector() {
      const line = el("div", "platform-component-connector");
      line.setAttribute("aria-hidden", "true");
      return line;
    }

    const clients = el("div", "platform-component-lanes");
    clients.append(card("javascript", "Web · Electron · Admin"), card("csharp", "Uno · Docker MAUI probe"));
    const application = el("div", "platform-component-application");
    const responsibilities = el("div", "platform-component-lanes");
    responsibilities.append(card("domain", "States and validation"), card("worker", "Processing jobs"));
    application.append(card("services", "Node.js · Spring Boot · ASP.NET Core · Python"), responsibilities);
    diagram.append(
      clients, connector(), card("specification", "OpenAPI 3.1"),
      connector(), application, connector(), card("repositories", "SQLite adapters per runtime"),
      connector(), card("storage", "Shared SQLite metadata"), card("verification", "Checks across layers")
    );
    return diagram;
  }

  function renderComponents(detail) {
    const panel = el("section", "platform-components");
    panel.id = "platformComponents";
    panel.tabIndex = -1;
    panel.hidden = !componentsOpen;
    panel.setAttribute("aria-labelledby", "platformComponentsTitle");
    const header = el("header", "platform-components-header");
    const title = el("h3", "", "Components of the Shared Platform");
    title.id = "platformComponentsTitle";
    const views = el("div", "platform-component-views");
    views.setAttribute("role", "group");
    views.setAttribute("aria-label", "Component view");
    for (const [view, label] of [["diagram", "Diagram"], ["table", "Table"]]) {
      const id = "platformComponentView-" + view;
      const button = clickButton(label, () => {
        componentView = view;
        render();
        root.querySelector?.("#" + id)?.focus();
      }, { secondary: true });
      button.id = id;
      button.setAttribute("aria-pressed", String(componentView === view));
      views.append(button);
    }
    header.append(title, views);
    const isDiagram = componentView === "diagram";
    panel.append(header, isDiagram ? renderComponentDiagram() : renderComponentTable(detail));
    if (detail && (isDiagram || !selectedComponent)) panel.append(detail);

    const characteristics = el("section", "platform-component-characteristics");
    const list = el("ul");
    for (const text of [
      "One OpenAPI contract across all runtimes",
      "Reusable JavaScript and C# HTTP clients",
      "Four independent implementations of the document workflow",
      "Shared SQLite metadata in the Docker deployment"
    ]) list.append(el("li", "", text));
    characteristics.append(el("h4", "", "Key characteristics"), list);
    panel.append(characteristics);
    return panel;
  }

  function renderCodeExplorer() {
    const sourceKey = selectedComponent?.key ?? selected;
    const sources = selectedComponent?.sources ?? getLayerSources(selected);
    const panel = el("section", "platform-source-browser");
    panel.append(el("h4", "", "Source code"));
    const controls = el("div", "platform-source-options");
    controls.setAttribute("role", "group");
    controls.setAttribute("aria-label", "Source excerpts");
    const codePanel = el("div", "platform-explorer-code-sample");
    codePanel.id = "platformSourceExcerpt";
    codePanel.setAttribute("aria-live", "polite");
    const buttons = [];

    function showExcerpt(index) {
      const source = sources[index];
      selectedSources.set(sourceKey, index);
      buttons.forEach((button, position) => {
        button.setAttribute("aria-pressed", String(position === index));
      });
      const heading = el("div", "platform-source-file");
      heading.append(sourceLink(source.source), el("span", "", source.language));
      const pre = el("pre");
      pre.tabIndex = 0;
      pre.setAttribute("aria-label", source.label + " source excerpt");
      pre.append(el("code", "language-" + source.language, source.code));
      codePanel.replaceChildren(heading, pre);
    }

    if (sources.length > 1) {
      for (const [index, source] of sources.entries()) {
        const button = clickButton(source.label, () => showExcerpt(index), { secondary: true });
        button.setAttribute("aria-controls", "platformSourceExcerpt");
        controls.append(button);
        buttons.push(button);
      }
      panel.append(controls);
    }
    showExcerpt(selectedSources.get(sourceKey) ?? 0);
    panel.append(codePanel);
    return panel;
  }

  function renderLayer() {
    const layer = getPlatformLayer(selected);
    const panel = el("section", "platform-explorer-layer");
    panel.id = "platformLayerDetail";
    panel.tabIndex = -1;
    panel.setAttribute("aria-labelledby", "platformLayerTitle");
    const title = el("h4", "", selectedComponent?.title ?? layer.title);
    title.id = "platformLayerTitle";
    panel.append(title, renderCodeExplorer());

    const notes = el("details", "platform-source-references");
    notes.append(
      el("summary", "", "Layer notes and verification"),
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
    notes.append(responsibilities);

    const files = el("div", "platform-explorer-files");
    for (const path of layer.files) files.append(sourceLink(path));
    notes.append(el("h4", "", "Related repository files"), files);

    const verification = el("div", "platform-explorer-test");
    verification.append(el("div", "platform-explorer-test-title", "Runnable verification (from repository root)"));
    verification.append(el("code", "", layer.test));
    verification.append(clickButton("Copy command", () => copyCommand(layer.test), { secondary: true }));
    notes.append(verification);

    if (evidence) {
      const related = layerEvidence(selected, evidence);
      notes.append(el("p", "platform-explorer-evidence-summary",
        "Last Node scenario: " + evidence.outcome.toUpperCase() + " · " +
        related.steps.length + " related operation(s) · " + related.passed +
        " passed · " + related.failed + " failed · cleanup " + related.cleanup));
    }
    panel.append(notes);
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
      const button = clickButton(entry.title, () =>
        selectLayer(entry.key, { reveal: true }), { secondary: selected !== entry.key });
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
          owners.append(clickButton(layer.title, () =>
            selectLayer(key, { reveal: true }), { secondary: selected !== key }));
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
    const workspace = el("div", "platform-architecture-workspace" + (componentsOpen ? " components-open" : ""));
    const detail = selectedComponent || selected !== "overview" ? renderLayer() : null;
    const components = renderComponents(detail);
    workspace.append(renderDiagram(), components);
    root.replaceChildren(renderHeader(), workspace, renderQuickAccess(),
      renderDocumentJourney(), renderModuleExample(), renderTrace());
    return detail ?? components;
  }

  render();
  return {
    render,
    selectLayer,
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
