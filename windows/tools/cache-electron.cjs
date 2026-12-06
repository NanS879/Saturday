// Optional recovery for a slow/failed Electron postinstall. Official URL + locked checksum only.
const fs = require('node:fs')
const path = require('node:path')
const crypto = require('node:crypto')
const { spawnSync } = require('node:child_process')

async function cacheElectron(sourceFile) {
  if (process.platform !== 'win32' || process.arch !== 'x64') throw new Error('本工具仅用于 Windows x64。')
  const { version } = require('electron/package.json')
  const name = `electron-v${version}-win32-x64.zip`
  const expected = require('electron/checksums.json')[name]
  if (!expected) throw new Error(`锁定 Electron 包没有 ${name} 的 SHA256。`)
  const url = `https://github.com/electron/electron/releases/download/v${version}/${name}`
  const local = sourceFile || path.join(__dirname, '../../.cache/electron', name)
  if (!sourceFile) {
    fs.mkdirSync(path.dirname(local), { recursive: true })
    console.log('从 Electron 官方发布地址下载：', url)
    const result = spawnSync('curl.exe', ['--fail', '--location', '--retry', '2', '--connect-timeout', '15', '--max-time', '900', '--continue-at', '-', '--output', local, url], { stdio: 'inherit', windowsHide: true })
    if (result.error) throw result.error
    if (result.status !== 0) throw new Error(`curl 失败（${result.status}）；保留分段文件，下次可续传：${local}`)
  }
  const actual = crypto.createHash('sha256').update(fs.readFileSync(local)).digest('hex')
  if (actual !== expected) throw new Error(`Electron SHA256 不符，拒绝使用：${local}`)
  const { Cache } = require('@electron/get/dist/cjs/Cache.js')
  const target = new Cache().getCachePath(url, name)
  fs.mkdirSync(path.dirname(target), { recursive: true })
  fs.copyFileSync(local, target)
  console.log('Electron SHA256 PASS:', actual)
  console.log('官方缓存已准备：', target)
  return target
}
if (require.main === module) {
  const args = process.argv.slice(2)
  if (args.length && (args.length !== 2 || args[0] !== '--file' || !path.isAbsolute(args[1]))) {
    console.error('用法：node tools/cache-electron.cjs [--file 已下载的绝对路径]'); process.exitCode = 1
  } else cacheElectron(args[1]).catch(error => { console.error('[Electron cache]', error.message); process.exitCode = 1 })
}
module.exports = { cacheElectron }
