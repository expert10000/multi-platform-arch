// Explanations and source references are intentionally grounded in this repo.
// A browser trace maps API operations to responsibilities; it is NOT server-side
// instrumentation and must not be interpreted as a stack trace.
const SOURCE_ROOT = "https://github.com/expert10000/multi-platform-arch/blob/MULTI-PLATFORM-ARCH/";

export const PLATFORM_LAYERS = Object.freeze([
  {
    key: "overview",
    title: "Architecture overview",
    subtitle: "Stable HTTP boundary and explicit implementation responsibilities",
    description: "Application hosts consume a versioned API contract. Node directly composes the reusable JavaScript platform; Spring Boot, ASP.NET Core and Python implement compatible HTTP behavior independently.",
    responsible: ["Separate UI runtime from business use cases", "Define shared external request and response behavior", "Make runtime substitutions verifiable by tests"],
    limitation: "The backends do not automatically share one database or the same in-process service implementation.",
    files: ["docs/architecture.md", "contracts/openapi.yaml", "packages/platform/src/createPlatform.js"],
    test: "node --test tests/contractCoverage.test.js",
    operations: ["Health and runtime identity"]
  },
  {
    key: "domain",
    title: "Domain model",
    subtitle: "Business vocabulary and validation boundaries",
    description: "Domain helpers define document statuses, supported job types, ID creation and timestamps. DocumentService enforces required titles, allowed status values and normalized tags.",
    responsible: ["Define allowed document and job states", "Keep identifiers and timestamps independent of HTTP", "Support business validation in application operations"],
    limitation: "domain.js is not a complete cross-language domain library; Java, C# and Python maintain their own equivalent models.",
    files: ["packages/platform/src/domain.js", "packages/platform/src/services/documentService.js"],
    test: "node --test tests/platform.test.js",
    operations: ["Create document", "Update document"]
  },
  {
    key: "service",
    title: "Application service",
    subtitle: "Use cases and orchestration independent of transport",
    description: "Each runtime now has a DocumentService coordinating document use cases through a repository port. Node composes the original JavaScript service and worker queue; Java, C# and Python maintain their own corresponding implementations.",
    responsible: ["Validate incoming business operations", "Coordinate repository reads and writes", "Queue processing requests without requiring a UI framework"],
    limitation: "The JavaScript service is directly reused by Node only; other backends must pass behavior/conformance tests.",
    files: ["packages/platform/src/services/documentService.js", "packages/platform/src/createPlatform.js", "apps/backends/spring/src/main/java/com/dzone/platform/DocumentService.java", "apps/backends/aspnet-core/DocumentService.cs", "apps/backends/python/document_service.py"],
    test: "node --test tests/platform.test.js",
    operations: ["Create experiment workspace", "Create document", "Update document", "Queue processing job", "Delete experiment document"]
  },
  {
    key: "contract",
    title: "HTTP contract",
    subtitle: "OpenAPI is the language-neutral boundary",
    description: "The OpenAPI specification declares workspaces, documents, files and jobs. apiClient.js exposes corresponding operations; Node, Spring, ASP.NET Core and Python implement the route surface.",
    responsible: ["Specify endpoint shapes and status codes", "Support clients written in different languages", "Enable implementation-independent contract coverage"],
    limitation: "The browser client currently uses operation IDs that match OpenAPI; generated clients for every language are a future extension.",
    files: ["contracts/openapi.yaml", "apps/hosts/shared/public/apiClient.js", "tests/contractCoverage.test.js"],
    test: "node --test tests/contractCoverage.test.js",
    operations: ["Health and runtime identity", "Create document", "Read persisted document", "Read through second API client"]
  },
  {
    key: "repository",
    title: "Repository ports and adapters",
    subtitle: "Persist application data behind explicit interfaces",
    description: "Every backend's DocumentService now depends on a repository port. Node supports in-memory and SQLite adapters; Spring, ASP.NET Core and Python use independent in-memory adapters.",
    responsible: ["Separate storage details from application services", "Provide consistent CRUD and search operations", "Verify SQLite data survives reopening"],
    limitation: "The current Spring, ASP.NET Core and Python examples have separate in-memory metadata stores; switching the backend does not migrate state.",
    files: ["packages/platform/src/repositories/contracts.js", "packages/platform/src/repositories/inMemoryRepositories.js", "packages/platform/src/repositories/sqliteRepositories.js", "apps/backends/spring/src/main/java/com/dzone/platform/PlatformRepository.java", "apps/backends/aspnet-core/PlatformRepository.cs", "apps/backends/python/repository.py", "tests/sqlitePersistence.test.js"],
    test: "node --test tests/sqlitePersistence.test.js",
    operations: ["Find experiment workspace", "Create experiment workspace", "Read persisted document", "Read through second API client", "Verify document deleted"]
  },
  {
    key: "worker",
    title: "Worker protocol and execution",
    subtitle: "Queue requests and track job lifecycle independently",
    description: "DocumentService enqueues processing jobs; JobWorker polls queued records, updates job state and invokes handlers. A separate queue abstraction is also present.",
    responsible: ["Submit a job without blocking document editing", "Track queued, running, completed and failed states", "Test handler execution and failures"],
    limitation: "The default Node JobWorker handlers are no-ops. A completed default job does not prove that extraction, thumbnailing or AI summarization ran.",
    files: ["packages/platform/src/workers/inMemoryWorkerQueue.js", "packages/platform/src/workers/jobWorker.js", "tests/jobWorker.test.js"],
    test: "node --test tests/jobWorker.test.js",
    operations: ["Queue processing job", "Read processing job"]
  },
  {
    key: "hosts",
    title: "Application hosts",
    subtitle: "Different UIs consume the same API",
    description: "The Central Admin and Web workspace use a shared browser API client. Electron, .NET Desktop and optional MAUI provide other UI shells against compatible endpoints.",
    responsible: ["Keep UI-specific behavior out of core service logic", "Use the same HTTP contracts from different clients", "Present document and job results in the chosen host"],
    limitation: "The browser Document Flow and this explorer use HTTP clients; they do not automatically click Electron or MAUI windows.",
    files: ["apps/hosts/admin/public/app.js", "apps/hosts/web/public/app.js", "apps/hosts/shared/public/apiClient.js", "tests/webClient.test.js"],
    test: "node --test tests/webClient.test.js",
    operations: ["Health and runtime identity", "Read through second API client"]
  },
  {
    key: "backends",
    title: "Backend implementations",
    subtitle: "One contract, distinct technology stacks",
    description: "All four backend HTTP adapters delegate document use cases to a DocumentService. Node directly reuses the shared JavaScript module; Spring Boot, ASP.NET Core and Python provide their own services behind language-local repository ports.",
    responsible: ["Host the API in the preferred runtime", "Preserve published request and response behavior", "Use the same contract scenario for comparison"],
    limitation: "API compatibility must be established per runtime. The current lab does not demonstrate database migration, shared memory or native cross-host automation.",
    files: ["apps/backends/node/src/server.js", "apps/backends/python/app.py", "apps/backends/spring/src/main/java/com/dzone/platform/PlatformController.java", "apps/backends/aspnet-core/Program.cs"],
    test: "node --test tests/contractCoverage.test.js tests/pythonBackend.test.js",
    operations: ["Health and runtime identity", "Find experiment workspace", "Create document", "Read persisted document"]
  }
]);

const OPERATION_LAYERS = Object.freeze({
  "Health and runtime identity": ["hosts", "contract", "backends"],
  "Find experiment workspace": ["hosts", "contract", "service", "repository", "backends"],
  "Create experiment workspace": ["hosts", "contract", "service", "domain", "repository", "backends"],
  "Create document": ["hosts", "contract", "service", "domain", "repository", "backends"],
  "Update document": ["hosts", "contract", "service", "domain", "repository", "backends"],
  "Read persisted document": ["hosts", "contract", "service", "repository", "backends"],
  "Read through second API client": ["hosts", "contract", "service", "repository", "backends"],
  "Queue processing job": ["hosts", "contract", "service", "domain", "worker", "repository", "backends"],
  "Read processing job": ["hosts", "contract", "worker", "repository", "backends"],
  "Delete experiment document": ["hosts", "contract", "service", "repository", "backends"],
  "Verify document deleted": ["hosts", "contract", "service", "repository", "backends"]
});

export function getPlatformLayer(key) {
  return PLATFORM_LAYERS.find((item) => item.key === key) || null;
}

export function sourceUrl(path) {
  // All source locations are authored, not accepted from untrusted input.
  if (!PLATFORM_LAYERS.some((layer) => layer.files.includes(path))) {
    throw new Error("Unrecognized shared-platform source path.");
  }
  return SOURCE_ROOT + path.split("/").map(encodeURIComponent).join("/");
}

export function mapTraceStep(step) {
  const keys = OPERATION_LAYERS[step.label] || [];
  return {
    ...step,
    layerKeys: [...keys],
    interpretation: "Architectural mapping from declared source responsibilities, not server-side instrumentation."
  };
}

export function layerEvidence(key, evidence) {
  if (!getPlatformLayer(key)) throw new Error("Unknown platform layer.");
  const matched = (evidence?.steps || [])
    .map(mapTraceStep)
    .filter((step) => key === "overview" || step.layerKeys.includes(key));
  return {
    key,
    steps: matched,
    passed: matched.filter((step) => step.outcome === "pass").length,
    failed: matched.filter((step) => step.outcome === "fail").length,
    experimentOutcome: evidence?.outcome || "not-run",
    cleanup: evidence?.cleanup || "not-run"
  };
}
