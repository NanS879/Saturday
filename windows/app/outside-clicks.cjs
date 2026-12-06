const path = require('node:path')
const { spawn } = require('node:child_process')
function startClickListener({ directory, onClick, onRelease, onError, onReady = () => {} }) {
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', path.join(directory, 'mouse-clicks.ps1')], { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] })
  let buffer = '', stopped = false, ready = false
  const fail = () => { if (!stopped) onError(new Error('Windows 点击监听不可用；外部收起功能不可用，请重启应用。')) }
  const timeout = setTimeout(() => { if (!ready) { fail(); stop() } }, 15000)
  child.stdout.on('data', chunk => {
    buffer += chunk.toString()
    let end
    while ((end = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, end); buffer = buffer.slice(end + 1)
      try {
        const message = JSON.parse(line)
        if (message.ready) { ready = true; clearTimeout(timeout); onReady() }
        else if (message.kind === 'up') onRelease()
        else if (message.kind === 'down' && Number.isInteger(message.x) && Number.isInteger(message.y)) onClick(message)
      } catch { /* Ignore diagnostic text, never forward it as a click. */ }
    }
  })
  child.stderr.on('data', () => {})
  child.on('error', fail)
  child.on('exit', () => { clearTimeout(timeout); fail() })
  child.stdin.on('error', () => {})
  function stop() {
    if (stopped) return
    stopped = true; clearTimeout(timeout); child.stdin.end()
    const kill = setTimeout(() => { if (child.exitCode === null) child.kill() }, 1500)
    kill.unref()
  }
  return stop
}
function outsideClickPoint(event, { window, screen, dragging }) {
  if (!window || window.isDestroyed() || !window.isVisible() || dragging) return null
  if (event.target === window.getNativeWindowHandle().readBigUInt64LE().toString()) return null
  const point = screen.screenToDipPoint({ x: event.x, y: event.y })
  const bounds = window.getBounds()
  return { x: point.x - bounds.x, y: point.y - bounds.y, source: 'native-mousedown' }
}
module.exports = { startClickListener, outsideClickPoint }
