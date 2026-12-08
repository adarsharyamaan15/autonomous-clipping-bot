const { contextBridge, ipcRenderer } = require("electron");
contextBridge.exposeInMainWorld(
  "studioSettings",
  Object.freeze({
    save: (values) => ipcRenderer.invoke("studio:save-settings", values),
    status: () => ipcRenderer.invoke("studio:settings-status"),
  }),
);
