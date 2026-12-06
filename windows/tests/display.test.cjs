const {test}=require('node:test'),assert=require('node:assert/strict'),fs=require('node:fs'),path=require('node:path')
const {validScale,rendererPoint}=require('../display.cjs')
test('显示设置：缩放限于 80–130%，无效 IPC 不能改变桌面缩放',()=>{
 const {validAction}=require('../ipc-policy.cjs')
 for(const value of [.8,1,1.15,1.3])assert.equal(validAction({action:'displayScale',value}),true)
 for(const value of [0,-1,.79,1.31,Infinity,NaN,'1.2',null,{}]){assert.equal(validScale(value),false);assert.equal(validAction({action:'displayScale',value}),false)}
})
test('显示设置：桌面点击转换与渲染坐标保持一致，支持缩放及多屏负坐标',()=>{
 assert.deepEqual(rendererPoint({x:500,y:350},{x:100,y:50},1.25),{x:320,y:240})
 assert.deepEqual(rendererPoint({x:-1500,y:180},{x:-1920,y:0},1.2),{x:350,y:150})
 assert.deepEqual(rendererPoint({x:260,y:180},{x:100,y:100},.8),{x:200,y:100})
})
test('用户图标：包含透明 PNG 原图与 Windows 多分辨率图标',()=>{
 const dir=path.join(__dirname,'../assets'),source=fs.readFileSync(path.join(dir,'saturday-icon-source.png')),ico=fs.readFileSync(path.join(dir,'saturday.ico'))
 assert.equal(source.subarray(1,4).toString(),'PNG')
 assert.equal(ico.readUInt16LE(0),0);assert.equal(ico.readUInt16LE(2),1)
 const count=ico.readUInt16LE(4);assert.ok(count>=7)
 const sizes=[];for(let n=0;n<count;n++){const p=6+n*16;sizes.push(ico[p]||256);assert.ok(ico.readUInt32LE(p+8)>0);assert.ok(ico.readUInt32LE(p+12)<ico.length)}
 for(const size of [16,20,24,32,48,256])assert.ok(sizes.includes(size))
})
