export type Task = { id: string; title: string; category: string; time: string; priority: 'low'|'normal'|'high'; isCompleted: boolean; duration?: number; dueAt?: number; source?: string; plannedTime?: string; plannedAt?: number; rhythm?: 'green'|'yellow'|'red' }
export function recordCompletion(task: Task, seconds: number) {
  if(seconds<60)return
  try{const history=JSON.parse(localStorage.getItem('saturday-history-v1')||'[]');history.push({category:task.category,minutes:Math.ceil(seconds/60),at:Date.now()});localStorage.setItem('saturday-history-v1',JSON.stringify(history))}catch{/* A failed history write must not block task completion. */}
}
export function learnedMinutes(task: Task): number | undefined {
  try{const samples=JSON.parse(localStorage.getItem('saturday-history-v1')||'[]').filter((h:{category:string})=>h.category===task.category).map((h:{minutes:number})=>h.minutes).sort((a:number,b:number)=>a-b);return samples.length>=3?samples[Math.floor(samples.length/2)]:undefined}catch{return undefined}
}
export function readWorkPatternSummary(): string {
  try {
    const stored=JSON.parse(localStorage.getItem('saturday-history-v1')||'[]')
    if(!Array.isArray(stored))return ''
    const recent=stored.slice(-60).filter((item):item is {category:string;minutes:number;at:number}=>item&&typeof item.category==='string'&&Number.isFinite(item.minutes)&&item.minutes>0&&Number.isFinite(item.at))
    const categories=[...new Set(recent.map(item=>item.category))].slice(0,6)
    return categories.flatMap(category=>{
      const samples=recent.filter(item=>item.category===category).map(item=>item.minutes).sort((a,b)=>a-b)
      return samples.length>=3?[`${category}类任务：最近${samples.length}次，实际完成用时中位数约${samples[Math.floor(samples.length/2)]}分钟`]:[]
    }).join('；')
  } catch {return ''}
}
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
