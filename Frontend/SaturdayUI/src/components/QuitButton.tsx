import {useState} from 'react'
import {command,flushDrafts,getWorkspace} from '../services/workspace'

export default function QuitButton(){
  const [busy,setBusy]=useState(false),[message,setMessage]=useState('')
  const quit=async()=>{
    if(busy)return
    setBusy(true);setMessage('正在保存并退出…')
    try{
      flushDrafts()
      const deadline=Date.now()+12000
      while(getWorkspace().pending){
        if(getWorkspace().error)throw Error('有修改未保存，请先处理左下角的保存提示，再退出。')
        if(Date.now()>deadline)throw Error('修改仍在保存，请稍后再退出。')
        await new Promise(resolve=>setTimeout(resolve,100))
      }
      if(getWorkspace().error)throw Error('请先处理保存提示，再退出。')
      await command('appQuit')
    }catch(error){setMessage((error as Error).message);setBusy(false)}
  }
  return <footer className="settings-quit"><button type="button" aria-label="退出软件" disabled={busy} onClick={()=>void quit()}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M10 4H5v16h5m5-12 4 4-4 4m-5-4h9"/></svg>{busy?'正在退出…':'退出软件'}</button>{message&&<p role="status">{message}</p>}</footer>
}
