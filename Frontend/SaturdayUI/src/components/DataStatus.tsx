import { useEffect, useState, type ReactNode, Component, type ErrorInfo } from 'react'
import { discardAndReload, flushDrafts, getWorkspace, initialize, recoverBackup, retry, useWorkspace } from '../services/workspace'
import './data-status.css'

export function DataStatus() {
  const { ready, pending, error } = useWorkspace()
  useEffect(() => { void initialize() }, [])
  useEffect(() => {
    const protect = (event: BeforeUnloadEvent) => { flushDrafts(); if (getWorkspace().pending) { event.preventDefault(); event.returnValue = '' } }
    window.addEventListener('beforeunload', protect)
    return () => window.removeEventListener('beforeunload', protect)
  }, [])
  const [confirmDiscard, setConfirmDiscard] = useState(false)
  const [backupName,setBackupName]=useState(''),[recoveryError,setRecoveryError]=useState('')
  return <>
    <div className={`data-status ${error ? 'has-error' : ''}`} data-tasks-ready={ready} role="status" aria-live="polite">
      <span className="data-status-dot" />{error ? '修改尚未保存' : !ready ? '正在读取本机数据…' : pending ? `正在保存 ${pending} 项修改…` : '已保存到本机'}
      {error && <><p>{error}</p><button type="button" onClick={retry}>重试</button>{ready && <button type="button" onClick={() => setConfirmDiscard(true)}>放弃修改并重新读取</button>}</>}
      {error && !pending && <details><summary>从备份恢复</summary><p>在本机数据目录的 task-backups 中选择 tasks- 开头的 JSON 文件，填写完整文件名。恢复前仍会备份当前文件。</p><input aria-label="备份文件名" value={backupName} onChange={e=>setBackupName(e.target.value)} placeholder="tasks-时间-身份.json"/><button disabled={!backupName.trim()} onClick={()=>void recoverBackup(backupName.trim()).catch(e=>setRecoveryError(e.message))}>恢复所选备份</button>{recoveryError && <p role="alert">{recoveryError}</p>}</details>}
    </div>
    {(!ready || error) && <div className="data-blocker" aria-hidden="true" />}
    {confirmDiscard && <div className="data-confirm" role="alertdialog" aria-modal="true" aria-label="放弃未保存修改"><p>放弃本次未保存修改，重新读取已保存版本？</p><button onClick={() => setConfirmDiscard(false)}>保留修改</button><button onClick={() => { setConfirmDiscard(false); void discardAndReload() }}>放弃并重新读取</button></div>}
  </>
}
export class ErrorBoundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false }
  static getDerivedStateFromError() { return { failed: true } }
  componentDidCatch(_error: Error, _info: ErrorInfo) { /* Do not log project contents. */ }
  render() { return this.state.failed ? <div className="data-recovery" role="alert"><h1>界面遇到问题</h1><p>已保存的本机数据仍然保留。请重新打开星期六。</p><button onClick={() => window.location.reload()}>重新加载界面</button></div> : this.props.children }
}
