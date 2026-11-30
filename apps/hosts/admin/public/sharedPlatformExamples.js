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
    title: "Call the same workspace operation",
    input: 'POST /workspaces with name "DZONE Runtime Experiment Lab" (when that fixture is absent).',
    observed: "The shared browser client invokes the HTTP route through a contract-named operation.",
    significance: "The external operation can remain stable while the server implementation changes.",
    source: "apps/hosts/shared/public/apiClient.js",
    language: "javascript",
    code: [
      "createWorkspace(input) {",
      '  return request(baseUrl, "/workspaces", {',
      '    method: "POST",',
      "    body: input",
      "  });",
      "}"
    ].join("\n"),
    exercise: "Check OpenAPI operation coverage and use the Experiment Lab to compare backends.",
    command: "node --test tests/contractCoverage.test.js",
    operation: "Create experiment workspace",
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
      'const nodeApi = createPlatformApi({ baseUrl: "http://localhost:3000" });',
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
    title: "Expose equivalent health operations",
    input: "Before creating documents, the Experiment Lab calls GET /health and verifies the selected runtime identity.",
    observed: "Each backend responds with its runtime identity and health state.",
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
    operation: "Health and runtime identity",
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
