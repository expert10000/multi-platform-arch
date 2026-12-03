# Shared Platform Explorer — implementation guide and Figure 1

The **Shared Platform** tab in Central Admin documents the concrete implementation
behind the DZone runtime-independent architecture article. It is not a second
installation tool: **Local Setup** still owns prerequisites, and **Experiment
Lab** owns backend-to-backend comparisons.

![Figure 1 — runtime-independent shared platform](../apps/hosts/admin/public/diagrams/shared-platform-overview.svg)

**Suggested paper caption:** *Figure 1. Runtime-independent enterprise
application platform. Web and desktop hosts use the versioned HTTP contract.
The Node HTTP adapter composes the JavaScript domain model, application
service, repository ports, and worker queue, while Spring Boot, ASP.NET Core,
and Python independently implement equivalent external contract behavior.
Persistence and worker execution remain implementation-specific.*

## Open it locally

1. Install Node.js 22+ and Git on Windows, clone the repository.
2. Run \`npm install\` and \`npm run start:backend:node\`.
3. Open \`http://127.0.0.1:3400/\` and select **Shared Platform**.
4. Use the architecture diagram, layer navigation, linked source files and
   copyable \`node --test\` commands to explore each responsibility.
5. Optionally select **Run Node HTTP example**, read the confirmation and
   approve. The Explorer will display real client-observed API operations
   together with a **logical architectural mapping**.

The diagram is a self-contained SVG source file at
\`apps/hosts/admin/public/diagrams/shared-platform-overview.svg\`.
It can be opened directly from the Explorer or included in article assets
without rasterizing tiny labels.

## Concrete document-application examples

The Explorer now includes a five-step journey: **Create → Update → Read →
Process → Cleanup**. Selecting a layer shows what that same document workflow
does in the module, a short source-accurate code excerpt, a code link, a test
command, and the last matching HTTP observation if a run was approved.

The interactive responsibility map lets readers move from host to contract,
backend adapter, application service, domain, repository and worker without
switching to an unrelated toy application. **The map is architectural rather
than an instrumented call stack.**

You can also verify the actual in-process JavaScript modules using
`npm run demo:platform`. The demo uses an isolated memory instance and a
temporary SQLite database, with a no-op-like injected handler that proves
worker invocation but does not extract document text. See
[the article examples](dzone-document-workflow-examples.md) for a concise
version suitable for DZone.

## Implemented boundaries

| Area | Source | Verification |
|---|---|---|
| Domain | \`packages/platform/src/domain.js\` | \`tests/platform.test.js\` |
| Application service | \`packages/platform/src/services/documentService.js\` | \`tests/platform.test.js\` |
| HTTP contract | \`contracts/openapi.yaml\` | \`tests/contractCoverage.test.js\` |
| Repository ports | \`packages/platform/src/repositories/contracts.js\` | \`tests/sqlitePersistence.test.js\` |
| Node adapters | \`packages/platform/src/repositories/inMemoryRepositories.js\`, \`sqliteRepositories.js\` | \`tests/sqlitePersistence.test.js\` |
| Worker queue/execution | \`packages/platform/src/workers/\` | \`tests/jobWorker.test.js\` |
| Backend implementations | \`apps/backends/\` | backend-specific tests |
| Hosts | \`apps/hosts/\` | \`tests/webClient.test.js\` |

The four central responsibilities in the paper (domain, service, API
contract and repository abstraction) must not be conflated with the runtime
installation layer. They are **source boundaries**, already available when
the repository is cloned.

### Node versus other backends

- Node directly composes \`DocumentService\`, the shared JavaScript domain
  helpers, the repository implementation, and \`JobWorker\`.
- Spring Boot, ASP.NET Core and Python implement compatible HTTP operations in
  their respective languages, using separate internal business logic and
  persistence. They do **not** import JavaScript \`DocumentService\`.
- API compatibility does not mean the backend instances share document
  databases or migrate state automatically.

### What the live example actually verifies

The Explorer reuses PR #4's contract scenario on the **local Node** backend.
It observes creation, update, stored readback, second HTTP-client readback,
job request/readback and best-effort deletion. It records per-step status and
latency. Layer badges describe **which architectural responsibilities are
involved according to the source**. They are not a server-side call stack
or traces emitted by Java, C#, Python or a distributed tracing service.

The example requires explicit confirmation. A reusable fixture workspace and
job records may remain after the temporary document is deleted. Use only
non-sensitive sample data. Default Node \`JobWorker\` handlers are no-ops,
so a completed job alone is not proof of actual content extraction.

Use the separate **Experiment Lab** tab to compare backends independently;
it currently supports Node and Python HTTP smoke-test evidence and still needs
Windows qualifications for Spring Boot and ASP.NET Core. The Explorer does not
install software, spawn additional runtimes, or automate Electron/MAUI UI clicks.

## Verification

Run the new focused tests without invoking any installer:

\`\`\`bash
node --check apps/hosts/admin/public/sharedPlatformModel.js
node --check apps/hosts/admin/public/sharedPlatformExplorer.js
node --test tests/sharedPlatformExplorer.test.js tests/runtimeExperiment.test.js \
  tests/localRuntimeSecurity.test.js tests/contractCoverage.test.js
\`\`\`

The test confirms file references, layer mappings, opt-in behavior, diagram
serving as \`image/svg+xml\`, and continued availability of the existing
wizard and Experiment Lab.
