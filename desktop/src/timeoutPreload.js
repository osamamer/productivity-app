const { contextBridge, ipcRenderer } = require('electron');

// For the countdown window, a local page Claritard owns.
contextBridge.exposeInMainWorld('timeoutWindow', {
    onState: callback => ipcRenderer.on('timeout:state', (_event, state) => callback(state)),
    open: () => ipcRenderer.send('timeout:open'),
    cancel: () => ipcRenderer.send('timeout:cancel'),
});
