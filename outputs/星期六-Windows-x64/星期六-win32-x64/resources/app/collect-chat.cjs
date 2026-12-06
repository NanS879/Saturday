const crypto=require('node:crypto')
const processes={微信:['wechat','weixin'],QQ:['qq','qqnt'],飞书:['feishu','lark']}
const normalize=s=>String(s||'').replace(/\s/g,'').replace(/[（(]\d+[）)]$/,'')
function validTarget(t,p){return t&&t.valid&&!t.minimized&&processes[p]?.includes(String(t.process).toLowerCase())}
function stamp(line,now){const m=line.match(/^(?:(今天|昨天)|(?:(\d{4})年)?(\d{1,2})月(\d{1,2})日)\s*(?:(\d{1,2}):(\d{2}))?$/);if(!m)return null;if(!m[1]&&!m[2])return{value:null,precision:'unknown',label:line};const d=new Date(now);d.setHours(0,0,0,0);if(m[1]==='昨天')d.setDate(d.getDate()-1);else if(!m[1]){d.setFullYear(+m[2],+m[3]-1,+m[4]);if(d.getMonth()!==+m[3]-1||d.getDate()!==+m[4])return{value:null,precision:'unknown',label:line};}if(m[5]){if(+m[5]>23||+m[6]>59)return null;d.setHours(+m[5],+m[6])}return{value:d.getTime(),precision:m[5]?'minute':'day',label:line}}
async function collect(o,a){
 if(!processes[o.platform]||!/^window:\d+:/.test(o.windowId||'')||normalize(o.conversation).length<2||['微信','QQ','飞书','WeChat','Lark'].includes(o.conversation)||!Number.isFinite(o.since)||o.since>Date.now())throw Error('请明确选择软件、聊天窗口、会话名称和有效起始时间。')
 const run=crypto.randomUUID(),records=[],seen=new Set();let attempts=0,captures=0,verified=0,code='LIMIT',frames=0,previous='',reason='达到60屏/2分钟上限',partial=false,pid=null;const start=Date.now(),stop=()=>o.signal?.aborted
 try{for(let page=0;page<60&&Date.now()-start<120000;page++){
 if(stop()){reason=o.signal.reason==='timeout'?'达到2分钟上限':'用户停止';break}
 attempts++;code='WINDOW_UNVERIFIED';const before=await a.inspect(o.windowId);if(!validTarget(before,o.platform)||pid&&before.pid!==pid)throw Error('窗口关闭、进程变化、最小化或来源不明，已停止');pid=before.pid
 code='CAPTURE_FAILED';const image=await a.capture(o.windowId);if(!image)throw Error('无法取得有效截图，已停止');captures++
 code='HEADER_EMPTY';const header=normalize(await a.header(image));if(!header)throw Error('标题区域未识别成功，请打开本机诊断预览核对裁剪');code='HEADER_MISMATCH';if(header!==normalize(o.conversation))throw Error('会话名不一致，当前帧丢弃，请核对填写名称和标题区域')
 code='BODY_OCR_FAILED';const text=await a.text(image);code='SOURCE_CHANGED';const after=await a.inspect(o.windowId),verify=await a.capture(o.windowId)
 if(stop()){reason=o.signal.reason==='timeout'?'达到2分钟上限，当前帧丢弃':'用户停止，当前帧丢弃';break}
 if(!validTarget(after,o.platform)||after.pid!==pid||!verify||normalize(await a.header(verify))!==normalize(o.conversation))throw Error('识别期间来源变化，当前帧丢弃')
 const fingerprint=crypto.createHash('sha256').update(text).digest('hex');if(fingerprint===previous){reason='重复画面，未声明已读全部历史';break}previous=fingerprint;frames++;verified++
 let time=null,boundary=false,row=0
 for(const raw of text.split(/\r?\n/)){row++;const line=raw.trim(),t=stamp(line,o.now??Date.now());if(t){time=t;continue}
 if(time&&Number.isFinite(time.value)&&time.value<o.since&&(time.precision==='minute'||new Date(time.value).toDateString()!==new Date(o.since).toDateString())){boundary=true;continue}
 if(line.length<6||line.length>1000||!/请|需要|记得|截止|提交|完成|整理|确认|修改|交付|安排|负责|作业|会议|任务|报告/.test(line))continue
 const issues=['OCR无可靠消息ID，请核对原文和任务意图'];if(!time||time.precision==='unknown')issues.push('消息时间缺失，回溯边界不确定');else if(time.precision==='day')issues.push('只有日期，具体消息时间未知');if(seen.has(line))issues.push('疑似重复文字，未自动合并');seen.add(line)
 records.push({captureId:run,frame:page,row,platform:o.platform,windowId:o.windowId,conversation:o.conversation,text:line,messageId:null,sentAt:time?.precision==='minute'?time.value:null,timePrecision:time?.precision??'unknown',timeLabel:time?.label??null,uncertainties:issues})
 }
 code=records.length?'CANDIDATES':'NO_CANDIDATES';a.progress?.({frames,attempts,captures,verified,count:records.length,code});if(boundary){reason='达到已知时间边界，未知时间项仍须核对';break}if(records.length>=100){records.splice(100);reason='达到100条上限';break}if(!await a.scroll(o.windowId)){reason='无法继续滚动，仅已加载可见内容';break}
 }}catch(e){reason=stop()?'用户停止，当前帧丢弃':e.message;partial=true}
 if(reason.includes('上限'))code='LIMIT';if(reason.includes('重复画面'))code='REPEATED';if(stop())code=o.signal.reason==='timeout'?'LIMIT':'STOPPED';else if(!partial&&!records.length&&verified)code='NO_CANDIDATES';
 return{attempts,captures,verified,code,platform:o.platform,sourceName:o.conversation,windowId:o.windowId,records,frames,reason,partial,note:`尝试${attempts}次／有效截图${captures}张／来源核验${verified}屏／候选${records.length}条；${!records.length&&verified?'已识别画面但没有任务候选；':''}仅已加载可见内容；${reason}。消息时间不是截止时间。`}
}
module.exports={collect,stamp,validTarget}
