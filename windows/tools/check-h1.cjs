const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),{spawn}=require('node:child_process')
require('../tooling.cjs').assertNode()
const data=fs.mkdtempSync(path.join(os.tmpdir(),'saturday-tasks-test-')),token=crypto.randomUUID()
fs.writeFileSync(path.join(data,'task-test.json'),JSON.stringify({token}))
async function main(){
 const reports=[]
 for(const phase of ['initial','restart']){
  const env={...process.env,SATURDAY_H1_CHECK:'1',SATURDAY_SMOKE_TEST:'1',SATURDAY_DATA_DIR:data,SATURDAY_TASK_TEST_DIR:data,SATURDAY_TASK_TEST_TOKEN:token,SATURDAY_TASK_TEST_PHASE:phase};delete env.ELECTRON_RUN_AS_NODE
  await new Promise((resolve,reject)=>{const child=spawn(require('electron'),[path.join(__dirname,'task-test-main.cjs')],{env,stdio:'inherit'}),timer=setTimeout(()=>{child.kill();reject(Error('H1 checks timed out'))},70000);child.once('error',reject);child.once('exit',code=>{clearTimeout(timer);code===0?resolve():reject(Error(`H1 checks failed ${phase}, code ${code}; data ${data}`))})})
  fs.copyFileSync(path.join(data,'startup.png'),path.join(data,phase+'.png'))
  const report=JSON.parse(fs.readFileSync(path.join(data,'startup-report.json'),'utf8'));if(!report.ok)throw Error(JSON.stringify(report));reports.push(report)
  if(fs.existsSync(path.join(data,'deepseek.key')))throw Error('Unexpected real key file')
 }
 const out=path.join(__dirname,'../../outputs/h1-validation');fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(reports,null,2));for(const file of ['initial.png','restart.png','proposal.png','calendar.png'])fs.copyFileSync(path.join(data,file),path.join(out,file));console.log('H1 checks PASS:',out)
}
main().catch(error=>{console.error(error);try{console.error(fs.readFileSync(path.join(data,'startup-report.json'),'utf8'))}catch{}process.exitCode=1})
