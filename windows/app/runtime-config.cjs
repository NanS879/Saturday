const fs = require('node:fs')
const path = require('node:path')
const os = require('node:os')

function allowTaskTest(data,env=process.env){
 if(env.SATURDAY_SMOKE_TEST!=='1'||!env.SATURDAY_TASK_TEST_DIR)return false
 const actual=fs.realpathSync(data),expected=fs.realpathSync(env.SATURDAY_TASK_TEST_DIR)
 if(actual!==expected||path.dirname(actual)!==fs.realpathSync(os.tmpdir())||!path.basename(actual).startsWith('saturday-tasks-test-'))throw new Error('任务专项检查只能使用明确建立的临时目录。')
 const marker=JSON.parse(fs.readFileSync(path.join(actual,'task-test.json'),'utf8'))
 if(!env.SATURDAY_TASK_TEST_TOKEN||marker.token!==env.SATURDAY_TASK_TEST_TOKEN)throw new Error('任务专项检查标记无效。')
 return true
}

function configureData(app, env = process.env) {
  const smoke = env.SATURDAY_SMOKE_TEST === '1'
  const data = env.SATURDAY_DATA_DIR
  if (smoke && !data) throw new Error('隔离启动检查必须指定 SATURDAY_DATA_DIR。')
  if (data !== undefined) {
    if (!data.trim() || !path.isAbsolute(data)) throw new Error('SATURDAY_DATA_DIR 必须为非空绝对路径。')
    const resolved = path.resolve(data)
    if (resolved.toLowerCase() === path.resolve(app.getPath('userData')).toLowerCase()) throw new Error('隔离数据目录不能是正常用户存档目录。')
    fs.mkdirSync(resolved, { recursive: true })
    app.setPath('userData', resolved)
    app.setPath('sessionData', resolved)
  }
  return { smoke, data: app.getPath('userData') }
}
module.exports = { configureData,allowTaskTest }
