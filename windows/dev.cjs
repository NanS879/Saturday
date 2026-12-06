const fs = require('node:fs')
const path = require('node:path')
const { spawn } = require('node:child_process')
const { prepareRuntime } = require('./prepare.cjs')

try {
  const args = process.argv.slice(2)
  if (args.some(arg => !['--skip-frontend', '--skip-install'].includes(arg))) throw new Error('支持参数：--skip-frontend、--skip-install')
  const runtime = prepareRuntime({ skipFrontend: args.includes('--skip-frontend'), skipInstall: args.includes('--skip-install') })
  const data = process.env.SATURDAY_DATA_DIR || path.join(__dirname, '..', 'outputs', 'dev-data')
  if (!path.isAbsolute(data)) throw new Error('SATURDAY_DATA_DIR 必须为绝对路径。')
  fs.mkdirSync(data, { recursive: true })
  console.log('开发数据目录：', data)
  const env = { ...process.env, SATURDAY_DATA_DIR: data }
  delete env.ELECTRON_RUN_AS_NODE
  const child = spawn(require('electron'), [runtime], { stdio: 'inherit', env })
  child.on('error', error => { console.error('[dev]', error); process.exitCode = 1 })
  child.on('exit', (code, signal) => { process.exitCode = signal ? 1 : code ?? 1 })
} catch (error) { console.error('[dev]', error); process.exitCode = 1 }
