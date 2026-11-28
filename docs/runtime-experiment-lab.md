# Runtime Experiment Lab — PR 4

A browser-based, repeatable demonstration that **four backend implementations**
serve the same shared document API. The Lab runs in the existing Central Admin
under the **Experiment Lab** tab and is independent of the installer wizard.

## Start the local services

The Lab uses fixed local addresses. Start Node as the dashboard host:

```powershell
git clone https://github.com/expert10000/multi-platform-arch.git
cd multi-platform-arch
npm install
npm run start:backend:node
```

Visit `http://127.0.0.1:3000/` and open **Experiment Lab**. For comparisons
start any additional backend in separate terminals:

| Backend | Command | Health |
|---|---|---|
| Node.js | `npm run start:backend:node` | `http://127.0.0.1:3000/health` |
| Spring Boot | `npm run start:backend:spring` | `http://127.0.0.1:3200/health` |
| ASP.NET Core | `npm run start:backend:aspnet` | `http://127.0.0.1:3300/health` |
| Python | `npm run start:backend:python` | `http://127.0.0.1:3100/health` |

The first-run wizard can help install Java/Maven, .NET, Python, and Electron
dependencies and launch some hosts, but **this Lab does not run installers or
launch programs**. Start Python manually if it is selected.

## Experiment procedure

1. Select one or more backends. Node is selected by default.
2. Use **Check health (read-only)** to inspect availability without creating
   documents or jobs.
3. Select **Run selected document workflow**, read the confirmation, and approve
   to begin. The backends execute one at a time.
4. Inspect the result matrix, expandable per-operation trace, durations,
   error messages and cleanup status. Copy JSON evidence for an article or
   issue without including session tokens.

Each backend executes the same sequence:

- `GET /health`: verify availability and the runtime identity.
- `GET /workspaces`, optional `POST /workspaces`: find or create the
  persistent `DZONE Runtime Experiment Lab` fixture.
- `POST /documents`: create one temporary draft.
- `PUT /documents/{id}`: update title, status and tags.
- `GET /documents/{id}`: read back changed fields.
- `GET /documents?workspaceId=...`: read through a **second HTTP client**.
- `POST /documents/{id}/process`: request an `extract-text` job.
- `GET /jobs/{id}`: confirm job identity and linkage.
- `DELETE /documents/{id}`, then a list read: best-effort document cleanup
  and verification even if an earlier operation failed.

The workspace is retained for reuse because the OpenAPI contract currently
does not expose a workspace deletion endpoint. Job history can remain after
document cleanup. If cleanup fails, the result is marked FAILED and the
temporary document may need manual removal. A health failure stops mutations
for that backend.

## What PASS means

PASS means all required client-visible contract operations completed with
matching IDs, status, tags, and job linkage **for that backend instance**.
A failed backend operation or cleanup is recorded as FAIL. Unreachable or
unexpected runtime identity is reported as unavailable. This is an
HTTP/API-level scenario, **not** an Electron or MAUI click test.

Backend stores are separate. Node persists through SQLite, while the current
Spring Boot, ASP.NET Core and Python demonstrations maintain independent data.
Replaying against a different backend creates/uses its own fixture workspace;
it does **not** migrate a document or demonstrate shared cross-backend state.

Operation durations are observed wall-clock times from the local browser.
They are useful diagnostic context, **not** controlled performance benchmarks.
Worker job acceptance and the returned job record are checked; asynchronous
job completion is not required for a PASS.

## Safety

- Backend URLs are a fixed allowlist of `127.0.0.1:3000/3100/3200/3300`.
  There is no user-controlled remote URL or arbitrary command input.
- Running the experiment requires an explicit confirmation.
- Each backend's document API supports local testing. Do not use the Lab with
  personal or sensitive documents or expose demonstration servers publicly.
- Installation, local admin token exchange and process launching remain in
  the separate secured Node management functionality.
- Results are kept in this browser tab and can be copied as JSON. There is no
  automatic upload or telemetry.

## Verification

Run the focused tests:

```bash
node --check apps/hosts/admin/public/runtimeExperimentCore.js
node --check apps/hosts/admin/public/runtimeExperimentLab.js
node --check apps/hosts/admin/public/app.js
node --test tests/runtimeExperiment.test.js tests/localRuntimeSecurity.test.js tests/server.test.js tests/contractCoverage.test.js tests/webClient.test.js tests/setupWizard.test.js
```

CI verifies the new scenario against a real local Node test server and exercises
failure/cleanup cases using fakes. The existing backend-specific integration
tests are separate evidence and may require Java, .NET or Python installed.
A live Windows check against all four locally running implementations, with
actual captured evidence, is required before claiming full cross-runtime
acceptance.
