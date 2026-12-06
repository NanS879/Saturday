const fs=require('node:fs'),os=require('node:os'),path=require('node:path'),{spawn}=require('node:child_process')
require('../tooling.cjs').assertNode()
const data=fs.mkdtempSync(path.join(os.tmpdir(),'saturday-layout-'))
async function main(){
 const reports=[]
 for(const phase of ['initial','restart']){
  const env={...process.env,SATURDAY_SMOKE_TEST:'1',SATURDAY_DATA_DIR:data,SATURDAY_LAYOUT_PHASE:phase};delete env.ELECTRON_RUN_AS_NODE
  await new Promise((resolve,reject)=>{const child=spawn(require('electron'),[path.join(__dirname,'panel-test-main.cjs')],{env,stdio:'inherit'});const timer=setTimeout(()=>{child.kill();reject(Error('Layout timeout'))},70000);child.on('error',reject);child.on('exit',code=>{clearTimeout(timer);code===0?resolve():reject(Error('Layout phase failed '+phase))})})
  const report=JSON.parse(fs.readFileSync(path.join(data,'startup-report.json'),'utf8'));if(!report.ok)throw Error(JSON.stringify(report));reports.push(report)
 }
 const out=path.join(__dirname,'../../outputs/layout-validation');fs.mkdirSync(out,{recursive:true});fs.writeFileSync(path.join(out,'report.json'),JSON.stringify(reports,null,2));console.log('Layout PASS',out)
}
main().catch(error=>{console.error(error);try{console.error(fs.readFileSync(path.join(data,'startup-report.json'),'utf8'))}catch{}process.exitCode=1})
