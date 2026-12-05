const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("dzoneDesktop", {
  openBrowser: (routePath, baseUrl) =>
    ipcRenderer.invoke("open-platform-browser", { path: routePath, baseUrl }),
  onBackendChanged: (callback) => {
    if (typeof callback !== "function") return;
    ipcRenderer.on("selected-backend-changed", (_event, backendUrl) => callback(backendUrl));
  }
});
