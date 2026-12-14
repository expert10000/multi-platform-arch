const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("dzoneDesktop", {
  reportHealth: (payload) => ipcRenderer.invoke("report-host-health",payload),
  openBrowser: (routePath, baseUrl) =>
    ipcRenderer.invoke("open-platform-browser", { path: routePath, baseUrl }),
  onBackendChanged: (callback) => {
    if (typeof callback !== "function") return;
    ipcRenderer.on("selected-backend-changed", (_event, backendUrl) => callback(backendUrl));
  }
});
