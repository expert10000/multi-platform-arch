# Equivalent DocumentService / repository boundaries across four runtimes

The document-management application now has an explicit, language-local
`DocumentService` for **each** backend and a storage port behind it.
This makes the internal architecture comparable, without claiming that Java,
C#, Python and JavaScript execute identical source code.

## Optional shared SQLite adapters

The comparable DocumentService/repository boundaries work with the existing
independent stores or a new **same-machine shared SQLite file**. In the
latter, all four runtimes connect to the same database through language-local
repository adapters, without PostgreSQL or Docker. Workers are paused by
default in shared mode until an atomic cross-process job-claim protocol is
implemented.

See [the two-mode experiment](dual-storage-mode-experiments.md) and
[Figure 5](figures/storage-modes.svg).

## Implementation map

| Runtime | HTTP transport | Application service | Repository boundary | Current adapter |
|---|---|---|---|---|
| Node.js | `apps/backends/node/src/server.js` | `packages/platform/src/services/documentService.js` | Node's repository contracts | In-memory or SQLite |
| Spring Boot | `PlatformController.java` | `DocumentService.java` | `PlatformRepository.java` | `PlatformStore.java` (in-memory) |
| ASP.NET Core | `Program.cs` routes | `DocumentService.cs` | `IPlatformRepository` | `InMemoryPlatformRepository` |
| Python | `app.py` RequestHandler | `document_service.py` | `PlatformRepository` Protocol | `InMemoryPlatformRepository` |

All backend services cover workspace, document and processing-job use cases:
validate input, create, update, read, delete, attach metadata, queue jobs and
read job state. Their repository abstractions are responsible for low-level
storage, retrieval, deletion and queued-job updates.

## Concrete document workflow

The same contract scenario runs for each backend:

1. Create a workspace and document with status `draft`.
2. Update the title, status `review` and tags.
3. Read the updated document from a second HTTP client.
4. Request an `extract-text` job and read its lifecycle record.
5. Delete the temporary document and confirm it is absent.

The HTTP contract is unchanged. This refactor is about **internal
architectural equivalence**, not introducing new endpoints.

## Real limits

- Only **Node.js** directly reuses the JavaScript `DocumentService`.
- Java, C# and Python contain equivalent *independent* service code.
  Behavioral parity requires explicit tests; identical names alone are
  insufficient.
- Node uses SQLite by default; the other backends currently hold metadata
  in their separate in-memory adapters. Cross-backend state migration and
  shared persistent storage are not demonstrated.
- Worker job acceptance/state transitions are implemented, but not every
  backend supplies useful content-processing handlers. A `completed` job is
  not proof that text was extracted.
- This change does not add authentication to alternative backend HTTP APIs,
  move them to public hosts, or install software.

## Verification

Service boundaries are checked with
`node --test tests/crossRuntimeServiceArchitecture.test.js`.

For Python:

```bash
python -m unittest discover -s apps/backends/python -p 'test_*.py' -v
node --test tests/pythonBackend.test.js tests/runtimeExperimentPython.test.js
```

For Spring Boot (JDK 17+ and Maven):

```bash
mvn -B -f apps/backends/spring/pom.xml -DskipTests package
node --test tests/springBackend.test.js
```

For ASP.NET Core (.NET SDK 10):

```bash
dotnet build apps/backends/aspnet-core/DzoneAspNetCoreBackend.csproj --configuration Release
node --test tests/aspNetCoreBackend.test.js
```

GitHub Actions runs dedicated qualification jobs for all three alternative
backends. A live Windows four-backend smoke test is recommended before
claiming environment-specific installed-app readiness.

## DZone Figure 1 revision

The architecture diagram should now show each backend explicitly as:

```text
Application host
    |
OpenAPI 3.1 contract
    |
Backend's HTTP adapter
    |
DocumentService (runtime-language implementation)
    |
PlatformRepository port
    |
Storage adapter
```

A side annotation should distinguish *direct shared-source reuse* in Node
from *structurally equivalent local implementations* in Java, C# and Python.
The worker path branches from `DocumentService` to queue/job-state storage.
