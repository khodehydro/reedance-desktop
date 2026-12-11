// Probe-only bridge: hand rendered files to the e2e runner (never shipped).
const { contextBridge, ipcRenderer } = require("electron");

contextBridge.exposeInMainWorld("probe", {
  save: (name, bytes) => ipcRenderer.invoke("probe:save", name, bytes),
});
