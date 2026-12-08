# Paper 5 — Native Spring Boot and Node.js evidence capture

**Step 2 of the Paper 5 implementation program.** This procedure runs real HTTP calls against two already-running native processes using the **same SQLite metadata file**. It records facts to a JSON artifact rather than marking a figure green in advance.

## Supported proof versus outstanding evidence

The repository's PR #40 checks completed successfully on both full four-runtime CI jobs (Windows and Linux). The existing [shared-SQLite integration test](../tests/sharedSqliteModes.test.js#L143-L192) already verifies creation, update, independent runtime readback, queued-job visibility, and deletion. This does **not** substitute for a fresh VM's versions, installation logs, native app screenshots or MAUI UI readback.

The new [capture script](../scripts/capture-paper5-evidence.js) creates one independent, uniquely named workspace and document. It never uses the privileged installer/launcher API, never deletes existing user documents, and automatically attempts to remove its own document afterward. The workspace remains, because the public API has no workspace-delete operation. In shared mode, job processing is not asserted completed.

## Prerequisites and process launch (Windows 11)

Install Git, Node.js, JDK 17+ and Maven once, as documented in [the clean VM installation guide](./paper5-clean-windows-install.md). Clone the repository and run `npm install`.

In **PowerShell A**:

```powershell
cd C:\DZONE\multi-platform-arch
$env:DZONE_STORAGE_MODE = "shared"
$env:DZONE_SHARED_SQLITE_PATH = "C:\DZONE\multi-platform-arch\data\platform.sqlite"
npm run start:admin
```

This runs Node/Central Admin on `127.0.0.1:3400`. Keep the process running.

In **PowerShell B**:

```powershell
cd C:\DZONE\multi-platform-arch
$env:DZONE_STORAGE_MODE = "shared"
$env:DZONE_SHARED_SQLITE_PATH = "C:\DZONE\multi-platform-arch\data\platform.sqlite"
mvn -B -f apps/backends/spring/pom.xml clean package
mvn -f apps/backends/spring/pom.xml spring-boot:run
```

This runs Spring Boot on `127.0.0.1:3200`. Both runtimes must use the *same absolute database path*. If those ports are occupied by unrelated services, stop them or use an isolated test VM. Do not silently substitute another backend.

In **PowerShell C**:

```powershell
cd C:\DZONE\multi-platform-arch
Invoke-RestMethod http://127.0.0.1:3400/health
Invoke-RestMethod http://127.0.0.1:3200/health
```

The expected runtime identities are `node` and `spring-boot`. If Node's management configuration forces independent storage, change it in the local UI and verify mode first. The evidence script refuses to accept a Node runtime not reporting `shared`.

## Capture the real document operation and its result

The command below **writes a uniquely named fixture**, then attempts cleanup. Run it on a disposable VM or a test checkout and explicitly acknowledge the write using `--execute`:

```powershell
npm run evidence:paper5 -- --execute --output data/runtime/paper5-spring-node-evidence.json
```

Expected sequence (only show PASS after real calls succeed):

| Step | Executing runtime | Actual check |
|---|---|---|
| Identify both processes | Spring and Node | Correct runtime identity and `ok` |
| Verify Node storage mode | Node | Shared SQLite selected |
| Create workspace/document | Spring | Draft document with unique ID |
| Cross-runtime draft read | Node | Same title, status and ID |
| Update document | Spring | Changed title, `review` status and tags |
| Independent API readback | Node | Same record visible by ID and workspace list |
| Queue `extract-text` | Spring | Processing job accepted and linked |
| Read job across runtimes | Node | Same job; status is `queued`, not completed |
| Delete test document | Spring | Delete request accepted |
| Verify absence | Node | No document with that ID remains |

The CLI prints each step, writes a JSON report, and exits nonzero when the result or cleanup fails. A failed operation is not converted into a success merely because cleanup subsequently passed.

The JSON contains: source commit SHA when available, OS/Node version, selected URLs and runtime identity, all observed step outcomes/timings, document/workspace/job IDs, review status, job status, cleanup result, plus explicit `hostUiVerified: false`.

**Limitations:**
- The HTTP request originates from a test runner, not from simulated clicks on Web/Electron/MAUI.
- The script does not independently inspect SQLite bytes; the proof is successful cross-runtime readback with an explicitly configured shared path.
- A workspace remains after the temporary document has been deleted; job history may remain.
- The shared-mode worker is paused, so accepting an `extract-text` job is not extraction completion.
- A fresh Windows VM and native MAUI document readback must be recorded separately to complete those gates.

## Recorded CI execution — 8 December 2026

The dedicated [Paper 5 Spring-to-Node execution workflow](https://github.com/expert10000/multi-platform-arch/actions/runs/48066573514) executed the same scenario with **real Spring Boot and Node.js processes** against a temporary shared SQLite file on two GitHub-hosted runners.

| Environment | CI outcome | Document scenario | Evidence artifact |
|---|---|---|---|
| Ubuntu latest | PASS | All 11 recorded operations succeeded | `paper5-evidence-ubuntu-latest` (artifact ID `16170536644`) |
| Windows 2025 | PASS | All 11 recorded operations succeeded | `paper5-evidence-windows-2025` (artifact ID `16168974180`) |

The job logs explicitly report PASS for: runtime identities, Node shared mode, Spring workspace creation, Spring draft creation, Node draft readback, Spring update to `review`, independent Node readback, Spring job acceptance, Node job inspection, Spring deletion, and Node confirmation of absence.

**Evidence provenance:** [run #48066573514](https://github.com/expert10000/multi-platform-arch/actions/runs/48066573514), source commit `00d86f76987eefed018f81377cdfe8cb8bac2be1`, both platform jobs successful. GitHub artifacts have finite retention (initial expiry 7 January 2027); preserve copies before they expire if they are needed for peer review.

This is **CI runner evidence**, not a clean, manually provisioned Windows VM result or a native Web/MAUI UI interaction. The job reports confirm HTTP operation results; do not invent individual elapsed times or document IDs without opening the JSON artifacts.

## Capture proof for Figure 4

Create a publication evidence directory, save the JSON report and the Node/Spring terminal logs, and capture a screenshot from **Architecture Explorer → Web + Spring Boot → Document Demo**. In the screenshot show the selected backend URL, seven stages, document ID, `review` status and readback result.

A **Web + Spring** screenshot from the local UI and a **Spring → Node** cross-runtime JSON report are complementary tests. The Guided Document Demo's own readback uses two clients targeting the **same selected backend**, whereas this script explicitly crosses from Spring to Node. Do not label the former a multi-runtime readback.

For the article:

> The application workflow was first tested against Spring Boot using the documented HTTP contract. A separate Spring-to-Node scenario then updated a document through the Java service and verified the committed metadata through the Node adapter, using the same local SQLite file. The report records the concrete document ID, status, elapsed time and cleanup result.

Only replace the conditional phrasing above with definitive observed-result claims once the specific VM run and artifact have been collected. Preserve the actual output rather than inventing times or identifiers.

## Already-existing full integration check

After all four backend prerequisites are installed, the repository also supplies:

```powershell
npm run demo:storage:all
```

That runs the established isolated four-backend integration test using a temporary database and `DZONE_INTEROP_ALL=1`; it does not depend on the previously launched fixed-port services. This remains a separate proof from the explicit Spring-to-Node figure capture.
