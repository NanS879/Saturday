const fs = require('node:fs')
const path = require('node:path')
const { spawnSync } = require('node:child_process')

function assertNode() {
  const [major, minor, patch] = process.versions.node.split('.').map(Number)
  if (major !== 24 || minor < 22 || minor === 22 && patch < 1 || process.arch !== 'x64') {
    throw new Error(`需要 Node 24.22.1+ x64（24.x），当前 ${process.version} ${process.arch}；推荐 24.22.1，24.16.0 在本机无法完成 ZIP 解压。`)
  }
}
function runNode(script, args = [], options = {}) {
  const result = spawnSync(process.execPath, [script, ...args], { stdio: 'inherit', ...options })
  if (result.error) throw new Error(`无法运行 ${script}: ${result.error.message}`, { cause: result.error })
  if (result.status !== 0) throw new Error(`${path.basename(script)} 失败：退出码 ${result.status}，信号 ${result.signal || '无'}`)
}
function runNpm(args, cwd) {
  const cli = [process.env.npm_execpath, path.join(path.dirname(process.execPath), 'node_modules/npm/bin/npm-cli.js')]
    .find(file => file && path.basename(file) === 'npm-cli.js' && fs.existsSync(file))
  if (!cli) throw new Error('找不到 npm-cli.js，请使用带 npm 的官方 Node 安装包，并通过 npm run 执行。')
  runNode(cli, args, { cwd })
}
module.exports = { assertNode, runNode, runNpm }
