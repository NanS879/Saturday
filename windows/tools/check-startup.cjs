const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawn } = require('node:child_process')
const crypto = require('node:crypto')
const { assertNode } = require('../tooling.cjs')

function checkStartup({ executable, runtime, label = 'source' }) {
  // Reject old preview packages that do not honor the isolation settings.
  const target = runtime || path.join(path.dirname(executable), 'resources', 'app')
  if (JSON.parse(fs.readFileSync(path.join(target, 'package.json'), 'utf8')).main !== 'main.cjs') throw new Error('不支持此启动入口。')
  for (const file of ['main.cjs', 'runtime-config.cjs', 'smoke-runtime.cjs', 'preload.cjs','task-store.cjs']) {
    const digest = entry => crypto.createHash('sha256').update(fs.readFileSync(entry)).digest('hex')
    if (digest(path.join(target, file)) !== digest(path.join(__dirname, '..', file))) throw new Error(`检查目标不是当前隔离版本：${file}；请重新准备或构建，不能检查旧预览包。`)
  }
  const data = fs.mkdtempSync(path.join(os.tmpdir(), 'saturday-startup-'))
  console.log('隔离检查数据：', data)
  const env = { ...process.env, SATURDAY_DATA_DIR: data, SATURDAY_SMOKE_TEST: '1' }
  delete env.ELECTRON_RUN_AS_NODE
  return new Promise((resolve, reject) => {
    const child = spawn(executable, runtime ? [runtime] : [], { env, stdio: 'inherit', windowsHide: true })
    const timer = setTimeout(() => { child.kill(); reject(new Error(`启动检查超时；保留数据于 ${data}`)) }, 40000)
    child.once('error', error => { clearTimeout(timer); reject(error) })
    child.once('exit', (code, signal) => {
      clearTimeout(timer)
      try {
        if (code !== 0) throw new Error(`程序退出码 ${code}，信号 ${signal || '无'}；数据 ${data}`)
        const report = JSON.parse(fs.readFileSync(path.join(data, 'startup-report.json'), 'utf8'))
        if (!report.ok || path.resolve(report.data) !== path.resolve(data)) throw new Error(`隔离报告异常：${data}`)
        for (const file of ['deepseek.key', 'tasks.json']) {
          if (fs.existsSync(path.join(data, file))) throw new Error(`检查不应生成 ${file}`)
        }
        const out = path.join(__dirname, '..', '..', 'outputs', 'build-validation', label)
        fs.mkdirSync(out, { recursive: true })
        for (const file of ['startup-report.json', 'startup.png']) fs.copyFileSync(path.join(data, file), path.join(out, file))
        console.log('Startup PASS:', out)
        resolve({ ...report, reportDirectory: out })
      } catch (error) { reject(error) }
    })
  })
}
if (require.main === module) {
  try {
    assertNode()
    const args = process.argv.slice(2)
    if (args.length && (args.length !== 2 || args[0] !== '--exe' || !path.isAbsolute(args[1]))) throw new Error('用法：npm run check:startup [-- --exe 绝对路径]')
    const target = args[1]
    checkStartup({ executable: target || require('electron'), runtime: target ? undefined : path.join(__dirname, '..', 'app'), label: target ? 'packaged' : 'source' })
      .catch(error => { console.error('[startup check]', error); process.exitCode = 1 })
  } catch (error) { console.error('[startup check]', error); process.exitCode = 1 }
}
module.exports = { checkStartup }
