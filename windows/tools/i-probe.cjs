const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path'),crypto=require('node:crypto')
const pause=ms=>new Promise(r=>setTimeout(r,ms))
async function run(window){
 const js=code=>window.webContents.executeJavaScript(`(async()=>{${code}})()`),api=(action,args={})=>js(`return window.saturdayTasks.request(${JSON.stringify({action,requestId:crypto.randomUUID(),...args})})`)
 const click=async text=>{await js(`const e=[...document.querySelectorAll('[aria-label="个人贡献与项目经历"] button')].find(e=>e.textContent===${JSON.stringify(text)});if(!e||e.disabled)throw Error('button unavailable '+${JSON.stringify(text)});e.click()`);await pause(160)}
 const input=async(label,value)=>{await js(`const e=document.querySelector(${JSON.stringify('[aria-label="'+label+'"]')});Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(e,${JSON.stringify(value)});e.dispatchEvent(new Event('input',{bubbles:true}))`);await pause(80)}
 await api('projectAdd',{project:{id:'i-project',name:'合成贡献项目',description:'可验证背景'}})
 await js(`document.querySelector('.floating-controls').click()`);await pause(130);await js(`document.querySelector('[aria-label="主要功能"]').click()`);await pause(120);await js(`Array.from(document.querySelectorAll('.task-option')).find(e=>e.textContent.includes('项目')).click()`);await pause(150);await js(`document.querySelector('[data-project-id="i-project"]').click()`);await pause(100);await js(`Array.from(document.querySelectorAll('.projects-panel button')).find(e=>e.textContent==='个人贡献与项目经历').click()`);await pause(200)
 const text=()=>js(`return document.querySelector('[aria-label="个人贡献与项目经历"]').textContent`)
 if(process.env.SATURDAY_TASK_TEST_PHASE==='restart'){assert.ok((await text()).includes('已确认'));assert.ok((await text()).includes('完成了合成校验'));return ['I-real-process-restart']}
 await input('背景／做了什么','完成了合成校验');await input('自己承担的职责','我负责输入校验')
 const file=path.join(process.env.SATURDAY_DATA_DIR,'fault.json');fs.writeFileSync(file,'{"kind":"rename"}');await click('保存草稿（不确认）');assert.ok((await text()).includes('未保存'));assert.equal(await js(`return document.querySelector('[aria-label="背景／做了什么"]').value`),'完成了合成校验')
 fs.writeFileSync(file,'{}');await click('保存草稿（不确认）');await input('采用的做法','补充最新草稿');assert.ok((await text()).includes('未保存修改'))
 await click('保存草稿（不确认）');await click('确认贡献（已保存版本）');for(let n=0;n<30&&!JSON.parse(fs.readFileSync(path.join(process.env.SATURDAY_DATA_DIR,'tasks.json'),'utf8')).portfolio.contributions.some(x=>x.status==='confirmed');n++)await pause(100);assert.ok(JSON.parse(fs.readFileSync(path.join(process.env.SATURDAY_DATA_DIR,'tasks.json'),'utf8')).portfolio.contributions.some(x=>x.status==='confirmed'),await text())
 await js(`window.dispatchEvent(new Event('saturday-outside-click'))`);assert.ok((await text()).includes('完成了合成校验'))
 const contributions=JSON.parse(fs.readFileSync(path.join(process.env.SATURDAY_DATA_DIR,'tasks.json'),'utf8')).portfolio.contributions
 const c=contributions.find(x=>x.status==='confirmed'),eid='experience-test'
 const ai=await api('portfolioAI',{id:eid,kind:'resume',projectId:'i-project',refs:{tasks:[],records:[],contributions:[c.id]},model:'deepseek-flash',supplement:'我只负责测试，不认领团队成果'})
 assert.equal(ai.ok,true,ai.error?.message);assert.equal(ai.snapshot.portfolio.experiences.find(x=>x.id===eid).status,'draft')
 assert.equal(ai.snapshot.portfolio.experiences.find(x=>x.id===eid).evidence.data.supplement,'我只负责测试，不认领团队成果')
 assert.equal((await api('portfolioConfirm',{id:eid,kind:'resume',expectedRev:1})).ok,true)
 await api('portfolioWithdraw',{id:c.id,kind:'contribution',expectedRev:c.rev})
 const latest=await api('initialize');assert.equal(latest.snapshot.portfolio.experiences.find(x=>x.id===eid).basisChanged,true)
 return ['I-renderer-manual-draft-confirm','I-failure-input-retention','I-dirty-confirm-protection','I-panel-protection']
}
module.exports={run}
