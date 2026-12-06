const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs/promises'),os=require('node:os'),path=require('node:path'),crypto=require('node:crypto'),{TaskStore,decode}=require('../task-store.cjs'),p=require('../portfolio.cjs')
const fields={background:'做了接口',role:'个人负责校验',method:'使用合成测试',result:'',evidenceNote:'证据待补',warnings:['团队成果归属待核对']},refs={tasks:[],records:[],contributions:[]}
async function setup(t){const dir=await fs.mkdtemp(path.join(os.tmpdir(),'saturday-portfolio-')),s=new TaskStore(dir);await s.open();t.after(async()=>{await s.close();await fs.rm(dir,{recursive:true,force:true,maxRetries:6,retryDelay:80})});const req=async(action,data={})=>{const r=await s.request({action,requestId:crypto.randomUUID(),...data});assert.equal(r.ok,true,r.error?.message);return r.snapshot};await req('initialize');await req('projectAdd',{project:{id:'p',name:'项目',description:'背景'}});await req('projectAdd',{project:{id:'q',name:'同名项目',description:''}});return{s,dir,req}}
test('I draft/confirm immutable versions, same names cross project, restart and upstream withdrawal',async t=>{
 const {s,dir,req}=await setup(t)
 await req('portfolioSave',{id:'c',kind:'contribution',projectId:'p',fields,refs});assert.equal(s.portfolio.contributions[0].status,'draft')
 let bad=await s.request({action:'portfolioSave',requestId:'bad',id:'e',kind:'resume',projectId:'p',fields,refs:{...refs,contributions:['c']}});assert.equal(bad.ok,false)
 await req('portfolioConfirm',{id:'c',kind:'contribution',expectedRev:1});await req('portfolioConfirm',{id:'c',kind:'contribution',expectedRev:1})
 await req('portfolioSave',{id:'e',kind:'resume',projectId:'p',fields,refs:{...refs,contributions:['c']}});assert.equal(s.snapshot().portfolio.experiences[0].basisChanged,false)
 await req('portfolioConfirm',{id:'e',kind:'resume',expectedRev:1});await req('portfolioWithdraw',{id:'c',kind:'contribution',expectedRev:2});assert.equal(s.snapshot().portfolio.experiences[0].basisChanged,true)
 await req('portfolioSave',{id:'c2',kind:'contribution',projectId:'q',fields,refs});assert.equal(s.portfolio.contributions.length,2)
 const raw=await fs.readFile(path.join(dir,'tasks.json'),'utf8');assert.equal(decode(raw).portfolio.experiences[0].status,'confirmed');assert.equal(JSON.parse(raw).version,9)
 await s.close();const other=new TaskStore(dir);await other.open();await other.request({action:'initialize',requestId:'restart'});assert.equal(other.portfolio.contributions.length,2);await other.close()
})
test('I atomic failure, stale draft, duplicate retry, deleted task history stays visible',async t=>{
 const {s,dir,req}=await setup(t);await req('add',{tasks:[{id:'t',title:'同名',projectId:'p'}]})
 const body={id:'c',kind:'contribution',projectId:'p',fields,refs:{...refs,tasks:['t']}}
 await req('portfolioSave',body);await req('portfolioSave',body);assert.equal(s.portfolio.contributions.length,1)
 await req('portfolioSave',{...body,expectedRev:1,fields:{...fields,method:'新做法'}})
 assert.equal((await s.request({action:'portfolioSave',requestId:'stale',...body,expectedRev:1})).ok,false)
 const raw=await fs.readFile(s.file,'utf8'),rename=s.io.rename;s.io={...s.io,rename:async()=>{throw Object.assign(Error(),{code:'EACCES'})}}
 assert.equal((await s.request({action:'portfolioConfirm',requestId:'fail',kind:'contribution',id:'c',expectedRev:2})).ok,false);assert.equal(await fs.readFile(s.file,'utf8'),raw)
 s.io={...s.io,rename};await req('portfolioConfirm',{kind:'contribution',id:'c',expectedRev:2});await req('delete',{id:'t'});assert.equal(s.snapshot().portfolio.contributions[0].basisChanged,true);assert.equal(s.portfolio.contributions[0].evidence.data.tasks[0].title,'同名')
})
test('I v1..5 and legacy arrays migrate, old versions reject v6, corrupt portfolio blocks',async t=>{
 const {s,req}=await setup(t),base=JSON.parse(await fs.readFile(s.file,'utf8'))
 const legacy5={...base,version:5};delete legacy5.portfolio;await fs.writeFile(s.file,JSON.stringify(legacy5));await req('initialize');assert.equal(JSON.parse(await fs.readFile(s.file,'utf8')).version,9);assert.equal(s.projects.length,2)
 for(const version of [1,2,3,4,5]){const raw=JSON.stringify({...base,version});assert.deepEqual(decode(raw).portfolio,p.empty())}
 assert.equal(decode('[]').tasks.length,0);assert.throws(()=>decode(JSON.stringify({...base,portfolio:null})))
 assert.throws(()=>p.decode({contributions:[{id:'bad'}],experiences:[]}))
})
test('I AI only explicit scoped evidence, unknown attribution warnings, bad JSON/key/cancel failures',async t=>{
 const {s,req}=await setup(t);await req('add',{tasks:[{id:'t',title:'团队成果（不能据此认领）',projectId:'p'},{id:'other',title:'无关私有',projectId:'q'}]})
 const context=p.context(s,{projectId:'p',kind:'contribution',refs:{...refs,tasks:['t']}});let sent
 const result=await p.draft({body:{kind:'contribution',model:'deepseek-flash',supplement:'我的责任不明确'},context,secret:'synthetic',fetchImpl:async(_,o)=>{sent=o.body;return{ok:true,json:async()=>({choices:[{message:{content:JSON.stringify(fields)}}]})}}})
 assert.ok(!sent.includes('无关私有'));assert.ok(result.warnings.length);assert.equal(s.portfolio.contributions.length,0)
 assert.throws(()=>p.parse('invalid'));assert.throws(()=>p.parse('{"background":12,"warnings":[]}'))
 await assert.rejects(p.draft({body:{model:'deepseek-flash'},context}),/密钥/)
 assert.throws(()=>p.context(s,{projectId:'p',kind:'contribution',refs:{...refs,tasks:['other']}}))
})
