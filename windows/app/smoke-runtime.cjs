const fs = require('node:fs')
const path = require('node:path')

function monitor(app, window, { probe } = {}) {
  let done = false
  const data = app.getPath('userData')
  function finish(code, details) {
    if (done) return
    done = true
    fs.writeFileSync(path.join(data, 'startup-report.json'), JSON.stringify({
      ok: code === 0, data, node: process.versions.node, electron: process.versions.electron, ...details,
    }, null, 2))
    app.exit(code)
  }
  // Both renderer and main-process networking are disabled for this explicit check mode.
  globalThis.fetch = async () => { throw new Error('Network disabled during startup check') }
  const session = window.webContents.session
  session.setPermissionRequestHandler((_wc, _permission, callback) => callback(false))
  session.setPermissionCheckHandler(() => false)
  session.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*'] }, (_details, callback) => callback({ cancel: true }))
  window.webContents.on('render-process-gone', (_event, details) => finish(1, { error: details.reason }))
  window.webContents.on('did-fail-load', (_event, code, description) => finish(1, { error: `${code} ${description}` }))
  window.webContents.once('did-finish-load', async () => {
    try {
      const result = await window.webContents.executeJavaScript(`new Promise((resolve,reject)=>{
        const start=Date.now();const check=()=>{
          const root=document.getElementById('root');
          if(root?.children.length&&root.querySelector('[data-tasks-ready="true"]')){
            const storageKey='__saturday_startup_check__';
            localStorage.setItem(storageKey,'isolated');
            const storage=localStorage.getItem(storageKey)==='isolated';localStorage.removeItem(storageKey);
            resolve({rootChildren:root.children.length,bridge:typeof window.webkit?.messageHandlers?.saturday?.postMessage==='function',storage});
          }else if(Date.now()-start>10000)reject(new Error('React root did not render'));else setTimeout(check,100);
        };check();
      })`)
      if (!result.bridge || !result.storage) throw new Error('Bridge or localStorage check failed')
      const checks = probe ? await probe(window) : undefined
      // Exercise the guard without starting scans, recording, AI, or changing task data.
      await window.webContents.executeJavaScript(`['aiStatus','aiChat','scanApplication','scanChat','startDictation','addTask'].forEach(action=>window.webkit.messageHandlers.saturday.postMessage({action}))`)
      await new Promise(resolve=>setTimeout(resolve,500))
      const image = await window.webContents.capturePage()
      fs.writeFileSync(path.join(data, 'startup.png'), image.toPNG())
      finish(0, { ...result, ...(checks ? { checks } : {}) })
    } catch (error) { finish(1, { error: probe ? error.stack : error.message }) }
  })
  setTimeout(() => finish(1, { error: 'Startup timeout' }), probe ? 60000 : 25000).unref()
}
module.exports = { monitor }
