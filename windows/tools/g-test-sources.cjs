const {ipcMain}=require('electron'),{collect}=require('../app/collect-chat.cjs')
function install(){ipcMain.on('saturday-action',async(event,body)=>{
 if(body?.action==='chatWindows')event.sender.send('saturday-event','saturday-chat-windows',{platform:body.application,windows:[{id:'window:77:0',name:'合成目标窗口'}],message:'仅合成窗口'})
 if(body?.action==='scanApplication'&&['微信','QQ','飞书'].includes(body.application)&&body.windowId){
 const p=body.application;let page=0
 const result=await collect({...body,platform:p},{inspect:async()=>({valid:true,minimized:false,pid:7,process:{微信:'Weixin',QQ:'QQ',飞书:'Feishu'}[p]}),capture:async()=>({synthetic:true}),header:async()=>body.conversation,text:async()=>`今天 14:00\n请提交${p}合成课程报告`,scroll:async()=>false})
 event.sender.send('saturday-event','saturday-chat-review',result)
 }
 if(body?.action==='courseScan')event.sender.send('saturday-event','saturday-course-data',{items:[{id:'https://courses.cuc.edu.cn/course/test/homework/g',course:'合成课程',title:'合成畅课报告',type:'homework',status:'待核对',description:'合成源：提交状态未知',dueRaw:''}],partial:true})
})}
module.exports={install}
