const {test}=require('node:test'),assert=require('node:assert/strict'),{collect}=require('../collect-chat.cjs'),{regions,crop}=require('../chat-regions.cjs')
for(const platform of ['微信','QQ'])test(`缺陷 ${platform}区分首帧失败、无任务与来源变化，不混入候选`,async()=>{
 const options={platform,windowId:'window:77:0',conversation:'测试课程群',since:Date.now()-86400000},base=()=>({inspect:async()=>({valid:true,process:platform==='QQ'?'QQ':'Weixin',pid:7}),capture:async()=>({}),header:async()=>options.conversation,text:async()=> '今天 14:00\n大家晚上好',scroll:async()=>false})
 const missing=base();missing.inspect=async()=>({valid:false});assert.equal((await collect(options,missing)).code,'WINDOW_UNVERIFIED')
 const shot=base();shot.capture=async()=>null;const s=await collect(options,shot);assert.equal(s.code,'CAPTURE_FAILED');assert.equal(s.attempts,1);assert.equal(s.captures,0)
 const header=base();header.header=async()=>'';const h=await collect(options,header);assert.equal(h.code,'HEADER_EMPTY');assert.equal(h.captures,1);assert.equal(h.verified,0)
 const mismatch=base();mismatch.header=async()=> '另一测试群';assert.equal((await collect(options,mismatch)).code,'HEADER_MISMATCH')
 const empty=await collect(options,base());assert.equal(empty.code,'NO_CANDIDATES');assert.equal(empty.verified,1);assert.equal(empty.records.length,0)
 const ocr=base();ocr.text=async()=>{throw Error('合成正文OCR失败')};assert.equal((await collect(options,ocr)).code,'BODY_OCR_FAILED')
 const changed=base();let n=0;changed.header=async()=>++n===1?options.conversation:'另外群';changed.text=async()=> '请提交合成报告';const result=await collect(options,changed);assert.equal(result.code,'SOURCE_CHANGED');assert.equal(result.records.length,0)
})
test('缺陷 裁剪按窗口尺寸换算，微信/QQ与独立形式分开，越界/混入标题被拒绝',()=>{
 assert.notDeepEqual(regions('微信'),regions('QQ'));assert.notDeepEqual(regions('QQ','main'),regions('QQ','independent'))
 for(const size of [{width:800,height:600},{width:1920,height:1080}]){let box;crop({getSize:()=>size,crop:b=>{box=b;return {toPNG:()=>Buffer.from('synthetic')}}},regions('QQ'),'header');assert.ok(box.x+box.width<=size.width&&box.y+box.height<=size.height)}
 assert.throws(()=>regions('QQ','main',{header:[0,0,2,1],body:[0,.3,1,.5]}));assert.throws(()=>regions('微信','main',{header:[0,.5,1,.2],body:[0,.2,1,.6]}))
})
