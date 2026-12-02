# One-command Central Admin onboarding (Windows)

This is the recommended interactive entry point for the DZone Paper 5 local
document application. It needs Node.js 22+ and a clone of the repository.

```powershell
cd D:\multi-platform-arch-latest
git fetch origin
git switch --track origin/feature/admin-first-run-shared-storage
npm install
npm run start:admin
```

Open **http://127.0.0.1:3000/** and choose **Local Setup / First-Run Setup Wizard**.

The wizard has five stages:

1. **Start:** Confirm the local Node server is healthy.
2. **Tools:** Check Python, .NET SDK 10 and Java 17/Maven. Install missing
   prerequisites individually using the UI, after reviewing each confirmation.
   Electron and MAUI are optional for the backend document demo. The wizard
   does not request administrator privileges without approval.
3. **Storage:** Choose **Mode A – Independent** or **Mode B – Shared SQLite**.
   The same **SQLite Storage Mode** toggle is now displayed directly above
   the six cards under **Local Tooling Installers**. It shows the active mode,
   actual database path and worker state. Clicking the inactive mode asks for
   explicit confirmation, then verifies the restarted server before marking
   the new mode active. Switching is unavailable when Central Admin is not
   started using `npm run start:admin`.
   The managed Central Admin saves the selection to
   `data/runtime/admin-storage.json` and restarts its Node child. The browser
   connection briefly drops; click **Check active storage mode**.
   SQLite is embedded: no separate database installation.
4. **Launch:** Launch Python, Spring Boot and ASP.NET Core using the UI,
   individually with confirmation. Those processes inherit the selected
   database mode from the managed Node backend; no second environment-variable
   setup in separate terminals is needed. The fixed ports are 3100, 3200 and
   3300. Central Admin itself runs on port 3000.
5. **Verify:** Check backend health. Open Experiment Lab and run either
   individual backend contract experiments (Mode A) or the single document
   crossing Node → Spring → ASP.NET → Python → Node (Mode B).

**To change storage mode:** stop the three managed backends from the Launch
stage (or manually stop existing external processes). Then choose the other
mode. The server rejects the change if the backends are still listening.
Central Admin restarts with a new local admin token; the browser client
refreshes this token automatically on its next privileged operation.

**State boundaries:** switching modes never migrates or deletes previous
documents. Independent mode uses a dedicated Node SQLite file plus three
in-memory stores. Shared mode uses `data/shared-platform.sqlite`. Do not
copy this database over a live writer or place it on an SMB/NFS/cloud-mounted
directory. All processes must be on the same machine.

**Workers:** automatic workers remain paused in shared SQLite mode until a
safe cross-process claim mechanism is implemented. The experiment checks
queued-job record visibility, not completed content extraction. Uploaded
file bytes remain in per-backend file roots.

**Security:** runtime installation/configuration/launch endpoints are
loopback-only, same-origin and token-protected. The API does not accept
arbitrary executable paths, shell commands or database-file paths.

**Alternative:** `npm run start:backend:node` still works, but it does not
provide UI-configurable storage selection/restart. Use `npm run start:admin`
for the complete first-run wizard.

**Manual acceptance gates:** Confirm all four backends run on the reader's
Windows machine and that managed mode switching works after a fresh clone.
The setup actions require user confirmation; CI does not silently install
system-wide tools with winget.
