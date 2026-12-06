const fs = require('node:fs')
const path = require('node:path')
const { assertNode } = require('./tooling.cjs')
const { prepareRuntime } = require('./prepare.cjs')

async function main() {
  const root = path.resolve(__dirname, '..')
  assertNode()
  const args=process.argv.slice(2)
  if(args.length&&(args.length!==2||args[0]!=='--out-name'||!/^[a-zA-Z0-9][a-zA-Z0-9_-]{0,79}$/.test(args[1])))throw Error('用法：npm run build:win [-- --out-name H1-Windows-x64]；目录名只能使用字母、数字、下划线或短横线。')
  const runtime = prepareRuntime()
  const { packager } = require('@electron/packager')
  const out = path.join(root, 'outputs', args[1]||'星期六-Windows-x64')
  fs.mkdirSync(out, {recursive:true})
  const builds = await packager({dir:runtime,out,platform:'win32',arch:'x64',name:'星期六',icon:path.join(__dirname,'assets','saturday.ico'),overwrite:true,asar:false,prune:true,
    download:{checksums:require('electron/checksums.json')}})
  if (!Array.isArray(builds) || builds.length !== 1) throw new Error('打包未返回唯一产物目录。')
  require('./tools/check-artifact.cjs').checkArtifact(builds[0])
  console.log('Windows build:',builds[0])
}
let completed = false
process.once('beforeExit', () => {
  if (!completed) {
    console.error('[Windows build] 流程提前结束，未完成产物验证；请检查 Node 版本和 Electron 安装。')
    process.exitCode = 1
  }
})
main().then(()=>{completed=true}).catch(error=>{completed=true;console.error('[Windows build]',error);process.exitCode=1})
