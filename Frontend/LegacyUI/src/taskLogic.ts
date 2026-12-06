export type Project = {id:string;name:string;description:string}
export type Task = { projectId?:string|null; id: string; title: string; category: string; time: string; priority: 'low'|'normal'|'high'; isCompleted: boolean; duration?: number; dueAt?: number|null; source?: string; plannedTime?: string; plannedAt?: number; plannedEndAt?:number; rhythm?: 'green'|'yellow'|'red' }
// Legacy UI exports no longer read or write official execution data.
export function recordCompletion(_task:Task,_seconds:number){throw new Error('请使用主进程执行服务保存完成记录。')}
export function learnedMinutes(_task:Task):number|undefined{return undefined}
export function readWorkPatternSummary():string{return ''}
export function extractTasks(text: string, aliases = '', group = false): Task[] {
  const names = aliases.split(/[,，、]/).map(s=>s.trim()).filter(Boolean)
  const seen = new Set<string>()
  return text.replace(/＠/g,'@').split(/\n|[；;]|(?=@(?:所有人|全体成员))/).flatMap(raw=> {
    const line = raw.trim()
    if (!line || (group && !/@\s*(所有人|全体成员)/.test(line) && !names.some(n=>line.includes(n)))) return []
    if (!/(提交|完成|整理|准备|修改|补齐|确认|发送|交|做|记得|需要|负责|请|截止|安排|开会)/.test(line)) return []
    const title = line.replace(/^\d{1,2}:\d{2}\s*/, '').replace(/@\s*(所有人|全体成员)/g,'').replace(/^[^：:\n]{1,12}[：:]\s*/, '').replace(/^[\s，,、；;：:。.!！?？]+/u,'').trim()
    if (title.length < 3 || seen.has(title)) return []
    seen.add(title)
    const due = new Date(); const offset = line.includes('后天')?2:line.includes('明天')?1:0
    due.setDate(due.getDate()+offset); const hour = line.match(/(\d{1,2})[点:：](\d{2})?/)
    due.setHours(hour ? Number(hour[1]) + (/下午|晚上/.test(line)&&Number(hour[1])<12?12:0) : 18, hour?.[2]?Number(hour[2]):0,0,0)
    const hasDue = /今天|今晚|明天|后天|截止|之前|前提交/.test(line)
    const duration = line.match(/(\d+)\s*(分钟|小时)/)
    return [{id:crypto.randomUUID(),title,category:'工作',time:hasDue?`${offset===2?'后天':offset===1?'明天':'今天'} ${String(due.getHours()).padStart(2,'0')}:${String(due.getMinutes()).padStart(2,'0')}`:'截止时间待补充',priority:'normal' as const,isCompleted:false,duration:duration?Number(duration[1])*(duration[2]==='小时'?60:1):undefined,dueAt:hasDue?due.getTime():undefined,source:line}]
  })
}
export function recommend(tasks: Task[], available: number, gentle: boolean, excluded?: string) {
  return tasks.filter(t=>!t.isCompleted&&t.id!==excluded).sort((a,b)=>{
    const score=(t:Task)=>{const duration=t.duration??learnedMinutes(t)??30;return(t.dueAt?Math.max(-100,(t.dueAt-Date.now())/3600000):1000)+(gentle?duration/10:0)+(duration>available?24:0)}
    return score(a)-score(b)
  })[0]
}
