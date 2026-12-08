# Implementation walkthrough — one document update, two services, one SQLite schema

**Paper 5 / implementation chapter · repository-backed source companion**

This chapter is the executable counterpart to the first Shared Multiplatform Architecture article. It does not redefine architectural layers. Instead, it follows a specific `PUT /documents/{id}` call through the current implementation and explains what a cross-runtime read actually proves.

![Figure 2 — A document update through Node and Spring](./figures/paper5-node-spring-update.svg)

*Source-backed architecture comparison. The code examples below show the actual methods behind these boxes.*

## 1. Start at the external contract, not the framework

The [OpenAPI 3.1 file](../contracts/openapi.yaml) defines the document HTTP boundary. The application-specific client code in [`apiClient.js`](../apps/hosts/shared/public/apiClient.js#L99-L108) encodes the document ID, sets `PUT`, and serializes the payload. This client can target Node at port 3400, Spring at 3200, ASP.NET Core at 3300, or Python at 3100. No backend is selected by changing the document object's business rules.

**Real client excerpt** ([source](../apps/hosts/shared/public/apiClient.js#L103-L108)):

```javascript
updateDocument(id, input) {
  return request(baseUrl, `/documents/${encodeId(id)}`, {
    method: "PUT",
    body: input
  });
},
```

The OpenAPI path is part of the shared contract; the local management endpoints used for installing Java or launching a backend are separate, privileged operations. A client host selected on the architecture diagram establishes the intended application context. The current Guided Document Demo's HTTP checks are run by the local demo console, not by automated clicks in the selected native UI.

## 2. Compare the real Node and Spring update implementations

<details>
<summary>Code links for the comparison figure</summary>

- [Node.js `DocumentService.updateDocument`](../packages/platform/src/services/documentService.js#L75-L94)
- [Spring `PlatformController.updateDocument`](../apps/backends/spring/src/main/java/com/dzone/platform/PlatformController.java#L81-L84)
- [Spring `DocumentService.updateDocument`](../apps/backends/spring/src/main/java/com/dzone/platform/DocumentService.java#L75-L88)
- [Side-by-side visual source viewer](./source-viewer/compare.html)

</details>

The following are extracts from the **real repository** (not a generic design sketch):

**Node.js — application service**:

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

**Spring Boot — HTTP adapter**:

```java
@PutMapping("/documents/{id}")
Document updateDocument(@PathVariable String id, @RequestBody UpdateDocumentInput input) {
  return service.updateDocument(id, input);
}
```

**Spring Boot — application service**:

```java
public Document updateDocument(String id, UpdateDocumentInput input) {
  Document existing = getDocument(id);
  UpdateDocumentInput update = input == null ? new UpdateDocumentInput(null, null, null) : input;
  String status = update.status() == null ? existing.status() : update.status();
  validateStatus(status);
  Document updated = new Document(
    existing.id(), existing.workspaceId(),
    update.title() == null ? existing.title() : requireText(update.title(), "Document title"),
    status, update.tags() == null ? existing.tags() : normalizeTags(update.tags()),
    existing.createdAt(), Instant.now(), existing.fileName(), existing.mimeType(),
    existing.size(), existing.fileStoredAt()
  );
  return repository.saveDocument(updated);
}
```

These methods make the same relevant decisions: obtain the existing document; default to the prior status if none is supplied; validate the next status; preserve document/workspace identity; update mutable fields and timestamps; delegate storage to a repository. The precise rules are *similar*, but they are **independent implementations** and may differ in edge-case behavior. In particular, Node explicitly uses `nextTimestampAfter(existing.updatedAt)` while Spring uses `Instant.now()`. Therefore our claim is **verified contract parity for the tested requests**, not byte-identical internal behavior.

The architectural contrast is the composition strategy. The Node service is built as part of a reusable JavaScript platform module. Spring uses its own `DocumentService` class and `PlatformRepository` interface, wired via Spring-managed components. Spring does not import, compile, or execute Node's JavaScript service.

## 3. Show where the service gets its repository

**Node.js**. In [`createPlatform.js`](../packages/platform/src/createPlatform.js#L39-L69), `createSqlitePlatform` opens a SQLite database, constructs repositories and injects them into the service:

```javascript
const database = openSqliteDatabase(databasePath);
const repositories = createSqliteRepositories(database);
const workerQueue = new InMemoryWorkerQueue();
// The returned platform exposes:
services: {
  documents: new DocumentService({
    ...repositories,
    workerQueue
  })
}
```

This small fragment is shown schematically across the real statements in that function; consult the link for the complete return object. The Node entry point [`apps/backends/node/src/index.js`](../apps/backends/node/src/index.js#L8-L28) selects the database path. By default `DZONE_STORAGE_MODE` is `shared`, using `data/platform.sqlite`. In independent mode it selects a separate Node database file. The runtime defaults to binding `127.0.0.1:3400`, keeping its local admin controls off external interfaces.

**Spring Boot**. The Spring service constructor takes a `PlatformRepository`. Spring chooses the adapter using the `dzone.storage.mode` property:

- [`application.properties`](../apps/backends/spring/src/main/resources/application.properties) defaults `dzone.storage.mode` to `shared`.
- [`SqlitePlatformRepository.java`](../apps/backends/spring/src/main/java/com/dzone/platform/SqlitePlatformRepository.java#L24-L49) is active for `shared`, creates/opens a database using JDBC SQLite and the same schema.
- [`PlatformStore.java`](../apps/backends/spring/src/main/java/com/dzone/platform/PlatformStore.java#L11-L19) is the independent-mode in-memory alternative.

A Java request reaches `PlatformController → DocumentService → PlatformRepository → SqlitePlatformRepository`. The storage *boundary* is shared conceptually, but the code that implements it is language-local.

## 4. One data file, not one compiled service

The default same-machine metadata file is **`data/platform.sqlite`**. Four different adapters interpret the same database schema:

| Runtime | Storage implementation | Actual shared element |
|---|---|---|
| Node.js | [`sqliteRepositories.js`](../packages/platform/src/repositories/sqliteRepositories.js) | SQLite file and schema |
| Spring Boot | [`SqlitePlatformRepository.java`](../apps/backends/spring/src/main/java/com/dzone/platform/SqlitePlatformRepository.java) | SQLite file and schema |
| ASP.NET Core | [`SqlitePlatformRepository.cs`](../apps/backends/aspnet-core/SqlitePlatformRepository.cs) | SQLite file and schema |
| Python | [`sqlite_repository.py`](../apps/backends/python/sqlite_repository.py) | SQLite file and schema |

In Spring's [`saveDocument`](../apps/backends/spring/src/main/java/com/dzone/platform/SqlitePlatformRepository.java#L156-L169), the repository uses an `INSERT ... ON CONFLICT(id) DO UPDATE` statement. This updates the record at the same document ID. A later request through a separate backend can observe the committed values because that backend's repository points to **the same file**, not because a Java and Node class share process memory.

The SQLite relationship can be visualized as:

```text
Node HTTP 3400 → JS DocumentService     → Node SQLite adapter  ─┐
Spring 3200    → Java DocumentService   → JDBC SQLite adapter  ─┤
ASP.NET 3300   → C# DocumentService     → C# SQLite adapter    ─┼─ data/platform.sqlite
Python 3100    → Python DocumentService → Python SQLite adapter─┘
```

This is same-machine file sharing, *not distributed synchronization*. Each runtime needs to resolve the same physical path, or receive the same explicit `DZONE_SHARED_SQLITE_PATH`. Metadata sharing does not mean file payloads, native host state, or worker execution are automatically shared. Shared-mode processing workers are paused until safe cross-process job claims exist.

## 5. Turn the architecture into an assertion, not an illustration

The strongest repository evidence is the cross-runtime test in [`tests/sharedSqliteModes.test.js`](../tests/sharedSqliteModes.test.js#L143-L192). It launches processes with a common temporary database path and verifies actual document identity and state transitions.

The test follows this sequence:

| Step | Backend in four-runtime mode | Observed assertion |
|---|---|---|
| Create workspace/document | Node.js | ID exists; status `draft` |
| Read first draft | Python | Same ID and title as Node creation |
| Update document | Spring Boot | `review` status and new title |
| Read after update | ASP.NET Core | Same ID, updated title/status/tags |
| Queue `extract-text` job | Python | Job links to original document |
| Inspect job | Node.js | Job remains `queued` in shared mode |
| Delete document | Node.js | Python no longer finds the document |
| Verify workspace | Python | Shared workspace persists until removed |

**Qualification caveat:** the test switches to four runtimes only when `DZONE_INTEROP_ALL=1`; its lighter default mode exercises Node and Python. The code defines a four-runtime acceptance scenario, but a specific clean-VM result must be recorded before reporting that environment as verified. This is stronger evidence than observing four `/health` responses.

## 6. What the local Document Demo actually verifies

The [guided demo runner](../apps/hosts/admin/public/guidedDocumentDemo.js) constructs two HTTP API clients for the **selected backend**. It checks runtime identity, prepares the chosen document fixture, updates it, reads it back through another client, queues a processing job, inspects the document/job state, and optionally deletes a temporary fixture.

The three modes are semantically different: **Reuse/overwrite** updates the dedicated fixture with a stable ID; **Create new** keeps a separate document; **Temporary** deletes and verifies the absence of the new record.

Its published result should display:

- **Host selected** — Web, Electron or MAUI, meaning the chosen application context.
- **Test method** — backend HTTP API readback through two clients.
- **Backend tested** — actual runtime identity and URL.
- **Evidence** — document and workspace IDs, title, status, job ID, timings and cleanup result.

Those green steps do not prove that the selected Electron or MAUI window was automated. Nor does an accepted/queued job prove successful text extraction. These require separate host and worker tests.

## 7. A minimal reader reproduction

After installing Java 17+ and Maven, Spring Boot requires only two development commands:

```powershell
mvn -B -f apps/backends/spring/pom.xml clean package
mvn -f apps/backends/spring/pom.xml spring-boot:run
```

The backend identifies itself at `http://127.0.0.1:3200/health`. Node's managed Central Admin is launched separately using `npm install` and `npm run start:admin`. These commands are grounded in the repo scripts and source; they are not yet a claim about a pristine Windows VM.

For the reproducibility protocol, follow [the clean Windows installation guide](./paper5-clean-windows-install.md), record the exact Git SHA, dependency versions, command output, exit codes, runtime identity and the document IDs used in the verification run.

## Figure sequence for the article

1. **Figure 1 — Architecture with one selected path:** show the OpenAPI contract, Node and Spring service/repository boundaries and shared SQLite, not one fictitious compiled business core.
2. **Figure 2 — Same update in two languages:** exact Node and Spring `updateDocument` excerpts (plus Spring controller line) with labels for validation, identity preservation and persistence.
3. **Figure 3 — Metadata persistence:** Spring update → SQLite file → Node/Python readback of the same ID and state.
4. **Figure 4 — Actual execution:** selected host, HTTP test method, backend URL, seven stages and real document result from the local demo.

Use the agreed white, navy, pale-blue, mint, lavender and warm-storage palette. Architecture diagrams are explanatory; screenshots and PASS/FAIL records must show observed results rather than decorative outcomes.

**Scope note:** This chapter is step 1 of the Paper 5 plan. The optional Docker experiment and new native-host qualification belong to later steps and must not be narrated as completed.
