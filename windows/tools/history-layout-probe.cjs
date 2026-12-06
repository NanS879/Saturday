const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const pause=ms=>new Promise(resolve=>setTimeout(resolve,ms))
async function run(window){
 const js=code=>window.webContents.executeJavaScript(`(()=>{${code}})()`)
 const originalBounds=window.getBounds(),out=path.join(__dirname,'../../outputs/layout-validation')
 fs.mkdirSync(out,{recursive:true})
 const reload=async()=>{await new Promise(resolve=>{window.webContents.once('did-finish-load',resolve);window.webContents.reload()});await pause(200);await js(`document.documentElement.classList.add('reduce-app-motion')`)}
 const click=async selector=>{await js(`const el=document.querySelector(${JSON.stringify(selector)});if(!el)throw Error('Missing history control');el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0}));el.click();el.dispatchEvent(new PointerEvent('pointerup',{bubbles:true}));`);await pause(80)}
 const snapshot=()=>js(`const rect=selector=>{const r=document.querySelector(selector).getBoundingClientRect();return [r.x,r.y,r.width,r.height]};return {rail:rect('.floating-controls'),root:rect('.companion-root'),pet:rect('.companion-pet'),input:rect('.companion-composer'),railSaved:localStorage.getItem('saturday-toolbar-position-v1'),petSaved:localStorage.getItem('saturday-pet-position')}`)
 const same=(a,b)=>{for(const key of ['rail','root','pet','input'])for(let i=0;i<4;i++)assert.ok(Math.abs(a[key][i]-b[key][i])<1,`${key} moved ${JSON.stringify({a,b})}`);assert.equal(a.railSaved,b.railSaved);assert.equal(a.petSaved,b.petSaved)}
 const checks=[]
 for(const records of [[],Array.from({length:80},(_,i)=>({role:i%2?'assistant':'user',content:`合成聊天 ${i}：仅供布局测试。`+'很长的合成记录。'.repeat(18)}))]){
  await js(`localStorage.setItem('saturday-chat-history',${JSON.stringify(JSON.stringify(records))})`);await reload()
  for(const scenario of [{width:originalBounds.width,height:originalBounds.height,zoom:1},{width:700,height:520,zoom:.8},{width:480,height:440,zoom:1.25}]){
   window.setBounds({...originalBounds,width:scenario.width,height:scenario.height});window.webContents.setZoomFactor(scenario.zoom);await pause(250)
   for(const side of ['left','right']){
    await js(`const rail=document.querySelector('.floating-controls'),pet=document.querySelector('.companion-root'),r=rail.getBoundingClientRect(),p=pet.getBoundingClientRect(),scale=r.width/rail.offsetWidth;
     const rp={x:(${JSON.stringify(side)}==='left'?12:innerWidth-r.width-12)/scale,y:24/scale};
     const old=JSON.parse(pet.dataset.offset),px=${JSON.stringify(side)}==='left'?24:innerWidth-p.width-24,py=innerHeight-p.height-20,pp={x:old.x+px-p.x,y:old.y+py-p.y};
     localStorage.setItem('saturday-toolbar-position-v1',JSON.stringify(rp));localStorage.setItem('saturday-pet-position',JSON.stringify(pp));
     window.dispatchEvent(new CustomEvent('saturday-place-rail',{detail:{...rp,resetDock:true,dock:${JSON.stringify(side)}}}));window.dispatchEvent(new CustomEvent('saturday-place-pet',{detail:pp}));`);await pause(150)
    // Count even same-value rewrites of position keys, rather than only comparing final values.
    await js(`window.__layoutWrites=[];if(!window.__originalSetItem){window.__originalSetItem=Storage.prototype.setItem;Storage.prototype.setItem=function(key,value){if(['saturday-toolbar-position-v1','saturday-pet-position'].includes(key))window.__layoutWrites.push(key);return window.__originalSetItem.call(this,key,value)}}`)
    const anchor=await snapshot()
    for(let repeat=0;repeat<3;repeat++){
     await click('.history-launch');same(anchor,await snapshot())
     assert.ok(await js(`const el=document.querySelector('.chat-history-panel'),r=el.getBoundingClientRect();return el.dataset.openLeft===${JSON.stringify(String(side==='right'))}&&r.left>=15&&r.top>=15&&r.right<=innerWidth-15&&r.bottom<=innerHeight-15`),'History direction or viewport bounds')
     assert.ok(await js(`const el=document.querySelector('.chat-history-list');return el.scrollHeight<=el.clientHeight+1||getComputedStyle(el).overflowY==='auto'`),'Long history must scroll')
     if(repeat===0&&records.length&&scenario.zoom===1){
      assert.ok(await js(`const h=document.querySelector('.chat-history-panel').getBoundingClientRect(),p=document.querySelector('.companion-root').getBoundingClientRect();return ${JSON.stringify(side)}==='left'?h.left>=p.right+15:h.right<=p.left-15`),'History must open toward screen interior')
      fs.writeFileSync(path.join(out,`history-${side}.png`),(await window.webContents.capturePage()).toPNG())
     }
     await click('[aria-label="关闭聊天记录"]');same(anchor,await snapshot())
     assert.deepEqual(await js(`return window.__layoutWrites`),[],'Opening history must never rewrite positions')
    }
   }
  }
  checks.push(records.length?'long-history-left-right-narrow-and-zoom-stable':'empty-history-left-right-narrow-and-zoom-stable')
 }
 window.webContents.setZoomFactor(1);window.setBounds(originalBounds);await pause(200);await reload()
 await js(`window.dispatchEvent(new Event('saturday-reset-layout'))`);await pause(120)
 return checks
}
module.exports={run}
