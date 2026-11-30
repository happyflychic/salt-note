const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('saltNote', {
  getState: () => ipcRenderer.invoke('state:get'),
  create: (note) => ipcRenderer.invoke('note:create', note),
  update: (id, changes) => ipcRenderer.invoke('note:update', id, changes),
  detach: (id) => ipcRenderer.invoke('note:detach', id),
  close: (id) => ipcRenderer.invoke('note:close', id),
  crumple: (id) => ipcRenderer.invoke('note:crumple', id),
  flatten: (id) => ipcRenderer.invoke('note:flatten', id),
  restore: (id) => ipcRenderer.invoke('note:restore', id),
  remove: (id) => ipcRenderer.invoke('note:remove', id),
  onState: (callback) => {
    const listener = (_event, state) => callback(state);
    ipcRenderer.on('state:changed', listener);
    return () => ipcRenderer.removeListener('state:changed', listener);
  }
});
