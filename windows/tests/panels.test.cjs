const { test } = require('node:test')
const assert = require('node:assert/strict')
const { outsideClickPoint } = require('../outside-clicks.cjs')
test('原生点击分类：本窗口、拖动、隐藏不触发；物理坐标转换为相对 DIP', () => {
  const handle=Buffer.alloc(8);handle.writeBigUInt64LE(42n)
  let visible=true,calls=0
  const window={ isDestroyed:()=>false,isVisible:()=>visible,getNativeWindowHandle:()=>handle,getBounds:()=>({x:-800,y:20}) }
  const screen={ screenToDipPoint:({x,y})=>{calls++;return{x:x/1.5,y:y/1.5}} }
  const event={x:-900,y:300,target:'7'}
  assert.equal(outsideClickPoint({...event,target:'42'},{window,screen,dragging:false}),null)
  assert.equal(outsideClickPoint(event,{window,screen,dragging:true}),null)
  visible=false;assert.equal(outsideClickPoint(event,{window,screen,dragging:false}),null)
  assert.equal(calls,0)
  visible=true
  assert.deepEqual(outsideClickPoint(event,{window,screen,dragging:false}),{x:200,y:180,source:'native-mousedown'})
  assert.equal(calls,1)
})
