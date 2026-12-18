const { app, BrowserWindow, ipcMain, shell } = require("electron");
const path = require("node:path");

const configuredBackendUrl = process.env.DZONE_BACKEND_URL;
const backendUrl = configuredBackendUrl || "http://localhost:3400";
const browserPaths = new Set(["/admin/", "/web/"]);
const hasSingleInstanceLock = app.requestSingleInstanceLock({ backendUrl });
let mainWindow = null;
const reportToken=process.env.DZONE_HOST_TOKEN;
const reportAdmin=process.env.DZONE_HOST_ADMIN_URL;
ipcMain.handle("report-host-health",async(event,payload)=>{
 if(!mainWindow||event.sender!==mainWindow.webContents||event.senderFrame!==mainWindow.webContents.mainFrame)return false;
 if(!reportToken||!/^http:\/\/127\.0\.0\.1:[0-9]{1,5}$/.test(reportAdmin||""))return false;
 try{
  const result=await fetch(reportAdmin+"/runtime/hosts/electron/report",{method:"POST",headers:{"content-type":"application/json","x-dzone-host-token":reportToken},body:JSON.stringify({pid:process.pid,backendUrl:payload.backendUrl,ok:payload.ok===true,runtime:payload.runtime,visible:mainWindow.isVisible()}),signal:AbortSignal.timeout(2000),redirect:"error"});
  return result.ok;
 }catch{return false;}
});

function browserUrl(baseUrl, routePath) {
  if (!browserPaths.has(routePath)) {
    throw new Error("Unsupported browser route.");
  }

  const url = new URL(routePath, baseUrl);
  if (!["http:", "https:"].includes(url.protocol)) {
    throw new Error("Unsupported browser protocol.");
  }
  return url.toString();
}

function createWindow() {
  mainWindow = new BrowserWindow({
    width: 1280,
    height: 860,
    minWidth: 960,
    minHeight: 680,
    title: "DZONE Desktop Host",
    backgroundColor: "#f2f5f7",
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      preload: path.join(__dirname, "preload.cjs")
    }
  });

  mainWindow.loadFile(path.join(__dirname, "renderer", "index.html"), {
    query: configuredBackendUrl ? { backendUrl: configuredBackendUrl } : {}
  });

  mainWindow.on("closed", () => {
    mainWindow = null;
  });
}

ipcMain.handle("open-platform-browser", async (_event, payload) => {
  const url = browserUrl(payload?.baseUrl || backendUrl, payload?.path);
  await shell.openExternal(url);
  return url;
});

if (!hasSingleInstanceLock) {
  app.quit();
} else {
  app.on("second-instance", (_event, _argv, _cwd, additionalData) => {
    // Single-instance focus alone would preserve the previously selected backend.
    // A follow-up launch can update the existing renderer explicitly.
    const nextBackend = additionalData?.backendUrl;
    if (typeof nextBackend === "string" && /^http:\/\/127\.0\.0\.1:3(?:400|100|200|300)$/.test(nextBackend)) {
      mainWindow?.webContents.send("selected-backend-changed", nextBackend);
    }
    if (!mainWindow) {
      createWindow();
      return;
    }
    if (mainWindow.isMinimized()) {
      mainWindow.restore();
    }
    mainWindow.focus();
  });

  app.whenReady().then(() => {
    createWindow();

    app.on("activate", () => {
      if (BrowserWindow.getAllWindows().length === 0) {
        createWindow();
      }
    });
  });
}

app.on("window-all-closed", () => {
  if (process.platform !== "darwin") {
    app.quit();
  }
});
