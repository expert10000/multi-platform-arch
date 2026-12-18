// Concrete source-backed teaching examples for the Shared Platform Explorer.
// The examples are explanatory excerpts and do not claim client-side execution
// of internal business services, repository adapters or worker handlers.

export const MODULE_EXAMPLES = Object.freeze([
  {
    key: "overview",
    title: "Compose a business platform",
    input: "Create a document in the DZONE Runtime Experiment Lab workspace using the Node backend.",
    observed: "The HTTP adapter calls DocumentService through a platform instance.",
    significance: "Application behavior is composed without coupling the service to HTTP or SQLite.",
    source: "packages/platform/src/createPlatform.js",
    language: "javascript",
    code: [
      "services: {",
      "  documents: new DocumentService({",
      "    ...repositories,",
      "    workerQueue",
      "  })",
      "}"
    ].join("\n"),
    exercise: "Run the contract-coverage test, then inspect the Document Flow.",
    command: "node --test tests/contractCoverage.test.js",
    operation: "Create document",
    mode: "source-excerpt"
  },
  {
    key: "domain",
    title: "Validate a document status",
    input: 'The document starts as "draft", then is updated to "review"; "pending" is not a valid status.',
    observed: '"review" is accepted; an unknown status is rejected by DocumentService.',
    significance: "The rule lives in business-facing modules rather than in a browser component.",
    source: "packages/platform/src/domain.js",
    language: "javascript",
    code: [
      "export const DOCUMENT_STATUSES = Object.freeze([",
      '  "draft",',
      '  "review",',
      '  "approved",',
      '  "archived"',
      "]);"
    ].join("\n"),
    exercise: "Run the platform tests to inspect validation and allowed states.",
    command: "node --test tests/platform.test.js",
    operation: "Update document",
    mode: "source-excerpt"
  },
  {
    key: "service",
    title: "Create a validated document",
    input: 'createDocument({ workspaceId, title: "Runtime Lab <id>", status: "draft" })',
    observed: "The service checks the workspace and title, validates status, creates an ID, and delegates persistence.",
    significance: "Business orchestration remains separate from the backend controller.",
    source: "packages/platform/src/services/documentService.js",
    language: "javascript",
    code: [
      'const title = requireText(input?.title, "Document title");',
      'const status = input.status ?? "draft";',
      "validateDocumentStatus(status);"
    ].join("\n"),
    exercise: "Run service-level tests; the live HTTP demo also exercises this use case.",
    command: "node --test tests/platform.test.js",
    operation: "Create document",
    mode: "source-excerpt"
  },
  {
    key: "contract",
    title: "Call the same document operation",
    input: 'POST /documents for a temporary draft inside "DZONE Runtime Experiment Lab".',
    observed: "The shared browser client invokes the contract-named document creation route and gets back an ID.",
    significance: "The same endpoint and request shape can serve different backend implementations.",
    source: "apps/hosts/shared/public/apiClient.js",
    language: "javascript",
    code: [
      "createDocument(input) {",
      '  return request(baseUrl, "/documents", {',
      '    method: "POST",',
      "    body: input",
      "  });",
      "}"
    ].join("\n"),
    exercise: "Check OpenAPI operation coverage and use the Experiment Lab to compare backends.",
    command: "node --test tests/contractCoverage.test.js",
    operation: "Create document",
    mode: "source-excerpt"
  },
  {
    key: "repository",
    title: "Replace a persistence adapter",
    input: "Write a document through the Node service, read its updated title and review state back from SQLite.",
    observed: "Both adapters implement the operations expected by DocumentService.",
    significance: "The application service does not need SQL statements or filesystem APIs.",
    source: "packages/platform/src/createPlatform.js",
    language: "javascript",
    code: [
      "const database = openSqliteDatabase(databasePath);",
      "const repositories = createSqliteRepositories(database);",
      "const workerQueue = new InMemoryWorkerQueue();"
    ].join("\n"),
    exercise: "Use the SQLite persistence test to prove state survives reopening.",
    command: "node --test tests/sqlitePersistence.test.js",
    operation: "Read persisted document",
    mode: "source-excerpt"
  },
  {
    key: "worker",
    title: "Move a queued job through its lifecycle",
    input: 'POST /documents/{id}/process with { "type": "extract-text" } for the newly created document.',
    observed: "JobWorker changes a queued job to running, invokes the handler, and records completion or failure.",
    significance: "Job lifecycle is distinct from producing a useful extraction result.",
    source: "packages/platform/src/workers/jobWorker.js",
    language: "javascript",
    code: [
      'await this.jobs.updateStatus(job.id, "running");',
      "try {",
      "  await this.handlers[job.type](job);",
      '  await this.jobs.updateStatus(job.id, "completed");',
      "}"
    ].join("\n"),
    exercise: "Run the worker tests, including their success and failure cases.",
    command: "node --test tests/jobWorker.test.js",
    operation: "Queue processing job",
    mode: "source-excerpt",
    caveat: "The default Node handlers are no-ops; completed status does not demonstrate text extraction."
  },
  {
    key: "hosts",
    title: "Use one API client from different hosts",
    input: "A second HTTP client reads the document after the first client updates it to review.",
    observed: "A client created with a backend URL exposes the same workspace, document and job operations.",
    significance: "UI shells can change without rewriting the document API.",
    source: "apps/hosts/admin/public/app.js",
    language: "javascript",
    code: [
      'const nodeApi = createPlatformApi({ baseUrl: "http://localhost:3400" });',
      'const aspNetCoreApi = createPlatformApi({ baseUrl: "http://localhost:3300" });',
      'const pythonApi = createPlatformApi({ baseUrl: "http://localhost:3100" });'
    ].join("\n"),
    exercise: "Inspect the Web/Admin client tests; open the Document Flow for a second API-client read.",
    command: "node --test tests/webClient.test.js",
    operation: "Read through second API client",
    mode: "source-excerpt",
    caveat: "A second HTTP client is not an automated Electron or MAUI UI test."
  },
  {
    key: "backends",
    title: "Expose equivalent connection checks",
    input: "Before creating documents, the Experiment Lab calls GET /health and verifies the selected runtime identity.",
    observed: "Each backend responds with its runtime identity and availability status.",
    significance: "The external contract stays recognizable across distinct backend languages.",
    source: "apps/backends/spring/src/main/java/com/dzone/platform/PlatformController.java",
    language: "java",
    code: [
      '@GetMapping("/health")',
      "Health health() {",
      '  return new Health(true, "spring-boot");',
      "}"
    ].join("\n"),
    exercise: "Run backend-specific tests; use Experiment Lab for the complete CRUD comparison.",
    command: "node --test tests/contractCoverage.test.js tests/pythonBackend.test.js",
    operation: "Connection and runtime identity",
    mode: "source-excerpt",
    caveat: "API compatibility does not imply shared in-memory state or identical service source code."
  }
]);

export const NODE_RESPONSIBILITY_MAP = Object.freeze([
  { key: "hosts", title: "Application hosts", description: "Admin · Web · Electron / .NET shells" },
  { key: "contract", title: "HTTP contract", description: "OpenAPI + shared client operations" },
  { key: "backends", title: "Backend adapter", description: "Node HTTP; alternative runtimes" },
  { key: "service", title: "Application service", description: "DocumentService use cases" },
  { key: "domain", title: "Domain rules", description: "Allowed states and validation" },
  { key: "repository", title: "Repository ports", description: "In-memory or SQLite persistence" },
  { key: "worker", title: "Worker lifecycle", description: "Queued → running → completed / failed" }
]);

const LAYER_SOURCES = {
  contract: [
    {
      label: "OpenAPI",
      source: "contracts/openapi.yaml",
      language: "yaml",
      code: `post:
  operationId: createDocument
  requestBody:
    required: true
    content:
      application/json:
        schema:
          $ref: "#/components/schemas/CreateDocumentInput"`
    },
    { label: "JavaScript client", ...getModuleExample("contract") },
    {
      label: "C# client",
      source: "deploy/docker/desktop-probes/PlatformClient.cs",
      language: "csharp",
      code: "public Task<Doc> CreateDocument(string workspaceId,string title,string[] tags)=>Request<Doc>(HttpMethod.Post,\"/documents\",new{workspaceId,title,tags});"
    }
  ],
  service: [
    { label: "Node.js", ...getModuleExample("service") },
    {
      label: "Spring Boot",
      source: "apps/backends/spring/src/main/java/com/dzone/platform/DocumentService.java",
      language: "java",
      code: `String workspaceId = requireText(input == null ? null : input.workspaceId(), "Workspace id");
getWorkspace(workspaceId);
String status = input.status() == null ? "draft" : input.status();
validateStatus(status);`
    },
    {
      label: "ASP.NET Core",
      source: "apps/backends/aspnet-core/DocumentService.cs",
      language: "csharp",
      code: `var workspaceId = PlatformText.Require(input.WorkspaceId, "Workspace id");
GetWorkspace(workspaceId);
var status = string.IsNullOrWhiteSpace(input.Status) ? "draft" : input.Status;
ValidateStatus(status);`
    },
    {
      label: "Python",
      source: "apps/backends/python/document_service.py",
      language: "python",
      code: `workspace_id = require_text(payload.get("workspaceId"), "Workspace id")
self.get_workspace(workspace_id)
title = require_text(payload.get("title"), "Document title")
status = payload.get("status", "draft")
validate_status(status)`
    }
  ],
  hosts: [
    {
      label: "Web",
      source: "apps/hosts/web/public/app.js",
      language: "javascript",
      code: `const selectedBackend = new URLSearchParams(window.location.search).get("backend") || "node";
const backendKey = Object.prototype.hasOwnProperty.call(backendUrls, selectedBackend)
  ? selectedBackend : "node";
const platformApi = createPlatformApi({ baseUrl: backendUrls[backendKey] });`
    },
    {
      label: "Electron",
      source: "apps/hosts/electron/renderer/renderer.js",
      language: "javascript",
      code: `const query = new URLSearchParams(window.location.search);
let backendUrl = query.get("backendUrl") || localStorage.getItem(backendStorageKey) || "http://localhost:3400";
let platformApi = createPlatformApi({ baseUrl: backendUrl });`
    },
    {
      label: "MAUI Windows",
      source: "apps/hosts/maui/DzoneMauiHost/MainPage.xaml.cs",
      language: "csharp",
      code: `private static string GetInitialBackendUrl()
{
    var configuredUrl = Environment.GetEnvironmentVariable("DZONE_BACKEND_URL");
#if !DZONE_PORTABLE
    configuredUrl ??= Preferences.Default.Get(BackendPreferenceKey, DefaultBackendUrl);
#endif
    return (configuredUrl ?? DefaultBackendUrl).TrimEnd('/');
}`
    },
    {
      label: "Uno Desktop",
      source: "apps/hosts/uno-desktop/App.xaml.cs",
      language: "csharp",
      code: `var configuredBackend = Environment.GetEnvironmentVariable("DZONE_BACKEND_URL");
var backendUrl = string.IsNullOrWhiteSpace(configuredBackend)
    ? "http://127.0.0.1:3400"
    : configuredBackend.Trim().TrimEnd('/');`
    },
    {
      label: "Uno WASM",
      source: "deploy/docker/desktop-probes/build.sh",
      language: "bash",
      code: `if [ "$HOST_KIND" = uno ]; then platform=desktop; framework=net10.0-desktop; else platform=wasm; framework=net10.0-browserwasm; fi
dotnet new unoapp -n DzoneUno -o /work/generated -platforms "$platform"`
    }
  ],
  backends: [
    {
      label: "Node.js",
      source: "apps/backends/node/src/server.js",
      language: "javascript",
      code: `if (method === "GET" && path === "/health") {
  return sendJson(response, 200, { ok: true, runtime: "node" });
}`
    },
    { label: "Spring Boot", ...getModuleExample("backends") },
    {
      label: "ASP.NET Core",
      source: "apps/backends/aspnet-core/Program.cs",
      language: "csharp",
      code: 'app.MapGet("/health", () => new Health(true, "aspnet-core"));'
    },
    {
      label: "Python",
      source: "apps/backends/python/app.py",
      language: "python",
      code: `if method == "GET" and path == "/health":
    return self.send_json(200, {"ok": True, "runtime": "python"})`
    }
  ],
  repository: [
    {
      label: "Node.js",
      source: "packages/platform/src/repositories/sqliteRepositories.js",
      language: "javascript",
      code: `export function createSqliteRepositories(database) {
  return {
    workspaces: new SqliteWorkspaceRepository(database),
    documents: new SqliteDocumentRepository(database),
    jobs: new SqliteJobRepository(database)
  };
}`
    },
    {
      label: "Spring Boot",
      source: "apps/backends/spring/src/main/java/com/dzone/platform/SqlitePlatformRepository.java",
      language: "java",
      code: `@Override public Document findDocument(String id) {
  return select("SELECT * FROM documents WHERE id=?", SqlitePlatformRepository::document, id)
    .stream().findFirst().orElse(null);
}`
    },
    {
      label: "ASP.NET Core",
      source: "apps/backends/aspnet-core/SqlitePlatformRepository.cs",
      language: "csharp",
      code: `public Document? FindDocument(string id) =>
    First(Query("SELECT * FROM documents WHERE id=$p0", DocumentRow, id));`
    },
    {
      label: "Python",
      source: "apps/backends/python/sqlite_repository.py",
      language: "python",
      code: `def find_document(self, document_id):
    with self._connect() as db:
        return self._document(db.execute(
            "SELECT * FROM documents WHERE id=?", (document_id,)).fetchone())`
    }
  ],
  storage: [
    {
      label: "Shared SQLite",
      source: "deploy/docker/compose.yaml",
      language: "yaml",
      code: `DZONE_STORAGE_MODE: shared
DZONE_SHARED_SQLITE_PATH: /data/platform.sqlite`
    },
    {
      label: "Portable data mount",
      source: "deploy/docker/checkout.compose.yaml",
      language: "yaml",
      code: `x-checkout-metadata: &checkout-metadata
  type: bind
  source: ../../data/docker
  target: /data
  bind:
    create_host_path: true`
    }
  ]
};

export function getLayerSources(key) {
  const example = getModuleExample(key);
  return example ? (LAYER_SOURCES[key] ?? [{ label: example.title, ...example }]) : [];
}

const [openApi, javascriptClient, csharpClient] = LAYER_SOURCES.contract;

export const PLATFORM_COMPONENTS = [
  {
    key: "specification", layer: "contract", title: "Shared specification",
    implementation: "contracts/openapi.yaml",
    purpose: "Defines the workspace, document and job API used by hosts and backends.",
    sources: [openApi]
  },
  {
    key: "javascript", layer: "contract", title: "JavaScript client",
    implementation: "apiClient.js",
    purpose: "Reusable HTTP operations for Web, Electron and Central Admin.",
    sources: [javascriptClient]
  },
  {
    key: "csharp", layer: "contract", title: "C# client",
    implementation: "PlatformClient.cs",
    purpose: "Reusable HTTP client for Uno and the Docker MAUI probe.",
    sources: [csharpClient]
  },
  {
    key: "domain", layer: "domain", title: "Domain semantics",
    implementation: "domain.js · DocumentService",
    purpose: "Defines document states and validation rules.",
    sources: getLayerSources("domain")
  },
  {
    key: "services", layer: "service", title: "Application services",
    implementation: "DocumentService",
    purpose: "Coordinates document operations in Node.js, Spring Boot, ASP.NET Core and Python.",
    sources: LAYER_SOURCES.service
  },
  {
    key: "repositories", layer: "repository", title: "Repository adapters",
    implementation: "SQLite repositories",
    purpose: "Reads and writes SQLite metadata through each runtime’s repository adapter.",
    sources: LAYER_SOURCES.repository
  },
  {
    key: "worker", layer: "worker", title: "Worker protocol",
    implementation: "jobWorker.js",
    purpose: "Tracks queued, running, completed and failed processing jobs.",
    sources: getLayerSources("worker")
  },
  {
    key: "storage", layer: "repository", title: "Persistent metadata",
    implementation: "Docker Compose · platform.sqlite",
    purpose: "Mounts the shared SQLite database in the checkout’s data folder.",
    sources: LAYER_SOURCES.storage
  },
  {
    key: "verification", layer: "overview", title: "Verification",
    implementation: "contractCoverage.test.js",
    purpose: "Checks that the browser client exposes the operations declared in OpenAPI.",
    sources: [{
      label: "Contract coverage",
      source: "tests/contractCoverage.test.js",
      language: "javascript",
      code: `assert.deepEqual(
  Object.keys(apiOperations).sort(),
  contractOperations.map((operation) => operation.operationId).sort()
);`
    }]
  }
];

export function getModuleExample(key) {
  return MODULE_EXAMPLES.find((example) => example.key === key) || null;
}

export function evidenceForModule(example, evidence) {
  if (!example || !evidence) return null;
  const item = (evidence.steps || []).find((step) => step.label === example.operation);
  return item ? {
    operation: item.operation,
    outcome: item.outcome,
    durationMs: item.durationMs,
    detail: item.detail,
    interpretation: "Live HTTP observation. The source excerpt describes the module but does not instrument its function calls."
  } : null;
}
