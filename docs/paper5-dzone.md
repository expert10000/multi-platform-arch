# Building a Runtime-Independent Enterprise Platform
*From architecture to working code, with an interactive Explorer, Guided Setup, and a reproducible document workflow*


## The question: what is truly shared?

Four backends implement the same document-management application through a common HTTP API. The supported runtimes are Node.js, Spring Boot, ASP.NET Core, and Python. Web, Electron, and the portable Windows builds of Uno Desktop and .NET MAUI can connect to a selected backend. Uno WASM is a separate Docker host profile.

The shared elements are a versioned **OpenAPI 3.1** contract, domain behavior, document lifecycle vocabulary, common test cases, and—under the default same-machine configuration—one **SQLite metadata file**. Node directly reuses the JavaScript `DocumentService`; Java, C#, and Python implement compatible services in their own languages.

![Four application hosts use one OpenAPI 3.1 contract to connect to one of four compatible backend implementations and shared local SQLite metadata.](figures/dzone/figure-1a-shared-platform.png)

*Figure 1a. One logical shared platform with four interchangeable backend runtimes. In the interactive Explorer, host and backend boxes open Guided Setup.*

![JavaScript and C# clients, shared specification, application services, domain semantics, worker protocol, repository adapters, persistent metadata and verification.](figures/dzone/figure-1b-platform-components.png)

*Figure 1b. Publication view of the component diagram in Central Admin. The diagram follows the JavaScript and C# clients through the OpenAPI specification, application services, runtime-specific repositories, and local SQLite metadata.*

In **Central Admin → Architecture Explorer**, clicking **Shared Platform** on the route diagram opens the component diagram on the right. Each component opens a source excerpt and a link to its repository file. The **Table** view shows the layer, implementation, and purpose of each component and retains the selected excerpt when switching views. The [explorer implementation](../apps/hosts/admin/public/sharedPlatformExplorer.js) and its [source excerpt catalog](../apps/hosts/admin/public/sharedPlatformExamples.js) define the interactive view. The C# excerpt is from the reusable client for Uno and the Docker MAUI probe. The standalone portable Windows MAUI host has its own HTTP client code.

## Follow a real request through the platform

Follow **one document update** to see how those conceptual layers work in the implementation. The source files are public and each code segment can be inspected in the [full implementation walkthrough](./paper5-code-walkthrough.md) or the [side-by-side Node/Spring viewer](./source-viewer/compare.html).

![One PUT document request reaches separate Node.js and Spring Boot services through the shared contract; both persist metadata in the same local SQLite file.](figures/dzone/figure-2-document-update.png)

*Figure 2. One versioned HTTP operation, two language-specific service implementations, and a shared local metadata file. This is a source-backed architecture figure, not a measured runtime trace.*

### The external contract is the stable boundary

The public [OpenAPI 3.1 contract](../contracts/openapi.yaml) defines `PUT /documents/{id}`; the [shared API client](../apps/hosts/shared/public/apiClient.js#L123-L128) builds an equivalent request regardless of the runtime:

```javascript
updateDocument(id, input) {
  return request(baseUrl, `/documents/${encodeId(id)}`, {
    method: "PUT",
    body: input
  });
},
```

The client only needs the selected base URL. A Web host points to the chosen document API; the separately managed installation/launch endpoints are not part of this business contract.

### Node.js: compose a reusable service, then delegate storage

The [Node service](../packages/platform/src/services/documentService.js#L75-L94) loads an existing document, validates its status, builds a new value with the same identity and writes through a repository:

```javascript
async updateDocument(id, input) {
  const existing = await this.getDocument(id);
  const nextStatus = input.status ?? existing.status;
  validateDocumentStatus(nextStatus);

  const updatedAt = nextTimestampAfter(existing.updatedAt);
  const updated = {
    ...existing,
    title:
      input.title === undefined
        ? existing.title
        : requireText(input.title, "Document title"),
    status: nextStatus,
    tags: input.tags === undefined ? existing.tags : normalizeTags(input.tags),
    updatedAt
  };

  return this.documents.update(updated);
}
```

The service is storage-agnostic: `this.documents.update` is a repository operation, not a SQLite statement. The [`createSqlitePlatform` factory](../packages/platform/src/createPlatform.js#L39-L67) constructs database adapters and injects them into `DocumentService`. The [Node startup](../apps/backends/node/src/index.js#L8-L28) selects `data/platform.sqlite` when `DZONE_STORAGE_MODE=shared`, which is its default. This is actual dependency composition, not a diagram-only abstraction.

### Spring Boot: identical HTTP operation, language-local implementation

Spring's [HTTP controller](../apps/backends/spring/src/main/java/com/dzone/platform/PlatformController.java#L81-L84) delegates to its own Java service:

```java
@PutMapping("/documents/{id}")
Document updateDocument(@PathVariable String id, @RequestBody UpdateDocumentInput input) {
  return service.updateDocument(id, input);
}
```

The Java [`DocumentService.updateDocument`](../apps/backends/spring/src/main/java/com/dzone/platform/DocumentService.java#L75-L88) retrieves the current document, validates the requested status, preserves the ID and saves the updated record through `PlatformRepository`. Its final operation is:

```java
return repository.saveDocument(updated);
```

This is not reuse of the Node JavaScript binary. Spring has a language-local service and storage adapter. Both services preserve identity and implement the same tested contract, but there are internal differences: Node calculates a timestamp strictly after the prior timestamp while Spring uses `Instant.now()`. Therefore the defensible claim is **behavioral parity for the verified API scenario**, not identical internals.

### The repository is where the data becomes shared

In shared mode, [Spring's `SqlitePlatformRepository`](../apps/backends/spring/src/main/java/com/dzone/platform/SqlitePlatformRepository.java#L24-L49) is selected by `dzone.storage.mode` and writes the same local `platform.sqlite` schema. Its [`saveDocument`](../apps/backends/spring/src/main/java/com/dzone/platform/SqlitePlatformRepository.java#L156-L169) uses `INSERT ... ON CONFLICT(id) DO UPDATE`. The other languages use their own adapters:

| Runtime | Business implementation | SQLite adapter |
|---|---|---|
| Node.js | [`DocumentService.js`](../packages/platform/src/services/documentService.js) | [`sqliteRepositories.js`](../packages/platform/src/repositories/sqliteRepositories.js) |
| Spring Boot | [`DocumentService.java`](../apps/backends/spring/src/main/java/com/dzone/platform/DocumentService.java) | [`SqlitePlatformRepository.java`](../apps/backends/spring/src/main/java/com/dzone/platform/SqlitePlatformRepository.java) |
| ASP.NET Core | [`DocumentService.cs`](../apps/backends/aspnet-core/DocumentService.cs) | [`SqlitePlatformRepository.cs`](../apps/backends/aspnet-core/SqlitePlatformRepository.cs) |
| Python | [`document_service.py`](../apps/backends/python/document_service.py) | [`sqlite_repository.py`](../apps/backends/python/sqlite_repository.py) |

*Table 1. Runtime-specific document services and SQLite repository adapters.*

The sharing mechanism is **one same-machine SQLite metadata file**, not a common in-process service or distributed database. The applications need to resolve the same physical path. File payloads are not necessarily shared; shared-mode processing workers remain paused pending safe cross-process job claims.

### Verify the integration with a real multi-process test

Rather than merely compare class names, [`tests/sharedSqliteModes.test.js`](../tests/sharedSqliteModes.test.js#L143-L188) starts separate runtime processes against a temporary shared SQLite file. In its four-runtime configuration (`DZONE_INTEROP_ALL=1`), it creates through Node, updates through Spring, reads through ASP.NET Core, queues through Python, checks the job from Node and verifies deletion via Python. It asserts the same document ID, `review` status and updated title/tags across boundaries.

This is stronger than observing that four `/health` endpoints respond. Its ordinary default configuration checks Node and Python; the four-runtime path depends on the explicit flag and installed tools. An environment-specific pass requires an **actual recorded CI or VM result**.

The local seven-stage Document Demo adds a second HTTP-client readback of the **selected backend**. The host label identifies Web/Electron/MAUI configuration; it does not mean the corresponding native UI performed those API operations. For that, a real host-window acceptance test is separate.

**Implementation source guide:** [open the detailed Node/Spring walkthrough](./paper5-code-walkthrough.md), with repository boundaries, cross-runtime assertions and exact source links.

## Reproduce the smallest working example first

Install Git and Node.js. Then, on Windows PowerShell:

```powershell
git clone https://github.com/expert10000/multi-platform-arch.git
cd multi-platform-arch
npm install
npm run start:admin
```

Source links target `main`; select it with `git switch main` after cloning if needed. Open `http://127.0.0.1:3400/`. The Architecture Explorer is the principal entry point; the main Document Demo remains a separate overlay.

A **Spring Boot-only** demonstration does not require the other backend runtimes. After one-time JDK 17+ and Maven installation, the normal development commands are:

```powershell
mvn -B -f apps/backends/spring/pom.xml clean package
mvn -f apps/backends/spring/pom.xml spring-boot:run
```

In another PowerShell terminal, verify the expected runtime:

```powershell
Invoke-RestMethod http://127.0.0.1:3200/health
```

The expected response includes `ok: true` and `runtime: "spring-boot"`.

Node is similarly minimal after `npm install`: `npm run start:backend:node`. Python uses `npm run start:backend:python`, and ASP.NET Core uses `npm run start:backend:aspnet` after installing the appropriate tools.

.NET MAUI is an optional **client host**, not another document backend. After installing .NET SDK 10 and `dotnet workload install maui`, use the Windows project target:

```powershell
dotnet build apps/hosts/maui/DzoneMauiHost/DzoneMauiHost.csproj -f net10.0-windows10.0.19041.0
npm run start:host:maui
```

A MAUI window should be tested against a running backend and its selected API URL. A launched process alone is not proof of working document UI.

## Explorer → selected route → demo

![Central Admin deployment selector with Native Windows, Uno Desktop, Node.js and shared SQLite selected.](figures/dzone/figure-3a-deployment-selector.png)

*Figure 3a. Publication redraw of Central Admin’s left Compact panel: Native Windows, Uno Desktop, Node.js, and shared SQLite selected.*

The four Native Windows hosts shown in the dashboard are Web, Electron, .NET MAUI, and Uno Desktop. Uno runs from the installed Windows package and uses the selected native backend. Open **Deployment details** to see both panels and their **Compact** toggles. The deployment panel retains the route controls, and the runtime panel retains backend health, host connection status, and actions.

A reader selects **Host: Web** and **Backend: Spring Boot** directly on the diagram. A compact Guided Setup overlay then shows only those choices, observed readiness, the one missing installation/launch action, and **Run Document Demo**. Installations and launches require individual approval. Setup logs report requested actions and observed status; they are not fabricated success records.

![Central Admin runtime panel with observed Node.js HTTP connection, Uno Desktop process and connection, other inactive backends and session logs.](figures/dzone/figure-3b-runtime-observations.png)

*Figure 3b. Publication redraw of Central Admin’s right Compact panel: observed Uno Desktop process and connection to Node.js on port 3400, experiment shortcuts, and logs.*

![Native Windows deployment selector with Electron, Spring Boot and shared SQLite selected, alongside observed backend and host status.](figures/dzone/figure-3c-native-windows-dashboard.png)

*Figure 3c. Central Admin on 30 December 2026. The selected route pairs Electron with Spring Boot and shared SQLite. Node.js and Spring Boot respond over HTTP, and Electron is installed with its connection still awaiting verification.*


The [document runner](../apps/hosts/admin/public/guidedDocumentDemo.js) uses a fixed local backend allowlist and **two independent HTTP client instances** for the selected backend. Its seven stages are:

**OK → Prepare → Update → Read → Queue job → Verify → Cleanup/Retain.**

The three document modes have different persistence semantics: **Reuse/overwrite** updates the same dedicated fixture, **Create new** keeps a separate document, and **Temporary** deletes the new fixture and verifies its absence. The result view should display the document title, document/workspace IDs, stored status, readback outcome, accepted processing-job ID and cleanup status.

A successful run establishes the selected backend's **HTTP contract behavior** and second-client readback. It does **not** by itself prove a Web/Electron/MAUI UI click or completion of an `extract-text` worker.

## Cross-runtime comparison

The advanced Runtime Experiment Lab can run the shared-database scenario with all four services present. In that case the user can observe a document created by Node, updated by Spring, read by ASP.NET Core, and a job accepted through Python, followed by verification and cleanup. All processes must be using the same intended SQLite path; otherwise the experiment should fail rather than claim sharing.

## Native Spring-to-Node execution evidence

The repository distinguishes two complementary experiments. The **Guided Document Demo** exercises the selected backend's HTTP operations with two independent API clients. A separate [Spring-to-Node evidence capture](./paper5-native-evidence.md) verifies that a document created and updated in Spring can be read through Node when both backends use the same local `platform.sqlite` file.

The capture script is a real executable test, not a visual simulation. It checks both runtime identities, creates a uniquely named fixture, updates a draft to `review`, confirms the status from Node, queues a job, verifies job visibility and deletes the temporary document. It records individual results and timings to JSON. It requires two running processes and explicit `--execute` approval:

```powershell
npm run evidence:paper5 -- --execute --output data/runtime/paper5-spring-node-evidence.json
```

The existing full Windows/Linux four-runtime CI checks passed for the implementation milestone. A clean Windows VM run of the native-process evidence procedure and a MAUI-host readback against a native Windows backend remain open. The portable Windows MAUI route in CA-19 uses a Docker-hosted Spring Boot backend.

### Actual Windows and Linux execution evidence

The [dedicated Spring-to-Node CI run of 8 December 2026](https://github.com/expert10000/multi-platform-arch/actions/runs/48066573514) passed on both Windows 2025 and Ubuntu runners. With separate processes using a temporary shared SQLite file, **all 11 recorded steps** passed: Spring created and updated the document; Node independently read the draft, updated record and queued job; Spring deleted the document and Node verified its absence. The run uploaded platform-specific JSON evidence artifacts. See the [runbook and evidence provenance](./paper5-native-evidence.md#recorded-ci-execution--8-december-2026).

This result establishes the actual **native-process API and same-file persistence integration in CI**. It does not prove installation from a pristine Windows image, execution inside the Web/Electron/MAUI UI, or completion of the queued extract-text job.

### Web + Spring Boot — captured local Document Demo

![Completed Web Host and Spring Boot Document Demo showing six API checks passed and seven stages resolved, ending with Retain.](figures/dzone/figure-3d-completed-document-demo.png)

*Figure 3d. Document Demo on 30 December 2026. The console ran six API checks against Spring Boot and retained the reused document in the seventh stage.*


A local Windows screenshot records the **Web Host → OpenAPI 3.1 → Spring Boot (`http://127.0.0.1:3200`) → Shared SQLite** route. The user-selected **Reuse / overwrite** mode completed its six API checks, with **7/7 stages resolved** (the last stage retained the document rather than deleting it). The UI displayed **77 ms** for the measured guided workflow, the document title *Project Plan - Updated*, stored status `review`, and a second-client API readback confirmation. An `extract-text` processing job was **accepted and queued**, not shown as completed.

This screenshot is direct **local demo UI evidence**, not a controlled benchmark and not a native Web-browser click-through of the whole lifecycle: the HTTP calls were run by the demo console. It also must not be conflated with the separate **Spring → Node cross-runtime test**, which directly verified sharing between two runtime implementations.

The result view can summarize the selected backend, seven-stage route, status, result and abbreviated human-facing identifiers; the exact generated document and job IDs belong in expandable technical evidence or the JSON report.

## Docker Compose: deployment changes, document behavior remains

The native Windows and Linux integration tests establish cross-runtime HTTP behavior from separately launched processes. To test a **different deployment mechanism**, we built two containers from the same repository: Node.js and Spring Boot, each retaining its own language-local `DocumentService` and SQLite adapter. The experiment shares **one Docker named volume** at `/data/platform.sqlite`, with both backends running as non-root UID 1000. Their API ports are published only on the Docker host's loopback interface.

![Separate Node.js and Spring Boot containers use the same OpenAPI operations and one Docker named volume, with ports published only on host loopback.](figures/dzone/figure-4-docker-deployment.png)

*Figure 4. Same OpenAPI operations, separate Node and Spring images, shared metadata on one local Docker engine. This architecture is not a distributed/cluster SQLite deployment.*

The reproducible implementation consists of [the Compose file](../deploy/docker/compose.yaml), [Node Dockerfile](../deploy/docker/node.Dockerfile), [Spring Dockerfile](../deploy/docker/spring.Dockerfile), [capture runner](../scripts/capture-paper5-compose.js), and [restart verification](../scripts/check-paper5-compose-restart.js). The full commands and safety constraints are documented in the [Docker experiment guide](./paper5-docker-experiment.md).

### Observed container result: 8 December 2026

The [Docker experiment CI run](https://github.com/expert10000/multi-platform-arch/actions/runs/48135031665) built both images, started both actual services and completed the **10-step** cross-container scenario. Spring created and updated a document, while Node independently read the draft, updated record and queued job; Spring deleted the document and Node verified its absence. Both runtimes then restarted, and each read the retained test workspace from the same SQLite volume. The test also verified that Node's privileged installer-session endpoint was rejected over the Docker bridge. The run uploaded a JSON report, `paper5-docker-evidence` (artifact ID `16201187386`).

The result is a **successful GitHub-hosted Ubuntu Docker Compose experiment**. It is not proof of Docker Desktop installation on an unprepared Windows VM, nor of native Web/Electron/MAUI UI interaction. The job was accepted and queued, not processed to completion. Published operation durations must not be used as a like-for-like latency benchmark against a different Windows computer without controlled, repeated measurements.

### Local Windows qualification — 9 December 2026

On the user's Windows workstation (`D:\\multi-platform-arch-latest`), the native Spring Boot + Node.js test completed **11/11 recorded steps** with shared SQLite and verified document cleanup. The separate Docker Desktop Compose run completed **10/10 recorded steps**, including Spring creation/update, Node readback, accepted queued job and deletion. Following `docker compose -f deploy/docker/compose.yaml restart node spring`, the restart checker reported:

```text
PASS · Node · workspace persists after container restart
PASS · Spring · workspace persists after container restart
PASS · Node installer API restricted from Docker bridge
```

These are user-provided **local console observations**, distinct from GitHub CI evidence. The exact full JSON report files remain on that Windows workstation (`data/runtime/paper5-spring-node-evidence.json` and `data/runtime/paper5-docker-evidence.json`); they have not yet been committed or independently reviewed here.

| Operation | Native Windows (ms) | Docker Desktop (ms) |
|---|---:|---:|
| Verify backend identities | 34 | 227 |
| Confirm Node shared storage mode | 2 | Not queried (Docker admin restriction) |
| Create isolated test workspace | 96 | 64 |
| Create draft document | 40 | 106 |
| Read Spring draft through Node | 20 | 5 |
| Update document status and title | 17 | 24 |
| Independently verify updated document | 16 | 9 |
| Queue processing job | 30 | 22 |
| Inspect job from another runtime | 12 | 5 |
| Delete test document | 28 | 22 |
| Verify deletion through Node | 17 | 16 |
| **Sum of listed operation durations** | **312** | **500** |

*Table 2. Observed native Windows and Docker Desktop operation durations (milliseconds; one run per environment, not a controlled benchmark).*

The ten common operations sum to **310 ms native** and **500 ms Docker**. These are *one observed run per environment*, are sensitive to first-request startup effects and machine conditions, and are **not a controlled comparative benchmark**. These values do not establish a Docker performance penalty. The application job remained *accepted/queued*, not proven processed.

**Reproducibility limits:** the exact Docker/Desktop versions, Git SHA, raw report JSON, and build/start logs still need to be recorded or preserved with the local observations. A native MAUI click-through remains outside this API-only test's scope.

## Four-runtime Docker and portable-host verification

On 15 December 2026, the local Windows checkout at [`0ef55f2`](https://github.com/expert10000/multi-platform-arch/commit/0ef55f2e294d8b6879c1bb828f0f387690d53df7) ran the four Docker backends against the same checkout-local SQLite store. The [checkout Compose override](../deploy/docker/checkout.compose.yaml) bind-mounts `data/docker` at `/data`, with metadata in `/data/platform.sqlite`. This is a separate configuration from the earlier Node and Spring named-volume experiment in Figure 4.

### CA-18. Docker cross-runtime readback

In **Experiment Lab → Cross-runtime readback**, the **Docker Desktop** environment queried Node.js, Spring Boot, ASP.NET Core, and Python. All **4 of 4** endpoints passed the health and runtime identity checks and returned the same document ID, workspace ID, title, status, and tags for *Spring verification file*. The document was in `draft` status with an empty tag list. Central Admin exported the result as Docker-specific JSON. The [readback implementation](../apps/hosts/admin/public/crossRuntimeReadback.js) uses read-only requests and fixed endpoints for each environment. Its [focused tests](../tests/crossRuntimeReadback.test.js) passed **8 of 8**.

### CA-19. Cross-host interoperability

Four host windows displayed the same Docker document. Each row represents one observed host-to-backend route. The matching API readback supplied the identifier and metadata checks for all routes. Uno also displayed the full document ID in its window.

| Host | Docker backend | Port | Observed in the host |
| --- | --- | --- | --- |
| Web | Node.js | 13400 | Title, draft status, and the 18-byte upload |
| Electron for Windows | Python | 13100 | Selected backend URL, title, draft status, and upload |
| Uno Desktop (portable) | ASP.NET Core | 13300 | Backend identity, full document ID, title, and draft status |
| .NET MAUI (portable Windows) | Spring Boot | 13200 | Backend identity, title, workspace, and draft status |

*Table 3. Observed Docker host-to-backend routes and evidence.*

All **4 of 4** tested routes passed. The verification covered one route per host. Uno WASM and the remaining host/backend combinations were outside this run.

### CA-20. Persistence after a Docker restart

The restart check took a baseline, restarted the existing Node.js, Spring Boot, ASP.NET Core, and Python Compose containers, and waited for their health endpoints to recover. All four container start times advanced while their container IDs and the checkout data mount stayed the same. All **4 of 4** backends again returned the original document ID, workspace ID, title, status, and tags. The 18-byte `spring-smoke.txt` upload also retained the same SHA-256 checksum. This result covers a restart of the existing containers with the same bind mount.

## Reproduction and publication evidence

For a reproducible clean Windows 11 VM qualification, preserve the baseline, prerequisite versions, exact build/start commands, Maven and .NET output, observed installer/launch logs, selected backend URL, document IDs, operation statuses, and a final cleanup result.

Figures 1a and 1b establish the route choices and the source-backed component structure. Figure 2 follows a real operation across two implementations. Figure 4 shows the earlier Docker deployment, and CA-18 through CA-20 report the four-runtime readback, portable-host routes, and restart persistence.

The local four-runtime verification documents the tested checkout and routes. Clean-VM deployment and MAUI readback against a native Windows backend are separate acceptance checks.

---

### Reader resources

- [Public repository](https://github.com/expert10000/multi-platform-arch)
- [Strategic source viewer](./source-viewer/index.html)
- [Full backend implementation map](./cross-runtime-document-services.md)
- [Manual Windows installation from scratch](./paper5-clean-windows-install.md)
- [Node and Spring code comparison](./source-viewer/compare.html)
- [Source Figure 1a](../apps/hosts/admin/public/diagrams/shared-platform-overview.svg)
- [Source Figure 1b](./figures/paper5-shared-platform-components.svg)
- [Original Central Admin dashboard capture](./figures/paper5-central-admin-native-dashboard.jpg)
- [Original deployment-panel capture](./images/central-admin-deployment-panel.png)
- [Original runtime-panel capture](./images/central-admin-status-panel.png)
