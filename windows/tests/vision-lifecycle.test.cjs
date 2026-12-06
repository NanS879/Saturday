const {test}=require('node:test'),assert=require('node:assert/strict'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path')
test('vision production preview/send lifecycle: frozen bytes, switch/cancel/late, retry identity',async()=>{
 const source=fs.readFileSync(path.join(__dirname,'../main.cjs'),'utf8'),code=source.slice(source.indexOf('let visionPreview='),source.indexOf('function cleanOCR'))
 let image='data:image/png;base64,AAAA',sent=[],fail=false,release
 const requests=new Map(),enqueued=[]
 const box={require:id=>id==='./vision.cjs'?{...require('../vision.cjs'),analyze:async o=>{sent.push(o.image);if(release)await new Promise(r=>release=r);if(fail)throw Error('合成网络失败');return{tasks:[{title:'通知跨行任务',evidence:'请提交\n报告',dueAt:null}]}}}:require(path.join(__dirname,'..',id)),requests,setTimeout,clearTimeout,AbortController,inspectChatSources:async()=>[{valid:true,minimized:false,pid:7,process:'Weixin'}],captureChatWindow:async()=>({isEmpty:()=>false}),chatCrop:()=>({toDataURL:()=>image}),key:()=>null,taskStore:{request:async r=>{if(!r.isCancelled())enqueued.push(r);return{ok:true,requestId:r.requestId}}}}
 vm.createContext(box);vm.runInContext(code+';this.call=visionRequest',box)
 const base={id:'batch',requestId:'req',application:'微信',windowId:'window:77:0',model:'deepseek-flash',confirmed:true}
 let r=await box.call({...base,action:'visionPreview'});assert.equal(r.ok,true);image='data:image/png;base64,BBBB';fail=true
 assert.equal((await box.call({...base,action:'visionSend'})).ok,false);fail=false;await box.call({...base,action:'visionSend'});await box.call({...base,action:'visionSend'})
 assert.ok(sent.every(x=>x.endsWith('AAAA')));assert.equal(enqueued[0].candidates[0].id,enqueued[1].candidates[0].id)
 await box.call({...base,id:'next',action:'visionPreview'});release=true;const pending=box.call({...base,id:'next',action:'visionSend'});await new Promise(r=>setImmediate(r));await box.call({...base,id:'next',action:'visionCancel'});release();assert.equal((await pending).ok,false);assert.equal(enqueued.length,2)
 assert.equal((await box.call({...base,action:'visionSend'})).ok,false)
})
