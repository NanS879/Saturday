const fs = require('node:fs'), fsp = require('node:fs/promises'), path = require('node:path')
if (!require('../app/runtime-config.cjs').allowTaskTest(process.env.SATURDAY_DATA_DIR)) throw Error('Integration check requires a marked temporary directory')
const data = process.env.SATURDAY_DATA_DIR
const storage = require('../app/task-store.cjs'), Original = storage.TaskStore
storage.TaskStore = class extends Original {
  constructor(directory, options) {
    super(directory, { ...options, io: { ...fsp, rename: (...args) => {
      if (fs.existsSync(path.join(data, 'fail-write'))) return Promise.reject(Object.assign(Error('Synthetic disk failure'), { code: 'EACCES' }))
      return fsp.rename(...args)
    } } })
  }
}
const monitor = require('../app/smoke-runtime.cjs'), original = monitor.monitor
monitor.monitor = (app, window) => {
  if(process.env.SATURDAY_INTEGRATION_PHASE==='quit'){
    app.on('before-quit',()=>{
      const saved=JSON.parse(fs.readFileSync(path.join(data,'tasks.json'),'utf8'))
      const ok=saved.execution.records.find(r=>r.id==='quit-session')?.status==='paused'&&saved.projects[0].details.draftState.taskForm.title==='退出时草稿'
      fs.writeFileSync(path.join(data,'startup-report.json'),JSON.stringify({ok,data,node:process.versions.node,electron:process.versions.electron,checks:['settings-exit-saves-draft-settles-timer-and-quits-process']},null,2))
    })
    return original(app,window,{probe:require('./quit-probe.cjs').run})
  }
  return original(app, window, { probe: require('./integration-probe.cjs').run })
}
require('../app/main.cjs')
