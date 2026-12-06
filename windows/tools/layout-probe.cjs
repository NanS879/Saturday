const assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const pause=ms=>new Promise(r=>setTimeout(r,ms))
async function run(window){
 const js=code=>window.webContents.executeJavaScript(code)
 const rects=()=>js(`(()=>{const read=s=>{const r=document.querySelector(s).getBoundingClientRect();return{x:r.x,y:r.y,w:r.width,h:r.height,right:r.right,bottom:r.bottom}};return{rail:read('.floating-controls'),pet:read('.companion-root'),width:innerWidth,height:innerHeight}})()`)
 const expectedFile=path.join(process.env.SATURDAY_DATA_DIR,'layout-expected.json')
 await pause(500)
 if(process.env.SATURDAY_LAYOUT_PHASE==='restart'){
 await js(`window.dispatchEvent(new CustomEvent('saturday-tasks',{detail:{revision:100000,tasks:[],projects:[],candidates:[],events:[],plans:[],execution:{records:[{id:'layout-record',taskId:'layout-timer',title:'合成计时',ms:1000,status:'running',reviewed:true,excluded:false,source:'automatic',audit:[]}],preferences:{enabled:false,text:''},legacy:[],migrated:true,adjustments:[]}}}))`);await pause(70);await pause(200)

  const expected=JSON.parse(fs.readFileSync(expectedFile,'utf8')),actual=await rects()
  for(const who of ['rail','pet'])for(const axis of ['x','y'])assert.ok(Math.abs(expected[who][axis]-actual[who][axis])<2,`${who} ${axis} restart ${JSON.stringify({expected,actual})}`)
  return ['actual-process-restart-restores-both']
 }
 const checks=[]
 const defaultLayout=r=>{assert.ok(Math.abs(r.width-r.rail.right-12)<2,JSON.stringify(r));assert.ok(r.rail.y<r.height*.35&&r.rail.bottom+20<=r.pet.y&&r.pet.bottom<=r.height-12,JSON.stringify(r))}
 let r=await rects();defaultLayout(r);checks.push('fresh-right-upper-toolbar-and-companion-below')
 const reload=async()=>{await new Promise(resolve=>{window.webContents.once('did-finish-load',resolve);window.webContents.reload()});await pause(180)}
 const valid=async()=>{const r=await rects();for(const who of ['rail','pet'])assert.ok(r[who].x>=0&&r[who].y>=0&&r[who].right<=r.width+1&&r[who].bottom<=r.height+1,JSON.stringify(r));return r}
 await js(`localStorage.removeItem('saturday-toolbar-position-v1');localStorage.setItem('saturday-pet-position',JSON.stringify({x:-180,y:-80}))`);await reload();r=await valid()
 assert.deepEqual(await js(`JSON.parse(localStorage.getItem('saturday-pet-position'))`),{x:-180,y:-80});checks.push('legacy-pet-offset-kept')
 for(const stored of ['bad json','{"x":"bad","y":0}','{"x":999999,"y":-999999}']){
  await js(`localStorage.setItem('saturday-toolbar-position-v1',${JSON.stringify(stored)});localStorage.setItem('saturday-pet-position',${JSON.stringify(stored)})`);await reload();await valid()
 }checks.push('damaged-and-out-of-range-recovery')
 checks.push(...await require('./history-layout-probe.cjs').run(window))
 await js(`window.dispatchEvent(new Event('saturday-reset-layout'))`);await pause(100)
 const drag=async(selector,dx,dy)=>{
  // Electron 38 requires a focused BrowserWindow for sendInputEvent.
  window.focus();window.webContents.focus();await pause(30)
  assert.ok(window.isFocused(),'Automatic drag requires focus on its own isolated test window')
  await js(`window.__dragEvents=[];window.addEventListener('pointerdown',e=>window.__dragEvents.push({x:e.clientX,y:e.clientY,target:e.target.className}),{once:true,capture:true})`)
  const p=await js(`(()=>{const r=document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+10)}})()`)
  window.webContents.sendInputEvent({type:'mouseMove',...p});window.webContents.sendInputEvent({type:'mouseDown',...p,button:'left',clickCount:1});await pause(30)
  window.webContents.sendInputEvent({type:'mouseMove',x:p.x+dx,y:p.y+dy,modifiers:['leftButtonDown']});await pause(50)
  window.webContents.sendInputEvent({type:'mouseUp',x:p.x+dx,y:p.y+dy,button:'left',clickCount:1});await pause(100)
 }
 await js(`const el=document.querySelector('.companion-composer textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'合成布局草稿');el.dispatchEvent(new Event('input',{bubbles:true}))`);await pause(50)
 const before=await rects();await drag('.floating-controls',-80,-30);const railMoved=await rects();assert.ok(Math.abs(before.rail.x-railMoved.rail.x)>20,JSON.stringify({before,railMoved,events:await js('window.__dragEvents')}));assert.ok(Math.abs(before.pet.x-railMoved.pet.x)<1)
 await drag('.companion-pet',-45,-35);const petMoved=await rects();assert.ok(Math.abs(petMoved.pet.x-railMoved.pet.x)>15);assert.ok(Math.abs(petMoved.rail.x-railMoved.rail.x)<1);checks.push('independent-real-renderer-drags')
 await reload();r=await rects();for(const who of ['rail','pet'])for(const axis of ['x','y'])assert.ok(Math.abs(r[who][axis]-petMoved[who][axis])<2);checks.push('reload-restores-independent-records')
 await js(`(()=>{const el=document.querySelector('.companion-composer textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'合成吸附检查草稿');el.dispatchEvent(new Event('input',{bubbles:true}))})()`);await pause(400)
 for(const side of ['left','right']){
  const beforeSnap=await rects();await drag('.floating-controls',side==='left'?-10000:10000,0);r=await rects();assert.ok(Math.abs((side==='left'?r.rail.x:r.width-r.rail.right)-12)<2);assert.ok(await js(`document.querySelector('.prototype-layout').classList.contains('dock-${side}')`));assert.ok(Math.abs(r.pet.x-beforeSnap.pet.x)<1)
  await js(`document.body.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:500,clientY:30}));window.dispatchEvent(new CustomEvent('saturday-outside-click'))`);await pause(900)
  assert.ok(await js(`(()=>{const el=document.querySelector('.floating-controls'),r=el.getBoundingClientRect();return r.left>=0&&r.right<=innerWidth&&getComputedStyle(el.parentElement).opacity==='1'&&!document.querySelector('.edge-recall')})()`));checks.push(side+'-snap-stays-visible-after-leave-and-outside-click')
 }
 r=await rects();await drag('.floating-controls',Math.round(r.width/2-r.rail.x),0);r=await rects()
 assert.ok(Math.abs(r.rail.x-r.width/2)<2);assert.ok(await js(`!document.querySelector('.prototype-layout').classList.contains('dock-left')&&!document.querySelector('.prototype-layout').classList.contains('dock-right')`));checks.push('middle-drop-keeps-position-without-snapping')
 await js(`(()=>{const el=document.querySelector('.companion-composer textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'');el.dispatchEvent(new Event('input',{bubbles:true}))})()`);await pause(400)
 // Use the 2A probe for drafts, reset, panels, popovers and settings toggle regressions.
 checks.push(...await require('./panel-probe.cjs').run(window))
 for(const action of [`window.__panelTest.click('[aria-label="圆形悬浮按钮"]')`,`window.__panelTest.click('[aria-label="日历"]')`,`window.__panelTest.click('[aria-label="主要功能"]')`]){
  await js(action);await pause(100)
  assert.ok(await js(`Array.from(document.querySelectorAll('.prototype-layout>section:not(.floating-controls)')).filter(el=>el.getClientRects().length).every(el=>{const r=el.getBoundingClientRect();return r.left>=10&&r.top>=10&&r.right<=innerWidth+1&&r.bottom<=innerHeight+1})`),'Panel boundary')
 }checks.push('panels-open-inward-and-fit-viewport')
 // Read-only layout probe injects display state, never bypasses the write guard.
 await js(`window.dispatchEvent(new CustomEvent('saturday-tasks',{detail:{revision:100000,tasks:[],projects:[],candidates:[],events:[],plans:[],execution:{records:[{id:'layout-record',taskId:'layout-timer',title:'合成计时',ms:1000,status:'running',reviewed:true,excluded:false,source:'automatic',audit:[]}],preferences:{enabled:false,text:''},legacy:[],migrated:true,adjustments:[]}}}))`);await pause(70)
 await js(`window.__panelTest.click('[aria-label="圆形悬浮按钮"]')`);await pause(50)
 await js(`Array.from(document.querySelectorAll('.settings-navigation button')).find(el=>el.textContent.trim()==='桌宠与外观').click()`);await pause(40)
 const inputs=await js(`Array.from(document.querySelectorAll('input,textarea')).map(el=>el.value)`),timer=await js(`document.querySelector('.focus-title')?.textContent`)
 assert.equal(timer,'合成计时','Synthetic timer view must remain visible')
 await js(`Array.from(document.querySelectorAll('.settings-panel button')).find(el=>el.textContent.trim()==='恢复默认布局').click()`);await pause(180)
 r=await rects();defaultLayout(r)
 assert.deepEqual(await js(`Array.from(document.querySelectorAll('input,textarea')).map(el=>el.value)`),inputs);assert.equal(await js(`document.querySelector('.focus-title')?.textContent`),timer);checks.push('reset-does-not-clear-drafts-or-running-timer')
 for(const factor of [.8,1.25,1]){window.webContents.setZoomFactor(factor);await pause(130);await valid()}
 const bounds=window.getBounds();window.setBounds({...bounds,width:900,height:620});await pause(180);await valid();window.setBounds(bounds);await pause(180);await valid();checks.push('zoom-and-window-resize-recovery')
 const preferences=await js(`localStorage.getItem('saturday-preferences')`)
 for(const size of ['小','大','中']){
  await js(`localStorage.setItem('saturday-preferences',JSON.stringify({...JSON.parse(localStorage.getItem('saturday-preferences')||'{}'),'桌宠大小':${JSON.stringify(size)}}));window.dispatchEvent(new Event('saturday-preferences'))`);await pause(180)
  r=await valid();assert.ok(r.rail.right<=r.pet.x||r.pet.right<=r.rail.x||r.rail.bottom<=r.pet.y||r.pet.bottom<=r.rail.y,'Resized pet must not cover toolbar')
 }
 await js(`const el=document.querySelector('.companion-composer textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'合成输入一\\n合成输入二\\n合成输入三\\n合成输入四');el.dispatchEvent(new Event('input',{bubbles:true}))`);await pause(180);await valid()
 await js(`const value=${JSON.stringify(preferences)};if(value===null)localStorage.removeItem('saturday-preferences');else localStorage.setItem('saturday-preferences',value);window.dispatchEvent(new Event('saturday-preferences'))`);await pause(180);await valid();checks.push('pet-size-and-expanded-input-remain-accessible')
 // Chat drafts are session-only: compare restart with the same empty composer geometry.
 await js(`(()=>{const el=document.querySelector('.companion-composer textarea');Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(el,'');el.dispatchEvent(new Event('input',{bubbles:true}))})()`);await pause(500)
 await drag('.floating-controls',-60,-20);await drag('.companion-pet',-45,-25)
 await js(`document.querySelector('.composer-edit').click()`);await pause(600)
 const beforeHistory=await rects(),saved=await js(`['saturday-toolbar-position-v1','saturday-pet-position'].map(key=>localStorage.getItem(key))`)
 await js(`document.querySelector('.history-launch').click()`);await pause(100);await js(`document.querySelector('[aria-label="关闭聊天记录"]').click()`);await pause(100)
 assert.deepEqual(await js(`['saturday-toolbar-position-v1','saturday-pet-position'].map(key=>localStorage.getItem(key))`),saved)
 assert.deepEqual(await rects(),beforeHistory);checks.push('history-close-preserves-dragged-positions-before-process-restart')
 fs.writeFileSync(expectedFile,JSON.stringify(await rects()));window.webContents.session.flushStorageData();await pause(250)
 return checks
}
module.exports={run}
