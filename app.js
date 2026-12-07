import snapshot from "./snapshot.js";

const { root, commit, ref, layers, flows, runtimes, snippets, context } = snapshot;
const views = [
  ["mapa", "Architecture map", "▦"],
  ["przeplyw", "Document flow", "⇥"],
  ["runtime", "Compare runtimes", "▥"],
];
const view = document.querySelector("#view");
const nav = document.querySelector("#views");
const byKey = (items, key) => items.find((item) => item.key === key);
const blob = (path, lines = "") => root + "/blob/" + commit + "/" + path + (lines ? "#" + lines : "");
const sourceUrl = (snippet) => blob(snippet.path, "L" + snippet.start + "-L" + snippet.end);
const esc = (value) => String(value).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const external = (url, label, css = "text-link") => `<a class="${css}" href="${esc(url)}" target="_blank" rel="noopener">${esc(label)}</a>`;
const route = (section, item, runtime) => "#" + [section, item, runtime].join("/");
const routeLink = (section, item, runtime, content, css, selected = false) =>
  `<a class="${css}" data-route href="${route(section, item, runtime)}"${selected ? ' aria-current="true"' : ""}>${content}</a>`;

let state;
let activeSource;
let pendingFocus;

function readRoute() {
  const [section, item, runtimeKey] = location.hash.slice(1).split("/");
  const runtime = byKey(runtimes, runtimeKey) ?? runtimes[0];
  return {
    section: views.some(([key]) => key === section) ? section : "mapa",
    layer: byKey(layers, item) ?? layers[0],
    flow: byKey(flows, item) ?? flows[0],
    runtime,
  };
}

function runtimeSelector(section, item, runtime) {
  return `<div class="runtime-picker" role="group" aria-label="Select runtime">
    ${runtimes.map((candidate) => routeLink(section, item, candidate.key, esc(candidate.name), "runtime-option", candidate === runtime)).join("")}
  </div>`;
}

function layerNode(layer, runtime, selected) {
  const content = `<span class="layer-icon" aria-hidden="true">${layer.icon}</span>
    <span><strong>${layer.title}</strong><small>${layer.short}</small></span><code>${layer.file}</code>`;
  return routeLink("mapa", layer.key, runtime.key, content, "layer-node tone-" + layer.key, selected === layer);
}

function architectureMap({ layer, runtime }) {
  const contract = byKey(layers, "kontrakt");
  return `<section class="panel dark architecture" aria-labelledby="map-heading">
    <div class="panel-top">
      <div><p class="kicker">ARCHITECTURE</p><h2 id="map-heading">What is actually shared?</h2></div>
      <a class="diagram-link" href="./repo-architecture.svg" target="_blank" rel="noopener">Repository diagram (SVG)</a>
    </div>
    <div class="architecture-graph" aria-label="Three client hosts use the OpenAPI contract. Node directly reuses the JavaScript service while Spring Boot, ASP.NET Core and Python implement compatible services separately. All can access shared SQLite metadata.">
      <div class="graph-hosts">
        <span class="graph-label">CLIENT HOSTS</span>
        <span>Web</span><span>Electron</span><span>.NET MAUI</span>
      </div>
      <div class="wire wire-one" aria-hidden="true"></div>
      ${layerNode(contract, runtime, layer)}
      <div class="wire wire-split" aria-hidden="true"><i></i><i></i></div>
      <div class="graph-branches">
        <div class="graph-group graph-js">
          <div class="group-label"><strong>Node.js</strong><small>Reusable JavaScript service</small></div>
          <div class="js-sequence">
            ${["serwis", "domena", "repozytoria", "storage"].map((key) => layerNode(byKey(layers, key), runtime, layer)).join("")}
          </div>
        </div>
        <div class="graph-group graph-native">
          <div class="group-label"><strong>Language-local backends</strong><small>Same HTTP contract · SQLite adapters</small></div>
          ${runtimes.slice(1).map((item) => routeLink("runtime", "porownanie", item.key, `<strong>${item.name}</strong><code>:${item.port}</code>`, "native-node")).join("")}
        </div>
      </div>
    </div>
    <p class="diagram-note"><span class="legend-line" aria-hidden="true"></span> Select any component to inspect its implementation, relevant tests and source files.</p>
  </section>`;
}

function syntax(line) {
  const pattern = /("(?:[^"\\]|\\.)*"|'(?:[^'\\]|\\.)*'|`[^`]*`)|(\/\/.*|#.*)|(\b(?:const|let|return|async|await|function|class|export|import|if|else|throw|new|def|with|for|public|private|static|var|null|None|true|false)\b)|(\b\d+\b)/g;
  let previous = 0;
  let result = "";
  for (const match of line.matchAll(pattern)) {
    const [token, string, comment, keyword] = match;
    const css = string ? "tok-string" : comment ? "tok-comment" : keyword ? "tok-keyword" : "tok-number";
    result += esc(line.slice(previous, match.index)) + `<span class="${css}">${esc(token)}</span>`;
    previous = match.index + token.length;
  }
  return result + esc(line.slice(previous));
}

function sourceCard(key) {
  const snippet = snippets[key];
  const lines = snippet.code.split("\n");
  return `<div class="code-card">
    <div class="code-head"><strong>${esc(snippet.path.split("/").at(-1))}</strong><span>Lines ${snippet.start}–${snippet.end}</span></div>
    <pre tabindex="0" aria-label="${esc(snippet.title)}"><code>${lines.map((line, i) => `<span class="code-line"><span class="line-no" aria-hidden="true">${snippet.start + i}</span><span>${syntax(line)}</span></span>`).join("\n")}</code></pre>
  </div>
  <div class="source-row"><span class="source-path">${esc(snippet.path)}</span>${external(sourceUrl(snippet), "Open on GitHub")}</div>`;
}

function evidenceControls(keys) {
  return `<div class="example-picker" role="group" aria-label="Source excerpts">
    ${keys.map((key) => `<button class="example-option" type="button" data-source="${key}" aria-pressed="${key === keys[0]}">${esc(snippets[key].title)}</button>`).join("")}
  </div>
  <div id="excerpt" class="excerpt">${sourceCard(keys[0])}</div>`;
}

function inspectLayer({ layer, runtime }) {
  const flow = byKey(flows, layer.flow);
  const implementation = layer.source[runtime.key];
  const keys = layer.key === "kontrakt" ? [...layer.shared, ...implementation] : [...implementation, ...layer.shared];
  return `<section class="panel inspector" aria-labelledby="inspect-heading">
    <div class="inspector-head">
      <span class="inspect-icon tone-${layer.key}" aria-hidden="true">${layer.icon}</span>
      <div><p class="kicker">IMPLEMENTATION</p><h2 id="inspect-heading">${layer.title}</h2></div>
    </div>
    <p class="explanation">${layer.detail}</p>
    <p class="concrete">${layer.example}</p>
    ${runtimeSelector("mapa", layer.key, runtime)}
    ${evidenceControls(keys)}
    <div class="panel-actions">
      ${routeLink("przeplyw", flow.key, runtime.key, "Follow workflow step · " + flow.title, "action")}
      ${routeLink("runtime", "porownanie", runtime.key, "Compare runtimes", "subtle-action")}
    </div>
  </section>`;
}

function flowMap({ flow, runtime }) {
  return `<section class="panel dark flow-panel" aria-labelledby="flow-heading">
    <div class="panel-top"><div><p class="kicker">HTTP SCENARIO</p><h2 id="flow-heading">One document lifecycle</h2></div></div>
    <p class="diagram-note compact">After verifying the selected backend and preparing a workspace, the Experiment Lab performs the following operations.</p>
    <ol class="flow-sequence">
      ${flows.map((step) => `<li>${routeLink("przeplyw", step.key, runtime.key, `<span class="flow-symbol" aria-hidden="true">${step.symbol}</span>
        <span><strong>${step.title}</strong><code>${step.method} ${step.path}</code></span>
        <span class="flow-status">${step.status.split(" ")[0]}</span>`, "flow-node", step === flow)}</li>`).join("")}
    </ol>
    <p class="diagram-note">These steps match the real Runtime Experiment Lab. Select a step to see implementation code and acceptance criteria.</p>
  </section>`;
}

function inspectFlow({ flow, runtime }) {
  const keys = [...flow.shared, ...flow.source[runtime.key]];
  return `<section class="panel inspector" aria-labelledby="flow-inspect-heading">
    <div class="inspector-head">
      <span class="inspect-icon tone-kontrakt" aria-hidden="true">${flow.symbol}</span>
      <div><p class="kicker">SCENARIO STEP</p><h2 id="flow-inspect-heading">${flow.title}</h2></div>
    </div>
    <div class="http-route"><code>${flow.method} ${flow.path}</code><span>HTTP ${flow.status}</span></div>
    <p class="explanation">${flow.detail}</p>
    <p class="concrete"><strong>Acceptance criterion</strong> ${flow.check}</p>
    ${flow.sample ? `<details class="payload"><summary>Example JSON request</summary><pre><code>${esc(JSON.stringify(flow.sample, null, 2))}</code></pre></details>` : ""}
    ${runtimeSelector("przeplyw", flow.key, runtime)}
    ${evidenceControls(keys)}
    <div class="relations"><p class="kicker">RELATED PLATFORM COMPONENTS</p>
      <div>${flow.layers.map((key) => routeLink("mapa", key, runtime.key, byKey(layers, key).title, "relation tone-" + key)).join("")}</div>
    </div>
  </section>`;
}

function proof(runtime) {
  return `<span class="proof ${runtime.verified ? "verified" : "source-only"}">${runtime.proof}</span>`;
}

function runtimeComparison({ runtime }) {
  const rows = [
    ["HTTP adapter", (item) => esc(item.transport)],
    ["DocumentService", (item) => `<code>${item.model}</code><small>${item.key === "node" ? "Shared JavaScript module" : "Language-local service"}</small>`],
    ["Metadata storage", (item) => esc(item.storage)],
    ["File storage", (item) => `<code>${item.files}</code>`],
    ["Local runtime URL", (item) => `<code>127.0.0.1:${item.port}</code>`],
    ["Evidence scope", (item) => proof(item)],
  ];
  return `<section class="panel compare" aria-labelledby="compare-heading">
    <div class="compare-intro">
      <div><p class="kicker">FOUR IMPLEMENTATIONS</p><h2 id="compare-heading">One contract, shared metadata</h2></div>
      <span class="compare-label">OpenAPI 3.1 · API 0.1.0</span>
    </div>
    <div class="table-wrap" tabindex="0" aria-label="Runtime comparison table, horizontally scrollable">
      <table>
        <thead><tr><th scope="col">Boundary</th>${runtimes.map((item) =>
          `<th scope="col" class="${item === runtime ? "column-selected" : ""}">${routeLink("runtime", "porownanie", item.key, item.name, "column-link", item === runtime)}</th>`).join("")}</tr></thead>
        <tbody>${rows.map(([label, cell]) => `<tr><th scope="row">${label}</th>${runtimes.map((item) => `<td class="${item === runtime ? "column-selected" : ""}">${cell(item)}</td>`).join("")}</tr>`).join("")}</tbody>
      </table>
    </div>
    <p class="compare-note"><strong>Evidence boundary.</strong> Repository CI exercises the HTTP contract, individual backends and selected shared-database scenarios. The default local configuration shares SQLite document metadata across runtimes. This is not a distributed database or shared compiled DocumentService. Clean Windows VM and native MAUI UI checks remain separate acceptance gates.</p>
  </section>
  <section class="panel runtime-detail" aria-labelledby="runtime-heading">
    <div class="runtime-text">
      <p class="kicker">${runtime.cue} · PORT ${runtime.port}</p>
      <h2 id="runtime-heading">${runtime.name}</h2>
      <p>${runtime.shared}</p>
      ${runtimeSelector("runtime", "porownanie", runtime)}
      <div class="command"><code>${runtime.start}</code><button type="button" data-copy="${runtime.start}">Kopiuj</button></div>
      <span class="copy-status" role="status"></span>
      <div class="panel-actions">
        ${routeLink("przeplyw", "create", runtime.key, "Open document flow", "action")}
        ${external(blob(runtime.test), "Source test on GitHub")}
      </div>
    </div>
    <div class="runtime-code">${evidenceControls(runtime.source)}</div>
  </section>`;
}

function renderImplementationIndex() {
  const componentLinks = [
    { title: "HTTP contract", detail: "OpenAPI schemas, routes and the shared browser client",
      source: "contracts/openapi.yaml", code: "apps/hosts/shared/public/apiClient.js", key: "kontrakt" },
    { title: "Domain rules", detail: "Document status transitions, tags and job types",
      source: "packages/platform/src/domain.js", code: "packages/platform/src/services/documentService.js", key: "domena" },
    { title: "DocumentService", detail: "Business logic: JavaScript service versus Java, C# and Python",
      source: "packages/platform/src/services/documentService.js", code: "apps/backends/spring/src/main/java/com/dzone/platform/DocumentService.java", key: "serwis" },
    { title: "Repository adapters", detail: "Injected repository ports and language-local SQLite implementations",
      source: "packages/platform/src/createPlatform.js", code: "apps/backends/spring/src/main/java/com/dzone/platform/SqlitePlatformRepository.java", key: "repozytoria" },
    { title: "Shared metadata", detail: "SQLite schema and one same-machine database file, not distributed replication",
      source: "packages/platform/src/repositories/sqliteRepositories.js", code: "apps/backends/python/sqlite_repository.py", key: "storage" },
    { title: "Guided document demo", detail: "Selected backend, independent readback client, jobs and cleanup",
      source: "apps/hosts/admin/public/guidedDocumentDemo.js", code: "apps/hosts/admin/public/runtimeExperimentCore.js", key: "serwis" },
    { title: "Setup and launch", detail: "Allowlisted prerequisites, confirmed installation and runtime status",
      source: "apps/hosts/admin/public/setupWizard.js", code: "scripts/start-central-admin.js", key: "kontrakt" },
    { title: "Reproducibility", detail: "Clean Windows VM installation and two-command Spring build/start",
      source: "docs/paper5-clean-windows-install.md", code: "docs/paper5-paper.md", key: "kontrakt" }
  ];
  document.querySelector("#implementation-links").innerHTML =
    componentLinks.map((item) => `<article class="implementation-card">
      <h3>${esc(item.title)}</h3><p>${esc(item.detail)}</p>
      <div class="implementation-actions">
        ${routeLink("mapa", item.key, "node", "Inspect in Explorer", "text-link")}
        ${external(blob(item.source), "Source file")}
        ${external(blob(item.code), "Related code")}
      </div>
    </article>`).join("");
}

function renderContext() {
  const [wizard, lab] = context;
  document.querySelector("#context").innerHTML = `
    <article class="context-card">
      <p class="kicker">SETUP</p><h3>${wizard.name}</h3>
      <ol class="phases"><li>Start</li><li>Tools</li><li>Launch</li><li>Verify</li></ol>
      <p>The local Central Admin checks prerequisites, installs missing tools only after confirmation, and launches managed backends. Its compact overlay is opened by selecting a route in the Architecture Explorer.</p>
      <div class="context-links">${external(blob(wizard.doc), "Installation guide")}${external(blob(wizard.code, wizard.lines), "Wizard implementation")}</div>
    </article>
    <article class="context-card">
      <p class="kicker">HTTP EXPERIMENTS</p><h3>${lab.name}</h3>
      <p>Runtime Experiment Lab runs equivalent document operations against selected backends. It exposes real API results, PASS/FAIL evidence, timings, JSON traces and cleanup status.</p>
      <div class="context-links">${routeLink("przeplyw", "create", "node", "Inspect scenario", "text-link")}${external(blob(lab.doc), "Installation guide")}${external(blob(lab.code, lab.lines), "Experiment runner code")}</div>
    </article>`;
}

function render() {
  state = readRoute();
  const { section, layer, flow, runtime } = state;
  const tableOffset = view.querySelector(".table-wrap")?.scrollLeft ?? 0;
  const item = section === "mapa" ? layer.key : section === "przeplyw" ? flow.key : "porownanie";
  for (const link of nav.querySelectorAll("a")) {
    const key = link.dataset.view;
    const defaultItem = key === "mapa" ? layers[0].key : key === "przeplyw" ? flows[0].key : "porownanie";
    link.href = route(key, key === section ? item : defaultItem, runtime.key);
    if (key === section) link.setAttribute("aria-current", "page");
    else link.removeAttribute("aria-current");
  }
  if (section === "mapa") view.innerHTML = `<div class="workspace-grid">${architectureMap(state)}${inspectLayer(state)}</div>`;
  if (section === "przeplyw") view.innerHTML = `<div class="workspace-grid flow-grid">${flowMap(state)}${inspectFlow(state)}</div>`;
  if (section === "runtime") {
    view.innerHTML = runtimeComparison(state);
    view.querySelector(".table-wrap").scrollLeft = tableOffset;
  }
  activeSource = view.querySelector("[data-source]")?.dataset.source;
  if (pendingFocus) {
    const sameLink = [...view.querySelectorAll("[data-route]")].find((item) => item.hash === pendingFocus.hash && item.className === pendingFocus.css);
    const narrow = matchMedia("(max-width: 850px)").matches;
    const jumpToInspector = narrow && pendingFocus.diagram;
    const target = jumpToInspector ? view.querySelector(".inspector h2") : sameLink || view.querySelector("h2");
    if (target.tagName === "H2") target.tabIndex = -1;
    target.focus({ preventScroll: true });
    if (jumpToInspector) target.scrollIntoView({ block: "start" });
    else if (!sameLink) document.querySelector("#explorer").scrollIntoView({ block: "nearest" });
    pendingFocus = null;
  }
}

document.querySelector("#repo-link").href = root;
document.querySelector("#local-explorer").href = blob("docs/paper5-paper.md");
document.querySelector("#provenance").innerHTML = `<span class="provenance-label">IMPLEMENTATION SOURCE</span>
  <strong>expert10000/multi-platform-arch</strong><div><span>${ref}</span>${external(root + "/commit/" + commit, commit.slice(0, 8), "commit-link")}</div>`;

nav.innerHTML = views.map(([key, title, icon]) => `<a data-view="${key}" href="#${key}"><span aria-hidden="true">${icon}</span>${title}</a>`).join("");
renderContext();
renderImplementationIndex();
render();
window.addEventListener("hashchange", render);

document.addEventListener("click", async (event) => {
  const routeAnchor = event.target.closest("[data-route]");
  if (routeAnchor && routeAnchor.hash !== location.hash && event.button === 0 && !event.ctrlKey && !event.metaKey && !event.shiftKey && !event.altKey) {
    pendingFocus = {
      hash: routeAnchor.hash,
      css: routeAnchor.className,
      diagram: routeAnchor.matches(".layer-node, .flow-node"),
    };
  }
  const button = event.target.closest("[data-source], [data-copy]");
  if (!button || !view.contains(button)) return;
  if (button.dataset.source && button.dataset.source !== activeSource) {
    activeSource = button.dataset.source;
    view.querySelectorAll("[data-source]").forEach((item) => item.setAttribute("aria-pressed", String(item === button)));
    document.querySelector("#excerpt").innerHTML = sourceCard(activeSource);
  }
  if (button.dataset.copy) {
    const output = view.querySelector(".copy-status");
    try {
      await navigator.clipboard.writeText(button.dataset.copy);
      output.textContent = "Command copied.";
    } catch {
      output.textContent = "Select and copy the command manually.";
    }
  }
});
