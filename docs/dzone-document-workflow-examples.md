# DZone article material — one document workflow across the shared platform

This section belongs after Figure 1 in the runtime-independent architecture
article. It deliberately uses the **implemented document-management application**
rather than introducing a separate artificial example.

## One document, several responsibilities

A reader starts a temporary document in the **DZONE Runtime Experiment Lab**
workspace, updates its status from \`draft\` to \`review\`, reads the new state
through a second HTTP client, requests an \`extract-text\` job and verifies
document cleanup. Each action crosses specific architectural boundaries.

**Figure 2 (interactive in the app):** Create → Update → Read → Process →
Cleanup. The Shared Platform Explorer associates every stage with source-backed
domain, service, contract, repository, worker and backend responsibilities. The
mapping is explanatory; the actual evidence comes from HTTP requests and
separate service-level tests.

### Example 1: the business rule is not an HTTP concern

The document's allowed statuses are defined in
\`packages/platform/src/domain.js\`:

\`\`\`js
export const DOCUMENT_STATUSES = Object.freeze([
  "draft",
  "review",
  "approved",
  "archived"
]);
\`\`\`

\`DocumentService\` uses that vocabulary to validate new and updated documents.
For the example, \`review\` is accepted and an unknown status such as \`pending\`
is rejected. The same application service performs this validation whether its
Node repository stores data in memory or SQLite.

### Example 2: business service rather than persistence code

The implementation under
\`packages/platform/src/services/documentService.js\` validates the request
before delegating data storage to its injected repository:

\`\`\`js
const title = requireText(input?.title, "Document title");
const status = input.status ?? "draft";
validateDocumentStatus(status);
\`\`\`

\`createPlatform.js\` wires the service to repositories and the queue. The Node
HTTP server translates the external request into this use case; its controller
does not have to construct database rows itself.

### Example 3: repository substitution is a separate choice

For a durable Node runtime, \`createSqlitePlatform()\` opens SQLite and composes
repository adapters behind the same business service:

\`\`\`js
const database = openSqliteDatabase(databasePath);
const repositories = createSqliteRepositories(database);
const workerQueue = new InMemoryWorkerQueue();
\`\`\`

The reproducibility test closes the platform, reopens the SQLite database and
checks the document still exists. Replacing an adapter therefore does not
require changing the service's public use-case methods.

## Extending the journey to other runtimes

The shared API client uses the same \`POST /documents\`, \`PUT /documents/{id}\`,
\`GET /documents/{id}\` and \`POST /documents/{id}/process\` operations against
Node, Spring Boot, ASP.NET Core or Python. These alternative backends implement
compatible behavior in their **own languages**. They do not execute the
JavaScript \`DocumentService\`, and their separate data stores are not
automatically synchronized.

The job step is intentionally a *submission and lifecycle* example. In the
reference Node worker, default extraction handlers are placeholders. A
completed default job is not evidence that document text was extracted.

## Reproduce the actual module boundaries

\`\`\`powershell
npm run demo:platform
\`\`\`

This one-command demonstration creates a temporary in-memory document, proves
status validation and service behavior, invokes a test worker handler, serves
the document through the real Node HTTP adapter, and verifies SQLite
persistence across close/reopen using an automatically removed temporary
directory. It does not modify the user's normal \`data/platform.sqlite\`.

For the four-backend HTTP contract comparison, start additional runtimes and
use **Experiment Lab** from Central Admin.

**Editorial guidance:** Use the main architecture diagram, the single
five-operation document journey, and two or three short excerpts above.
Place the remaining per-module examples in the interactive Explorer, which
supplies source links, verification commands and explanatory limitations.
This is more informative than copying large source files into the article.
