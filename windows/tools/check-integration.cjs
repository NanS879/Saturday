const fs = require('node:fs'), path = require('node:path'), os = require('node:os'), crypto = require('node:crypto'), { spawn } = require('node:child_process')
require('../tooling.cjs').assertNode()
const data = fs.mkdtempSync(path.join(os.tmpdir(), 'saturday-tasks-test-')), token = crypto.randomUUID()
fs.writeFileSync(path.join(data, 'task-test.json'), JSON.stringify({ token }))
async function main() {
  const reports = []
  for (const phase of ['initial', 'restart', 'quit']) {
    const env = { ...process.env, SATURDAY_SMOKE_TEST: '1', SATURDAY_DATA_DIR: data, SATURDAY_TASK_TEST_DIR: data, SATURDAY_TASK_TEST_TOKEN: token, SATURDAY_INTEGRATION_PHASE: phase }
    delete env.ELECTRON_RUN_AS_NODE
    await new Promise((resolve, reject) => {
      const child = spawn(require('electron'), [path.join(__dirname, 'integration-main.cjs')], { env, stdio: 'inherit', windowsHide: true })
      const timer = setTimeout(() => { child.kill(); reject(Error('Integration check timed out: ' + data)) }, 70000)
      child.once('error', reject)
      child.once('exit', code => { clearTimeout(timer); code === 0 ? resolve() : reject(Error(`Integration phase ${phase} failed (${code}); ${data}`)) })
    })
    const report = JSON.parse(fs.readFileSync(path.join(data, 'startup-report.json'), 'utf8'))
    reports.push(report)
    if (!report.ok) throw Error(JSON.stringify(report))
    if (fs.existsSync(path.join(data, 'deepseek.key'))) throw Error('Unexpected API key access')
  }
  const out = path.resolve(__dirname, '../../outputs/integration-validation')
  fs.mkdirSync(out, { recursive: true })
  fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(reports, null, 2))
  for (const name of ['project.png', 'tools.png','display-settings.png','recognition.png']) if (fs.existsSync(path.join(data, name))) fs.copyFileSync(path.join(data, name), path.join(out, name))
  console.log('Integration PASS:', out)
}
main().catch(error => { console.error(error); try { console.error(fs.readFileSync(path.join(data, 'startup-report.json'), 'utf8')) } catch {} process.exitCode = 1 })
