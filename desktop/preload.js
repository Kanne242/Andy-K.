// Schmale Brücke für die Seite „KI-Clips“: nur diese Befehle, kein Zugriff auf Node.js.
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('akmKI', {
  status: () => ipcRenderer.invoke('ki:status'),
  setup: () => ipcRenderer.invoke('ki:setup'),
  cancelSetup: () => ipcRenderer.invoke('ki:cancelSetup'),
  start: (opts) => ipcRenderer.invoke('ki:start', opts || {}),
  stop: () => ipcRenderer.invoke('ki:stop'),
  log: () => ipcRenderer.invoke('ki:log'),
  openFolder: () => ipcRenderer.invoke('ki:openFolder'),
  onChange: (fn) => { const h = (_e, st, line) => fn(st, line); ipcRenderer.on('ki:change', h); return () => ipcRenderer.off('ki:change', h); },
});
