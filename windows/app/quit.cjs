'use strict'
// Close through the store so queued writes and the running timer are settled.
async function prepareQuit(store){
  if(!store)throw Error('本机服务尚未就绪，请稍后退出。')
  await store.close()
}
module.exports={prepareQuit}
