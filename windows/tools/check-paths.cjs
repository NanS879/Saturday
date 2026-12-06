// Run the real frontend build and resource preparation in relocated source trees.
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const { runNode } = require('../tooling.cjs')
const { checkStartup } = require('./check-startup.cjs')

const project = path.resolve(__dirname, '../..')
const scratch = fs.mkdtempSync(path.join(os.tmpdir(), 'saturday-paths-'))
async function main() {
try {
  for (const name of ['ordinary', '中文 空格 ! &']) {
    const root = path.join(scratch, name)
    const frontend = path.join(root, 'Frontend/SaturdayUI')
    const desktop = path.join(root, 'windows')
    fs.mkdirSync(desktop, { recursive: true })
    fs.cpSync(path.join(project, 'Frontend/SaturdayUI'), frontend, {
      recursive: true,
      filter: source => !['node_modules', 'dist'].includes(path.basename(source)),
    })
    fs.symlinkSync(path.join(project, 'Frontend/SaturdayUI/node_modules'), path.join(frontend, 'node_modules'), 'junction')
    for (const file of fs.readdirSync(path.join(project, 'windows'))) {
      if (fs.statSync(path.join(project, 'windows', file)).isFile()) fs.copyFileSync(path.join(project, 'windows', file), path.join(desktop, file))
    }
    fs.mkdirSync(path.join(desktop, 'app'), { recursive: true })
    for (const file of ['chi_sim.traineddata', 'package.json', 'package-lock.json']) fs.copyFileSync(path.join(project, 'windows/app', file), path.join(desktop, 'app', file))
    fs.symlinkSync(path.join(project, 'windows/app/node_modules'), path.join(desktop, 'app/node_modules'), 'junction')
    fs.mkdirSync(path.join(root, 'macos/assets'), { recursive: true })
    fs.copyFileSync(path.join(project, 'macos/assets/app_icon.ico'), path.join(root, 'macos/assets/app_icon.ico'))
    runNode(path.join(desktop, 'prepare.cjs'), ['--skip-install'], { cwd: scratch })
    const stale = path.join(desktop, 'app/frontend/obsolete-fixture.js')
    fs.writeFileSync(stale, 'synthetic old output')
    runNode(path.join(desktop, 'prepare.cjs'), ['--skip-install'], { cwd: scratch })
    if (fs.existsSync(stale)) throw new Error('旧产物未清理')
    console.log('Path + repeated build PASS:', name)
    await checkStartup({ executable: require('electron'), runtime: path.join(desktop, 'app'), label: name === 'ordinary' ? 'path-ordinary' : 'path-unicode' })
    fs.writeFileSync(path.join(frontend, 'src/build-failure-fixture.ts'), 'export const fixture: string = 1')
    const failed = spawnSync(process.execPath, [path.join(desktop, 'prepare.cjs'), '--skip-install'], { cwd: scratch, encoding: 'utf8' })
    if (failed.status === 0 || !`${failed.stdout}${failed.stderr}`.includes('TS2322')) throw new Error('类型失败没有阻止资源准备')
    console.log('Build failure propagation PASS:', name)
  }
} catch (error) {
  console.error('[path check]', error)
  process.exitCode = 1
} finally {
  // Only the mkdtemp-created validation tree; unlink dependency junctions first.
  const resolved = path.resolve(scratch)
  if (path.dirname(resolved) !== path.resolve(os.tmpdir()) || !path.basename(resolved).startsWith('saturday-paths-')) throw new Error('Unexpected cleanup target')
  for (const name of ['ordinary', '中文 空格 ! &']) {
    for (const relative of ['Frontend/SaturdayUI/node_modules', 'windows/app/node_modules']) {
      const link = path.join(scratch, name, relative)
      if (fs.existsSync(link)) fs.unlinkSync(link)
    }
  }
  fs.rmSync(resolved, { recursive: true, force: true })
}
}
main().catch(error => { console.error('[path check cleanup]', error); process.exitCode = 1 })
