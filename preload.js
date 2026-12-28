const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('jarvis', {
  config: () => ipcRenderer.invoke('config'),
  ready: () => ipcRenderer.send('ready'),
  onAudio: (f) => ipcRenderer.on('audio', (_, m) => f(m)),
  onVisible: (f) => ipcRenderer.on('visible', (_, v) => f(v)),
  onMoving: (f) => ipcRenderer.on('moving', (_, v) => f(v)),
  ctrlHover: (on) => ipcRenderer.send('ctrl-hover', on),
  dragStart: () => ipcRenderer.send('drag-start'),
  dragEnd: () => ipcRenderer.send('drag-end'),
  onMode: (f) => ipcRenderer.on('mode', (_, v) => f(v)),
  onDemo: (f) => ipcRenderer.on('demo', (_, v) => f(v)),
});
