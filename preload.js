const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('jarvis', {
  config: () => ipcRenderer.invoke('config'),
  ready: () => ipcRenderer.send('ready'),
  onAudio: (f) => ipcRenderer.on('audio', (_, m) => f(m)),
  onVisible: (f) => ipcRenderer.on('visible', (_, v) => f(v)),
  onMoving: (f) => ipcRenderer.on('moving', (_, v) => f(v)),
  onColors: (f) => ipcRenderer.on('colors', (_, v) => f(v)),
  onMode: (f) => ipcRenderer.on('mode', (_, v) => f(v)),
});
