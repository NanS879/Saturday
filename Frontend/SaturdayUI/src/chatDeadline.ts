const pad=(value:number)=>String(value).padStart(2,'0')
const key=(date:Date)=>`${date.getFullYear()}-${pad(date.getMonth()+1)}-${pad(date.getDate())}`

/** Only return a date or time that was actually expressed in the message. */
export function parseChatDeadline(text:string,now=new Date()):{dueDate?:string;dueTime?:string;dueAt?:number}{
  const normalized=text.replace(/[０-９]/g,d=>String(d.charCodeAt(0)-65296))
  let date:Date|undefined
  const full=normalized.match(/(20\d{2})[年/.-]\s*(\d{1,2})[月/.-]\s*(\d{1,2})日?/)
  const monthDay=normalized.match(/(?<!\d)(\d{1,2})月\s*(\d{1,2})日?/)
  const relative=normalized.match(/后天|明天|今天|今晚/)
  const weekday=normalized.match(/(下周|下星期|本周|这周|周|星期)([一二三四五六日天])/)
  if(full)date=new Date(Number(full[1]),Number(full[2])-1,Number(full[3]))
  else if(monthDay)date=new Date(now.getFullYear(),Number(monthDay[1])-1,Number(monthDay[2]))
  else if(relative){date=new Date(now.getFullYear(),now.getMonth(),now.getDate());date.setDate(date.getDate()+(relative[0]==='后天'?2:relative[0]==='明天'?1:0))}
  else if(weekday){
    const weekdays:Record<string,number>={一:1,二:2,三:3,四:4,五:5,六:6,日:7,天:7}
    const current=now.getDay()||7
    const target=weekdays[weekday[2]]
    let offset=weekday[1].startsWith('下')?7-current+target:(target-current+7)%7
    if(offset===0&&!weekday[1].startsWith('本')&&!weekday[1].startsWith('这'))offset=7
    date=new Date(now.getFullYear(),now.getMonth(),now.getDate()+offset)
  }
  if(date&&(Number.isNaN(date.getTime())||full&&date.getMonth()!==Number(full[2])-1||monthDay&&date.getMonth()!==Number(monthDay[1])-1))date=undefined
  const clock=normalized.match(/(?<!\d)(\d{1,2})\s*[:：]\s*(\d{2})(?!\d)/)
  const chinese=normalized.match(/(?<!\d)(\d{1,2})\s*点\s*(半|\d{1,2}分?)?/)
  let hour=clock?Number(clock[1]):chinese?Number(chinese[1]):undefined
  let minute=clock?Number(clock[2]):chinese?.[2]==='半'?30:chinese?.[2]?Number(chinese[2].replace('分','')):0
  if(hour!==undefined){
    const prefix=normalized.slice(Math.max(0,(clock?.index??chinese?.index??0)-5),clock?.index??chinese?.index??0)
    if(/下午|晚上|今晚|傍晚/.test(prefix)&&hour<12)hour+=12
    if(/凌晨/.test(prefix)&&hour===12)hour=0
    if(hour>23||minute>59)hour=undefined
  }
  // A time alone does not imply that its date is today.
  const dueDate=date?key(date):undefined
  const dueTime=date&&hour!==undefined?`${pad(hour)}:${pad(minute)}`:undefined
  return {dueDate,dueTime,dueAt:dueDate&&dueTime?new Date(`${dueDate}T${dueTime}:00`).getTime():undefined}
}
