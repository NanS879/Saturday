const { BrowserWindow, screen } = require('electron')
const { spawn } = require('node:child_process')
const path = require('node:path')
const assert = require('node:assert/strict')
const { startClickListener, outsideClickPoint } = require('../outside-clicks.cjs')
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
async function runDesktop(window) {
  const js = code => window.webContents.executeJavaScript(code)
  const bounds = window.getBounds()
  const target = new BrowserWindow({ x: bounds.x + Math.round(bounds.width/2), y: bounds.y + Math.round(bounds.height/2), width: 260, height: 150, frame: false, show: false, webPreferences: { sandbox: true, contextIsolation: true, nodeIntegration: false } })
  let stop, down = 0, verifiedClicks = 0
  try {
    await target.loadURL('data:text/html,<body style="background:lightblue">Saturday owned click target<script>window.testClicks=0;document.addEventListener("mousedown",()=>window.testClicks++)</script>')
    target.setAlwaysOnTop(true); target.showInactive()
    const handle = target.getNativeWindowHandle().readBigUInt64LE().toString()
    await new Promise((resolve, reject) => {
      stop = startClickListener({ directory: path.join(__dirname, '..'), onReady: resolve, onError: reject, onRelease() {}, onClick(event) {
        down++
        const point = outsideClickPoint(event, { window, screen, dragging: false })
        if (point) window.webContents.send('saturday-event', 'saturday-outside-click', point)
      } })
    })
    async function mouse(point, mode) {
      const before=mode==='click'?await target.webContents.executeJavaScript('window.testClicks'):0
      const physical = screen.dipToScreenPoint(point)
      await new Promise((resolve,reject) => {
        const child = spawn('powershell.exe', ['-NoProfile','-NonInteractive','-ExecutionPolicy','Bypass','-File',path.join(__dirname,'test-desktop-click.ps1'),'-X',String(physical.x),'-Y',String(physical.y),'-ExpectedTarget',handle,'-Mode',mode], { windowsHide:true })
        let error = ''; child.stderr.on('data',chunk=>{error+=chunk})
        const timer=setTimeout(()=>{child.kill();reject(new Error('Native test injection timeout'))},10000)
        child.on('error',reject)
        child.on('exit',code=>{clearTimeout(timer);code===0?resolve():reject(new Error(`Native controlled input failed: ${error}`))})
      })
      await pause(100)
      if(mode==='click'){const after=await target.webContents.executeJavaScript('window.testClicks');assert.equal(after-before,1,'Each controlled injection must produce exactly one received click');verifiedClicks++}
    }
    await js(`document.querySelector('[aria-label="暂时关闭核对卡片"]').click();`); await pause(50)
    await js(`window.__panelTest.click('[aria-label="主要功能"]')`); await pause(80)
    assert.ok(await js(`!!window.__panelTest.find('.task-window')`))
    const panel = await js(`(()=>{const r=document.querySelector('.task-window').getBoundingClientRect();return{x:Math.round(r.x+20),y:Math.round(r.y+20)}})()`)
    const gap = await js(`(()=>{const a=document.querySelector('.floating-controls').getBoundingClientRect(),b=document.querySelector('.task-window').getBoundingClientRect();return{x:Math.round(b.right<=a.left?(b.right+a.left)/2:(a.right+b.left)/2),y:Math.round(a.top+20)}})()`)
    await mouse({ x: bounds.x+gap.x, y: bounds.y+gap.y },'move')
    assert.ok(await js(`!!window.__panelTest.find('.task-window')`),'Crossing rail/panel gap must preserve the panel')
    await mouse({ x: bounds.x+panel.x, y: bounds.y+panel.y },'move')
    const rect=target.getBounds(), point={x:rect.x+100,y:rect.y+70}
    await mouse(point,'move')
    assert.equal(down,0,'Movement must not emit click notifications')
    assert.ok(await js(`!!window.__panelTest.find('.task-window')`),'Moving out must preserve browse panel')
    await mouse(point,'click')
    assert.equal(await target.webContents.executeJavaScript('window.testClicks'),1,'Underlying test window must receive the first click')
    assert.equal(down,1,'Exactly one native down expected')
    assert.equal(await js(`!!window.__panelTest.find('.task-window')`),false,'Real external click must dismiss browser panel')
    await pause(900)
    assert.ok(await js(`(()=>{const el=document.querySelector('.floating-controls'),r=el.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&getComputedStyle(el.parentElement).opacity==='1'&&!document.querySelector('.edge-recall')})()`),'Real external click must leave the toolbar visible')
    await js(`window.__panelTest.click('.floating-controls')`); await pause(40)
    await js(`window.__panelTest.click('[aria-label="主要功能"]')`); await pause(40)
    await js(`window.__panelTest.click('[aria-label="添加"]')`); await pause(40)
    await mouse(point,'click')
    assert.equal(await js(`window.__panelTest.find('.add-todo-dialog-layer input[aria-label="待办事项"]').value`),'合成新增草稿')
    await js(`window.__panelTest.click('.add-todo-dialog-layer .deadline-day')`); await pause(50)
    await mouse(point,'click')
    assert.equal(await js(`!!window.__panelTest.find('.add-todo-dialog-layer .deadline-editor')`),false)
    assert.ok(await js(`!!window.__panelTest.find('.add-todo-dialog-layer')`))
    assert.equal(verifiedClicks,3,'All three controlled clicks including popup dismiss must pass through')
    return { nativeMovement: true, nativeGapCrossing: true, nativeOutsideDismiss: true, nativeToolbarStaysVisible: true, nativeEditorProtected: true, nativeNestedDismiss: true, firstClickPassedThrough: true, verifiedClicks,receivedLifetimeClicks:await target.webContents.executeJavaScript('window.testClicks'),scaleFactor: screen.getPrimaryDisplay().scaleFactor }
  } finally { stop?.(); target.destroy() }
}
module.exports = { runDesktop }
