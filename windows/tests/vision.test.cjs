const {test}=require('node:test'),assert=require('node:assert/strict'),v=require('../vision.cjs')
test('vision validates independent schema and preserves multiline evidence / unknown date',async()=>{
 const result={tasks:[{title:'交报告',evidence:'请各组整理\n下次课提交报告',deadlineText:'下次课',audience:'各组',materials:'报告',dueAt:null,uncertainties:['年份时刻未知','个人职责待核对']}]}
 let sent
 const r=await v.analyze({model:'deepseek-flash',image:'data:image/png;base64,AAAA',secret:'synthetic',fetchImpl:async(_,o)=>{sent=JSON.parse(o.body);return{ok:true,json:async()=>({choices:[{message:{content:JSON.stringify(result)}}]})}}})
 assert.equal(sent.model,'deepseek-flash');assert.equal(sent.messages[1].content[1].type,'image_url');assert.equal(r.tasks[0].dueAt,null)
 assert.deepEqual(v.candidates(r,'batch','微信'),v.candidates(r,'batch','微信'));assert.notEqual(v.candidates(r,'new','微信')[0].id,v.candidates(r,'batch','微信')[0].id)
 assert.deepEqual(v.parse('{"tasks":[]}').tasks,[]);assert.throws(()=>v.parse('{"tasks":[{"title":"x"}]}'))
 await assert.rejects(v.analyze({model:'deepseek-v4-pro'}),/不支持/)
 await assert.rejects(v.analyze({model:'deepseek-flash',image:'data:image/png;base64,AAAA'}),/密钥/)
 const c=new AbortController();c.abort();await assert.rejects(v.analyze({model:'deepseek-flash',image:'data:image/png;base64,AAAA',secret:'synthetic',signal:c.signal,fetchImpl:async()=>({ok:true})}),/取消/)
})
