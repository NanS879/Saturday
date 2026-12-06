const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawn } = require('node:child_process')
require('../tooling.cjs').assertNode()
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'saturday-panels-'))
const env = { ...process.env, SATURDAY_DATA_DIR: data, SATURDAY_SMOKE_TEST: '1' }
const args = process.argv.slice(2)
if (args.some(arg => arg !== '--desktop')) throw new Error('Only --desktop is supported')
// Native listener/injection is explicitly opt-in, never part of ordinary startup checks.
delete env.SATURDAY_NATIVE_CLICK_TEST
if (args.includes('--desktop')) env.SATURDAY_NATIVE_CLICK_TEST = '1'
delete env.ELECTRON_RUN_AS_NODE
console.log('Panel test data:', data)
const child = spawn(require('electron'), [path.join(__dirname, 'panel-test-main.cjs')], { env, stdio: 'inherit' })
const timeout = setTimeout(() => { child.kill(); console.error('Panel checks timed out'); process.exitCode = 1 }, 75000)
child.on('error', error => { clearTimeout(timeout); console.error(error); process.exitCode = 1 })
child.on('exit', code => {
  clearTimeout(timeout)
  try {
    const report = JSON.parse(fs.readFileSync(path.join(data, 'startup-report.json'), 'utf8'))
    if (code !== 0) throw new Error(`Panel test process exited ${code}: ${report.error}`)
    if (!report.ok || !report.checks) throw new Error(JSON.stringify(report))
    if (fs.existsSync(path.join(data, 'tasks.json')) || fs.existsSync(path.join(data, 'deepseek.key'))) throw new Error('Unexpected formal task/key write')
    const out = path.join(__dirname, '../../outputs/panel-validation')
    fs.mkdirSync(out, { recursive: true })
    fs.copyFileSync(path.join(data, 'startup-report.json'), path.join(out, 'report.json'))
    fs.copyFileSync(path.join(data, 'startup.png'), path.join(out, 'panels.png'))
    console.log('Panel PASS:', JSON.stringify(report.checks), out)
  } catch (error) { console.error('[panel checks]', error); process.exitCode = 1 }
})
