const assert = require('node:assert/strict')
const pause = ms => new Promise(resolve => setTimeout(resolve, ms))
async function run(window) {
  const js = async code => {
    const value = await window.webContents.executeJavaScript(`(()=>{try{return eval(${JSON.stringify(code)})}catch(error){return {__panelError:String(error)}}})()`)
    if (value?.__panelError) throw new Error(`${value.__panelError}; operation: ${code.slice(0,200)}`)
    return value
  }
  await js(`window.__panelTest={
    find:s=>Array.from(document.querySelectorAll(s)).find(el=>el.getClientRects().length),
    click(s){const el=this.find(s);if(!el)throw Error('Missing '+s);el.dispatchEvent(new PointerEvent('pointerdown',{bubbles:true,button:0,pointerId:1}));el.click();el.dispatchEvent(new PointerEvent('pointerup',{bubbles:true,pointerId:1}));},
    input(s,value){const el=this.find(s);if(!el)throw Error('Missing input '+s);const proto=el.tagName==='TEXTAREA'?HTMLTextAreaElement.prototype:HTMLInputElement.prototype;Object.getOwnPropertyDescriptor(proto,'value').set.call(el,value);el.dispatchEvent(new Event('input',{bubbles:true}));},
    outside(){window.dispatchEvent(new CustomEvent('saturday-outside-click',{detail:{source:'test-mousedown'}}));}
  };document.documentElement.classList.add('reduce-app-motion')`)
  const click = async s => { await js(`window.__panelTest.click(${JSON.stringify(s)})`); await pause(50) }
  const input = async (s, v) => { await js(`window.__panelTest.input(${JSON.stringify(s)},${JSON.stringify(v)})`); await pause(40) }
  const visible = s => js(`!!window.__panelTest.find(${JSON.stringify(s)})`)
  const value = s => js(`window.__panelTest.find(${JSON.stringify(s)})?.value`)
  const outside = async () => { await js('window.__panelTest.outside()'); await pause(50) }
  const checks = []
  await click('.floating-controls'); await click('[aria-label="主要功能"]')
  assert.ok(await visible('.task-window'))
  await js(`document.body.dispatchEvent(new PointerEvent('pointermove',{bubbles:true,clientX:1100,clientY:700}));window.dispatchEvent(new Event('blur'))`)
  await pause(150); assert.ok(await visible('.task-window')); checks.push('pointer-move-and-blur-do-not-dismiss')
  await outside(); assert.equal(await visible('.task-window'), false); checks.push('browse-outside-dismiss')
  await click('.floating-controls'); await click('[aria-label="主要功能"]'); await click('[aria-label="添加"]')
  await input('.add-todo-dialog-layer input[aria-label="待办事项"]', '合成新增草稿')
  await outside(); assert.equal(await value('.add-todo-dialog-layer input[aria-label="待办事项"]'), '合成新增草稿')
  await click('[aria-label="日历"]'); await click('[aria-label="主要功能"]'); await click('[aria-label="添加"]')
  assert.equal(await value('.add-todo-dialog-layer input[aria-label="待办事项"]'), '合成新增草稿'); checks.push('new-task-draft-survives-outside-and-panel-switch')
  await click('.add-todo-dialog-layer .saturday-dropdown-trigger'); assert.ok(await visible('.saturday-dropdown-menu'))
  await outside(); assert.equal(await visible('.saturday-dropdown-menu'), false); assert.ok(await visible('.add-todo-dialog-layer'))
  await click('.add-todo-dialog-layer .deadline-day'); await outside(); assert.equal(await visible('.safe-deadline'), false); assert.ok(await visible('.add-todo-dialog-layer')); checks.push('nested-popover-only-dismisses-inner')
  await click('.add-todo-dialog-layer .saturday-dropdown-trigger'); await click('.viewport-menu button:nth-child(2)')
  assert.equal(await js(`window.__panelTest.find('.add-todo-dialog-layer .saturday-dropdown-trigger').textContent.trim()`),'日常')
  await click('.add-todo-dialog-layer .deadline-day'); await input('[aria-label="截止日期"]','2028-07-23'); await input('[aria-label="截止时刻"]','14:45'); await js(`Array.from(document.querySelectorAll('.safe-deadline button')).find(e=>e.textContent==='确定时间').click()`)
  assert.equal(await visible('.safe-deadline'),false); assert.equal(await value('.add-todo-dialog-layer input[aria-label="待办事项"]'),'合成新增草稿'); checks.push('dropdown-and-date-selection-work')
  await click('[aria-label="圆形悬浮按钮"]')
  await js(`Array.from(document.querySelectorAll('.settings-navigation button')).find(el=>el.textContent.trim()==='AI 模型').click()`); await pause(50)
  await input('#deepseek-key', 'SYNTHETIC-UNSAVED-NOT-A-KEY')
  await outside(); assert.equal(await value('#deepseek-key'), 'SYNTHETIC-UNSAVED-NOT-A-KEY')
  await click('[aria-label="圆形悬浮按钮"]'); assert.equal(await visible('.settings-panel'),false)
  assert.equal(await js(`document.querySelector('[aria-label="圆形悬浮按钮"]').getAttribute('aria-expanded')`),'false')
  await click('[aria-label="圆形悬浮按钮"]'); assert.ok(await visible('.settings-panel'))
  assert.equal(await value('#deepseek-key'),'SYNTHETIC-UNSAVED-NOT-A-KEY'); checks.push('settings-toggle-preserves-unsaved-input')
  await click('[aria-label="日历"]'); await click('[aria-label="圆形悬浮按钮"]'); assert.equal(await value('#deepseek-key'), 'SYNTHETIC-UNSAVED-NOT-A-KEY'); checks.push('settings-unsaved-input-preserved')
  await js(`window.dispatchEvent(new CustomEvent('saturday-tasks',{detail:[{id:'panel-synthetic',title:'合成编辑对象',category:'工作',priority:'normal',isCompleted:false,time:'时间待安排',duration:30}]}))`); await pause(50)
  const baseline = await js(`localStorage.getItem('saturday-tasks-v2')`)
  await click('[aria-label="主要功能"]'); await click('.todo-option'); await click('[aria-label="编辑待办：合成编辑对象"]')
  await input('.todo-detail-card input[aria-label="待办事项"]', '未保存的合成编辑')
  await click('.todo-detail-card .saturday-dropdown-trigger')
  await js(`window.__panelTest.find('.viewport-menu button').dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`); await pause(30)
  assert.ok(await visible('.todo-detail-card')); assert.equal(await visible('.viewport-menu'),false); checks.push('escape-inner-does-not-close-editor')
  await outside(); assert.equal(await value('.todo-detail-card input[aria-label="待办事项"]'), '未保存的合成编辑')
  await click('[aria-label="日历"]'); await click('[aria-label="主要功能"]'); await click('.todo-option'); assert.equal(await value('.todo-detail-card input[aria-label="待办事项"]'), '未保存的合成编辑'); checks.push('task-editor-draft-preserved')
  await click('[aria-label="日历"]')
  await js(`window.dispatchEvent(new KeyboardEvent('keydown',{key:'Escape',bubbles:true}))`); await pause(20)
  await js(`const day=Array.from(document.querySelectorAll('.calendar-panel button[aria-label]')).find(el=>/^\\d+日$/.test(el.getAttribute('aria-label'))&&!el.classList.contains('is-next-month'));if(!day)throw Error('No empty day');day.dispatchEvent(new MouseEvent('dblclick',{bubbles:true}))`); await pause(60)
  await input('[aria-label="日程标题"]', '合成日历草稿'); await outside(); assert.equal(await value('[aria-label="日程标题"]'), '合成日历草稿'); checks.push('calendar-editor-protected')
  await js(`window.dispatchEvent(new CustomEvent('saturday-tasks',{detail:{revision:10000,tasks:[],projects:[],candidates:[{id:'panel-candidate',taskId:'panel-candidate-task',source:'合成',original:'明天提交合成核对作业',status:'pending',audit:[],draft:{title:'合成核对作业',duration:30}}]}}));window.dispatchEvent(new Event('saturday-open-review'))`); await pause(70)
  await input('[aria-label="候选名称"]', '核对草稿ABC')
  await outside(); assert.equal(await value('[aria-label="候选名称"]'), '核对草稿ABC')
  await click('[aria-label="暂时关闭核对卡片"]'); assert.equal(await visible('.course-review-front-card'), false)
  await click('[aria-label="主要功能"]'); await click('[aria-label="整理当前任务"]'); assert.equal(await value('[aria-label="候选名称"]'), '核对草稿ABC')
  assert.equal(await js(`localStorage.getItem('saturday-tasks-v2')`), baseline); checks.push('review-close-reopen-draft-without-confirming')
  await click('[aria-label="编辑消息"]'); await input('.companion-composer textarea', '未发送的合成输入'); await outside(); assert.ok(await js(`!document.querySelector('.companion-composer').classList.contains('is-collapsed')`)); checks.push('companion-unsent-input-protected')
  // Real renderer input, including pointer capture, without controlling the desktop cursor.
  const rail = await js(`(()=>{const r=document.querySelector('.floating-controls').getBoundingClientRect();return{x:Math.round(r.x+r.width/2),y:Math.round(r.y+8)}})()`)
  window.webContents.sendInputEvent({ type: 'mouseDown', ...rail, button: 'left', clickCount: 1 })
  window.webContents.sendInputEvent({ type: 'mouseMove', x: rail.x+35, y: rail.y+10 })
  window.webContents.sendInputEvent({ type: 'mouseUp', x: rail.x+35, y: rail.y+10, button: 'left', clickCount: 1 })
  await pause(80); assert.ok(await visible('.course-review-front-card')); checks.push('renderer-drag-preserves-review')
  for (const factor of [0.8, 1.25, 1]) {
    window.webContents.setZoomFactor(factor); await pause(60)
    await outside(); assert.equal(await value('[aria-label="候选名称"]'), '核对草稿ABC')
  }
  checks.push('renderer-zoom-80-125-percent')
  if (process.env.SATURDAY_NATIVE_CLICK_TEST === '1') checks.push(await require('./native-panel-probe.cjs').runDesktop(window))
  return checks
}
module.exports = { run }
