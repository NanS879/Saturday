function filter(items,now=Date.now()){
 if(!Array.isArray(items))throw Error('页面结构已变化，未返回作业列表。')
 const d=new Date(now),start=d.getMonth()>=8?new Date(d.getFullYear(),8,1):d.getMonth()<2?new Date(d.getFullYear()-1,8,1):new Date(d.getFullYear(),2,1),end=new Date(start.getFullYear()+(start.getMonth()===8?1:0),start.getMonth()===8?2:8,1)
 const kept=[],seen=new Set(),notes=[];let excluded=0
 for(const item of items){
 const issues=[];const termStart=Date.parse(item.term_start??item.semester_start??item.course?.start_date),termEnd=Date.parse(item.term_end??item.semester_end??item.course?.end_date)
 const termKnown=Number.isFinite(termStart)&&Number.isFinite(termEnd),current=termKnown&&termStart<end.getTime()&&termEnd>=start.getTime()
 if(!current){excluded++;notes.push(termKnown?'排除非本学期':'学期未知，未推定为本学期');continue}
 const opened=item.is_open===true||item.is_available===true
 if(!opened||item.is_locked===true||item.is_open===false||item.is_available===false){excluded++;notes.push(opened?'作业尚未解锁':'开放状态未知或未开放');continue}
 const status=String(item.status||''),done=item.is_completed===true||item.submitted===true||/^(已提交|已完成|已评分|已批改|submitted|completed|graded)$/.test(status)
 if(done){excluded++;continue}
 const id=String(item.id||''),course=String(item.courseId||item.course_id||'');if(!id||!course){excluded++;notes.push('缺少可靠课程/作业身份');continue}
 const reliableId=`https://courses.cuc.edu.cn/course/${course}/homework/${id}`;if(seen.has(reliableId))continue;seen.add(reliableId)
 if(!/未提交|未完成|pending|incomplete/.test(status))issues.push('提交状态未知，请人工核对')
 kept.push({...item,id:reliableId,sourceId:id,sourceSite:'https://courses.cuc.edu.cn',status:issues.length?'待核对':status,uncertainties:issues,termStart,termEnd})
 }
 return {items:kept,excluded,partial:notes.length>0,notes:[...new Set(notes)]}
}
module.exports={filter}
