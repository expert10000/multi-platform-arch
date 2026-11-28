# First-Run Setup Wizard (PR 2)

The Node Central Admin now contains a four-stage **First-Run Setup Wizard** above
its existing Local Tooling Installers cards. It runs in a browser at
`http://127.0.0.1:3000/` and uses only existing, explicitly allowlisted local
runtime actions from the Node backend.

## Open the wizard

1. Install Node.js 20+ and Git manually. On Windows, `winget` is used for the
   optional installer actions.
2. Clone the repository and run:
   ```powershell
   npm install
   npm run start:backend:node
   ```
3. Visit `http://127.0.0.1:3000/` and select **Local Setup**.
4. Follow **Start → Tools → Launch → Verify**.

## Stage behavior

- **Start:** confirm the local Node API is reachable; show the bootstrap commands.
- **Tools:** read the existing Python, .NET, Electron, Spring and MAUI setup
  status endpoints. Display current component state, explicit installer command,
  last output and log path. Do not infer readiness from `idle`.
  Tool installation is optional, requires an individual confirmation and uses
  only existing allowlisted methods (never arbitrary shell commands).
- **Launch:** launch the selected Node-compatible backend or desktop host
  after prerequisite checks. A launch request is not proof of healthy startup.
- **Verify:** check Node, Spring Boot and ASP.NET Core health endpoints and
  the Node workspace read API. Jump to the existing Document Flow to complete
  the UI walkthrough. Desktop windows must be verified by the reader.

The Java and Maven checks are both required for Spring. MAUI's current setup
runner can report a successful installation process, but does not independently
inventory an existing MAUI workload after restart. Accordingly the wizard shows
**unknown** rather than falsely claiming it is installed.

The Python backend is a manual launch in the current design. Installing Python
from the wizard does not silently launch the Python server.

## Safety boundaries

- The wizard is only for the **local Node Admin**; it is not an internet-hosted
  installer. It inherits the loopback, origin and session-token security gate
  introduced by PR 1.
- Every installation and runtime launch requires a separate confirmation in
  the browser. No auto-install on page load, status refresh or phase navigation.
- The frontend never accepts shell commands or script locations from the user.
- Outside Windows, the existing PowerShell/winget installers stay disabled and
  installation must be done manually using appropriate platform instructions.
- The Node status API works without elevated permissions; `winget` or MAUI
  setup may request elevation when triggered.
- Installer logs are local and can include diagnostic file paths. Do not post
  logs containing personal paths or secrets publicly without review.

## Tests

Run the focused checks without installing any tools:

```bash
node --check apps/hosts/admin/public/setupWizard.js
node --test tests/setupWizard.test.js tests/localRuntimeSecurity.test.js tests/server.test.js tests/contractCoverage.test.js tests/webClient.test.js
```

CI performs the same checks on the PR branch. The tests use mocked installation
operations, so they neither run `winget` nor invoke the real MAUI workload
installer.

### Windows acceptance checklist

On a disposable Windows test machine, verify Node-first bootstrap, open Local
Setup, refresh prerequisites, reject a confirmation, run one approved installer
if needed, inspect success/failure and logs, launch an available runtime, and
run read-only health checks. Confirm the Document Flow is unchanged. This manual
acceptance is still required before merging into the default branch.

PR 2 is based on PR 1 (`security/loopback-runtime-setup-gate`) while PR 1 remains
unmerged. After PR 1 merges, retarget or rebase PR 2 onto the default branch.
