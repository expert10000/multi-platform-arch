# Paper 5 — From Shared Architecture to Executable Multi-Runtime Platform

**Status:** editorial and experimental work plan — not a claim that the Docker experiment is already implemented or verified.

## Relationship to Paper 1

Paper 1, [Building Enterprise Desktop, Web, Mobile, and Docker Applications From One Shared Platform](https://dzone.com/articles/shared-multiplatform-architecture), introduced the platform-centric approach, the separation of domain/services/repository abstractions from host technologies, and the idea of interchangeable HTTP runtime implementations.

Paper 5 is the *implementation and verification* follow-up. Do not copy Paper 1's seven-layer definitions or abstract TypeScript interfaces at length. Use concise links and then show **real executable source files, exact commands, results, and limitations**.

A particularly important correction: an OpenAPI contract and common document lifecycle do **not** make a Java/C#/Python process execute the same JavaScript `DocumentService`. Only Node directly composes the shared JavaScript module. Other backends implement the same contract with language-local services and repository adapters.

## Central demonstration: one document, four runtime implementations

The reader should be able to follow a single operation through:

```text
Web / Electron / MAUI configuration
             |
       OpenAPI 3.1
             |
      HTTP adapter (chosen backend)
             |
     DocumentService (language-local)
             |
        Repository port
             |
   data/platform.sqlite (shared mode)
             |
     Second HTTP client readback
```

We should use one `PUT /documents/{id}` example throughout, supplemented by an end-to-end create/update/readback/job/cleanup sequence.

### 1. Code boundary map

| Concern | Node.js | Spring Boot | Verification |
|---|---|---|---|
| External API | `apps/backends/node/src/server.js` | `PlatformController.java` | Same HTTP routes/statuses |
| Document rules | `packages/platform/src/services/documentService.js` | `DocumentService.java` | Update title/status/ID |
| Composition | `packages/platform/src/createPlatform.js` | Spring dependency injection | Separate source sharing vs semantic parity |
| Storage | `sqliteRepositories.js` | `SqlitePlatformRepository.java` | Same physical database and document ID |
| Client | `apps/hosts/shared/public/apiClient.js` | Same HTTP contract, selected base URL | Caller/target/readback |
| Scenario | `guidedDocumentDemo.js`, `runtimeExperimentCore.js` | Target selected by runtime | Real pass/fail + durations |

For every code excerpt, link the exact GitHub path and avoid presenting pseudo-code as if extracted verbatim. Favor **20–35 readable lines per excerpt** and a paragraph explaining each relevant boundary.

### 2. Compare the Node and Spring update implementations

Show actual `updateDocument` methods side-by-side.

The comparison should point out that both implementations:
- load an existing document, preserving its ID;
- validate the requested status, retaining the existing status if none is supplied;
- update the allowed fields and a timestamp;
- delegate persistence to a repository;
- return the updated record through their HTTP adapter.

The *difference* is how the business service and repository are assembled: explicit JavaScript composition versus Spring dependency injection. Matching external behavior is verified through tests, not inferred from similarly named methods.

### 3. Shared SQLite is the central integration test

The default local path is `data/platform.sqlite`, unless overridden. All backend adapters need to use the **same file**. Demonstrate:

1. Node or Spring creates the document.
2. Spring updates it to status `review`.
3. Python and/or ASP.NET read the same document ID from the same SQLite file.
4. Results include the exact runtime ID, URL, document ID, title and status.
5. The temporary-mode cleanup is verified by another read.

Explain that file contents can remain in backend-specific directories, shared metadata is not distributed replication, and shared-mode workers are paused pending safe cross-process job claims.

### 4. Minimal native deployment and guided management

Show two distinct but compatible experiences.

**Direct developer commands** (after one-time tools have been installed):

```powershell
# Spring Boot
mvn -B -f apps/backends/spring/pom.xml clean package
mvn -f apps/backends/spring/pom.xml spring-boot:run

# Node / Central Admin
npm install
npm run start:admin

# Optional .NET MAUI Windows client (needs SDK/workload and a backend)
dotnet build apps/hosts/maui/DzoneMauiHost/DzoneMauiHost.csproj -f net10.0-windows10.0.19041.0
npm run start:host:maui
```

**Guided setup:** select host/backend in the Architecture Explorer, approve missing prerequisites individually, observe launch status and installer output, then run the selected backend's document scenario.

The local management console is *not part of the OpenAPI business contract* and should never be portrayed as a prerequisite to compiling Spring Boot.

### 5. Document Demo: what the green checks actually prove

The seven visible stages are **OK → Prepare → Update → Read → Queue job → Verify → Cleanup/Retain**.

Distinguish:
- **selected host** (Web/Electron/MAUI configuration);
- **test method** (HTTP API readback from the local demo console, using two client instances);
- **backend tested** (actual Node/Spring/ASP.NET/Python URL);
- **data outcome** (created/reused/retained/deleted document);
- **processing-job acceptance** from completed processing.

A native MAUI or Electron UI journey requires a separate actual-window verification; a backend API success alone does not establish that UI behavior.

## Optional Docker experiment — distinct deployment mode

**Repository status when this plan was written:** the source tree has no tracked Dockerfile or Compose configuration. Therefore this section proposes an experiment rather than documenting an existing feature.

### A small, meaningful container demonstration

Start with only **Node + Spring**, both exposing the same document HTTP API. Package them separately, bind the required ports explicitly and use a **single named Docker volume** mounted at the same internal path for SQLite metadata.

```text
Docker Compose (same local engine)
├── node backend    :3400 → shared-data:/data
├── spring backend  :3200 → shared-data:/data
└── shared-data     /data/platform.sqlite
```

For both services, configure:

```text
DZONE_STORAGE_MODE=shared
DZONE_SHARED_SQLITE_PATH=/data/platform.sqlite
```

Node additionally needs to listen on `0.0.0.0` *inside* the container, while the host-side published port should be bound to loopback for local testing. Do **not** expose Central Admin's privileged installation endpoints to a network, do not containerize MAUI as a headless Linux backend, and do not claim that cross-container SQLite implies safe multi-host operation.

**Security design gate:** first verify that the Node service used in the Compose experiment cannot expose privileged setup/launch operations beyond the intended local scope. If it cannot be confined safely, begin with a Spring-only container or introduce an API-only Node profile, not a publicly accessible admin service.

### Why use a Docker named volume?

The experiment tests packaging and switching implementation runtimes without changing the external contract. It does *not* prove distributed persistence. Keep SQLite on one local container engine and named volume, not on a network filesystem or an unverified Windows host bind mount. SQLite locking, concurrent writes and file permissions need tests.

Docker's Compose interface and named volumes are appropriate for this reproducible optional track; see [Compose CLI](https://docs.docker.com/reference/cli/docker/compose) and [storage documentation](https://docs.docker.com/engine/storage/).

### Acceptance matrix

| Acceptance gate | Expected evidence |
|---|---|
| Container build | Reproducible image build logs with pinned runtime/dependency versions |
| Process readiness | Node and Spring respond with correct `/health` runtime identity |
| Contract parity | Same create/update/read HTTP scenario on each backend |
| Shared metadata | Document written through Spring is read with the same ID through Node |
| Restart durability | Persisted document survives a container restart without recreating the volume |
| Concurrent access | SQLite busy/locking behavior observed; failures reported, not hidden |
| Cleanup | Temporary document deletion verified from second backend |
| Security | Management endpoints unavailable from unwanted external interfaces |
| Honest limits | Job acceptance != extraction; native host UI not tested |

Suggested commands **only after Dockerfiles and Compose exist and pass code review**:

```powershell
docker compose build
docker compose up -d
docker compose ps
docker compose logs --tail=80
docker compose down
```

Do not suggest `docker compose down -v` as ordinary cleanup: that can delete the persisted database.

## Figure system: consistent with the first paper

Use white/very pale grey canvas, navy typography, pale blue client hosts, mint runtime adapters, lavender OpenAPI/service boundaries and warm neutral storage/worker cards. Avoid implying that there is one compiled business library shared across all languages.

| Figure | Purpose |
|---|---|
| 1 — Implemented architecture | Show real runtime/service/repository boundaries and storage |
| 2 — Node versus Spring update | Actual code comparison with matching responsibilities |
| 3 — Metadata synchronization | Two adapters, same SQLite file, verified document ID |
| 4 — Guided setup | Host/backend, selected installation action, actual logs |
| 5 — Document readback | Seven steps, actual backend URL and document result |
| 6 — Optional Docker | Same contract in two containers, one local metadata volume and verified restart |

## Editorial writing sequence

1. **One-page bridge to Paper 1:** cite it, state what it established, and state what Paper 5 tests.
2. **Code-led implementation:** one document update, Node vs Spring, repository boundary, SQLite.
3. **Run it directly:** commands and runtime identity; avoid installing all frameworks to run one backend.
4. **Use Explorer and Demo:** show route selection and actual evidence screenshots.
5. **Add Docker only after passing its smoke tests:** one optional deployment experiment, not a second broad architecture tutorial.
6. **Results/limitations:** contract parity, same-machine storage, paused workers, host UI evidence, operational security.

The final DZone article must use real screenshots and result values from a recorded run; conceptual figures should be labeled as architecture diagrams, not measured evidence.
