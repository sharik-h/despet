const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("petApi", {
  getSettings: () => ipcRenderer.invoke("settings:get"),
  updateSettings: (patch) => ipcRenderer.send("settings:update", patch),
  requestAnchor: () => ipcRenderer.send("pet:anchor"),
  resampleBackground: () => ipcRenderer.send("pet:resample-background"),
  onSettingsUpdated: (handler) => ipcRenderer.on("settings-updated", (_event, settings) => handler(settings)),
  onActivityStatusUpdated: (handler) =>
    ipcRenderer.on("activity-status-updated", (_event, status) => handler(status)),
  onBackgroundContrast: (handler) =>
    ipcRenderer.on("background-contrast", (_event, payload) => handler(payload)),
});
