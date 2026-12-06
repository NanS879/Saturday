const { test } = require('node:test')
const assert = require('node:assert/strict')
const fs = require('node:fs')
const os = require('node:os')
const path = require('node:path')
const { spawnSync } = require('node:child_process')
const { syncResources, scripts } = require('../prepare.cjs')
const { configureData } = require('../runtime-config.cjs')
const { runNode, runNpm } = require('../tooling.cjs')
const vm = require('node:vm')

function temp(t) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'saturday-build-'))
  t.after(() => fs.rmSync(dir, { recursive: true, force: true, maxRetries: 6, retryDelay: 80 }))
  return dir
}
test('嵌入构建正确处理普通、中文、空格和特殊字符路径', async t => {
  for (const name of ['ordinary', '中文 路径 ! &']) {
    const root = path.join(temp(t), name)
    fs.mkdirSync(path.join(root, 'scripts'), { recursive: true })
    fs.mkdirSync(path.join(root, 'dist/assets'), { recursive: true })
    fs.copyFileSync(path.join(__dirname, '../../Frontend/SaturdayUI/scripts/embed-build.mjs'), path.join(root, 'scripts/embed-build.mjs'))
    fs.writeFileSync(path.join(root, 'dist/index.html'), '<link rel="stylesheet" crossorigin href="./assets/a.css"><script type="module" crossorigin src="./assets/a.js"></script>')
    fs.writeFileSync(path.join(root, 'dist/assets/a.css'), '.demo{color:red}')
    fs.writeFileSync(path.join(root, 'dist/assets/a.js'), 'console.log("合成内容")')
    const result = spawnSync(process.execPath, [path.join(root, 'scripts/embed-build.mjs')], { encoding: 'utf8' })
    assert.equal(result.status, 0, result.stderr)
    const html = fs.readFileSync(path.join(root, 'dist/index.html'), 'utf8')
    assert.ok(html.includes('<style>.demo{color:red}</style>'))
    assert.ok(html.includes('console.log("合成内容")'))
    assert.ok(!html.includes('(0,eval)'))
  }
})
test('嵌入输入不完整时明确失败，不覆盖原 HTML', t => {
  const root = temp(t)
  fs.mkdirSync(path.join(root, 'scripts'))
  fs.mkdirSync(path.join(root, 'dist'))
  fs.copyFileSync(path.join(__dirname, '../../Frontend/SaturdayUI/scripts/embed-build.mjs'), path.join(root, 'scripts/embed-build.mjs'))
  fs.writeFileSync(path.join(root, 'dist/index.html'), '<html>invalid fixture</html>')
  const result = spawnSync(process.execPath, [path.join(root, 'scripts/embed-build.mjs')], { encoding: 'utf8' })
  assert.notEqual(result.status, 0)
  assert.match(result.stderr, /Could not find/)
  assert.equal(fs.readFileSync(path.join(root, 'dist/index.html'), 'utf8'), '<html>invalid fixture</html>')
})
test('嵌入 JavaScript 中的替换标记原样保留，不把源代码注入页面文字', t => {
  const root = temp(t)
  fs.mkdirSync(path.join(root, 'scripts')); fs.mkdirSync(path.join(root, 'dist/assets'), { recursive: true })
  fs.copyFileSync(path.join(__dirname, '../../Frontend/SaturdayUI/scripts/embed-build.mjs'), path.join(root, 'scripts/embed-build.mjs'))
  fs.writeFileSync(path.join(root, 'dist/index.html'), '<html><head><link rel="stylesheet" crossorigin href="./assets/a.css"></head><body><div id="root"></div><script type="module" crossorigin src="./assets/a.js"></script></body></html>')
  fs.writeFileSync(path.join(root, 'dist/assets/a.css'), '.demo{color:red}')
  const javascript = 'console.log("$&", "$`", "$\'");'
  fs.writeFileSync(path.join(root, 'dist/assets/a.js'), javascript)
  const result = spawnSync(process.execPath, [path.join(root, 'scripts/embed-build.mjs')], { encoding: 'utf8' })
  assert.equal(result.status, 0, result.stderr)
  const html = fs.readFileSync(path.join(root, 'dist/index.html'), 'utf8')
  assert.ok(html.includes(`<script type="module">${javascript}</script>`))
  assert.equal((html.match(/id="root"/g) ?? []).length, 1)
})
test('连续准备资源删除旧前端产物，保留 OCR 和锁文件', t => {
  const root = temp(t), runtime = path.join(root, 'runtime'), frontend = path.join(root, 'dist'), desktop = path.join(root, 'desktop')
  for (const dir of [runtime, frontend, desktop]) fs.mkdirSync(dir)
  for (const file of scripts) fs.writeFileSync(path.join(desktop, file), 'synthetic')
  const icon = path.join(root, 'icon.ico'); fs.writeFileSync(icon, 'icon')
  for (const file of ['chi_sim.traineddata', 'package-lock.json']) fs.writeFileSync(path.join(runtime, file), 'keep')
  fs.writeFileSync(path.join(frontend, 'old.js'), 'old')
  syncResources({ runtime, frontend, desktop, icon })
  fs.unlinkSync(path.join(frontend, 'old.js'))
  fs.writeFileSync(path.join(frontend, 'new.js'), 'new')
  syncResources({ runtime, frontend, desktop, icon })
  assert.deepEqual(fs.readdirSync(path.join(runtime, 'frontend')), ['new.js'])
  for (const file of ['chi_sim.traineddata', 'package-lock.json']) assert.equal(fs.readFileSync(path.join(runtime, file), 'utf8'), 'keep')
})
test('数据隔离在首次读取前配置两层存储；无效目录不写文件', t => {
  const root = temp(t), original = path.join(root, 'normal'), isolated = path.join(root, '开发数据')
  const paths = { userData: original, sessionData: original }
  const app = { getPath: name => paths[name], setPath: (name, value) => { paths[name] = value } }
  assert.throws(() => configureData(app, { SATURDAY_SMOKE_TEST: '1' }), /必须指定/)
  assert.throws(() => configureData(app, { SATURDAY_DATA_DIR: 'relative' }), /绝对路径/)
  assert.throws(() => configureData(app, { SATURDAY_DATA_DIR: original }), /正常用户/)
  assert.equal(fs.existsSync(original), false)
  assert.equal(configureData(app, { SATURDAY_DATA_DIR: isolated, SATURDAY_SMOKE_TEST: '1' }).smoke, true)
  assert.equal(paths.userData, isolated)
  assert.equal(paths.sessionData, isolated)
})
test('子进程保留非零状态，npm 通过 Node CLI 启动', t => {
  const root = temp(t), script = path.join(root, '中文 空格 &!.cjs')
  fs.writeFileSync(script, 'process.exit(7)')
  assert.throws(() => runNode(script, [], { stdio: 'pipe' }), /退出码 7/)
  assert.doesNotThrow(() => runNpm(['--version'], root))
})
test('隔离启动模式拒绝任务变更、密钥、AI、扫描与录音指令', () => {
  let handler
  const unexpected = () => { throw new Error('Unexpected external operation') }
  const electron = {
    app: { setName() {}, whenReady: () => ({ then: () => ({ catch() {} }) }), on() {} },
    ipcMain: { on: (_name, callback) => { handler = callback },handle(){} },
  }
  const source = fs.readFileSync(path.join(__dirname, '../main.cjs'), 'utf8')
  vm.runInNewContext(source, {
    require: name => {
      if (name === 'electron') return electron
      if (name === './dictation.cjs') return require('../dictation.cjs')
      if (name === './runtime-config.cjs') return { configureData: () => ({ smoke: true }) }
      if (name === 'node:fs') return new Proxy({}, { get: () => unexpected })
      if (name === 'node:child_process') return { spawn: unexpected }
      if (name === 'node:path') return path
      throw new Error(`Unexpected module ${name}`)
    },
    __dirname: '/synthetic', console, fetch: unexpected,
  })
  assert.equal(typeof handler, 'function')
  for (const action of ['aiStatus', 'aiSave', 'aiTest', 'aiRemove', 'aiChat', 'courseAnalyze', 'courseOpen', 'courseScan', 'sourceConfigure', 'sourceCheck', 'scanApplication', 'scanChat', 'startDictation', 'stopDictation', 'addTask', 'updateTask', 'deleteTask', 'completeTask']) {
    assert.doesNotThrow(() => handler({senderFrame:null}, { action,owner:'companion',id:'synthetic' }), action)
  }
})
test('Electron 下载恢复拒绝校验不符的文件，不改源文件', async t => {
  const source = path.join(temp(t), 'not-electron.zip')
  fs.writeFileSync(source, 'synthetic invalid archive')
  await assert.rejects(require('../tools/cache-electron.cjs').cacheElectron(source), /SHA256 不符/)
  assert.equal(fs.readFileSync(source, 'utf8'), 'synthetic invalid archive')
})
test('拒绝启动不支持数据隔离的旧运行模板', t => {
  const runtime = temp(t)
  fs.writeFileSync(path.join(runtime, 'package.json'), '{"main":"main.cjs"}')
  fs.writeFileSync(path.join(runtime, 'main.cjs'), '// synthetic old version without isolation')
  assert.throws(() => require('../tools/check-startup.cjs').checkStartup({ executable: 'must-not-launch.exe', runtime }), /不是当前隔离版本/)
})
test('打包 Promise 未完成时退出必须失败；完成后必须校验产物', async () => {
  const source = fs.readFileSync(path.join(__dirname, '../build.cjs'), 'utf8')
  for (const pending of [true, false]) {
    let beforeExit, checked = false
    const process = { argv:['node','build.cjs'],once: (_name, callback) => { beforeExit = callback } }
    vm.runInNewContext(source, {
      __dirname: '/synthetic/windows', process, console: { log() {}, error() {} },
      require: name => {
        if (name === 'node:fs') return { mkdirSync() {} }
        if (name === 'node:path') return path
        if (name === './tooling.cjs') return { assertNode() {} }
        if (name === './prepare.cjs') return { prepareRuntime: () => '/synthetic/runtime' }
        if (name === '@electron/packager') return { packager: () => pending ? new Promise(() => {}) : Promise.resolve(['/synthetic/build']) }
        if (name === 'electron/checksums.json') return {}
        if (name === './tools/check-artifact.cjs') return { checkArtifact() { checked = true } }
        throw new Error(name)
      },
    })
    await new Promise(resolve => setImmediate(resolve))
    beforeExit()
    assert.equal(process.exitCode, pending ? 1 : undefined)
    assert.equal(checked, !pending)
  }
})
