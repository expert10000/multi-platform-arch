export default {
  "commit": "7d6aeda7f97aa8be84a40f62175b675861a571f3",
  "root": "https://github.com/expert10000/multi-platform-arch",
  "ref": "MULTI-PLATFORM-ARCH",
  "layers": [
    {
      "key": "domena",
      "icon": "◇",
      "title": "Domain model",
      "file": "domain.js",
      "short": "Document states and invariants",
      "detail": "A document belongs to a workspace and carries a title, lifecycle status, tags and timestamps. The JavaScript domain module enumerates valid statuses; each DocumentService validates changes at the service boundary.",
      "example": "The demo creates a draft document and then updates it to review. Invalid states are rejected.",
      "flow": "update",
      "shared": [
        "openapiContract"
      ],
      "source": {
        "node": [
          "domainNode",
          "nodeService"
        ],
        "spring": [
          "springServiceCurrent"
        ],
        "aspnet": [
          "aspnetServiceCurrent"
        ],
        "python": [
          "pythonServiceCurrent"
        ]
      }
    },
    {
      "key": "serwis",
      "icon": "▤",
      "title": "Application service",
      "file": "DocumentService",
      "short": "Document use cases and validation",
      "detail": "DocumentService owns create, update, read, delete and job-request use cases. It validates inputs, preserves document identity and delegates persistence to a repository port. Node reuses the JavaScript service; Java, C# and Python independently implement equivalent services.",
      "example": "PUT /documents/{id} invokes updateDocument: load, validate, update and persist the record.",
      "flow": "create",
      "shared": [
        "labCurrent"
      ],
      "source": {
        "node": [
          "nodeService",
          "nodeComposition"
        ],
        "spring": [
          "springServiceCurrent",
          "springHttpCurrent"
        ],
        "aspnet": [
          "aspnetServiceCurrent",
          "aspnetHttpCurrent"
        ],
        "python": [
          "pythonServiceCurrent",
          "pythonHttpCurrent"
        ]
      }
    },
    {
      "key": "kontrakt",
      "icon": "↔",
      "title": "HTTP contract",
      "file": "OpenAPI 3.1",
      "short": "One versioned API across runtimes",
      "detail": "OpenAPI 3.1 defines routes, JSON shapes, status codes and common document operations. The shared client constructs the same HTTP requests for Node, Spring Boot, ASP.NET Core or Python. Central Admin installation endpoints are outside this application contract.",
      "example": "POST /documents returns HTTP 201 and a document; PUT updates its status; GET verifies readback.",
      "flow": "create",
      "shared": [
        "openapiContract",
        "clientApi"
      ],
      "source": {
        "node": [
          "nodeHttp"
        ],
        "spring": [
          "springHttpCurrent"
        ],
        "aspnet": [
          "aspnetHttpCurrent"
        ],
        "python": [
          "pythonHttpCurrent"
        ]
      }
    },
    {
      "key": "repozytoria",
      "icon": "▱",
      "title": "Repository ports",
      "file": "Repository",
      "short": "Storage behind service boundaries",
      "detail": "Services depend on repository interfaces rather than database-specific SQL. Node composes repositories for workspaces, documents and jobs. Java, C# and Python expose comparable repository contracts and their own adapters.",
      "example": "Node uses documents.update(updated); Spring uses repository.saveDocument(updated). Both preserve identity.",
      "flow": "read",
      "shared": [
        "nodeComposition"
      ],
      "source": {
        "node": [
          "nodeSqlite"
        ],
        "spring": [
          "springRepository",
          "springSqlite"
        ],
        "aspnet": [
          "aspnetSqlite"
        ],
        "python": [
          "pythonSqlite"
        ]
      }
    },
    {
      "key": "storage",
      "icon": "▣",
      "title": "Shared SQLite metadata",
      "short": "One file, four language-local adapters",
      "detail": "The default same-machine configuration uses data/platform.sqlite. Node, Spring Boot, ASP.NET Core and Python each access that file through their own SQLite adapters, sharing committed document metadata without sharing JavaScript service code across runtimes.",
      "example": "Create/update through Spring, read the same document ID from Node or Python. Workers are paused in shared mode until cross-process job claims are safe.",
      "flow": "read",
      "shared": [
        "nodeRuntime"
      ],
      "source": {
        "node": [
          "nodeSqlite"
        ],
        "spring": [
          "springSqlite"
        ],
        "aspnet": [
          "aspnetSqlite"
        ],
        "python": [
          "pythonSqlite"
        ]
      }
    }
  ],
  "flows": [
    {
      "key": "create",
      "title": "Create",
      "symbol": "＋",
      "method": "POST",
      "path": "/documents",
      "status": "201 Created",
      "detail": "Verify runtime identity and find or create an experiment workspace. Create a draft document, retaining the returned ID.",
      "check": "Document ID, workspace ID, title and draft status match the request.",
      "sample": {
        "workspaceId": "workspace_demo",
        "title": "Runtime Lab demo",
        "status": "draft",
        "tags": [
          "runtime-lab",
          "contract-test"
        ]
      },
      "layers": [
        "kontrakt",
        "serwis",
        "domena",
        "repozytoria"
      ],
      "shared": [
        "openapiContract",
        "labCurrent"
      ],
      "source": {
        "node": [
          "nodeService"
        ],
        "spring": [
          "springHttpCurrent"
        ],
        "aspnet": [
          "aspnetHttpCurrent"
        ],
        "python": [
          "pythonHttpCurrent"
        ]
      }
    },
    {
      "key": "update",
      "title": "Update",
      "symbol": "≋",
      "method": "PUT",
      "path": "/documents/{id}",
      "status": "200 OK",
      "detail": "Send updated title, review status and tags to the selected backend. Its DocumentService validates the update and retains the document ID.",
      "check": "Same ID, new title, review status and corresponding tags.",
      "sample": {
        "title": "Runtime Lab verified demo",
        "status": "review",
        "tags": [
          "runtime-lab",
          "verified"
        ]
      },
      "layers": [
        "kontrakt",
        "serwis",
        "domena",
        "repozytoria"
      ],
      "shared": [
        "openapiContract",
        "labCurrent"
      ],
      "source": {
        "node": [
          "nodeService"
        ],
        "spring": [
          "springServiceCurrent"
        ],
        "aspnet": [
          "aspnetServiceCurrent"
        ],
        "python": [
          "pythonServiceCurrent"
        ]
      }
    },
    {
      "key": "read",
      "title": "Read back",
      "symbol": "⌕",
      "method": "GET",
      "path": "/documents/{id}",
      "status": "200 OK",
      "detail": "Read the document by ID, then create a second HTTP API client and query the workspace documents on the same backend.",
      "check": "The selected backend returns matching title and status to both clients. This is HTTP readback, not native UI verification.",
      "layers": [
        "kontrakt",
        "serwis",
        "repozytoria"
      ],
      "shared": [
        "openapiContract",
        "labCurrent"
      ],
      "source": {
        "node": [
          "clientApi"
        ],
        "spring": [
          "springHttpCurrent"
        ],
        "aspnet": [
          "aspnetHttpCurrent"
        ],
        "python": [
          "pythonHttpCurrent"
        ]
      }
    },
    {
      "key": "process",
      "title": "Queue job",
      "symbol": "▷",
      "method": "POST",
      "path": "/documents/{id}/process",
      "status": "202 Accepted",
      "detail": "POST /documents/{id}/process requests an extract-text job. The backend returns a record linked to the document.",
      "check": "Job accepted with an ID, type and correct document ID; queued does not mean text extraction completed.",
      "sample": {
        "type": "extract-text"
      },
      "layers": [
        "kontrakt",
        "serwis",
        "domena",
        "repozytoria"
      ],
      "shared": [
        "openapiContract",
        "labCurrent"
      ],
      "source": {
        "node": [
          "demoCurrent"
        ],
        "spring": [
          "springHttpCurrent"
        ],
        "aspnet": [
          "aspnetHttpCurrent"
        ],
        "python": [
          "pythonHttpCurrent"
        ]
      }
    },
    {
      "key": "verify",
      "title": "Verify job",
      "symbol": "✓",
      "method": "GET",
      "path": "/jobs/{id}",
      "status": "200 OK",
      "detail": "GET /jobs/{id} retrieves the accepted job record and status.",
      "check": "Matching job and document identities; worker execution is not proven.",
      "layers": [
        "kontrakt",
        "serwis",
        "repozytoria"
      ],
      "shared": [
        "openapiContract",
        "labCurrent"
      ],
      "source": {
        "node": [
          "labCurrent"
        ],
        "spring": [
          "springHttpCurrent"
        ],
        "aspnet": [
          "aspnetHttpCurrent"
        ],
        "python": [
          "pythonHttpCurrent"
        ]
      }
    },
    {
      "key": "cleanup",
      "title": "Cleanup",
      "symbol": "×",
      "method": "DELETE",
      "path": "/documents/{id}",
      "status": "204 No Content",
      "detail": "For temporary mode, delete the document and confirm it is absent from a later read; cleanup is attempted after earlier errors.",
      "check": "The document is absent on readback. Workspace and job history may remain.",
      "layers": [
        "kontrakt",
        "serwis",
        "repozytoria"
      ],
      "shared": [
        "openapiContract",
        "labCurrent"
      ],
      "source": {
        "node": [
          "labCurrent"
        ],
        "spring": [
          "springHttpCurrent"
        ],
        "aspnet": [
          "aspnetHttpCurrent"
        ],
        "python": [
          "pythonHttpCurrent"
        ]
      }
    }
  ],
  "runtimes": [
    {
      "key": "node",
      "name": "Node.js",
      "cue": "JavaScript",
      "port": 3400,
      "model": "DocumentService (shared JS)",
      "transport": "node:http",
      "storage": "SQLite: data/platform.sqlite (default shared mode)",
      "shared": "Reuses the JavaScript platform package directly: domain, service, repository ports and queue.",
      "files": "data/files",
      "start": "npm run start:backend:node",
      "proof": "CI and HTTP checks; clean VM separate",
      "verified": true,
      "test": "tests/runtimeExperiment.test.js",
      "source": [
        "nodeRuntime",
        "nodeComposition",
        "nodeService",
        "nodeSqlite"
      ]
    },
    {
      "key": "spring",
      "name": "Spring Boot",
      "cue": "Java",
      "port": 3200,
      "model": "DocumentService.java",
      "transport": "Spring MVC",
      "storage": "SQLite adapter to same file (default shared mode)",
      "shared": "Java-local Spring controller, DocumentService and SQLite repository; compatible HTTP behavior without importing JavaScript source.",
      "files": "data/spring-files",
      "start": "npm run start:backend:spring",
      "proof": "CI and backend checks; VM validation separate",
      "verified": true,
      "test": "tests/springBackend.test.js",
      "source": [
        "springHttpCurrent",
        "springServiceCurrent",
        "springSqlite"
      ]
    },
    {
      "key": "aspnet",
      "name": "ASP.NET Core",
      "cue": "C#",
      "port": 3300,
      "model": "DocumentService.cs",
      "transport": "ASP.NET Minimal API",
      "storage": "SQLite adapter to same file (default shared mode)",
      "shared": "C# Minimal API, DocumentService and IPlatformRepository. Shared contract, independent service implementation.",
      "files": "data/aspnet-files",
      "start": "npm run start:backend:aspnet",
      "proof": "CI and backend checks; native host separate",
      "verified": true,
      "test": "tests/aspNetCoreBackend.test.js",
      "source": [
        "aspnetHttpCurrent",
        "aspnetServiceCurrent",
        "aspnetSqlite"
      ]
    },
    {
      "key": "python",
      "name": "Python",
      "cue": "Python",
      "port": 3100,
      "model": "document_service.py",
      "transport": "http.server (biblioteka standardowa)",
      "storage": "SQLite adapter to same file (default shared mode)",
      "shared": "Python service uses a standard-library HTTP adapter and a language-local SQLite repository.",
      "files": "data/python-files",
      "start": "npm run start:backend:python",
      "proof": "CI and backend checks; VM validation separate",
      "verified": true,
      "test": "tests/runtimeExperimentPython.test.js",
      "source": [
        "pythonHttpCurrent",
        "pythonServiceCurrent",
        "pythonSqlite"
      ]
    }
  ],
  "snippets": {
    "statusNode": {
      "title": "Statusy i typy zadań",
      "path": "packages/platform/src/domain.js",
      "start": 1,
      "end": 20,
      "code": "export const DOCUMENT_STATUSES = Object.freeze([\n  \"draft\",\n  \"review\",\n  \"approved\",\n  \"archived\"\n]);\n\nexport const PROCESSING_JOB_TYPES = Object.freeze([\n  \"extract-text\",\n  \"thumbnail\",\n  \"summarize\",\n  \"index-search\"\n]);\n\nexport const PROCESSING_JOB_STATUSES = Object.freeze([\n  \"queued\",\n  \"running\",\n  \"completed\",\n  \"failed\"\n]);"
    },
    "statusSpring": {
      "title": "Statusy i typy zadań",
      "path": "apps/backends/spring/src/main/java/com/dzone/platform/PlatformStore.java",
      "start": 20,
      "end": 27,
      "code": "@Service\npublic class PlatformStore {\n  private static final List<String> STATUSES = List.of(\"draft\", \"review\", \"approved\", \"archived\");\n  private static final List<String> JOB_TYPES = List.of(\"extract-text\", \"thumbnail\", \"summarize\", \"index-search\");\n\n  private final Map<String, Workspace> workspaces = new ConcurrentHashMap<>();\n  private final Map<String, Document> documents = new ConcurrentHashMap<>();\n  private final Map<String, ProcessingJob> jobs = new ConcurrentHashMap<>();"
    },
    "statusAspnet": {
      "title": "Statusy i typy zadań",
      "path": "apps/backends/aspnet-core/Program.cs",
      "start": 217,
      "end": 223,
      "code": "sealed class PlatformStore\n{\n    private static readonly HashSet<string> Statuses = [\"draft\", \"review\", \"approved\", \"archived\"];\n    private static readonly HashSet<string> JobTypes = [\"extract-text\", \"thumbnail\", \"summarize\", \"index-search\"];\n    private readonly ConcurrentDictionary<string, Workspace> workspaces = new();\n    private readonly ConcurrentDictionary<string, Document> documents = new();\n    private readonly ConcurrentDictionary<string, ProcessingJob> jobs = new();"
    },
    "statusPython": {
      "title": "Statusy i typy zadań",
      "path": "apps/backends/python/app.py",
      "start": 15,
      "end": 21,
      "code": "\nDOCUMENT_STATUSES = {\"draft\", \"review\", \"approved\", \"archived\"}\nJOB_TYPES = {\"extract-text\", \"thumbnail\", \"summarize\", \"index-search\"}\nREPO_ROOT = Path(__file__).resolve().parents[3]\nADMIN_ROOT = REPO_ROOT / \"apps\" / \"hosts\" / \"admin\" / \"public\"\nWEB_ROOT = REPO_ROOT / \"apps\" / \"hosts\" / \"web\" / \"public\"\nSHARED_ROOT = REPO_ROOT / \"apps\" / \"hosts\" / \"shared\" / \"public\""
    },
    "domainContract": {
      "title": "Schemat dokumentu",
      "path": "contracts/openapi.yaml",
      "start": 463,
      "end": 481,
      "code": "    DocumentStatus:\n      type: string\n      enum: [draft, review, approved, archived]\n    Document:\n      type: object\n      required: [id, workspaceId, title, status, tags, createdAt, updatedAt]\n      properties:\n        id:\n          type: string\n        workspaceId:\n          type: string\n        title:\n          type: string\n        status:\n          $ref: \"#/components/schemas/DocumentStatus\"\n        tags:\n          type: array\n          items:\n            type: string"
    },
    "validateNode": {
      "title": "Walidacja statusu i tagów",
      "path": "packages/platform/src/services/documentService.js",
      "start": 169,
      "end": 180,
      "code": "function normalizeTags(tags = []) {\n  if (!Array.isArray(tags)) {\n    throw new ValidationError(\"Tags must be an array.\");\n  }\n  return [...new Set(tags.map((tag) => requireText(tag, \"Tag\")))];\n}\n\nfunction validateDocumentStatus(status) {\n  if (!isDocumentStatus(status)) {\n    throw new ValidationError(`Unsupported document status '${status}'.`);\n  }\n}"
    },
    "serviceCreate": {
      "title": "DocumentService.createDocument",
      "path": "packages/platform/src/services/documentService.js",
      "start": 53,
      "end": 73,
      "code": "  async createDocument(input) {\n    const workspaceId = requireText(input?.workspaceId, \"Workspace id\");\n    await this.getWorkspace(workspaceId);\n\n    const title = requireText(input?.title, \"Document title\");\n    const status = input.status ?? \"draft\";\n    validateDocumentStatus(status);\n\n    const timestamp = nowIso();\n    const document = {\n      id: createId(\"document\"),\n      workspaceId,\n      title,\n      status,\n      tags: normalizeTags(input.tags),\n      createdAt: timestamp,\n      updatedAt: timestamp\n    };\n\n    return this.documents.create(document);\n  }"
    },
    "serviceUpdate": {
      "title": "DocumentService.updateDocument",
      "path": "packages/platform/src/services/documentService.js",
      "start": 75,
      "end": 93,
      "code": "  async updateDocument(id, input) {\n    const existing = await this.getDocument(id);\n    const nextStatus = input.status ?? existing.status;\n    validateDocumentStatus(nextStatus);\n\n    const updatedAt = nextTimestampAfter(existing.updatedAt);\n    const updated = {\n      ...existing,\n      title:\n        input.title === undefined\n          ? existing.title\n          : requireText(input.title, \"Document title\"),\n      status: nextStatus,\n      tags: input.tags === undefined ? existing.tags : normalizeTags(input.tags),\n      updatedAt\n    };\n\n    return this.documents.update(updated);\n  }"
    },
    "serviceRead": {
      "title": "DocumentService.getDocument",
      "path": "packages/platform/src/services/documentService.js",
      "start": 40,
      "end": 51,
      "code": "  async listDocuments(workspaceId) {\n    await this.getWorkspace(workspaceId);\n    return this.documents.listByWorkspace(workspaceId);\n  }\n\n  async getDocument(id) {\n    const document = await this.documents.getById(id);\n    if (!document) {\n      throw new NotFoundError(`Document '${id}' was not found.`);\n    }\n    return document;\n  }"
    },
    "serviceProcess": {
      "title": "DocumentService.processDocument",
      "path": "packages/platform/src/services/documentService.js",
      "start": 120,
      "end": 136,
      "code": "  async processDocument(id, type = \"extract-text\") {\n    const document = await this.getDocument(id);\n    if (!isProcessingJobType(type)) {\n      throw new ValidationError(`Unsupported processing job type '${type}'.`);\n    }\n\n    const job = await this.jobs.enqueue({\n      id: createId(\"job\"),\n      documentId: document.id,\n      type,\n      status: \"queued\",\n      createdAt: nowIso()\n    });\n\n    await this.workerQueue.enqueue(job);\n    return job;\n  }"
    },
    "serviceVerify": {
      "title": "DocumentService.getJob",
      "path": "packages/platform/src/services/documentService.js",
      "start": 146,
      "end": 152,
      "code": "  async getJob(id) {\n    const job = await this.jobs.getById(id);\n    if (!job) {\n      throw new NotFoundError(`Job '${id}' was not found.`);\n    }\n    return job;\n  }"
    },
    "serviceDelete": {
      "title": "DocumentService.deleteDocument",
      "path": "packages/platform/src/services/documentService.js",
      "start": 95,
      "end": 98,
      "code": "  async deleteDocument(id) {\n    await this.getDocument(id);\n    await this.documents.delete(id);\n  }"
    },
    "nodeStart": {
      "title": "Uruchomienie Node i SQLite",
      "path": "apps/backends/node/src/index.js",
      "start": 1,
      "end": 11,
      "code": "import { join } from \"node:path\";\nimport { createServer } from \"./server.js\";\nimport { createSqlitePlatform } from \"../../../../packages/platform/src/index.js\";\n\nconst port = Number.parseInt(process.env.PORT ?? \"3000\", 10);\n// Keep the installer-capable admin runtime local by default.\nconst host = process.env.DZONE_HOST ?? \"127.0.0.1\";\nconst databasePath = process.env.DZONE_DATABASE_PATH ?? join(process.cwd(), \"data\", \"platform.sqlite\");\nconst platform = createSqlitePlatform({ databasePath });\nconst server = createServer(platform);\nplatform.workers.jobs.start();"
    },
    "nodeCreate": {
      "title": "Router Node · utworzenie",
      "path": "apps/backends/node/src/server.js",
      "start": 257,
      "end": 264,
      "code": "      if (method === \"GET\" && path === \"/documents\") {\n        const workspaceId = url.searchParams.get(\"workspaceId\");\n        return sendJson(response, 200, await service.listDocuments(workspaceId));\n      }\n\n      if (method === \"POST\" && path === \"/documents\") {\n        return sendJson(response, 201, await service.createDocument(await readJson(request)));\n      }"
    },
    "nodeUpdate": {
      "title": "Router Node · aktualizacja",
      "path": "apps/backends/node/src/server.js",
      "start": 290,
      "end": 301,
      "code": "      const documentMatch = path.match(/^\\/documents\\/([^/]+)$/);\n      if (documentMatch && method === \"GET\") {\n        return sendJson(response, 200, await service.getDocument(documentMatch[1]));\n      }\n\n      if (documentMatch && method === \"PUT\") {\n        return sendJson(\n          response,\n          200,\n          await service.updateDocument(documentMatch[1], await readJson(request))\n        );\n      }"
    },
    "nodeRead": {
      "title": "Router Node · odczyt",
      "path": "apps/backends/node/src/server.js",
      "start": 290,
      "end": 293,
      "code": "      const documentMatch = path.match(/^\\/documents\\/([^/]+)$/);\n      if (documentMatch && method === \"GET\") {\n        return sendJson(response, 200, await service.getDocument(documentMatch[1]));\n      }"
    },
    "nodeProcess": {
      "title": "Router Node · kolejka",
      "path": "apps/backends/node/src/server.js",
      "start": 283,
      "end": 288,
      "code": "      const documentProcessMatch = path.match(/^\\/documents\\/([^/]+)\\/process$/);\n      if (documentProcessMatch && method === \"POST\") {\n        const body = await readJson(request, {});\n        const job = await service.processDocument(documentProcessMatch[1], body.type);\n        return sendJson(response, 202, job);\n      }"
    },
    "nodeVerify": {
      "title": "Router Node · zadanie",
      "path": "apps/backends/node/src/server.js",
      "start": 308,
      "end": 316,
      "code": "      if (method === \"GET\" && path === \"/jobs\") {\n        const documentId = url.searchParams.get(\"documentId\");\n        return sendJson(response, 200, await service.listJobs(documentId));\n      }\n\n      const jobMatch = path.match(/^\\/jobs\\/([^/]+)$/);\n      if (jobMatch && method === \"GET\") {\n        return sendJson(response, 200, await service.getJob(jobMatch[1]));\n      }"
    },
    "nodeDelete": {
      "title": "Router Node · usunięcie",
      "path": "apps/backends/node/src/server.js",
      "start": 303,
      "end": 306,
      "code": "      if (documentMatch && method === \"DELETE\") {\n        await service.deleteDocument(documentMatch[1]);\n        return sendNoContent(response);\n      }"
    },
    "contractCreate": {
      "title": "OpenAPI · createDocument",
      "path": "contracts/openapi.yaml",
      "start": 273,
      "end": 287,
      "code": "    post:\n      operationId: createDocument\n      requestBody:\n        required: true\n        content:\n          application/json:\n            schema:\n              $ref: \"#/components/schemas/CreateDocumentInput\"\n      responses:\n        \"201\":\n          description: Created document.\n          content:\n            application/json:\n              schema:\n                $ref: \"#/components/schemas/Document\""
    },
    "contractUpdate": {
      "title": "OpenAPI · updateDocument",
      "path": "contracts/openapi.yaml",
      "start": 302,
      "end": 320,
      "code": "    put:\n      operationId: updateDocument\n      parameters:\n        - $ref: \"#/components/parameters/Id\"\n      requestBody:\n        required: true\n        content:\n          application/json:\n            schema:\n              $ref: \"#/components/schemas/UpdateDocumentInput\"\n      responses:\n        \"200\":\n          description: Updated document.\n          content:\n            application/json:\n              schema:\n                $ref: \"#/components/schemas/Document\"\n        \"404\":\n          $ref: \"#/components/responses/NotFound\""
    },
    "contractRead": {
      "title": "OpenAPI · getDocument",
      "path": "contracts/openapi.yaml",
      "start": 288,
      "end": 301,
      "code": "  /documents/{id}:\n    get:\n      operationId: getDocument\n      parameters:\n        - $ref: \"#/components/parameters/Id\"\n      responses:\n        \"200\":\n          description: Document.\n          content:\n            application/json:\n              schema:\n                $ref: \"#/components/schemas/Document\"\n        \"404\":\n          $ref: \"#/components/responses/NotFound\""
    },
    "contractProcess": {
      "title": "OpenAPI · processDocument",
      "path": "contracts/openapi.yaml",
      "start": 356,
      "end": 378,
      "code": "  /documents/{id}/process:\n    post:\n      operationId: processDocument\n      parameters:\n        - $ref: \"#/components/parameters/Id\"\n      requestBody:\n        required: false\n        content:\n          application/json:\n            schema:\n              type: object\n              properties:\n                type:\n                  $ref: \"#/components/schemas/ProcessingJobType\"\n      responses:\n        \"202\":\n          description: Processing job queued.\n          content:\n            application/json:\n              schema:\n                $ref: \"#/components/schemas/ProcessingJob\"\n        \"404\":\n          $ref: \"#/components/responses/NotFound\""
    },
    "contractVerify": {
      "title": "OpenAPI · getJob",
      "path": "contracts/openapi.yaml",
      "start": 397,
      "end": 410,
      "code": "  /jobs/{id}:\n    get:\n      operationId: getJob\n      parameters:\n        - $ref: \"#/components/parameters/Id\"\n      responses:\n        \"200\":\n          description: Processing job.\n          content:\n            application/json:\n              schema:\n                $ref: \"#/components/schemas/ProcessingJob\"\n        \"404\":\n          $ref: \"#/components/responses/NotFound\""
    },
    "contractDelete": {
      "title": "OpenAPI · deleteDocument",
      "path": "contracts/openapi.yaml",
      "start": 321,
      "end": 329,
      "code": "    delete:\n      operationId: deleteDocument\n      parameters:\n        - $ref: \"#/components/parameters/Id\"\n      responses:\n        \"204\":\n          description: Deleted.\n        \"404\":\n          $ref: \"#/components/responses/NotFound\""
    },
    "clientCreate": {
      "title": "Klient HTTP · createDocument",
      "path": "apps/hosts/shared/public/apiClient.js",
      "start": 60,
      "end": 79,
      "code": "    listDocuments(workspaceId) {\n      return request(baseUrl, `/documents?workspaceId=${encodeId(workspaceId)}`);\n    },\n\n    createDocument(input) {\n      return request(baseUrl, \"/documents\", {\n        method: \"POST\",\n        body: input\n      });\n    },\n\n    getDocument(id) {\n      return request(baseUrl, `/documents/${encodeId(id)}`);\n    },\n\n    updateDocument(id, input) {\n      return request(baseUrl, `/documents/${encodeId(id)}`, {\n        method: \"PUT\",\n        body: input\n      });"
    },
    "ports": {
      "title": "Port DocumentRepository",
      "path": "packages/platform/src/repositories/contracts.js",
      "start": 14,
      "end": 28,
      "code": " * DocumentRepository:\n * - listByWorkspace(workspaceId)\n * - getById(id)\n * - create(document)\n * - update(document)\n * - delete(id)\n * - search(workspaceId, query)\n *\n * JobRepository:\n * - enqueue(job)\n * - list()\n * - listByDocument(documentId)\n * - listByStatus(status)\n * - getById(id)\n * - updateStatus(jobId, status)"
    },
    "sqliteCreate": {
      "title": "SQLite · INSERT dokumentu",
      "path": "packages/platform/src/repositories/sqliteRepositories.js",
      "start": 118,
      "end": 140,
      "code": "  async create(document) {\n    this.database\n      .prepare(\n        `INSERT INTO documents\n           (id, workspace_id, title, status, tags, created_at, updated_at,\n            file_name, mime_type, size, file_stored_at)\n         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`\n      )\n      .run(\n        document.id,\n        document.workspaceId,\n        document.title,\n        document.status,\n        JSON.stringify(document.tags),\n        document.createdAt,\n        document.updatedAt,\n        document.fileName ?? null,\n        document.mimeType ?? null,\n        document.size ?? null,\n        document.fileStoredAt ?? null\n      );\n    return document;\n  }"
    },
    "sqliteRead": {
      "title": "SQLite · SELECT dokumentu",
      "path": "packages/platform/src/repositories/sqliteRepositories.js",
      "start": 104,
      "end": 116,
      "code": "  async getById(id) {\n    const row = this.database\n      .prepare(\n        `SELECT id, workspace_id AS workspaceId, title, status, tags,\n                created_at AS createdAt, updated_at AS updatedAt,\n                file_name AS fileName, mime_type AS mimeType, size,\n                file_stored_at AS fileStoredAt\n         FROM documents\n         WHERE id = ?`\n      )\n      .get(id);\n    return row ? mapDocumentRow(row) : null;\n  }"
    },
    "memoryCreate": {
      "title": "JS · zapis w pamięci",
      "path": "packages/platform/src/repositories/inMemoryRepositories.js",
      "start": 32,
      "end": 54,
      "code": "export class InMemoryDocumentRepository {\n  #documents = new Map();\n\n  async listByWorkspace(workspaceId) {\n    return [...this.#documents.values()].filter(\n      (document) => document.workspaceId === workspaceId\n    );\n  }\n\n  async getById(id) {\n    return this.#documents.get(id) ?? null;\n  }\n\n  async create(document) {\n    this.#documents.set(document.id, document);\n    return document;\n  }\n\n  async update(document) {\n    if (!this.#documents.has(document.id)) {\n      throw new NotFoundError(`Document '${document.id}' was not found.`);\n    }\n    this.#documents.set(document.id, document);"
    },
    "composition": {
      "title": "Wstrzyknięcie repozytoriów",
      "path": "packages/platform/src/createPlatform.js",
      "start": 39,
      "end": 67,
      "code": "export function createSqlitePlatform({ databasePath } = {}) {\n  if (!databasePath) {\n    throw new Error(\"databasePath is required for SQLite platform storage.\");\n  }\n\n  const database = openSqliteDatabase(databasePath);\n  const repositories = createSqliteRepositories(database);\n  const workerQueue = new InMemoryWorkerQueue();\n\n  return {\n    database,\n    repositories,\n    workerQueue,\n    workers: {\n      jobs: new JobWorker({\n        jobs: repositories.jobs\n      })\n    },\n    close() {\n      database.close();\n    },\n    services: {\n      documents: new DocumentService({\n        ...repositories,\n        workerQueue\n      })\n    }\n  };\n}"
    },
    "worker": {
      "title": "Worker Node · domyślne handlery",
      "path": "packages/platform/src/workers/jobWorker.js",
      "start": 1,
      "end": 15,
      "code": "export class JobWorker {\n  #timer = null;\n  #running = false;\n\n  constructor({ jobs, handlers = {}, pollIntervalMs = 1000 }) {\n    this.jobs = jobs;\n    this.handlers = {\n      \"extract-text\": async () => {},\n      thumbnail: async () => {},\n      summarize: async () => {},\n      \"index-search\": async () => {},\n      ...handlers\n    };\n    this.pollIntervalMs = pollIntervalMs;\n  }"
    },
    "springCreate": {
      "title": "PlatformStore.createDocument",
      "path": "apps/backends/spring/src/main/java/com/dzone/platform/PlatformStore.java",
      "start": 58,
      "end": 79,
      "code": "  public Document createDocument(CreateDocumentInput input) {\n    String workspaceId = requireText(input == null ? null : input.workspaceId(), \"Workspace id\");\n    getWorkspace(workspaceId);\n    String status = input.status() == null ? \"draft\" : input.status();\n    validateStatus(status);\n    Instant now = Instant.now();\n    Document document = new Document(\n      createId(\"document\"),\n      workspaceId,\n      requireText(input.title(), \"Document title\"),\n      status,\n      normalizeTags(input.tags()),\n      now,\n      now,\n      null,\n      null,\n      null,\n      null\n    );\n    documents.put(document.id(), document);\n    return document;\n  }"
    },
    "springUpdate": {
      "title": "PlatformStore.updateDocument",
      "path": "apps/backends/spring/src/main/java/com/dzone/platform/PlatformStore.java",
      "start": 89,
      "end": 109,
      "code": "  public Document updateDocument(String id, UpdateDocumentInput input) {\n    Document existing = getDocument(id);\n    UpdateDocumentInput update = input == null ? new UpdateDocumentInput(null, null, null) : input;\n    String status = update.status() == null ? existing.status() : update.status();\n    validateStatus(status);\n    Document updated = new Document(\n      existing.id(),\n      existing.workspaceId(),\n      update.title() == null ? existing.title() : requireText(update.title(), \"Document title\"),\n      status,\n      update.tags() == null ? existing.tags() : normalizeTags(update.tags()),\n      existing.createdAt(),\n      Instant.now(),\n      existing.fileName(),\n      existing.mimeType(),\n      existing.size(),\n      existing.fileStoredAt()\n    );\n    documents.put(id, updated);\n    return updated;\n  }"
    },
    "springRead": {
      "title": "PlatformStore.getDocument",
      "path": "apps/backends/spring/src/main/java/com/dzone/platform/PlatformStore.java",
      "start": 81,
      "end": 87,
      "code": "  public Document getDocument(String id) {\n    Document document = documents.get(id);\n    if (document == null) {\n      throw new ApiException(HttpStatus.NOT_FOUND, \"Document '\" + id + \"' was not found.\");\n    }\n    return document;\n  }"
    },
    "springProcess": {
      "title": "PlatformStore.processDocument",
      "path": "apps/backends/spring/src/main/java/com/dzone/platform/PlatformStore.java",
      "start": 136,
      "end": 145,
      "code": "  public ProcessingJob processDocument(String documentId, String type) {\n    getDocument(documentId);\n    String jobType = type == null || type.isBlank() ? \"extract-text\" : type;\n    if (!JOB_TYPES.contains(jobType)) {\n      throw new ApiException(HttpStatus.BAD_REQUEST, \"Unsupported processing job type '\" + jobType + \"'.\");\n    }\n    ProcessingJob job = new ProcessingJob(createId(\"job\"), documentId, jobType, \"queued\", Instant.now());\n    jobs.put(job.id(), job);\n    return job;\n  }"
    },
    "springVerify": {
      "title": "PlatformStore.getJob",
      "path": "apps/backends/spring/src/main/java/com/dzone/platform/PlatformStore.java",
      "start": 157,
      "end": 163,
      "code": "  public ProcessingJob getJob(String id) {\n    ProcessingJob job = jobs.get(id);\n    if (job == null) {\n      throw new ApiException(HttpStatus.NOT_FOUND, \"Job '\" + id + \"' was not found.\");\n    }\n    return job;\n  }"
    },
    "springDelete": {
      "title": "PlatformStore.deleteDocument",
      "path": "apps/backends/spring/src/main/java/com/dzone/platform/PlatformStore.java",
      "start": 111,
      "end": 115,
      "code": "  public void deleteDocument(String id) {\n    getDocument(id);\n    documents.remove(id);\n    jobs.entrySet().removeIf(entry -> entry.getValue().documentId().equals(id));\n  }"
    },
    "springHttp": {
      "title": "Spring MVC · trasy dokumentów",
      "path": "apps/backends/spring/src/main/java/com/dzone/platform/PlatformController.java",
      "start": 66,
      "end": 90,
      "code": "  @GetMapping(\"/documents\")\n  List<Document> listDocuments(@RequestParam String workspaceId) {\n    return store.listDocuments(workspaceId);\n  }\n\n  @PostMapping(\"/documents\")\n  ResponseEntity<Document> createDocument(@RequestBody CreateDocumentInput input) {\n    return ResponseEntity.status(HttpStatus.CREATED).body(store.createDocument(input));\n  }\n\n  @GetMapping(\"/documents/{id}\")\n  Document getDocument(@PathVariable String id) {\n    return store.getDocument(id);\n  }\n\n  @PutMapping(\"/documents/{id}\")\n  Document updateDocument(@PathVariable String id, @RequestBody UpdateDocumentInput input) {\n    return store.updateDocument(id, input);\n  }\n\n  @DeleteMapping(\"/documents/{id}\")\n  ResponseEntity<Void> deleteDocument(@PathVariable String id) {\n    store.deleteDocument(id);\n    return ResponseEntity.noContent().build();\n  }"
    },
    "springJobHttp": {
      "title": "Spring MVC · proces i zadania",
      "path": "apps/backends/spring/src/main/java/com/dzone/platform/PlatformController.java",
      "start": 111,
      "end": 128,
      "code": "  @PostMapping(\"/documents/{id}/process\")\n  ResponseEntity<ProcessingJob> processDocument(\n    @PathVariable String id,\n    @RequestBody(required = false) ProcessDocumentInput input\n  ) {\n    String type = input == null ? null : input.type();\n    return ResponseEntity.status(HttpStatus.ACCEPTED).body(store.processDocument(id, type));\n  }\n\n  @GetMapping(\"/jobs\")\n  List<ProcessingJob> listJobs(@RequestParam(required = false) String documentId) {\n    return store.listJobs(documentId);\n  }\n\n  @GetMapping(\"/jobs/{id}\")\n  ProcessingJob getJob(@PathVariable String id) {\n    return store.getJob(id);\n  }"
    },
    "aspnetCreate": {
      "title": "PlatformStore.CreateDocument",
      "path": "apps/backends/aspnet-core/Program.cs",
      "start": 251,
      "end": 269,
      "code": "    public Document CreateDocument(CreateDocumentInput input)\n    {\n        var workspaceId = PlatformText.Require(input.WorkspaceId, \"Workspace id\");\n        GetWorkspace(workspaceId);\n        var status = string.IsNullOrWhiteSpace(input.Status) ? \"draft\" : input.Status;\n        ValidateStatus(status);\n        var now = DateTimeOffset.UtcNow;\n        var document = new Document(\n            PlatformText.CreateId(\"document\"),\n            workspaceId,\n            PlatformText.Require(input.Title, \"Document title\"),\n            status,\n            NormalizeTags(input.Tags),\n            now,\n            now\n        );\n        documents[document.Id] = document;\n        return document;\n    }"
    },
    "aspnetUpdate": {
      "title": "PlatformStore.UpdateDocument",
      "path": "apps/backends/aspnet-core/Program.cs",
      "start": 280,
      "end": 294,
      "code": "    public Document UpdateDocument(string id, UpdateDocumentInput input)\n    {\n        var existing = GetDocument(id);\n        var status = string.IsNullOrWhiteSpace(input.Status) ? existing.Status : input.Status;\n        ValidateStatus(status);\n        var updated = existing with\n        {\n            Title = input.Title is null ? existing.Title : PlatformText.Require(input.Title, \"Document title\"),\n            Status = status,\n            Tags = input.Tags is null ? existing.Tags : NormalizeTags(input.Tags),\n            UpdatedAt = DateTimeOffset.UtcNow\n        };\n        documents[id] = updated;\n        return updated;\n    }"
    },
    "aspnetRead": {
      "title": "PlatformStore.GetDocument",
      "path": "apps/backends/aspnet-core/Program.cs",
      "start": 271,
      "end": 278,
      "code": "    public Document GetDocument(string id)\n    {\n        if (!documents.TryGetValue(id, out var document))\n        {\n            throw new ApiException(StatusCodes.Status404NotFound, $\"Document '{id}' was not found.\");\n        }\n        return document;\n    }"
    },
    "aspnetProcess": {
      "title": "PlatformStore.ProcessDocument",
      "path": "apps/backends/aspnet-core/Program.cs",
      "start": 321,
      "end": 332,
      "code": "    public ProcessingJob ProcessDocument(string documentId, string? type)\n    {\n        GetDocument(documentId);\n        var jobType = string.IsNullOrWhiteSpace(type) ? \"extract-text\" : type;\n        if (!JobTypes.Contains(jobType))\n        {\n            throw new ApiException(StatusCodes.Status400BadRequest, $\"Unsupported processing job type '{jobType}'.\");\n        }\n        var job = new ProcessingJob(PlatformText.CreateId(\"job\"), documentId, jobType, \"queued\", DateTimeOffset.UtcNow);\n        jobs[job.Id] = job;\n        return job;\n    }"
    },
    "aspnetVerify": {
      "title": "PlatformStore.GetJob",
      "path": "apps/backends/aspnet-core/Program.cs",
      "start": 345,
      "end": 352,
      "code": "    public ProcessingJob GetJob(string id)\n    {\n        if (!jobs.TryGetValue(id, out var job))\n        {\n            throw new ApiException(StatusCodes.Status404NotFound, $\"Job '{id}' was not found.\");\n        }\n        return job;\n    }"
    },
    "aspnetDelete": {
      "title": "PlatformStore.DeleteDocument",
      "path": "apps/backends/aspnet-core/Program.cs",
      "start": 296,
      "end": 304,
      "code": "    public void DeleteDocument(string id)\n    {\n        GetDocument(id);\n        documents.TryRemove(id, out _);\n        foreach (var job in jobs.Values.Where(job => job.DocumentId == id))\n        {\n            jobs.TryRemove(job.Id, out _);\n        }\n    }"
    },
    "aspnetHttp": {
      "title": "Minimal API · trasy dokumentów",
      "path": "apps/backends/aspnet-core/Program.cs",
      "start": 64,
      "end": 74,
      "code": "app.MapGet(\"/documents\", (string workspaceId, PlatformStore store) => store.ListDocuments(workspaceId));\napp.MapPost(\"/documents\", (CreateDocumentInput input, PlatformStore store) =>\n    Results.Created(\"/documents\", store.CreateDocument(input)));\napp.MapGet(\"/documents/{id}\", (string id, PlatformStore store) => store.GetDocument(id));\napp.MapPut(\"/documents/{id}\", (string id, UpdateDocumentInput input, PlatformStore store) =>\n    store.UpdateDocument(id, input));\napp.MapDelete(\"/documents/{id}\", (string id, PlatformStore store) =>\n{\n    store.DeleteDocument(id);\n    return Results.NoContent();\n});"
    },
    "aspnetJobHttp": {
      "title": "Minimal API · proces i zadania",
      "path": "apps/backends/aspnet-core/Program.cs",
      "start": 104,
      "end": 108,
      "code": "app.MapPost(\"/documents/{id}/process\", (string id, ProcessDocumentInput? input, PlatformStore store) =>\n    Results.Accepted(value: store.ProcessDocument(id, input?.Type)));\n\napp.MapGet(\"/jobs\", (string? documentId, PlatformStore store) => store.ListJobs(documentId));\napp.MapGet(\"/jobs/{id}\", (string id, PlatformStore store) => store.GetJob(id));"
    },
    "pythonCreate": {
      "title": "Store.create_document",
      "path": "apps/backends/python/app.py",
      "start": 64,
      "end": 82,
      "code": "    def create_document(self, payload: dict) -> dict:\n        workspace_id = require_text(payload.get(\"workspaceId\"), \"Workspace id\")\n        self.get_workspace(workspace_id)\n        title = require_text(payload.get(\"title\"), \"Document title\")\n        status = payload.get(\"status\", \"draft\")\n        validate_status(status)\n        timestamp = now_iso()\n        document = {\n            \"id\": create_id(\"document\"),\n            \"workspaceId\": workspace_id,\n            \"title\": title,\n            \"status\": status,\n            \"tags\": normalize_tags(payload.get(\"tags\", [])),\n            \"createdAt\": timestamp,\n            \"updatedAt\": timestamp,\n        }\n        with self.lock:\n            self.documents[document[\"id\"]] = document\n        return document"
    },
    "pythonUpdate": {
      "title": "Store.update_document",
      "path": "apps/backends/python/app.py",
      "start": 101,
      "end": 113,
      "code": "    def update_document(self, document_id: str, payload: dict) -> dict:\n        existing = dict(self.get_document(document_id))\n        status = payload.get(\"status\", existing[\"status\"])\n        validate_status(status)\n        if \"title\" in payload:\n            existing[\"title\"] = require_text(payload[\"title\"], \"Document title\")\n        if \"tags\" in payload:\n            existing[\"tags\"] = normalize_tags(payload[\"tags\"])\n        existing[\"status\"] = status\n        existing[\"updatedAt\"] = next_timestamp_after(existing[\"updatedAt\"])\n        with self.lock:\n            self.documents[document_id] = existing\n        return existing"
    },
    "pythonRead": {
      "title": "Store.get_document",
      "path": "apps/backends/python/app.py",
      "start": 94,
      "end": 99,
      "code": "    def get_document(self, document_id: str) -> dict:\n        with self.lock:\n            document = self.documents.get(document_id)\n        if not document:\n            raise ApiError(404, f\"Document '{document_id}' was not found.\")\n        return document"
    },
    "pythonProcess": {
      "title": "Store.enqueue_job",
      "path": "apps/backends/python/app.py",
      "start": 145,
      "end": 158,
      "code": "    def enqueue_job(self, document_id: str, job_type: str = \"extract-text\") -> dict:\n        self.get_document(document_id)\n        if job_type not in JOB_TYPES:\n            raise ApiError(400, f\"Unsupported processing job type '{job_type}'.\")\n        job = {\n            \"id\": create_id(\"job\"),\n            \"documentId\": document_id,\n            \"type\": job_type,\n            \"status\": \"queued\",\n            \"createdAt\": now_iso(),\n        }\n        with self.lock:\n            self.jobs[job[\"id\"]] = job\n        return job"
    },
    "pythonVerify": {
      "title": "Store.get_job",
      "path": "apps/backends/python/app.py",
      "start": 171,
      "end": 177,
      "code": "    def get_job(self, job_id: str) -> dict:\n        with self.lock:\n            job = self.jobs.get(job_id)\n        if not job:\n            raise ApiError(404, f\"Job '{job_id}' was not found.\")\n        return job\n"
    },
    "pythonDelete": {
      "title": "Store.delete_document",
      "path": "apps/backends/python/app.py",
      "start": 115,
      "end": 123,
      "code": "    def delete_document(self, document_id: str) -> None:\n        self.get_document(document_id)\n        with self.lock:\n            self.documents.pop(document_id, None)\n            self.jobs = {\n                job_id: job\n                for job_id, job in self.jobs.items()\n                if job[\"documentId\"] != document_id\n            }"
    },
    "pythonHttp": {
      "title": "HTTP · lista i utworzenie",
      "path": "apps/backends/python/app.py",
      "start": 271,
      "end": 276,
      "code": "            if method == \"GET\" and path == \"/documents\":\n                workspace_id = first_query_value(query, \"workspaceId\")\n                return self.send_json(200, self.store.list_documents(workspace_id))\n\n            if method == \"POST\" and path == \"/documents\":\n                return self.send_json(201, self.store.create_document(self.read_json()))"
    },
    "pythonDocHttp": {
      "title": "HTTP · odczyt, zmiana, usunięcie",
      "path": "apps/backends/python/app.py",
      "start": 296,
      "end": 308,
      "code": "            document_match = re.fullmatch(r\"/documents/([^/]+)\", path)\n            if document_match:\n                document_id = unquote(document_match.group(1))\n                if method == \"GET\":\n                    return self.send_json(200, self.store.get_document(document_id))\n                if method == \"PUT\":\n                    return self.send_json(200, self.store.update_document(document_id, self.read_json()))\n                if method == \"DELETE\":\n                    self.store.delete_document(document_id)\n                    self.send_response(204)\n                    self.send_cors_headers()\n                    self.end_headers()\n                    return"
    },
    "pythonJobHttp": {
      "title": "HTTP · ścieżka przetwarzania",
      "path": "apps/backends/python/app.py",
      "start": 287,
      "end": 294,
      "code": "            process_match = re.fullmatch(r\"/documents/([^/]+)/process\", path)\n            if method == \"POST\" and process_match:\n                payload = self.read_json(default={})\n                job = self.store.enqueue_job(\n                    unquote(process_match.group(1)),\n                    payload.get(\"type\", \"extract-text\"),\n                )\n                return self.send_json(202, job)"
    },
    "pythonVerifyHttp": {
      "title": "HTTP · odczyt zadania",
      "path": "apps/backends/python/app.py",
      "start": 310,
      "end": 315,
      "code": "            if method == \"GET\" and path == \"/jobs\":\n                return self.send_json(200, self.store.list_jobs(first_query_value(query, \"documentId\", required=False)))\n\n            job_match = re.fullmatch(r\"/jobs/([^/]+)\", path)\n            if method == \"GET\" and job_match:\n                return self.send_json(200, self.store.get_job(unquote(job_match.group(1))))"
    },
    "labCreate": {
      "title": "Lab · utworzenie szkicu",
      "path": "apps/hosts/admin/public/runtimeExperimentCore.js",
      "start": 145,
      "end": 159,
      "code": "    const tag = safeRunId(newId());\n    const title = `Runtime Lab ${tag}`;\n    const updatedTitle = `Runtime Lab verified ${tag}`;\n    const created = await step(\"Create document\", \"POST /documents\", async () => {\n      const result = await api.createDocument({\n        workspaceId: workspace.id, title, status: \"draft\", tags: [\"runtime-lab\", \"contract-test\"]\n      });\n      requireCondition(typeof result?.id === \"string\" && result.workspaceId === workspace.id,\n        \"Created document ID/workspace mismatch.\");\n      requireCondition(result.title === title && result.status === \"draft\",\n        \"Created document differs from the request.\");\n      return result;\n    });\n    documentId = created.id;\n    evidence.documentId = documentId;"
    },
    "labUpdate": {
      "title": "Lab · zmiana tytułu, statusu i tagów",
      "path": "apps/hosts/admin/public/runtimeExperimentCore.js",
      "start": 161,
      "end": 168,
      "code": "    await step(\"Update document\", `PUT /documents/${documentId}`, async () => {\n      const updated = await api.updateDocument(documentId, {\n        title: updatedTitle, status: \"review\", tags: [\"runtime-lab\", \"verified\"]\n      });\n      requireCondition(updated?.id === documentId && updated.title === updatedTitle &&\n        updated.status === \"review\", \"Document update contract mismatch.\");\n      return \"Title and review status returned correctly\";\n    });"
    },
    "labRead": {
      "title": "Lab · odczyt dwoma klientami",
      "path": "apps/hosts/admin/public/runtimeExperimentCore.js",
      "start": 170,
      "end": 186,
      "code": "    await step(\"Read persisted document\", `GET /documents/${documentId}`, async () => {\n      const stored = await api.getDocument(documentId);\n      requireCondition(stored?.id === documentId && stored.title === updatedTitle &&\n        stored.status === \"review\", \"Document readback mismatch.\");\n      requireCondition(Array.isArray(stored.tags) && stored.tags.includes(\"verified\"),\n        \"Updated tags not visible.\");\n      return \"Updated title, status and tags read back\";\n    });\n\n    await step(\"Read through second API client\", \"GET /documents?workspaceId=…\", async () => {\n      const listed = await secondClient.listDocuments(workspace.id);\n      requireCondition(Array.isArray(listed), \"Expected a document collection.\");\n      const observed = listed.find((item) => item.id === documentId);\n      requireCondition(observed?.title === updatedTitle && observed.status === \"review\",\n        \"Second client does not see the update.\");\n      return \"Second API client observes the same document\";\n    });"
    },
    "labProcess": {
      "title": "Lab · wysłanie zadania",
      "path": "apps/hosts/admin/public/runtimeExperimentCore.js",
      "start": 188,
      "end": 195,
      "code": "    const job = await step(\"Queue processing job\", `POST /documents/${documentId}/process`, async () => {\n      const queued = await api.processDocument(documentId, { type: \"extract-text\" });\n      requireCondition(typeof queued?.id === \"string\" && queued.documentId === documentId,\n        \"Job is not linked to the document.\");\n      requireCondition(queued.type === \"extract-text\", \"Job type does not match.\");\n      return queued;\n    });\n    evidence.jobId = job.id;"
    },
    "labVerify": {
      "title": "Lab · sprawdzenie zadania",
      "path": "apps/hosts/admin/public/runtimeExperimentCore.js",
      "start": 197,
      "end": 203,
      "code": "    await step(\"Read processing job\", `GET /jobs/${job.id}`, async () => {\n      const observed = await api.getJob(job.id);\n      requireCondition(observed?.id === job.id && observed.documentId === documentId,\n        \"Job readback mismatch.\");\n      requireCondition(typeof observed.status === \"string\", \"Job status is missing.\");\n      return `Job accepted; observed status: ${observed.status} (completion not required)`;\n    });"
    },
    "labDelete": {
      "title": "Lab · sprzątanie i weryfikacja",
      "path": "apps/hosts/admin/public/runtimeExperimentCore.js",
      "start": 208,
      "end": 224,
      "code": "  } finally {\n    if (documentId) {\n      try {\n        await step(\"Delete experiment document\", `DELETE /documents/${documentId}`, async () => {\n          await api.deleteDocument(documentId);\n          return \"Document deletion requested\";\n        });\n        await step(\"Verify document deleted\", \"GET /documents?workspaceId=…\", async () => {\n          const remaining = await api.listDocuments(evidence.workspaceId);\n          requireCondition(Array.isArray(remaining) && !remaining.some((item) => item.id === documentId),\n            \"Document still exists after deletion.\");\n          return \"Experiment document no longer listed\";\n        });\n        evidence.cleanup = \"passed\";\n      } catch {\n        evidence.cleanup = \"failed\";\n      }"
    },
    "labTargets": {
      "title": "Lab · adresy runtime’ów",
      "path": "apps/hosts/admin/public/runtimeExperimentCore.js",
      "start": 1,
      "end": 11,
      "code": "// Contract-oriented experiments. No runtime install/launch endpoints are used here.\n// Every target is explicitly pinned to a local backend. The same scenario is\n// executed independently in each backend's own repository.\nexport const EXPERIMENT_BACKENDS = Object.freeze([\n  Object.freeze({ key: \"node\", name: \"Node.js\", runtime: \"node\", baseUrl: \"http://127.0.0.1:3000\" }),\n  Object.freeze({ key: \"spring\", name: \"Spring Boot\", runtime: \"spring-boot\", baseUrl: \"http://127.0.0.1:3200\" }),\n  Object.freeze({ key: \"aspnet\", name: \"ASP.NET Core\", runtime: \"aspnet-core\", baseUrl: \"http://127.0.0.1:3300\" }),\n  Object.freeze({ key: \"python\", name: \"Python\", runtime: \"python\", baseUrl: \"http://127.0.0.1:3100\" })\n]);\n\nexport const EXPERIMENT_WORKSPACE = \"DZONE Runtime Experiment Lab\";"
    },
    "domainNode": {
      "title": "Domain states",
      "path": "packages/platform/src/domain.js",
      "start": 1,
      "end": 22,
      "code": "export const DOCUMENT_STATUSES = Object.freeze([\n  \"draft\",\n  \"review\",\n  \"approved\",\n  \"archived\"\n]);\n\nexport const PROCESSING_JOB_TYPES = Object.freeze([\n  \"extract-text\",\n  \"thumbnail\",\n  \"summarize\",\n  \"index-search\"\n]);\n\nexport const PROCESSING_JOB_STATUSES = Object.freeze([\n  \"queued\",\n  \"running\",\n  \"completed\",\n  \"failed\"\n]);\n\nexport function createId(prefix) {"
    },
    "openapiContract": {
      "title": "OpenAPI 3.1 contract",
      "path": "contracts/openapi.yaml",
      "start": 1,
      "end": 49,
      "code": "openapi: 3.1.0\ninfo:\n  title: DZONE Shared Platform API\n  version: 0.1.0\n  description: Runtime-independent contract for workspaces, documents, and processing jobs.\nservers:\n  - url: http://localhost:3000\npaths:\n  /health:\n    get:\n      operationId: getHealth\n      responses:\n        \"200\":\n          description: Service health.\n          content:\n            application/json:\n              schema:\n                $ref: \"#/components/schemas/Health\"\n  /runtime/hosts/electron/open:\n    post:\n      operationId: launchElectronHost\n      responses:\n        \"202\":\n          description: Electron host launch requested.\n          content:\n            application/json:\n              schema:\n                $ref: \"#/components/schemas/RuntimeHostLaunchResult\"\n  /runtime/hosts/electron/close:\n    post:\n      operationId: closeElectronHost\n      responses:\n        \"202\":\n          description: Electron host close requested.\n          content:\n            application/json:\n              schema:\n                $ref: \"#/components/schemas/RuntimeHostLaunchResult\"\n  /runtime/hosts/dotnet-desktop/open:\n    post:\n      operationId: launchDotnetDesktopHost\n      responses:\n        \"202\":\n          description: .NET Desktop host launch requested.\n          content:\n            application/json:\n              schema:\n                $ref: \"#/components/schemas/RuntimeHostLaunchResult\"\n  /runtime/hosts/dotnet-desktop/close:"
    },
    "nodeService": {
      "title": "Node DocumentService update",
      "path": "packages/platform/src/services/documentService.js",
      "start": 73,
      "end": 94,
      "code": "  }\n\n  async updateDocument(id, input) {\n    const existing = await this.getDocument(id);\n    const nextStatus = input.status ?? existing.status;\n    validateDocumentStatus(nextStatus);\n\n    const updatedAt = nextTimestampAfter(existing.updatedAt);\n    const updated = {\n      ...existing,\n      title:\n        input.title === undefined\n          ? existing.title\n          : requireText(input.title, \"Document title\"),\n      status: nextStatus,\n      tags: input.tags === undefined ? existing.tags : normalizeTags(input.tags),\n      updatedAt\n    };\n\n    return this.documents.update(updated);\n  }\n"
    },
    "nodeComposition": {
      "title": "Node composition and repository injection",
      "path": "packages/platform/src/createPlatform.js",
      "start": 1,
      "end": 59,
      "code": "import {\n  InMemoryDocumentRepository,\n  InMemoryJobRepository,\n  InMemoryWorkspaceRepository\n} from \"./repositories/inMemoryRepositories.js\";\nimport {\n  createSqliteRepositories,\n  openSqliteDatabase\n} from \"./repositories/sqliteRepositories.js\";\nimport { DocumentService } from \"./services/documentService.js\";\nimport { InMemoryWorkerQueue } from \"./workers/inMemoryWorkerQueue.js\";\nimport { JobWorker } from \"./workers/jobWorker.js\";\n\nexport function createPlatform() {\n  const repositories = {\n    workspaces: new InMemoryWorkspaceRepository(),\n    documents: new InMemoryDocumentRepository(),\n    jobs: new InMemoryJobRepository()\n  };\n  const workerQueue = new InMemoryWorkerQueue();\n\n  return {\n    repositories,\n    workerQueue,\n    workers: {\n      jobs: new JobWorker({\n        jobs: repositories.jobs\n      })\n    },\n    services: {\n      documents: new DocumentService({\n        ...repositories,\n        workerQueue\n      })\n    }\n  };\n}\n\nexport function createSqlitePlatform({ databasePath } = {}) {\n  if (!databasePath) {\n    throw new Error(\"databasePath is required for SQLite platform storage.\");\n  }\n\n  const database = openSqliteDatabase(databasePath);\n  const repositories = createSqliteRepositories(database);\n  const workerQueue = new InMemoryWorkerQueue();\n\n  return {\n    database,\n    repositories,\n    workerQueue,\n    workers: {\n      jobs: new JobWorker({\n        jobs: repositories.jobs\n      })\n    },\n    close() {\n      database.close();\n    },"
    },
    "nodeSqlite": {
      "title": "Node SQLite repository",
      "path": "packages/platform/src/repositories/sqliteRepositories.js",
      "start": 1,
      "end": 36,
      "code": "import { mkdirSync } from \"node:fs\";\nimport { dirname } from \"node:path\";\nimport { DatabaseSync } from \"node:sqlite\";\nimport { NotFoundError } from \"../errors.js\";\n\nexport function openSqliteDatabase(databasePath) {\n  mkdirSync(dirname(databasePath), { recursive: true });\n  const database = new DatabaseSync(databasePath);\n  database.exec(\"PRAGMA foreign_keys = ON\");\n  database.exec(\"PRAGMA busy_timeout = 10000\");\n  // Use SQLite rollback journal for this small local multi-process experiment;\n  // no WAL dependency on runtime-bundled SQLite versions or network filesystems.\n  database.exec(\"PRAGMA journal_mode = DELETE\");\n  migrate(database);\n  return database;\n}\n\nexport function createSqliteRepositories(database) {\n  return {\n    workspaces: new SqliteWorkspaceRepository(database),\n    documents: new SqliteDocumentRepository(database),\n    jobs: new SqliteJobRepository(database)\n  };\n}\n\nclass SqliteWorkspaceRepository {\n  constructor(database) {\n    this.database = database;\n  }\n\n  async list() {\n    return this.database\n      .prepare(\n        `SELECT id, name, description, created_at AS createdAt\n         FROM workspaces\n         ORDER BY created_at ASC`"
    },
    "nodeRuntime": {
      "title": "Node backend storage configuration",
      "path": "apps/backends/node/src/index.js",
      "start": 1,
      "end": 48,
      "code": "import { join } from \"node:path\";\nimport { fileURLToPath } from \"node:url\";\nimport { writeFile } from \"node:fs/promises\";\nimport { createServer } from \"./server.js\";\nimport { createSqlitePlatform } from \"../../../../packages/platform/src/index.js\";\n\nconst repoRoot = fileURLToPath(new URL(\"../../../../\", import.meta.url));\nconst port = Number.parseInt(process.env.PORT ?? \"3400\", 10);\n// Keep the installer-capable admin runtime local by default.\nconst host = process.env.DZONE_HOST ?? \"127.0.0.1\";\nconst storageMode = process.env.DZONE_STORAGE_MODE ?? \"shared\";\nif (![\"independent\", \"shared\"].includes(storageMode)) {\n  throw new Error(\"DZONE_STORAGE_MODE must be 'independent' or 'shared'.\");\n}\nconst databasePath = storageMode === \"shared\"\n  ? (process.env.DZONE_SHARED_SQLITE_PATH ?? join(repoRoot, \"data\", \"platform.sqlite\"))\n  : (process.env.DZONE_DATABASE_PATH ?? join(repoRoot, \"data\", \"isolated-node.sqlite\"));\nconst platform = createSqlitePlatform({ databasePath });\nconst managed = process.env.DZONE_ADMIN_MANAGED === \"1\";\nconst configPath = process.env.DZONE_ADMIN_CONFIG_PATH;\nconst server = createServer(platform, {\n  getStorageMode: () => ({\n    mode: storageMode,\n    managed,\n    databasePath,\n    workers: storageMode === \"shared\" ? \"paused\" : \"running\"\n  }),\n  updateStorageMode: async (requested) => {\n    if (!managed || !configPath) {\n      return { changed: false, error: \"Start Central Admin using npm run start:admin to change storage mode in the UI.\" };\n    }\n    if (requested === storageMode) return { changed: false, mode: storageMode };\n    // Persist only the two supported modes; the supervisor supplies a fixed local file.\n    await writeFile(configPath, JSON.stringify({ mode: requested }, null, 2) + \"\\n\", \"utf8\");\n    // Respond to the authenticated UI request before restarting.\n    setTimeout(() => {\n      if (workerEnabled) platform.workers.jobs.stop();\n      server.close(() => {\n        platform.close();\n        process.exit(76);\n      });\n    }, 350);\n    return { changed: true, mode: requested, restarting: true };\n  }\n});\n// Shared mode is intentionally a single-writer document interoperability demo.\n// Do not auto-consume cross-runtime jobs until an atomic job-claim protocol exists.\nconst workerEnabled = storageMode !== \"shared\";"
    },
    "clientApi": {
      "title": "Shared browser API client",
      "path": "apps/hosts/shared/public/apiClient.js",
      "start": 57,
      "end": 115,
      "code": "    getStorageMode() {\n      return request(baseUrl, \"/runtime/storage-mode\");\n    },\n    configureStorageMode(input) {\n      return request(baseUrl, \"/runtime/storage-mode\", {\n        method: \"POST\",\n        body: input\n      });\n    },\n    launchPythonBackend() {\n      return request(baseUrl, \"/runtime/backends/python/open\", { method: \"POST\" });\n    },\n    closePythonBackend() {\n      return request(baseUrl, \"/runtime/backends/python/close\", { method: \"POST\" });\n    },\n\n    listWorkspaces() {\n      return request(baseUrl, \"/workspaces\");\n    },\n\n    createWorkspace(input) {\n      return request(baseUrl, \"/workspaces\", {\n        method: \"POST\",\n        body: input\n      });\n    },\n\n    getWorkspace(id) {\n      return request(baseUrl, `/workspaces/${encodeId(id)}`);\n    },\n\n    listDocuments(workspaceId) {\n      return request(baseUrl, `/documents?workspaceId=${encodeId(workspaceId)}`);\n    },\n\n    createDocument(input) {\n      return request(baseUrl, \"/documents\", {\n        method: \"POST\",\n        body: input\n      });\n    },\n\n    getDocument(id) {\n      return request(baseUrl, `/documents/${encodeId(id)}`);\n    },\n\n    updateDocument(id, input) {\n      return request(baseUrl, `/documents/${encodeId(id)}`, {\n        method: \"PUT\",\n        body: input\n      });\n    },\n\n    deleteDocument(id) {\n      return request(baseUrl, `/documents/${encodeId(id)}`, {\n        method: \"DELETE\"\n      });\n    },\n"
    },
    "nodeHttp": {
      "title": "Node HTTP adapter",
      "path": "apps/backends/node/src/server.js",
      "start": 1,
      "end": 48,
      "code": "import { createServer as createHttpServer } from \"node:http\";\nimport { spawn } from \"node:child_process\";\nimport { createLocalManagementSecurity } from \"./localManagementSecurity.js\";\nimport { existsSync } from \"node:fs\";\nimport { appendFile, mkdir, readFile, writeFile } from \"node:fs/promises\";\nimport { dirname, extname, join, normalize } from \"node:path\";\nimport { fileURLToPath } from \"node:url\";\nimport { createPlatform, NotFoundError, ValidationError } from \"../../../../packages/platform/src/index.js\";\n\nconst adminPublicRoot = fileURLToPath(new URL(\"../../../hosts/admin/public\", import.meta.url));\nconst webPublicRoot = fileURLToPath(new URL(\"../../../hosts/web/public\", import.meta.url));\nconst sharedPublicRoot = fileURLToPath(new URL(\"../../../hosts/shared/public\", import.meta.url));\nconst electronHostRoot = fileURLToPath(new URL(\"../../../hosts/electron/\", import.meta.url));\nconst dotnetDesktopHostRoot = fileURLToPath(new URL(\"../../../hosts/dotnet-desktop/\", import.meta.url));\nconst mauiHostRoot = fileURLToPath(new URL(\"../../../hosts/maui/DzoneMauiHost/\", import.meta.url));\nconst aspNetCoreBackendRoot = fileURLToPath(new URL(\"../../aspnet-core/\", import.meta.url));\nconst repoRoot = fileURLToPath(new URL(\"../../../../\", import.meta.url));\nconst mauiInstallScript = fileURLToPath(new URL(\"../../../../scripts/install-maui-workload.ps1\", import.meta.url));\nconst springInstallScript = fileURLToPath(new URL(\"../../../../scripts/install-spring-tooling.ps1\", import.meta.url));\nconst pythonInstallScript = fileURLToPath(new URL(\"../../../../scripts/install-python-tooling.ps1\", import.meta.url));\nconst dotnetInstallScript = fileURLToPath(new URL(\"../../../../scripts/install-dotnet-tooling.ps1\", import.meta.url));\nconst electronDepsInstallScript = fileURLToPath(new URL(\"../../../../scripts/install-electron-deps.ps1\", import.meta.url));\nconst defaultMauiSetupLog = fileURLToPath(new URL(\"../../../../data/runtime/maui-setup.log\", import.meta.url));\nconst defaultSpringSetupLog = fileURLToPath(new URL(\"../../../../data/runtime/spring-setup.log\", import.meta.url));\nconst defaultPythonSetupLog = fileURLToPath(new URL(\"../../../../data/runtime/python-setup.log\", import.meta.url));\nconst defaultDotnetSetupLog = fileURLToPath(new URL(\"../../../../data/runtime/dotnet-setup.log\", import.meta.url));\nconst defaultElectronDepsSetupLog = fileURLToPath(new URL(\"../../../../data/runtime/electron-deps-setup.log\", import.meta.url));\nconst defaultFileStorageRoot = fileURLToPath(new URL(\"../../../../data/files/\", import.meta.url));\n\nexport function createServer(\n  platform = createPlatform(),\n  options = {}\n) {\n  const {\n    fileStorageRoot = defaultFileStorageRoot,\n    launchElectronHost,\n    closeElectronHost,\n    launchDotnetDesktopHost,\n    closeDotnetDesktopHost,\n    launchMauiHost,\n    closeMauiHost,\n    launchSpringBackend,\n    closeSpringBackend,\n    setupMauiHost,\n    getMauiSetupStatus,\n    setupSpringBackend,\n    getSpringSetupStatus,\n    launchAspNetCoreBackend,"
    },
    "springHttpCurrent": {
      "title": "Spring MVC document routes",
      "path": "apps/backends/spring/src/main/java/com/dzone/platform/PlatformController.java",
      "start": 66,
      "end": 95,
      "code": "  @GetMapping(\"/documents\")\n  List<Document> listDocuments(@RequestParam String workspaceId) {\n    return service.listDocuments(workspaceId);\n  }\n\n  @PostMapping(\"/documents\")\n  ResponseEntity<Document> createDocument(@RequestBody CreateDocumentInput input) {\n    return ResponseEntity.status(HttpStatus.CREATED).body(service.createDocument(input));\n  }\n\n  @GetMapping(\"/documents/{id}\")\n  Document getDocument(@PathVariable String id) {\n    return service.getDocument(id);\n  }\n\n  @PutMapping(\"/documents/{id}\")\n  Document updateDocument(@PathVariable String id, @RequestBody UpdateDocumentInput input) {\n    return service.updateDocument(id, input);\n  }\n\n  @DeleteMapping(\"/documents/{id}\")\n  ResponseEntity<Void> deleteDocument(@PathVariable String id) {\n    service.deleteDocument(id);\n    return ResponseEntity.noContent().build();\n  }\n\n  @PostMapping(value = \"/documents/{id}/file\", consumes = MediaType.ALL_VALUE)\n  ResponseEntity<UploadDocumentFileResult> uploadDocumentFile(\n    @PathVariable String id,\n    @RequestHeader(\"x-file-name\") String encodedFileName,"
    },
    "springServiceCurrent": {
      "title": "Spring DocumentService update",
      "path": "apps/backends/spring/src/main/java/com/dzone/platform/DocumentService.java",
      "start": 75,
      "end": 94,
      "code": "  public Document updateDocument(String id, UpdateDocumentInput input) {\n    Document existing = getDocument(id);\n    UpdateDocumentInput update = input == null ? new UpdateDocumentInput(null, null, null) : input;\n    String status = update.status() == null ? existing.status() : update.status();\n    validateStatus(status);\n    Document updated = new Document(\n      existing.id(), existing.workspaceId(),\n      update.title() == null ? existing.title() : requireText(update.title(), \"Document title\"),\n      status, update.tags() == null ? existing.tags() : normalizeTags(update.tags()),\n      existing.createdAt(), Instant.now(), existing.fileName(), existing.mimeType(),\n      existing.size(), existing.fileStoredAt()\n    );\n    return repository.saveDocument(updated);\n  }\n\n  public void deleteDocument(String id) {\n    getDocument(id);\n    repository.deleteDocument(id);\n  }\n"
    },
    "springSqlite": {
      "title": "Spring SQLite adapter",
      "path": "apps/backends/spring/src/main/java/com/dzone/platform/SqlitePlatformRepository.java",
      "start": 23,
      "end": 71,
      "code": "/** SQLite adapter that reads/writes Node's document schema; local disk only. */\n@Repository\n@ConditionalOnProperty(name = \"dzone.storage.mode\", havingValue = \"shared\")\npublic class SqlitePlatformRepository implements PlatformRepository {\n  private static final ObjectMapper JSON = new ObjectMapper();\n  private static final TypeReference<List<String>> STRING_LIST = new TypeReference<>() {};\n  private final Path path;\n\n  public SqlitePlatformRepository(@Value(\"${DZONE_SHARED_SQLITE_PATH:}\") String configuredName) {\n    try {\n      path = (configuredName.isBlank() ? findRepositoryRoot().resolve(\"data/platform.sqlite\")\n          : Path.of(configuredName)).toAbsolutePath().normalize();\n      Files.createDirectories(path.getParent());\n      for (String ddl : List.of(\n        \"CREATE TABLE IF NOT EXISTS workspaces(id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT, created_at TEXT NOT NULL)\",\n        \"CREATE TABLE IF NOT EXISTS documents(id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, title TEXT NOT NULL, status TEXT NOT NULL, tags TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, file_name TEXT, mime_type TEXT, size INTEGER, file_stored_at TEXT)\",\n        \"CREATE INDEX IF NOT EXISTS idx_documents_workspace ON documents(workspace_id)\",\n        \"CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE, type TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL)\",\n        \"CREATE INDEX IF NOT EXISTS idx_jobs_document ON jobs(document_id)\"\n      )) execute(ddl);\n      for (String column : List.of(\"file_name TEXT\", \"mime_type TEXT\", \"size INTEGER\", \"file_stored_at TEXT\")) {\n        String nameOnly = column.split(\" \")[0];\n        if (!columnExists(nameOnly)) execute(\"ALTER TABLE documents ADD COLUMN \" + column);\n      }\n    } catch (Exception error) {\n      throw new IllegalStateException(\"Cannot initialize local shared SQLite storage\", error);\n    }\n  }\n\n  private static Path findRepositoryRoot() {\n    Path candidate = Path.of(\"\").toAbsolutePath().normalize();\n    while (candidate != null) {\n      if (Files.isRegularFile(candidate.resolve(\"contracts/openapi.yaml\"))\n          && Files.isRegularFile(candidate.resolve(\"apps/backends/spring/pom.xml\"))) {\n        return candidate;\n      }\n      candidate = candidate.getParent();\n    }\n    throw new IllegalStateException(\"Cannot locate Shared Platform checkout; set DZONE_SHARED_SQLITE_PATH explicitly\");\n  }\n\n  private Connection connect() throws SQLException {\n    Connection connection = DriverManager.getConnection(\"jdbc:sqlite:\" + path);\n    try (Statement setup = connection.createStatement()) {\n      setup.execute(\"PRAGMA busy_timeout=10000\");\n      setup.execute(\"PRAGMA foreign_keys=ON\");\n\n    }\n    return connection;"
    },
    "aspnetHttpCurrent": {
      "title": "ASP.NET Core document routes",
      "path": "apps/backends/aspnet-core/Program.cs",
      "start": 72,
      "end": 93,
      "code": "\napp.MapGet(\"/workspaces\", (DocumentService service) => service.ListWorkspaces());\napp.MapPost(\"/workspaces\", (CreateWorkspaceInput input, DocumentService service) =>\n    Results.Created(\"/workspaces\", service.CreateWorkspace(input)));\napp.MapGet(\"/workspaces/{id}\", (string id, DocumentService service) => service.GetWorkspace(id));\n\napp.MapGet(\"/documents\", (string workspaceId, DocumentService service) => service.ListDocuments(workspaceId));\napp.MapPost(\"/documents\", (CreateDocumentInput input, DocumentService service) =>\n    Results.Created(\"/documents\", service.CreateDocument(input)));\napp.MapGet(\"/documents/{id}\", (string id, DocumentService service) => service.GetDocument(id));\napp.MapPut(\"/documents/{id}\", (string id, UpdateDocumentInput input, DocumentService service) =>\n    service.UpdateDocument(id, input));\napp.MapDelete(\"/documents/{id}\", (string id, DocumentService service) =>\n{\n    service.DeleteDocument(id);\n    return Results.NoContent();\n});\n\napp.MapPost(\"/documents/{id}/file\", async (string id, HttpRequest request, DocumentService service) =>\n{\n    var document = service.GetDocument(id);\n    using var memory = new MemoryStream();"
    },
    "aspnetServiceCurrent": {
      "title": "C# DocumentService update",
      "path": "apps/backends/aspnet-core/DocumentService.cs",
      "start": 44,
      "end": 68,
      "code": "        repository.FindDocument(id) ??\n        throw new ApiException(StatusCodes.Status404NotFound, $\"Document '{id}' was not found.\");\n\n    public Document UpdateDocument(string id, UpdateDocumentInput input)\n    {\n        var existing = GetDocument(id);\n        var status = string.IsNullOrWhiteSpace(input.Status) ? existing.Status : input.Status;\n        ValidateStatus(status);\n        var updated = existing with\n        {\n            Title = input.Title is null ? existing.Title : PlatformText.Require(input.Title, \"Document title\"),\n            Status = status,\n            Tags = input.Tags is null ? existing.Tags : NormalizeTags(input.Tags),\n            UpdatedAt = DateTimeOffset.UtcNow\n        };\n        return repository.SaveDocument(updated);\n    }\n\n    public void DeleteDocument(string id)\n    {\n        GetDocument(id);\n        repository.DeleteDocument(id);\n    }\n\n    public Document AttachDocumentFile(string id, string fileName, string mimeType, long size)"
    },
    "aspnetSqlite": {
      "title": "ASP.NET Core SQLite adapter",
      "path": "apps/backends/aspnet-core/SqlitePlatformRepository.cs",
      "start": 1,
      "end": 54,
      "code": "using System.Globalization;\nusing System.Text.Json;\nusing Microsoft.Data.Sqlite;\n\n/** One local SQLite file shared with Node, Spring Boot and Python.\n *  Existing IPlatformRepository + DocumentService are unchanged.\n */\nsealed class SqlitePlatformRepository : IPlatformRepository\n{\n    private readonly string connectionString;\n\n    public SqlitePlatformRepository(string databasePath)\n    {\n        var path = Path.GetFullPath(databasePath);\n        Directory.CreateDirectory(Path.GetDirectoryName(path)!);\n        connectionString = new SqliteConnectionStringBuilder\n        {\n            DataSource = path,\n            Mode = SqliteOpenMode.ReadWriteCreate,\n            DefaultTimeout = 10,\n            Pooling = false\n        }.ToString();\n\n        Execute(\"CREATE TABLE IF NOT EXISTS workspaces(id TEXT PRIMARY KEY, name TEXT NOT NULL, description TEXT, created_at TEXT NOT NULL)\");\n        Execute(\"CREATE TABLE IF NOT EXISTS documents(id TEXT PRIMARY KEY, workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE, title TEXT NOT NULL, status TEXT NOT NULL, tags TEXT NOT NULL, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, file_name TEXT, mime_type TEXT, size INTEGER, file_stored_at TEXT)\");\n        Execute(\"CREATE INDEX IF NOT EXISTS idx_documents_workspace ON documents(workspace_id)\");\n        Execute(\"CREATE TABLE IF NOT EXISTS jobs(id TEXT PRIMARY KEY, document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE, type TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL)\");\n        Execute(\"CREATE INDEX IF NOT EXISTS idx_jobs_document ON jobs(document_id)\");\n        foreach (var column in new[] { \"file_name TEXT\", \"mime_type TEXT\", \"size INTEGER\", \"file_stored_at TEXT\" })\n        {\n            var name = column.Split(' ')[0];\n            using var db = Open();\n            using var pragma = db.CreateCommand();\n            pragma.CommandText = \"PRAGMA table_info(documents)\";\n            using var reader = pragma.ExecuteReader();\n            var present = false;\n            while (reader.Read()) if (reader.GetString(1) == name) present = true;\n            reader.Close();\n            if (!present) Execute(\"ALTER TABLE documents ADD COLUMN \" + column);\n        }\n    }\n\n    private SqliteConnection Open()\n    {\n        var db = new SqliteConnection(connectionString);\n        db.Open();\n        using var pragmas = db.CreateCommand();\n        pragmas.CommandText = \"PRAGMA foreign_keys=ON; PRAGMA busy_timeout=10000;\";\n        pragmas.ExecuteNonQuery();\n        return db;\n    }\n\n    private static SqliteCommand Command(SqliteConnection db, string sql, params object?[] args)\n    {"
    },
    "pythonHttpCurrent": {
      "title": "Python HTTP document routes",
      "path": "apps/backends/python/app.py",
      "start": 64,
      "end": 111,
      "code": "        self.handle_request(\"GET\")\n\n    def do_POST(self) -> None:\n        self.handle_request(\"POST\")\n\n    def do_PUT(self) -> None:\n        self.handle_request(\"PUT\")\n\n    def do_DELETE(self) -> None:\n        self.handle_request(\"DELETE\")\n\n    def do_OPTIONS(self) -> None:\n        self.send_response(204)\n        self.send_cors_headers()\n        self.end_headers()\n\n    def handle_request(self, method: str) -> None:\n        try:\n            parsed = urlparse(self.path)\n            path = parsed.path\n            query = parse_qs(parsed.query)\n\n            if method == \"GET\" and self.try_send_static(path):\n                return\n\n            if method == \"GET\" and path == \"/health\":\n                return self.send_json(200, {\"ok\": True, \"runtime\": \"python\"})\n\n            if method == \"GET\" and path == \"/workspaces\":\n                return self.send_json(200, self.service.list_workspaces())\n\n            if method == \"POST\" and path == \"/workspaces\":\n                return self.send_json(201, self.service.create_workspace(self.read_json()))\n\n            workspace_match = re.fullmatch(r\"/workspaces/([^/]+)\", path)\n            if method == \"GET\" and workspace_match:\n                return self.send_json(200, self.service.get_workspace(unquote(workspace_match.group(1))))\n\n            if method == \"GET\" and path == \"/documents\":\n                workspace_id = first_query_value(query, \"workspaceId\")\n                return self.send_json(200, self.service.list_documents(workspace_id))\n\n            if method == \"POST\" and path == \"/documents\":\n                return self.send_json(201, self.service.create_document(self.read_json()))\n\n            file_match = re.fullmatch(r\"/documents/([^/]+)/file\", path)\n            if method == \"POST\" and file_match:\n                document_id = unquote(file_match.group(1))"
    },
    "pythonServiceCurrent": {
      "title": "Python DocumentService update",
      "path": "apps/backends/python/document_service.py",
      "start": 121,
      "end": 149,
      "code": "            raise ApiError(404, f\"Document '{document_id}' was not found.\")\n        return document\n\n    def update_document(self, document_id: str, payload: dict) -> dict:\n        existing = dict(self.get_document(document_id))\n        status = payload.get(\"status\", existing[\"status\"])\n        validate_status(status)\n        if \"title\" in payload:\n            existing[\"title\"] = require_text(payload[\"title\"], \"Document title\")\n        if \"tags\" in payload:\n            existing[\"tags\"] = normalize_tags(payload[\"tags\"])\n        existing[\"status\"] = status\n        existing[\"updatedAt\"] = next_timestamp_after(existing[\"updatedAt\"])\n        return self.repository.save_document(existing)\n\n    def delete_document(self, document_id: str) -> None:\n        self.get_document(document_id)\n        self.repository.delete_document(document_id)\n\n    def attach_file(self, document_id: str, file_name: str, mime_type: str, content: bytes) -> dict:\n        if not content:\n            raise ApiError(400, \"File content is required.\")\n        existing = dict(self.get_document(document_id))\n        document_dir = self.file_root / safe_segment(document_id)\n        document_dir.mkdir(parents=True, exist_ok=True)\n        (document_dir / safe_file_name(file_name)).write_bytes(content)\n        existing.update({\n            \"fileName\": require_text(file_name, \"File name\"),\n            \"mimeType\": require_text(mime_type, \"MIME type\"),"
    },
    "pythonSqlite": {
      "title": "Python shared SQLite adapter",
      "path": "apps/backends/python/sqlite_repository.py",
      "start": 1,
      "end": 55,
      "code": "\"\"\"SQLite storage adapter sharing Node's existing schema.\n\nUse DZONE_STORAGE_MODE=shared and DZONE_SHARED_SQLITE_PATH to opt in.\nEach operation opens a short-lived connection; requests can originate from\nmultiple localhost backend processes. This is not a network filesystem store.\n\"\"\"\nfrom __future__ import annotations\n\nimport json\nimport sqlite3\nfrom pathlib import Path\n\n\nclass SqlitePlatformRepository:\n    def __init__(self, path: str | Path):\n        self.path = Path(path).resolve()\n        self.path.parent.mkdir(parents=True, exist_ok=True)\n        with self._connect() as db:\n            db.executescript(\"\"\"\n                CREATE TABLE IF NOT EXISTS workspaces (\n                  id TEXT PRIMARY KEY, name TEXT NOT NULL,\n                  description TEXT, created_at TEXT NOT NULL\n                );\n                CREATE TABLE IF NOT EXISTS documents (\n                  id TEXT PRIMARY KEY,\n                  workspace_id TEXT NOT NULL REFERENCES workspaces(id) ON DELETE CASCADE,\n                  title TEXT NOT NULL, status TEXT NOT NULL, tags TEXT NOT NULL,\n                  created_at TEXT NOT NULL, updated_at TEXT NOT NULL,\n                  file_name TEXT, mime_type TEXT, size INTEGER, file_stored_at TEXT\n                );\n                CREATE INDEX IF NOT EXISTS idx_documents_workspace ON documents(workspace_id);\n                CREATE TABLE IF NOT EXISTS jobs (\n                  id TEXT PRIMARY KEY,\n                  document_id TEXT NOT NULL REFERENCES documents(id) ON DELETE CASCADE,\n                  type TEXT NOT NULL, status TEXT NOT NULL, created_at TEXT NOT NULL\n                );\n                CREATE INDEX IF NOT EXISTS idx_jobs_document ON jobs(document_id);\n            \"\"\")\n\n    def _connect(self):\n        db = sqlite3.connect(self.path, timeout=10)\n        db.row_factory = sqlite3.Row\n        db.execute(\"PRAGMA busy_timeout=10000\")\n        db.execute(\"PRAGMA foreign_keys=ON\")\n        return db\n\n    @staticmethod\n    def _document(row):\n        if row is None:\n            return None\n        obj = dict(row)\n        obj[\"tags\"] = json.loads(obj[\"tags\"])\n        for src, dst in [\n            (\"workspace_id\", \"workspaceId\"), (\"created_at\", \"createdAt\"),\n            (\"updated_at\", \"updatedAt\"), (\"file_name\", \"fileName\"),"
    },
    "setupCurrent": {
      "title": "Wizard prerequisites and backend registry",
      "path": "apps/hosts/admin/public/setupWizard.js",
      "start": 1,
      "end": 54,
      "code": "// First-run guidance for the local Node Central Admin.\n// This is an opt-in interface to the existing allowlisted runtime operations,\n// not a generic command runner or an installer hosted on a public website.\n\nexport const SETUP_TOOLS = Object.freeze([\n  {\n    key: \"python\", name: \"Python 3.11\", optional: true,\n    description: \"Python backend and document workers.\",\n    check: \"getPythonToolingStatus\", install: \"setupPythonTooling\",\n    fields: [\"python\"], command: \"winget install Python.Python.3.11\"\n  },\n  {\n    key: \"dotnet\", name: \".NET SDK 10\", optional: true,\n    description: \"ASP.NET Core and Windows desktop hosts.\",\n    check: \"getDotnetToolingStatus\", install: \"setupDotnetTooling\",\n    fields: [\"dotnet\"], command: \"winget install Microsoft.DotNet.SDK.10\"\n  },\n  {\n    key: \"spring\", name: \"Java 17 + Maven\", optional: true,\n    description: \"Spring Boot backend (Java and Maven are both required).\",\n    check: \"getSpringSetupStatus\", install: \"setupSpringBackend\",\n    fields: [\"java\", \"maven\"], command: \"winget: Microsoft.OpenJDK.17 + Apache.Maven\"\n  },\n  {\n    key: \"electron\", name: \"Electron dependencies\", optional: true,\n    description: \"Desktop host dependencies; install after cloning the repository.\",\n    check: \"getElectronDependenciesStatus\", install: \"setupElectronDependencies\",\n    fields: [\"electronDependencies\"], command: \"npm --prefix apps/hosts/electron install\"\n  },\n  {\n    key: \"maui\", name: \".NET MAUI workload\", optional: true,\n    description: \"Optional Windows native host; requires .NET first.\",\n    check: \"getMauiSetupStatus\", install: \"setupMauiHost\",\n    fields: [], command: \"dotnet workload install maui\", prerequisite: \"dotnet\"\n  }\n]);\n\nexport const RUNTIME_CHOICES = Object.freeze([\n  { key: \"node\", name: \"Node backend\", runtime: \"node\", port: 3400 },\n  { key: \"python\", name: \"Python\", runtime: \"python\", port: 3100,\n    launch: \"launchPythonBackend\", close: \"closePythonBackend\", prerequisite: \"python\" },\n  { key: \"spring\", name: \"Spring Boot\", runtime: \"spring-boot\", port: 3200,\n    launch: \"launchSpringBackend\", close: \"closeSpringBackend\", prerequisite: \"spring\" },\n  { key: \"aspnet\", name: \"ASP.NET Core\", runtime: \"aspnet-core\", port: 3300,\n    launch: \"launchAspNetCoreBackend\", close: \"closeAspNetCoreBackend\", prerequisite: \"dotnet\" },\n  { key: \"electron\", name: \"Electron host\", launch: \"launchElectronHost\", prerequisite: \"electron\" },\n  { key: \"maui\", name: \".NET MAUI host\", launch: \"launchMauiHost\", prerequisite: \"maui\" }\n]);\n\nconst PHASES = [\n  [\"1\", \"Start\", \"Confirm the local Node runtime\"],\n  [\"2\", \"Tools\", \"Check or install optional prerequisites\"],\n  [\"3\", \"Data\", \"Confirm the shared document database\"],\n  [\"4\", \"Launch\", \"Start the backend processes from Central Admin\"],"
    },
    "demoCurrent": {
      "title": "Selected backend and two-client document demo",
      "path": "apps/hosts/admin/public/guidedDocumentDemo.js",
      "start": 12,
      "end": 111,
      "code": "export async function executeGuidedDocumentDemo({\n  backend, mode, host = \"web\", createApi, runId = crypto.randomUUID(),\n  clock = () => performance.now(), onStep = () => {}\n}) {\n  const selectedBackend = EXPERIMENT_BACKENDS.find(item => item.key === backend?.key);\n  if (!selectedBackend) throw new Error(\"Unsupported backend selection.\");\n  if (![\"web\", \"electron\", \"maui\"].includes(host)) throw new Error(\"Unsupported host selection.\");\n  if (!FLOW_MODES.some(item => item.value === mode)) {\n    throw new Error(\"Unsupported demo document mode.\");\n  }\n  if (typeof createApi !== \"function\") throw new Error(\"API client factory is required.\");\n  // Never trust a caller-provided base URL: resolve to a fixed local backend.\n  const api = createApi({ baseUrl: selectedBackend.baseUrl });\n  const reader = createApi({ baseUrl: selectedBackend.baseUrl });\n  const evidence = {\n    schema: \"dzone-guided-document-demo/v1\", backend: selectedBackend.key,\n    backendName: selectedBackend.name, backendUrl: selectedBackend.baseUrl, host, mode,\n    startedAt: new Date().toISOString(), finishedAt: null, totalMs: 0,\n    documentId: null, workspaceId: null, jobId: null, jobStatus: null,\n    documentAction: null, documentTitle: null, documentStatus: null,\n    readbackVerified: false, processingAccepted: false, verified: false,\n    steps: [], cleanup: \"not-applicable\", outcome: \"running\"\n  };\n  let prepared = null;\n  let updated = null;\n  let failure = false;\n  const started = clock();\n\n  async function step(index, operation, action) {\n    onStep({ index, state: \"running\", operation });\n    const tick = clock();\n    try {\n      const result = await action();\n      const entry = { index, operation, outcome: \"pass\",\n        durationMs: Math.max(0, Math.round(clock() - tick)) };\n      evidence.steps.push(entry);\n      onStep({ ...entry, state: \"passed\" });\n      return result;\n    } catch (error) {\n      failure = true;\n      const entry = { index, operation, outcome: \"fail\",\n        detail: String(error?.message ?? error).slice(0, 300),\n        durationMs: Math.max(0, Math.round(clock() - tick)) };\n      evidence.steps.push(entry);\n      onStep({ ...entry, state: \"failed\" });\n      throw error;\n    }\n  }\n\n  try {\n    await step(0, \"GET /health\", async () => {\n      const health = await api.getHealth();\n      if (health?.ok !== true || health.runtime !== selectedBackend.runtime) {\n        throw new Error(\"Selected backend connection or runtime identity mismatch.\");\n      }\n    });\n    prepared = await step(1, \"Prepare demo document\", async () =>\n      prepareDemoDocument({ api, mode, runId, host }));\n    evidence.documentId = prepared.document.id;\n    evidence.workspaceId = prepared.workspace.id;\n    evidence.documentAction = prepared.reused ? \"Reused existing demo document\" : \"Created new demo document\";\n    updated = await step(2, \"PUT /documents/{id}\", async () =>\n      updateDemoDocument({ api, mode, runId, document: prepared.document, host }));\n    evidence.documentTitle = updated.title;\n    evidence.documentStatus = updated.status;\n    await step(3, \"GET /documents/{id}\", async () => {\n      const read = await reader.getDocument(updated.id);\n      if (read?.id !== updated.id || read.title !== updated.title ||\n          read.status !== updated.status) throw new Error(\"Document readback mismatch.\");\n      evidence.readbackVerified = true;\n    });\n    const job = await step(4, \"POST /documents/{id}/process\", async () => {\n      const value = await api.processDocument(updated.id, { type: \"extract-text\" });\n      if (!value?.id || value.documentId !== updated.id) {\n        throw new Error(\"Processing job is not linked to the document.\");\n      }\n      return value;\n    });\n    evidence.jobId = job.id;\n    evidence.processingAccepted = true;\n    await step(5, \"GET /documents + GET /jobs/{id}\", async () => {\n      const [documents, readJob] = await Promise.all([\n        reader.listDocuments(prepared.workspace.id), reader.getJob(job.id)\n      ]);\n      const visible = documents.find(item => item.id === updated.id);\n      if (!visible || visible.title !== updated.title || visible.status !== updated.status) {\n        throw new Error(\"Independent API client cannot see the updated document.\");\n      }\n      if (readJob?.id !== job.id || readJob.documentId !== updated.id) {\n        throw new Error(\"Processing job verification failed.\");\n      }\n      evidence.jobStatus = readJob.status || \"accepted\";\n      evidence.verified = true;\n    });\n  } catch {\n    // The failed operation remains in the evidence and cleanup is attempted\n    // for a newly created temporary fixture only.\n  } finally {\n    if (mode === \"temporary\" && prepared) {\n      try {"
    },
    "labCurrent": {
      "title": "Experiment Lab request and verification steps",
      "path": "apps/hosts/admin/public/runtimeExperimentCore.js",
      "start": 143,
      "end": 222,
      "code": "    evidence.workspaceId = workspace.id;\n\n    const tag = safeRunId(newId());\n    const title = `Runtime Lab ${tag}`;\n    const updatedTitle = `Runtime Lab verified ${tag}`;\n    const created = await step(\"Create document\", \"POST /documents\", async () => {\n      const result = await api.createDocument({\n        workspaceId: workspace.id, title, status: \"draft\", tags: [\"runtime-lab\", \"contract-test\"]\n      });\n      requireCondition(typeof result?.id === \"string\" && result.workspaceId === workspace.id,\n        \"Created document ID/workspace mismatch.\");\n      requireCondition(result.title === title && result.status === \"draft\",\n        \"Created document differs from the request.\");\n      return result;\n    });\n    documentId = created.id;\n    evidence.documentId = documentId;\n\n    await step(\"Update document\", `PUT /documents/${documentId}`, async () => {\n      const updated = await api.updateDocument(documentId, {\n        title: updatedTitle, status: \"review\", tags: [\"runtime-lab\", \"verified\"]\n      });\n      requireCondition(updated?.id === documentId && updated.title === updatedTitle &&\n        updated.status === \"review\", \"Document update contract mismatch.\");\n      return \"Title and review status returned correctly\";\n    });\n\n    await step(\"Read persisted document\", `GET /documents/${documentId}`, async () => {\n      const stored = await api.getDocument(documentId);\n      requireCondition(stored?.id === documentId && stored.title === updatedTitle &&\n        stored.status === \"review\", \"Document readback mismatch.\");\n      requireCondition(Array.isArray(stored.tags) && stored.tags.includes(\"verified\"),\n        \"Updated tags not visible.\");\n      return \"Updated title, status and tags read back\";\n    });\n\n    await step(\"Read through second API client\", \"GET /documents?workspaceId=…\", async () => {\n      const listed = await secondClient.listDocuments(workspace.id);\n      requireCondition(Array.isArray(listed), \"Expected a document collection.\");\n      const observed = listed.find((item) => item.id === documentId);\n      requireCondition(observed?.title === updatedTitle && observed.status === \"review\",\n        \"Second client does not see the update.\");\n      return \"Second API client observes the same document\";\n    });\n\n    const job = await step(\"Queue processing job\", `POST /documents/${documentId}/process`, async () => {\n      const queued = await api.processDocument(documentId, { type: \"extract-text\" });\n      requireCondition(typeof queued?.id === \"string\" && queued.documentId === documentId,\n        \"Job is not linked to the document.\");\n      requireCondition(queued.type === \"extract-text\", \"Job type does not match.\");\n      return queued;\n    });\n    evidence.jobId = job.id;\n\n    await step(\"Read processing job\", `GET /jobs/${job.id}`, async () => {\n      const observed = await api.getJob(job.id);\n      requireCondition(observed?.id === job.id && observed.documentId === documentId,\n        \"Job readback mismatch.\");\n      requireCondition(typeof observed.status === \"string\", \"Job status is missing.\");\n      return `Job accepted; observed status: ${observed.status} (completion not required)`;\n    });\n  } catch {\n    // Some non-HTTP invariants are checked between steps. They must still\n    // fail the overall experiment even if no individual HTTP operation failed.\n    failed = true;\n  } finally {\n    if (documentId) {\n      try {\n        await step(\"Delete experiment document\", `DELETE /documents/${documentId}`, async () => {\n          await api.deleteDocument(documentId);\n          return \"Document deletion requested\";\n        });\n        await step(\"Verify document deleted\", \"GET /documents?workspaceId=…\", async () => {\n          const remaining = await api.listDocuments(evidence.workspaceId);\n          requireCondition(Array.isArray(remaining) && !remaining.some((item) => item.id === documentId),\n            \"Document still exists after deletion.\");\n          return \"Experiment document no longer listed\";\n        });\n        evidence.cleanup = \"passed\";\n      } catch {"
    },
    "springRepository": {
      "title": "Spring repository boundary",
      "path": "apps/backends/spring/src/main/java/com/dzone/platform/PlatformRepository.java",
      "start": 1,
      "end": 70,
      "code": "package com.dzone.platform;\n\nimport com.dzone.platform.PlatformModels.Document;\nimport com.dzone.platform.PlatformModels.ProcessingJob;\nimport com.dzone.platform.PlatformModels.Workspace;\nimport java.util.List;\n\n/**\n * Storage port: business validation belongs to DocumentService, not adapters.\n * The current Spring implementation injects PlatformStore (in-memory adapter).\n */\npublic interface PlatformRepository {\n  List<Workspace> listWorkspaces();\n  Workspace findWorkspace(String id);\n  Workspace saveWorkspace(Workspace workspace);\n\n  List<Document> listDocuments(String workspaceId);\n  Document findDocument(String id);\n  Document saveDocument(Document document);\n  void deleteDocument(String id);\n\n  List<ProcessingJob> listJobs(String documentId);\n  ProcessingJob findJob(String id);\n  ProcessingJob saveJob(ProcessingJob job);\n  ProcessingJob nextQueuedJob();\n  void updateJobStatus(String id, String status);\n}"
    }
  },
  "context": [
    {
      "key": "wizard",
      "name": "First-Run Setup Wizard",
      "doc": "docs/paper5-clean-windows-install.md",
      "code": "apps/hosts/admin/public/setupWizard.js",
      "lines": "L1-L53"
    },
    {
      "key": "lab",
      "name": "Runtime Experiment Lab",
      "doc": "docs/runtime-experiment-lab.md",
      "code": "apps/hosts/admin/public/runtimeExperimentCore.js",
      "lines": "L145-L218"
    }
  ]
};
