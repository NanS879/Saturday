const {StringDecoder}=require('node:string_decoder')
class Dictation{
 constructor({spawn,emit,script}){Object.assign(this,{spawn,emit,script});this.current=null}
 command(r){
  if(typeof r.owner!=='string'||!r.owner||r.owner.length>250||typeof r.id!=='string'||!r.id||r.id.length>200)return
  const send=(state,text,message)=>this.emit({owner:r.owner,id:r.id,state,text,message})
  if(r.action!=='startDictation'){
   const c=this.current;if(!c||c.owner!==r.owner||c.id!==r.id)return
   if(c.finishing)return
   c.finishing=r.action==='cancelDictation'?'cancelled':'idle'
   send('finishing',c.text,'正在停止本次转写。')
   c.child.kill()
   return
  }
  if(this.current){if(this.current.owner!==r.owner||this.current.id!==r.id)send('failed','','麦克风正由另一入口使用，请先停止该录音。');return}
  const c={owner:r.owner,id:r.id,text:'',buffer:'',decoder:new StringDecoder('utf8')};this.current=c
  try{c.child=this.spawn('powershell.exe',['-NoProfile','-ExecutionPolicy','Bypass','-File',this.script],{windowsHide:true});send('recording','','正在转写，不自动提交。')
   c.child.stdout.on('data',chunk=>{if(this.current!==c||c.finishing)return;c.buffer+=c.decoder.write(chunk);const lines=c.buffer.split(/\r?\n/);c.buffer=lines.pop();for(const line of lines)if(line.startsWith('TEXT:')){c.text=(c.text+(c.text?' ':'')+line.slice(5).trim()).slice(0,20000);send('recording',c.text)}})
   c.child.stderr.on('data',()=>{})
   const finish=failed=>{
    if(this.current!==c)return
    this.current=null
    clearTimeout(c.timer)
    if(c.finishing)send(c.finishing,c.text,c.text?'转写已保留，请核对。':'已停止，原文字保留。')
    else if(failed||!c.text)send('failed',c.text,'转写中断或不可用，原文字和已取得的转写保留。可检查麦克风或继续文字回答。')
    else send('idle',c.text,'转写已保留，请核对。')
   }
   c.child.on('error',()=>finish(true));c.child.on('close',code=>finish(code!==0))
   c.timer=setTimeout(()=>this.command({...r,action:'stopDictation'}),180000)
   c.timer.unref()
  }catch{this.current=null;send('failed',c.text,'无法启动转写，原文字保留。')}
 }
 close(){const c=this.current;this.current=null;clearTimeout(c?.timer);c?.child?.kill()}
}
module.exports={Dictation}
