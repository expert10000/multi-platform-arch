# One-command Central Admin onboarding (Windows)

This is the recommended interactive entry point for the DZone Paper 5 local
document application. It needs Node.js 22+ and a clone of the repository.

```powershell
git clone https://github.com/expert10000/multi-platform-arch.git
cd multi-platform-arch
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
3. **Data:** Confirm the default shared SQLite database
   `data/platform.sqlite`. All runtime implementations use that file unless
   overridden. The isolated test mode is an advanced option in the single
   Shared Data Configuration panel below the wizard. An explicit change is
   saved in `data/runtime/admin-storage.json` and restarts the Node child.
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
stage (or manually stop existing external processes). Then choose the optional isolated
or default shared mode in the advanced configuration panel. The server rejects the change if the backends are still listening.
Central Admin restarts with a new local admin token; the browser client
refreshes this token automatically on its next privileged operation.

**State boundaries:** switching modes never migrates or deletes previous
documents. Independent mode uses `data/isolated-node.sqlite` for Node plus three
in-memory stores. Shared mode uses `data/platform.sqlite` by default.
Previous `data/shared-platform.sqlite` files are not migrated automatically;
use `DZONE_SHARED_SQLITE_PATH` to select an existing one. Do not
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
