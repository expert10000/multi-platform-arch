# Building a Runtime-Independent Enterprise Platform
*From architecture to working code, with an interactive Explorer, Guided Setup, and a reproducible document workflow*

**DZONE-2027 · Paper 5 · repository manuscript · 7 December 2026**

> This is the source-controlled article companion to the full 29-page PDF draft. It links the exact public implementation files. Figures and clean-VM results remain subject to visual/runtime acceptance before publication.

## The question: what is truly shared?

Four backends—Node.js, Spring Boot, ASP.NET Core, and Python—implement the same conceptual document-management application. Web, Electron, and optional .NET MAUI clients can select among them. This is **one logical platform**, not one binary library loaded across four languages.

The shared elements are a versioned **OpenAPI 3.1** contract, domain behavior, document lifecycle vocabulary, common test cases, and—under the default same-machine configuration—one **SQLite metadata file**. Node directly reuses the JavaScript `DocumentService`; Java, C#, and Python implement compatible services in their own languages.

![Shared Platform architecture](../apps/hosts/admin/public/diagrams/shared-platform-overview.svg)

The image distinguishes three selectable application hosts from the client contract, four HTTP/service/repository adapters, and shared local storage. Clicking a rectangle in the local Architecture Explorer selects a route and opens the Guided Setup overlay.

## Read the code before running the demo

The [interactive public source viewer](./source-viewer/index.html) links curated excerpts to each source file. Start with:

| Boundary | Code | Role |
|---|---|---|
| External contract | [`contracts/openapi.yaml`](../contracts/openapi.yaml) | Common document and job routes and DTO behavior |
| Client API | [`apps/hosts/shared/public/apiClient.js`](../apps/hosts/shared/public/apiClient.js) | Same request construction regardless of backend |
| Node composition | [`packages/platform/src/createPlatform.js`](../packages/platform/src/createPlatform.js) | Injects repositories and queue into `DocumentService` |
| Node business logic | [`packages/platform/src/services/documentService.js`](../packages/platform/src/services/documentService.js) | Validates and updates document state |
| Node persistence | [`packages/platform/src/repositories/sqliteRepositories.js`](../packages/platform/src/repositories/sqliteRepositories.js) | Stores metadata in SQLite |
| Spring adapter | [`PlatformController.java`](../apps/backends/spring/src/main/java/com/dzone/platform/PlatformController.java) | Maps HTTP operations to the Java service |
| Spring business logic | [`DocumentService.java`](../apps/backends/spring/src/main/java/com/dzone/platform/DocumentService.java) | Implements equivalent update behavior |
| Experiment | [`guidedDocumentDemo.js`](../apps/hosts/admin/public/guidedDocumentDemo.js) | Selected-backend HTTP verification and evidence |
| Setup | [`setupWizard.js`](../apps/hosts/admin/public/setupWizard.js) | Prerequisite checking, confirmed install and launch |

### A concrete example: updating one document

The user's action becomes `PUT /documents/{id}`. The [Node service](../packages/platform/src/services/documentService.js) loads the existing document, checks that the new status is allowed, computes an updated timestamp, merges the supplied values and calls `documents.update(updated)`.

In [Spring Boot](../apps/backends/spring/src/main/java/com/dzone/platform/PlatformController.java), the HTTP controller delegates directly to `service.updateDocument(id, input)`. The Java [DocumentService](../apps/backends/spring/src/main/java/com/dzone/platform/DocumentService.java) independently checks the status and saves the document through its `PlatformRepository`.

Both approaches preserve the document ID. They are **behaviorally comparable**, not source-code-identical. The repo's explicit contract and runtime tests, rather than similarly named classes, are the evidence for parity.

### Why SQLite matters

The Node runtime's [composition](../apps/backends/node/src/index.js) defaults to `DZONE_STORAGE_MODE=shared` and uses `data/platform.sqlite`, unless `DZONE_SHARED_SQLITE_PATH` specifies another location. Each runtime has a language-local repository adapter for the same metadata schema.

Shared SQLite here means **one same-machine data file**. A document written through one backend becomes visible through another backend on a subsequent read; no distributed replication or cross-language in-process service is implied. File payloads are not necessarily in the same store. Shared-mode processing workers are paused pending stronger cross-process job-claim semantics.

## Reproduce the smallest working example first

Install Git and Node.js. Then, on Windows PowerShell:

```powershell
git clone https://github.com/expert10000/multi-platform-arch.git
cd multi-platform-arch
npm install
npm run start:admin
```

Open `http://127.0.0.1:3400/`. The Architecture Explorer is the principal entry point; the main Document Demo remains a separate overlay.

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

A reader selects **Host: Web** and **Backend: Spring Boot** directly on the diagram. A compact Guided Setup overlay then shows only those choices, observed readiness, the one missing installation/launch action, and **Run Document Demo**. Installations and launches require individual approval. Setup logs report requested actions and observed status; they are not fabricated success records.

The [document runner](../apps/hosts/admin/public/guidedDocumentDemo.js) uses a fixed local backend allowlist and **two independent HTTP client instances** for the selected backend. Its seven stages are:

**OK → Prepare → Update → Read → Queue job → Verify → Cleanup/Retain.**

The three document modes have different persistence semantics: **Reuse/overwrite** updates the same dedicated fixture, **Create new** keeps a separate document, and **Temporary** deletes the new fixture and verifies its absence. The result view should display the document title, document/workspace IDs, stored status, readback outcome, accepted processing-job ID and cleanup status.

A successful run establishes the selected backend's **HTTP contract behavior** and second-client readback. It does **not** by itself prove a Web/Electron/MAUI UI click or completion of an `extract-text` worker.

## Cross-runtime comparison

The advanced Runtime Experiment Lab can run the shared-database scenario with all four services present. In that case the user can observe a document created by Node, updated by Spring, read by ASP.NET Core, and a job accepted through Python, followed by verification and cleanup. All processes must be using the same intended SQLite path; otherwise the experiment should fail rather than claim sharing.

## Reproduction and publication evidence

For publication, preserve a clean Windows 11 VM baseline, prerequisite versions, exact build/start commands, Maven and .NET output, observed installer/launch logs, the selected backend URL, document IDs, operation statuses, and a final cleanup result.

The strongest Paper 5 figure sequence is: **(1) architecture diagram → (2) Node/Spring `updateDocument` code comparison → (3) selected route and guided setup → (4) real document update and readback → (5) reproducible commands and evidence**.

**Verification boundary:** repository tests establish important contracts and implementation invariants. A new clean-VM result and native MAUI document readback must be recorded before claiming those environment-specific acceptance gates passed.

---

### Reader resources

- [Public repository](https://github.com/expert10000/multi-platform-arch)
- [Strategic source viewer](./source-viewer/index.html)
- [Full backend implementation map](./cross-runtime-document-services.md)
- [Manual Windows installation from scratch](./paper5-clean-windows-install.md)
- [Node and Spring code comparison](./source-viewer/compare.html)
- [Source Figure 1](../apps/hosts/admin/public/diagrams/shared-platform-overview.svg)
