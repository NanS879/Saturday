const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('webkit', {
  messageHandlers: {
    saturday: { postMessage: body => ipcRenderer.send('saturday-action', body) },
  },
})
contextBridge.exposeInMainWorld('saturdayPlatform', 'windows')
contextBridge.exposeInMainWorld('saturdayTasks', {request: body => ipcRenderer.invoke('saturday-tasks-request',body)})
contextBridge.exposeInMainWorld('saturdayTaskCheck',process.env.SATURDAY_SMOKE_TEST==='1')

ipcRenderer.on('saturday-event', (_event, name, detail) => {
  window.dispatchEvent(new CustomEvent(name, { detail }))
})
