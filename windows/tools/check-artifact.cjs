const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const assert = require('node:assert/strict')

const root = path.resolve(__dirname, '../..')
function files(dir) {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap(entry => entry.isDirectory()
    ? files(path.join(dir, entry.name)).map(name => `${entry.name}/${name}`) : [entry.name]).sort()
}
function hash(file) { return crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex') }
function checkArtifact(directory = path.join(root, 'outputs/星期六-Windows-x64/星期六-win32-x64')) {
  const app = path.join(directory, 'resources/app')
  for (const file of ['星期六.exe', 'resources.pak', 'locales/zh-CN.pak', 'resources/app/chi_sim.traineddata', 'resources/app/app_icon.ico', 'resources/app/runtime-config.cjs', 'resources/app/smoke-runtime.cjs', 'resources/app/node_modules/tesseract.js/src/index.js', 'resources/app/node_modules/tesseract.js-core/tesseract-core.wasm.js', 'resources/app/node_modules/@tesseract.js-data/chi_sim/package.json']) {
    assert.ok(fs.existsSync(path.join(directory, file)), `缺少打包资源：${file}`)
  }
  const sourceFrontend = path.join(root, 'Frontend/SaturdayUI/dist')
  const builtFrontend = path.join(app, 'frontend')
  assert.deepEqual(files(builtFrontend), files(sourceFrontend), '前端包含旧文件或缺少文件')
  for (const file of files(sourceFrontend)) assert.equal(hash(path.join(builtFrontend, file)), hash(path.join(sourceFrontend, file)), file)
  for (const file of require('../prepare.cjs').scripts) assert.equal(hash(path.join(app, file)), hash(path.join(root, 'windows', file)), file)
  assert.equal(hash(path.join(app, 'chi_sim.traineddata')), hash(path.join(root, 'windows/app/chi_sim.traineddata')))
  assert.equal(hash(path.join(app, 'app_icon.ico')), hash(path.join(root, 'windows/assets/saturday.ico')))
  assert.equal(fs.existsSync(path.join(app, 'node_modules/electron')), false)
  console.log('Artifact PASS:', directory)
}
if (require.main === module) {
  try { checkArtifact(process.argv[2]) }
  catch (error) { console.error('[artifact check]', error); process.exitCode = 1 }
}
module.exports = { checkArtifact }
