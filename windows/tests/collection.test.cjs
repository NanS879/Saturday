const {test}=require('node:test'),assert=require('node:assert/strict'),{collect,stamp}=require('../collect-chat.cjs'),policy=require('../course-policy.cjs'),vm=require('node:vm'),fs=require('node:fs'),path=require('node:path')
const now=new Date(2026,10,17,15).getTime(),options=p=>({platform:p,windowId:'window:77:0',conversation:'课程群',since:new Date(2026,10,16).getTime(),now})
function adapter(platform,pages){let index=0,inspections=0;return{inspect:async()=>({valid:true,minimized:false,process:{微信:'Weixin',QQ:'QQ',飞书:'Feishu'}[platform],pid:9}),capture:async()=>({}),header:async()=>pages[index]?.header??'课程群',text:async()=>pages[index]?.text??'',scroll:async()=>{index++;return index<pages.length}}}
for(const p of ['微信','QQ','飞书']){
 test(`G ${p}目标/跨天/未知时间/同文不合并/重复屏`,async()=>{
 const a=adapter(p,[{text:'今天 14:00\n请提交合成课程报告\n请提交合成课程报告\n昨天 13:00\n请整理另一个课程材料'},{text:'今天 14:00\n请提交合成课程报告\n请提交合成课程报告\n昨天 13:00\n请整理另一个课程材料'}]),r=await collect(options(p),a)
 assert.equal(r.records.length,3);assert.ok(r.reason.includes('重复'));assert.equal(r.records[0].messageId,null);assert.ok(r.records[1].uncertainties.some(s=>s.includes('疑似重复')))
 const unknown=await collect(options(p),adapter(p,[{text:'请完成缺少时间的合成作业'}]));assert.equal(unknown.records[0].sentAt,null)
 })
 test(`G ${p}关闭/切换/未知来源/异常与主动停止丢弃当前帧`,async()=>{
 const a=adapter(p,[{text:'请完成合成报告'}]);a.header=async()=>'';assert.equal((await collect(options(p),a)).records.length,0)
 let checks=0;const b=adapter(p,[{text:'请完成合成报告'}]);b.inspect=async()=>({valid:++checks<2,minimized:false,process:{微信:'Weixin',QQ:'QQ',飞书:'Feishu'}[p],pid:1});assert.equal((await collect(options(p),b)).records.length,0)
 const c=adapter(p,[{text:'请完成合成报告'}]);let headers=0;c.header=async()=>++headers===1?'课程群':'另一个群';assert.equal((await collect(options(p),c)).records.length,0)
 const controller=new AbortController(),d=adapter(p,[{text:'请完成合成报告'}]);d.text=async()=>{controller.abort();return'请完成合成报告'};assert.equal((await collect({...options(p),signal:controller.signal},d)).records.length,0)
 const bad=adapter(p,[]);bad.capture=async()=>{throw Error('合成OCR失败')};assert.equal((await collect(options(p),bad)).partial,true)
 })
}
test('G 范围校验、日界与部分成功保留已经验证的前帧',async()=>{
 await assert.rejects(collect({...options('微信'),windowId:''},{}));assert.equal(stamp('14:00',now),null);assert.equal(stamp('昨天 12:30',now).value,new Date(2026,10,16,12,30).getTime())
 const a=adapter('微信',[{text:'今天 14:00\n请完成正确来源报告'},{header:'另一个群',text:'请完成错误来源报告'}]),r=await collect(options('微信'),a);assert.equal(r.records.length,1);assert.equal(r.partial,true)
})
test('G 畅课按明确学期/开放/可靠身份筛选，不按标题合并，未知提交交核对',()=>{
 const base={courseId:'c',title:'同名报告',is_open:true,term_start:'2026-09-01',term_end:'2027-01-30'}
 const r=policy.filter([{...base,id:'a'},{...base,id:'b'},{...base,id:'a'},{...base,id:'old',term_end:'2025-01-01',term_start:'2024-09-01'},{...base,id:'closed',is_open:false},{...base,id:'unknown',term_start:null},{...base,id:'done',submitted:true}],now)
 assert.equal(r.items.length,2);assert.equal(r.items[0].status,'待核对');assert.ok(r.partial);assert.ok(r.items.every(i=>i.id.startsWith('https://courses.cuc.edu.cn/')))
})
test('G 合成畅课登录失效/页面结构变化/部分读取，不调用真实页面',async()=>{
 const script=fs.readFileSync(path.join(__dirname,'../course-scan.js'),'utf8')
 const run=response=>vm.runInNewContext(script,{AbortController,setTimeout,clearTimeout,URL,location:{origin:'https://courses.cuc.edu.cn'},document:{querySelectorAll:()=>[]},fetch:async()=>response,Date})
 assert.equal((await run({ok:false,status:401})).loginRequired,true)
 assert.ok((await run({ok:true,json:async()=>({wrong:[]})})).error)
 assert.ok((await run({ok:true,json:async()=>({todo_list:[{id:'a',title:'作业',type:'homework',course_id:3}]})})).partial)
})

test('G 合成PNG仅经目标窗口适配器，OCR错误时不发布当前帧',async()=>{
 const image=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jH2UAAAAASUVORK5CYII=','base64'),a=adapter('微信',[])
 a.capture=async id=>{assert.equal(id,'window:77:0');return image};a.header=async data=>{assert.ok(Buffer.isBuffer(data));return'课程群'};a.text=async()=>{throw Error('合成OCR失败')}
 const r=await collect(options('微信'),a);assert.equal(r.records.length,0);assert.ok(r.partial)
})
