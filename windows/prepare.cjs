const fs = require('node:fs')
const path = require('node:path')
const { assertNode, runNode, runNpm } = require('./tooling.cjs')

const scripts = ['quit.cjs', 'display.cjs', 'workspace.cjs', 'project-ai.cjs', 'ipc-policy.cjs', 'main.cjs', 'preload.cjs', 'course-scan.js', 'voice.ps1', 'scroll-chat.ps1', 'runtime-config.cjs', 'smoke-runtime.cjs', 'outside-clicks.cjs', 'mouse-clicks.ps1','task-store.cjs','candidate-store.cjs','ai-service.cjs','vision.cjs','portfolio.cjs','rehearsal.cjs','dictation.cjs','project-archive.cjs','planning.cjs','execution.cjs','collect-chat.cjs','chat-regions.cjs','inspect-chat.ps1','course-policy.cjs']
function syncResources({ runtime, frontend, desktop, icon }) {
  for (const file of [frontend, icon, ...scripts.map(name => path.join(desktop, name))]) {
    if (!fs.existsSync(file)) throw new Error(`准备输入缺失：${file}`)
  }
  // Replace only generated frontend files; keep OCR data and the runtime lockfile.
  fs.rmSync(path.join(runtime, 'frontend'), { recursive: true, force: true })
  fs.cpSync(frontend, path.join(runtime, 'frontend'), { recursive: true })
  for (const file of scripts) fs.copyFileSync(path.join(desktop, file), path.join(runtime, file))
  fs.copyFileSync(icon, path.join(runtime, 'app_icon.ico'))
}
function prepareRuntime({ skipFrontend = false, skipInstall = false } = {}) {
  assertNode()
  const root = path.join(__dirname, '..')
  const frontend = path.join(root, 'Frontend', 'SaturdayUI')
  const runtime = path.join(__dirname, 'app')
  if (!skipFrontend) runNode(path.join(frontend, 'scripts', 'build.mjs'), [], { cwd: frontend })
  if (!fs.existsSync(path.join(frontend, 'dist', 'index.html'))) throw new Error('缺少前端产物，请先运行 pnpm build。')
  syncResources({ runtime, frontend: path.join(frontend, 'dist'), desktop: __dirname,
    icon: path.join(__dirname, 'assets', 'saturday.ico') })
  if (!skipInstall) runNpm(['ci', '--omit=dev', '--no-audit', '--no-fund', '--ignore-scripts'], runtime)
  for (const file of ['chi_sim.traineddata', 'app_icon.ico', 'frontend/index.html', 'node_modules/tesseract.js/package.json', 'node_modules/@tesseract.js-data/chi_sim/package.json']) {
    if (!fs.existsSync(path.join(runtime, file))) throw new Error(`运行资源缺失：${file}`)
  }
  return runtime
}
if (require.main === module) {
  const allowed = new Set(['--skip-frontend', '--skip-install'])
  const args = process.argv.slice(2)
  if (args.some(arg => !allowed.has(arg))) { console.error('未知准备参数'); process.exitCode = 1 }
  else try { console.log('Runtime ready:', prepareRuntime({ skipFrontend: args.includes('--skip-frontend'), skipInstall: args.includes('--skip-install') })) }
  catch (error) { console.error('[prepare]', error); process.exitCode = 1 }
}
module.exports = { prepareRuntime, syncResources, scripts }
